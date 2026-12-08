// POST { gameId, action: 'offer' | 'accept' | 'decline' | 'cancel' } → { game }
import { serve } from '../_shared/http.ts';
import { parseDrawBody } from '../_shared/validation.ts';
import { loadGameForPlayer } from '../_shared/games.ts';

serve(
  { name: 'draw-offer', rateLimit: { action: 'draw-offer', max: 20, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const { gameId, action } = parseDrawBody(body);
    await loadGameForPlayer(admin, gameId, userId); // 404 for non-participants
    const { data, error } = await admin.rpc('handle_draw', {
      p_game_id: gameId,
      p_player_id: userId,
      p_action: action,
    });
    if (error) throw error;
    return { game: data };
  },
);
