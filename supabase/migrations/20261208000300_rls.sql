-- ════════════════════════════════════════════════════════════════════════════
-- Chess Zen — Row Level Security and privileges
--
-- Model:
--   * Clients (anon/authenticated) can only READ rows that involve them.
--   * The only client write is `profiles.username` on the caller's own row.
--   * Every game/invitation mutation goes through Edge Functions → server-only RPCs
--     (see 20261208000400_game_rpc.sql) executed with the service_role.
-- ════════════════════════════════════════════════════════════════════════════

grant usage on schema private to authenticated, service_role;

-- ─── RLS helpers (SECURITY DEFINER to avoid policy recursion) ──────────────
create function private.is_game_participant(p_game_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.games g
    where g.id = p_game_id
      and (select auth.uid()) in (g.white_player_id, g.black_player_id)
  );
$$;

-- A profile is visible to its owner and to people who share an invitation or a game with it.
create function private.can_view_profile(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    p_profile_id = (select auth.uid())
    or exists (
      select 1 from public.game_invitations i
      where (i.sender_id = (select auth.uid()) and i.recipient_id = p_profile_id)
         or (i.recipient_id = (select auth.uid()) and i.sender_id = p_profile_id)
    )
    or exists (
      select 1 from public.games g
      where (g.white_player_id = (select auth.uid()) and g.black_player_id = p_profile_id)
         or (g.black_player_id = (select auth.uid()) and g.white_player_id = p_profile_id)
    );
$$;

revoke all on function private.is_game_participant(uuid) from public;
revoke all on function private.can_view_profile(uuid) from public;
grant execute on function private.is_game_participant(uuid) to authenticated, service_role;
grant execute on function private.can_view_profile(uuid) to authenticated, service_role;

-- ─── Enable RLS everywhere ─────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.game_invitations enable row level security;
alter table public.games enable row level security;
alter table public.game_moves enable row level security;
alter table private.rate_limits enable row level security;

-- ─── Table privileges (defence in depth on top of RLS) ─────────────────────
revoke all on public.profiles, public.game_invitations, public.games, public.game_moves from anon, authenticated;
revoke all on private.rate_limits from anon, authenticated;

grant select on public.profiles, public.game_invitations, public.games, public.game_moves to authenticated;
-- Column-level grant: the ONLY column a user may ever change is their display name.
grant update (username) on public.profiles to authenticated;

grant all on public.profiles, public.game_invitations, public.games, public.game_moves to service_role;
grant all on private.rate_limits to service_role;

-- ─── profiles ──────────────────────────────────────────────────────────────
create policy "profiles: read own or related"
  on public.profiles for select
  to authenticated
  using (private.can_view_profile(id));

create policy "profiles: update own"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ─── game_invitations ──────────────────────────────────────────────────────
create policy "invitations: read own"
  on public.game_invitations for select
  to authenticated
  using ((select auth.uid()) in (sender_id, recipient_id));

-- ─── games ─────────────────────────────────────────────────────────────────
create policy "games: participants read"
  on public.games for select
  to authenticated
  using ((select auth.uid()) in (white_player_id, black_player_id));

-- ─── game_moves ────────────────────────────────────────────────────────────
create policy "moves: participants read"
  on public.game_moves for select
  to authenticated
  using (private.is_game_participant(game_id));

-- private.rate_limits: RLS enabled with NO policies → no client access at all.

-- ─── Player statistics (runs as the caller, so RLS applies) ────────────────
create function public.get_my_stats()
returns table (total integer, wins integer, losses integer, draws integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*)::integer as total,
    count(*) filter (
      where (g.result = '1-0' and g.white_player_id = (select auth.uid()))
         or (g.result = '0-1' and g.black_player_id = (select auth.uid()))
    )::integer as wins,
    count(*) filter (
      where (g.result = '0-1' and g.white_player_id = (select auth.uid()))
         or (g.result = '1-0' and g.black_player_id = (select auth.uid()))
    )::integer as losses,
    count(*) filter (where g.result = '1/2-1/2')::integer as draws
  from public.games g
  where g.status = 'finished'
    and (select auth.uid()) in (g.white_player_id, g.black_player_id);
$$;

revoke all on function public.get_my_stats() from public, anon;
grant execute on function public.get_my_stats() to authenticated;
