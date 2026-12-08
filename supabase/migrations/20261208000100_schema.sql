-- ════════════════════════════════════════════════════════════════════════════
-- Chess Zen — core schema
-- Tables: profiles, game_invitations, games, game_moves, private.rate_limits
-- ════════════════════════════════════════════════════════════════════════════

-- A schema that is NOT exposed through the Data API. Server-only tables and
-- SECURITY DEFINER helpers live here so they can never be called via /rest/v1.
create schema if not exists private;
revoke all on schema private from public;

-- ─── profiles ──────────────────────────────────────────────────────────────
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  chess_id    text not null,
  username    text not null,
  avatar_url  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_chess_id_key unique (chess_id),
  constraint profiles_chess_id_format check (chess_id ~ '^CH-[0-9]{6,9}$'),
  constraint profiles_username_length check (char_length(btrim(username)) between 2 and 32),
  constraint profiles_avatar_url_https check (
    avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 1024)
  )
);
comment on table public.profiles is 'Public player profile. Never stores e-mail addresses.';
comment on column public.profiles.chess_id is 'Unique, immutable, server-generated player ID (e.g. CH-739281).';

-- ─── games ─────────────────────────────────────────────────────────────────
create table public.games (
  id                    uuid primary key default gen_random_uuid(),
  white_player_id       uuid not null references public.profiles (id) on delete cascade,
  black_player_id       uuid not null references public.profiles (id) on delete cascade,
  status                text not null default 'active',
  fen                   text not null default 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  pgn                   text not null default '',
  current_turn          text not null default 'w',
  result                text,
  termination           text,
  -- Bumped on EVERY state change; used for optimistic concurrency + client reconciliation.
  revision              integer not null default 0,
  -- Number of half-moves played so far.
  ply_count             integer not null default 0,
  last_move_from        text,
  last_move_to          text,
  last_move_san         text,
  draw_offered_by       uuid references public.profiles (id) on delete set null,
  rematch_requested_by  uuid references public.profiles (id) on delete set null,
  rematch_game_id       uuid references public.games (id) on delete set null,
  previous_game_id      uuid references public.games (id) on delete set null,
  invitation_id         uuid,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  ended_at              timestamptz,
  constraint games_distinct_players check (white_player_id <> black_player_id),
  constraint games_status_check check (status in ('active', 'finished', 'aborted')),
  constraint games_current_turn_check check (current_turn in ('w', 'b')),
  constraint games_result_check check (result in ('1-0', '0-1', '1/2-1/2')),
  constraint games_termination_check check (termination in (
    'checkmate', 'stalemate', 'threefold_repetition', 'insufficient_material',
    'fifty_move_rule', 'resignation', 'draw_agreement'
  )),
  constraint games_finished_has_result check ((status = 'finished') = (result is not null)),
  constraint games_result_has_termination check ((result is null) = (termination is null)),
  constraint games_revision_nonneg check (revision >= 0 and ply_count >= 0 and ply_count <= revision),
  constraint games_last_move_squares check (
    (last_move_from is null or last_move_from ~ '^[a-h][1-8]$')
    and (last_move_to is null or last_move_to ~ '^[a-h][1-8]$')
  ),
  constraint games_draw_offer_by_player check (
    draw_offered_by is null or draw_offered_by in (white_player_id, black_player_id)
  ),
  constraint games_rematch_by_player check (
    rematch_requested_by is null or rematch_requested_by in (white_player_id, black_player_id)
  ),
  constraint games_fen_length check (char_length(fen) between 20 and 100),
  constraint games_pgn_length check (char_length(pgn) <= 20000)
);
create index games_white_player_idx on public.games (white_player_id, updated_at desc);
create index games_black_player_idx on public.games (black_player_id, updated_at desc);
create index games_active_idx on public.games (status) where status = 'active';

-- ─── game_invitations ──────────────────────────────────────────────────────
create table public.game_invitations (
  id            uuid primary key default gen_random_uuid(),
  sender_id     uuid not null references public.profiles (id) on delete cascade,
  recipient_id  uuid not null references public.profiles (id) on delete cascade,
  status        text not null default 'pending',
  game_id       uuid references public.games (id) on delete set null,
  expires_at    timestamptz not null default (now() + interval '2 minutes'),
  responded_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint game_invitations_not_self check (sender_id <> recipient_id),
  constraint game_invitations_status_check check (
    status in ('pending', 'accepted', 'declined', 'expired', 'cancelled')
  ),
  constraint game_invitations_expiry_after_creation check (expires_at > created_at)
);
-- At most ONE pending invitation per (sender → recipient) pair.
create unique index game_invitations_one_pending_per_pair
  on public.game_invitations (sender_id, recipient_id) where status = 'pending';
create index game_invitations_recipient_idx on public.game_invitations (recipient_id, status, created_at desc);
create index game_invitations_sender_idx on public.game_invitations (sender_id, status, created_at desc);

alter table public.games
  add constraint games_invitation_id_fkey
  foreign key (invitation_id) references public.game_invitations (id) on delete set null;

-- ─── game_moves ────────────────────────────────────────────────────────────
create table public.game_moves (
  id           bigint generated always as identity primary key,
  game_id      uuid not null references public.games (id) on delete cascade,
  player_id    uuid not null references public.profiles (id) on delete cascade,
  -- Half-move (ply) number, starting at 1.
  move_number  integer not null,
  from_square  text not null,
  to_square    text not null,
  promotion    text,
  san          text not null,
  fen_after    text not null,
  created_at   timestamptz not null default now(),
  constraint game_moves_game_ply_key unique (game_id, move_number),
  constraint game_moves_move_number_positive check (move_number >= 1),
  constraint game_moves_squares check (from_square ~ '^[a-h][1-8]$' and to_square ~ '^[a-h][1-8]$'),
  constraint game_moves_promotion_check check (promotion in ('q', 'r', 'b', 'n')),
  constraint game_moves_san_length check (char_length(san) between 2 and 10)
);
create index game_moves_player_idx on public.game_moves (player_id);

-- ─── private.rate_limits (fixed-window counters, server-only) ──────────────
create table private.rate_limits (
  user_id        uuid not null references auth.users (id) on delete cascade,
  action         text not null,
  window_start   timestamptz not null,
  request_count  integer not null default 0,
  primary key (user_id, action, window_start)
);

-- ─── timestamp + immutability triggers ─────────────────────────────────────
create function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at before update on public.profiles
  for each row execute function private.touch_updated_at();
create trigger games_touch_updated_at before update on public.games
  for each row execute function private.touch_updated_at();
create trigger game_invitations_touch_updated_at before update on public.game_invitations
  for each row execute function private.touch_updated_at();

-- Chess IDs are permanent: no role (not even service_role) may change them.
create function private.protect_profile_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'profile_id_immutable' using errcode = '42501';
  end if;
  if new.chess_id is distinct from old.chess_id then
    raise exception 'chess_id_immutable' using errcode = '42501';
  end if;
  new.created_at := old.created_at;
  new.username := btrim(new.username);
  return new;
end;
$$;

create trigger profiles_protect_identity before update on public.profiles
  for each row execute function private.protect_profile_identity();

-- Moves are an append-only audit log (FK cascades run at trigger depth > 0 and are allowed).
create function private.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'append_only_table' using errcode = '42501';
end;
$$;

create trigger game_moves_append_only before update or delete on public.game_moves
  for each row when (pg_trigger_depth() = 0) execute function private.forbid_change();
