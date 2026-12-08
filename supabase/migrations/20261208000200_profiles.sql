-- ════════════════════════════════════════════════════════════════════════════
-- Chess Zen — profile bootstrap and Chess ID generation
-- ════════════════════════════════════════════════════════════════════════════

-- Random candidate ID. Not a secret, so random() is sufficient; uniqueness is
-- guaranteed by the UNIQUE constraint + retry loop in create_profile_for_user.
create function private.random_chess_id(p_digits integer default 6)
returns text
language sql
volatile
set search_path = ''
as $$
  select 'CH-' || (
    floor(power(10, p_digits - 1) + random() * 9 * power(10, p_digits - 1))::bigint
  )::text;
$$;

-- Derive a display name from Google metadata. E-mail addresses are never used.
create function private.display_name_from_meta(p_meta jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := btrim(coalesce(
    nullif(btrim(p_meta ->> 'full_name'), ''),
    nullif(btrim(p_meta ->> 'name'), ''),
    nullif(btrim(p_meta ->> 'user_name'), ''),
    ''
  ));
  v_name := left(regexp_replace(v_name, '\s+', ' ', 'g'), 32);
  if char_length(btrim(v_name)) < 2 then
    return 'O‘yinchi';
  end if;
  return btrim(v_name);
end;
$$;

create function private.avatar_from_meta(p_meta jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_url text := coalesce(p_meta ->> 'avatar_url', p_meta ->> 'picture');
begin
  if v_url is null or v_url !~ '^https://' or char_length(v_url) > 1024 then
    return null;
  end if;
  return v_url;
end;
$$;

-- Creates the profile for a user if missing. Idempotent and race-safe:
--   * ON CONFLICT (id) handles two concurrent bootstraps for the same user;
--   * a unique_violation on chess_id triggers a retry with a fresh candidate.
create function private.create_profile_for_user(p_user_id uuid, p_meta jsonb)
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles;
  v_attempt integer := 0;
  v_digits integer := 6;
begin
  loop
    v_attempt := v_attempt + 1;
    -- After many collisions in the 6-digit space, widen the ID.
    if v_attempt > 12 then
      v_digits := 8;
    end if;
    if v_attempt > 40 then
      raise exception 'chess_id_generation_failed';
    end if;

    begin
      insert into public.profiles (id, chess_id, username, avatar_url)
      values (
        p_user_id,
        private.random_chess_id(v_digits),
        private.display_name_from_meta(coalesce(p_meta, '{}'::jsonb)),
        private.avatar_from_meta(coalesce(p_meta, '{}'::jsonb))
      )
      on conflict (id) do nothing
      returning * into v_profile;

      if v_profile.id is null then
        select * into v_profile from public.profiles where id = p_user_id;
      end if;
      return v_profile;
    exception
      when unique_violation then
        -- chess_id collision → retry with another candidate
        null;
    end;
  end loop;
end;
$$;

-- Fired by Supabase Auth when a user signs up (e.g. first Google sign-in).
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.create_profile_for_user(new.id, new.raw_user_meta_data);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Client-callable safety net: makes sure the signed-in user has a profile
-- (covers accounts created before this migration was applied).
create function public.ensure_profile()
returns public.profiles
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.profiles;
  v_meta jsonb;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = v_uid;
  if found then
    return v_profile;
  end if;

  select raw_user_meta_data into v_meta from auth.users where id = v_uid;
  if not found then
    raise exception 'user_not_found' using errcode = '42501';
  end if;

  return private.create_profile_for_user(v_uid, v_meta);
end;
$$;

revoke all on function private.random_chess_id(integer) from public;
revoke all on function private.display_name_from_meta(jsonb) from public;
revoke all on function private.avatar_from_meta(jsonb) from public;
revoke all on function private.create_profile_for_user(uuid, jsonb) from public;
revoke all on function private.handle_new_user() from public;
revoke all on function public.ensure_profile() from public, anon;
grant execute on function public.ensure_profile() to authenticated;
