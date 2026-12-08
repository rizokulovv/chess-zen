import { requireSupabase } from '@/lib/supabase/client';
import type { OnlineGame, PlayerStats } from '@/types/domain';
import { GAME_SELECT, mapGame, type GameRow } from './mappers';

/** Fetches one game with both players. RLS returns nothing for non-participants. */
export async function fetchGame(gameId: string): Promise<OnlineGame | null> {
  const client = requireSupabase();
  const { data, error } = await client.from('games').select(GAME_SELECT).eq('id', gameId).maybeSingle<GameRow>();
  if (error) throw error;
  return data ? mapGame(data) : null;
}

/** The user's games, newest first. RLS limits the result to games they play in. */
export async function fetchMyGames(options: { status?: 'active' | 'finished'; limit?: number } = {}): Promise<OnlineGame[]> {
  const client = requireSupabase();
  let query = client.from('games').select(GAME_SELECT).order('updated_at', { ascending: false }).limit(options.limit ?? 20);
  if (options.status) query = query.eq('status', options.status);
  const { data, error } = await query.returns<GameRow[]>();
  if (error) throw error;
  return (data ?? []).map((row) => mapGame(row));
}

export async function fetchMyStats(): Promise<PlayerStats> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('get_my_stats').single<PlayerStats>();
  if (error) throw error;
  return {
    total: Number(data?.total ?? 0),
    wins: Number(data?.wins ?? 0),
    losses: Number(data?.losses ?? 0),
    draws: Number(data?.draws ?? 0),
  };
}
