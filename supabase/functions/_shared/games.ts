/** Data access helpers used by the game-related Edge Functions (service role). */
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { HttpError } from './errors.ts';
import type { Color } from './game-logic.ts';

export interface GameRow {
  id: string;
  white_player_id: string;
  black_player_id: string;
  status: 'active' | 'finished' | 'aborted';
  fen: string;
  pgn: string;
  current_turn: Color;
  result: string | null;
  termination: string | null;
  revision: number;
  ply_count: number;
  created_at: string;
  rematch_game_id: string | null;
}

/**
 * Loads a game and checks the caller is a participant. Non-participants get the
 * same 404 as a missing game, so game ids cannot be probed.
 */
export async function loadGameForPlayer(
  admin: SupabaseClient,
  gameId: string,
  userId: string,
): Promise<{ game: GameRow; color: Color }> {
  const { data, error } = await admin.from('games').select('*').eq('id', gameId).maybeSingle();
  if (error) throw error;
  const game = data as GameRow | null;
  if (!game) throw new HttpError(404, 'game_not_found');
  if (userId === game.white_player_id) return { game, color: 'w' };
  if (userId === game.black_player_id) return { game, color: 'b' };
  throw new HttpError(404, 'game_not_found');
}

export async function loadSanHistory(admin: SupabaseClient, gameId: string): Promise<string[]> {
  const { data, error } = await admin
    .from('game_moves')
    .select('move_number, san')
    .eq('game_id', gameId)
    .order('move_number', { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as { move_number: number; san: string }[];
  rows.forEach((row, index) => {
    if (row.move_number !== index + 1) throw new Error(`gap in move log of game ${gameId}`);
  });
  return rows.map((r) => r.san);
}

export async function loadUsernames(
  admin: SupabaseClient,
  ids: string[],
): Promise<Record<string, string>> {
  const { data, error } = await admin.from('profiles').select('id, username').in('id', ids);
  if (error) throw error;
  return Object.fromEntries(((data ?? []) as { id: string; username: string }[]).map((p) => [p.id, p.username]));
}
