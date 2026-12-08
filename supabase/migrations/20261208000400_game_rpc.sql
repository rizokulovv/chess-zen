-- ════════════════════════════════════════════════════════════════════════════
-- Chess Zen — trusted, server-only game operations
--
-- Every function below:
--   * runs as a single transaction and locks the affected row (SELECT … FOR UPDATE);
--   * re-checks participation / turn / status, even though the Edge Function
--     already did (defence in depth);
--   * is executable ONLY by service_role (Edge Functions). anon/authenticated
--     clients get "permission denied" if they call /rest/v1/rpc/<name>.
--
-- Errors are raised as short machine codes (e.g. 'not_your_turn') that the
-- Edge Functions translate into HTTP status codes.
-- ════════════════════════════════════════════════════════════════════════════

create function private.player_color(p_game public.games, p_user_id uuid)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_user_id = p_game.white_player_id then 'w'
    when p_user_id = p_game.black_player_id then 'b'
    else null
  end;
$$;

-- Rewrites the PGN result marker when a game ends without a move (resign / draw).
create function private.pgn_with_result(p_pgn text, p_result text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(p_pgn, '') = '' then ''
    else regexp_replace(
      replace(p_pgn, '[Result "*"]', '[Result "' || p_result || '"]'),
      '\s\*\s*$',
      ' ' || p_result
    )
  end;
$$;

-- ─── Invitations ───────────────────────────────────────────────────────────
create function public.expire_stale_invitations()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  with expired as (
    update public.game_invitations
       set status = 'expired'
     where status = 'pending' and expires_at <= now()
    returning 1
  )
  select count(*) into v_count from expired;
  return v_count;
end;
$$;

create function public.create_invitation(p_sender_id uuid, p_recipient_id uuid)
returns public.game_invitations
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inv public.game_invitations;
  v_pending integer;
begin
  if p_sender_id is null or p_recipient_id is null then
    raise exception 'invalid_input';
  end if;
  if p_sender_id = p_recipient_id then
    raise exception 'cannot_invite_self';
  end if;
  if not exists (select 1 from public.profiles where id = p_sender_id) then
    raise exception 'sender_profile_missing';
  end if;
  if not exists (select 1 from public.profiles where id = p_recipient_id) then
    raise exception 'recipient_not_found';
  end if;

  -- Lazily expire stale invitations so they no longer block the unique index.
  update public.game_invitations
     set status = 'expired'
   where status = 'pending'
     and expires_at <= now()
     and (sender_id in (p_sender_id, p_recipient_id) or recipient_id in (p_sender_id, p_recipient_id));

  select count(*) into v_pending
    from public.game_invitations
   where sender_id = p_sender_id and status = 'pending';
  if v_pending >= 5 then
    raise exception 'too_many_pending_invitations';
  end if;

  begin
    insert into public.game_invitations (sender_id, recipient_id)
    values (p_sender_id, p_recipient_id)
    returning * into v_inv;
  exception
    when unique_violation then
      raise exception 'duplicate_invitation';
  end;

  return v_inv;
end;
$$;

-- p_action: 'accept' | 'decline' (recipient only) or 'cancel' (sender only).
create function public.respond_to_invitation(p_invitation_id uuid, p_user_id uuid, p_action text)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_inv public.game_invitations;
  v_game public.games;
  v_white uuid;
  v_black uuid;
begin
  if p_action is null or p_action not in ('accept', 'decline', 'cancel') then
    raise exception 'invalid_action';
  end if;

  select * into v_inv from public.game_invitations where id = p_invitation_id for update;
  if not found then
    raise exception 'invitation_not_found';
  end if;

  if p_action in ('accept', 'decline') and v_inv.recipient_id <> p_user_id then
    raise exception 'not_invitation_recipient';
  end if;
  if p_action = 'cancel' and v_inv.sender_id <> p_user_id then
    raise exception 'not_invitation_sender';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'invitation_not_pending';
  end if;

  if v_inv.expires_at <= now() then
    update public.game_invitations set status = 'expired'
     where id = v_inv.id
    returning * into v_inv;
    return jsonb_build_object('outcome', 'expired', 'invitation', to_jsonb(v_inv));
  end if;

  if p_action = 'decline' then
    update public.game_invitations set status = 'declined', responded_at = now()
     where id = v_inv.id
    returning * into v_inv;
    return jsonb_build_object('outcome', 'declined', 'invitation', to_jsonb(v_inv));
  elsif p_action = 'cancel' then
    update public.game_invitations set status = 'cancelled', responded_at = now()
     where id = v_inv.id
    returning * into v_inv;
    return jsonb_build_object('outcome', 'cancelled', 'invitation', to_jsonb(v_inv));
  end if;

  -- accept: random colours, brand-new game room
  if random() < 0.5 then
    v_white := v_inv.sender_id;
    v_black := v_inv.recipient_id;
  else
    v_white := v_inv.recipient_id;
    v_black := v_inv.sender_id;
  end if;

  insert into public.games (white_player_id, black_player_id, invitation_id)
  values (v_white, v_black, v_inv.id)
  returning * into v_game;

  update public.game_invitations
     set status = 'accepted', game_id = v_game.id, responded_at = now()
   where id = v_inv.id
  returning * into v_inv;

  return jsonb_build_object('outcome', 'accepted', 'invitation', to_jsonb(v_inv), 'game', to_jsonb(v_game));
end;
$$;

-- ─── Moves ─────────────────────────────────────────────────────────────────
-- The Edge Function validates the move with chess.js and computes SAN/FEN/PGN.
-- This function persists it atomically, guarded by the revision number.
create function public.apply_move(
  p_game_id           uuid,
  p_player_id         uuid,
  p_expected_revision integer,
  p_from              text,
  p_to                text,
  p_promotion         text,
  p_san               text,
  p_fen_after         text,
  p_pgn               text,
  p_status            text default 'active',
  p_result            text default null,
  p_termination       text default null
)
returns public.games
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game public.games;
  v_color text;
  v_next text;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if not found then
    raise exception 'game_not_found';
  end if;
  if v_game.status <> 'active' then
    raise exception 'game_not_active';
  end if;

  v_color := private.player_color(v_game, p_player_id);
  if v_color is null then
    raise exception 'not_participant';
  end if;
  if v_game.current_turn <> v_color then
    raise exception 'not_your_turn';
  end if;
  if v_game.revision <> p_expected_revision then
    raise exception 'revision_conflict';
  end if;

  v_next := case v_color when 'w' then 'b' else 'w' end;
  if p_status not in ('active', 'finished') or ((p_status = 'finished') <> (p_result is not null)) then
    raise exception 'invalid_outcome';
  end if;
  if split_part(p_fen_after, ' ', 2) <> v_next then
    raise exception 'invalid_fen';
  end if;

  insert into public.game_moves (game_id, player_id, move_number, from_square, to_square, promotion, san, fen_after)
  values (p_game_id, p_player_id, v_game.ply_count + 1, p_from, p_to, p_promotion, p_san, p_fen_after);

  update public.games
     set fen = p_fen_after,
         pgn = p_pgn,
         current_turn = v_next,
         revision = v_game.revision + 1,
         ply_count = v_game.ply_count + 1,
         last_move_from = p_from,
         last_move_to = p_to,
         last_move_san = p_san,
         draw_offered_by = null,
         status = p_status,
         result = p_result,
         termination = p_termination,
         ended_at = case when p_status = 'finished' then now() else null end
   where id = p_game_id
  returning * into v_game;

  return v_game;
end;
$$;

-- ─── Resignation ───────────────────────────────────────────────────────────
create function public.resign_game(p_game_id uuid, p_player_id uuid)
returns public.games
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game public.games;
  v_color text;
  v_result text;
begin
  select * into v_game from public.games where id = p_game_id for update;
  if not found then
    raise exception 'game_not_found';
  end if;
  v_color := private.player_color(v_game, p_player_id);
  if v_color is null then
    raise exception 'not_participant';
  end if;
  if v_game.status <> 'active' then
    raise exception 'game_not_active';
  end if;

  v_result := case v_color when 'w' then '0-1' else '1-0' end;
  update public.games
     set status = 'finished',
         result = v_result,
         termination = 'resignation',
         draw_offered_by = null,
         pgn = private.pgn_with_result(pgn, v_result),
         revision = revision + 1,
         ended_at = now()
   where id = p_game_id
  returning * into v_game;
  return v_game;
end;
$$;

-- ─── Draw offers ───────────────────────────────────────────────────────────
-- p_action: 'offer' | 'accept' | 'decline' | 'cancel'
create function public.handle_draw(p_game_id uuid, p_player_id uuid, p_action text)
returns public.games
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game public.games;
  v_color text;
  v_opponent uuid;
  v_agree boolean := false;
begin
  if p_action is null or p_action not in ('offer', 'accept', 'decline', 'cancel') then
    raise exception 'invalid_action';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if not found then
    raise exception 'game_not_found';
  end if;
  v_color := private.player_color(v_game, p_player_id);
  if v_color is null then
    raise exception 'not_participant';
  end if;
  if v_game.status <> 'active' then
    raise exception 'game_not_active';
  end if;
  v_opponent := case v_color when 'w' then v_game.black_player_id else v_game.white_player_id end;

  if p_action = 'offer' then
    if v_game.draw_offered_by = p_player_id then
      raise exception 'draw_already_offered';
    elsif v_game.draw_offered_by = v_opponent then
      v_agree := true; -- both sides offered → agreed draw
    else
      update public.games set draw_offered_by = p_player_id, revision = revision + 1
       where id = p_game_id returning * into v_game;
      return v_game;
    end if;
  elsif p_action in ('accept', 'decline') then
    if v_game.draw_offered_by is distinct from v_opponent then
      raise exception 'no_draw_offer';
    end if;
    v_agree := (p_action = 'accept');
  else -- cancel
    if v_game.draw_offered_by is distinct from p_player_id then
      raise exception 'no_draw_offer';
    end if;
  end if;

  if v_agree then
    update public.games
       set status = 'finished',
           result = '1/2-1/2',
           termination = 'draw_agreement',
           draw_offered_by = null,
           pgn = private.pgn_with_result(pgn, '1/2-1/2'),
           revision = revision + 1,
           ended_at = now()
     where id = p_game_id
    returning * into v_game;
  else
    update public.games set draw_offered_by = null, revision = revision + 1
     where id = p_game_id returning * into v_game;
  end if;
  return v_game;
end;
$$;

-- ─── Rematch ───────────────────────────────────────────────────────────────
-- p_action: 'request' | 'accept' | 'decline' | 'cancel'. Returns the ORIGINAL game;
-- when a rematch is created its id is in rematch_game_id (colours swapped).
create function public.handle_rematch(p_game_id uuid, p_player_id uuid, p_action text)
returns public.games
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_game public.games;
  v_new public.games;
  v_color text;
  v_opponent uuid;
  v_create boolean := false;
begin
  if p_action is null or p_action not in ('request', 'accept', 'decline', 'cancel') then
    raise exception 'invalid_action';
  end if;

  select * into v_game from public.games where id = p_game_id for update;
  if not found then
    raise exception 'game_not_found';
  end if;
  v_color := private.player_color(v_game, p_player_id);
  if v_color is null then
    raise exception 'not_participant';
  end if;
  if v_game.status = 'active' then
    raise exception 'game_still_active';
  end if;
  if v_game.rematch_game_id is not null then
    raise exception 'rematch_already_created';
  end if;
  v_opponent := case v_color when 'w' then v_game.black_player_id else v_game.white_player_id end;

  if p_action = 'request' then
    if v_game.rematch_requested_by = p_player_id then
      raise exception 'rematch_already_requested';
    elsif v_game.rematch_requested_by = v_opponent then
      v_create := true;
    else
      update public.games set rematch_requested_by = p_player_id, revision = revision + 1
       where id = p_game_id returning * into v_game;
      return v_game;
    end if;
  elsif p_action in ('accept', 'decline') then
    if v_game.rematch_requested_by is distinct from v_opponent then
      raise exception 'no_rematch_request';
    end if;
    v_create := (p_action = 'accept');
  else -- cancel
    if v_game.rematch_requested_by is distinct from p_player_id then
      raise exception 'no_rematch_request';
    end if;
  end if;

  if v_create then
    insert into public.games (white_player_id, black_player_id, previous_game_id)
    values (v_game.black_player_id, v_game.white_player_id, v_game.id)
    returning * into v_new;

    update public.games
       set rematch_game_id = v_new.id, rematch_requested_by = null, revision = revision + 1
     where id = p_game_id
    returning * into v_game;
  else
    update public.games set rematch_requested_by = null, revision = revision + 1
     where id = p_game_id returning * into v_game;
  end if;
  return v_game;
end;
$$;

-- ─── Rate limiting (fixed window) ──────────────────────────────────────────
create function public.check_rate_limit(p_user_id uuid, p_action text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_count integer;
begin
  if p_window_seconds <= 0 or p_max <= 0 then
    raise exception 'invalid_rate_limit';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into private.rate_limits as rl (user_id, action, window_start, request_count)
  values (p_user_id, p_action, v_window, 1)
  on conflict (user_id, action, window_start)
  do update set request_count = rl.request_count + 1
  returning rl.request_count into v_count;

  -- Opportunistic cleanup of old windows.
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;

  return v_count <= p_max;
end;
$$;

-- ─── Lock everything down to service_role ──────────────────────────────────
revoke all on function private.player_color(public.games, uuid) from public;
revoke all on function private.pgn_with_result(text, text) from public;

revoke all on function public.expire_stale_invitations() from public, anon, authenticated;
revoke all on function public.create_invitation(uuid, uuid) from public, anon, authenticated;
revoke all on function public.respond_to_invitation(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.apply_move(uuid, uuid, integer, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.resign_game(uuid, uuid) from public, anon, authenticated;
revoke all on function public.handle_draw(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.handle_rematch(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.check_rate_limit(uuid, text, integer, integer) from public, anon, authenticated;

grant execute on function private.player_color(public.games, uuid) to service_role;
grant execute on function private.pgn_with_result(text, text) to service_role;
grant execute on function public.expire_stale_invitations() to service_role;
grant execute on function public.create_invitation(uuid, uuid) to service_role;
grant execute on function public.respond_to_invitation(uuid, uuid, text) to service_role;
grant execute on function public.apply_move(uuid, uuid, integer, text, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.resign_game(uuid, uuid) to service_role;
grant execute on function public.handle_draw(uuid, uuid, text) to service_role;
grant execute on function public.handle_rematch(uuid, uuid, text) to service_role;
grant execute on function public.check_rate_limit(uuid, text, integer, integer) to service_role;
