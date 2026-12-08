-- ════════════════════════════════════════════════════════════════════════════
-- Chess Zen — Realtime
--
-- 1. Postgres Changes on games + game_invitations. Supabase Realtime evaluates
--    the table's RLS SELECT policy for every subscriber, so players only receive
--    changes for rows they are allowed to read.
-- 2. Private channels, authorised by RLS on realtime.messages:
--    "game:<uuid>"  — game updates + opponent presence; participants only.
--    "user:<uuid>"  — the user's invitation feed + own online status; owner only.
--    Because every channel the app opens is private, the project-level
--    "Allow public access" Realtime setting can be switched off.
-- ════════════════════════════════════════════════════════════════════════════

do $$
declare
  v_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise warning 'Publication supabase_realtime not found — Postgres Changes will not be delivered.';
    return;
  end if;

  foreach v_table in array array['games', 'game_invitations'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end;
$$;

-- Private channel topics (anything else is rejected):
--   game:<lowercase uuid>  → only the two participants of that game
--   user:<lowercase uuid>  → only that user (personal invitation feed + online status)
create function private.can_access_realtime_topic(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or p_topic is null then
    return false;
  end if;
  if p_topic ~ '^game:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return private.is_game_participant(substr(p_topic, 6)::uuid);
  end if;
  if p_topic ~ '^user:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return substr(p_topic, 6)::uuid = v_uid;
  end if;
  return false;
end;
$$;

revoke all on function private.can_access_realtime_topic(text) from public;
grant execute on function private.can_access_realtime_topic(text) to authenticated;

do $$
begin
  if to_regclass('realtime.messages') is null then
    raise warning 'realtime.messages not found — private channel policies were not created.';
    return;
  end if;

  -- Join a private channel and receive its presence state.
  execute $policy$
    create policy "private channels: members receive presence"
      on realtime.messages for select
      to authenticated
      using (
        realtime.messages.extension = 'presence'
        and private.can_access_realtime_topic((select realtime.topic()))
      )
  $policy$;

  -- Publish own presence (channel.track()).
  execute $policy$
    create policy "private channels: members track presence"
      on realtime.messages for insert
      to authenticated
      with check (
        realtime.messages.extension = 'presence'
        and private.can_access_realtime_topic((select realtime.topic()))
      )
  $policy$;
end;
$$;
