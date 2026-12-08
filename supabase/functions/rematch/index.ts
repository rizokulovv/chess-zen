// POST { gameId, action: 'request' | 'accept' | 'decline' | 'cancel' } → { game, newGameId }
// When accepted, a new game is created with colours swapped; both players see
// rematch_game_id appear on the finished game via Realtime and are redirected.
import { serve } from '../_shared/http.ts';
import { parseRematchBody } from '../_shared/validation.ts';
import { loadGameForPlayer } from '../_shared/games.ts';

serve(
  { name: 'rematch', rateLimit: { action: 'rematch', max: 20, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { gameId, action } = parseRematchBody(body);
    await loadGameForPlayer(admin, gameId, userId); // 404 for non-participants
    const { data, error } = await admin.rpc('handle_rematch', {
      p_game_id: gameId,
      p_player_id: userId,
      p_action: action,
    });
    if (error) throw error;
    const game = data as { rematch_game_id: string | null };
    return { game, newGameId: game.rematch_game_id };
  },
);
