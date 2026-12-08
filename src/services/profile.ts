import { requireSupabase } from '@/lib/supabase/client';
import type { Profile } from '@/types/domain';
import { mapProfile, type ProfileRow } from './mappers';

const PROFILE_COLUMNS = 'id, chess_id, username, avatar_url, created_at';

/**
 * Loads the signed-in user's profile. The profile is normally created by the
 * `on_auth_user_created` trigger; `ensure_profile()` covers users who existed
 * before the trigger was installed.
 */
export async function loadOwnProfile(userId: string): Promise<Profile> {
  const client = requireSupabase();
  const { data, error } = await client.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle<ProfileRow>();
  if (error) throw error;
  if (data) return mapProfile(data);

  const created = await client.rpc('ensure_profile').single<ProfileRow>();
  if (created.error) throw created.error;
  return mapProfile(created.data);
}

export const USERNAME_MIN = 2;
export const USERNAME_MAX = 32;

export function isValidUsername(name: string): boolean {
  const trimmed = name.trim();
  return trimmed.length >= USERNAME_MIN && trimmed.length <= USERNAME_MAX;
}

/** Only `username` is updatable (column-level grant + RLS); chess_id is immutable. */
export async function updateUsername(userId: string, username: string): Promise<Profile> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .update({ username: username.trim() })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single<ProfileRow>();
  if (error) throw error;
  return mapProfile(data);
}
