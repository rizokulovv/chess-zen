// POST { gameId } → { game }
import { serve } from '../_shared/http.ts';
import { parseGameIdBody } from '../_shared/validation.ts';
import { loadGameForPlayer } from '../_shared/games.ts';

serve(
  { name: 'resign-game', rateLimit: { action: 'resign-game', max: 10, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { gameId } = parseGameIdBody(body);
    await loadGameForPlayer(admin, gameId, userId); // 404 for non-participants
    const { data, error } = await admin.rpc('resign_game', { p_game_id: gameId, p_player_id: userId });
    if (error) throw error;
    return { game: data };
  },
);
