// POST { gameId, from, to, promotion?, expectedPly? } → { game }
//
// Authoritative move pipeline:
//  1. verify the Supabase JWT                        (http.ts → authenticate)
//  2. load the current game state                    (service role)
//  3. verify the caller is a participant             (404 otherwise)
//  4. verify it is their turn and the game is active
//  5. rebuild the position from the move log         (chess.js)
//  6. validate the submitted move                    (chess.js)
//  7. compute FEN + PGN on the server
//  8. determine whether the game has ended
//  9. persist atomically via apply_move (row lock + revision check)
// 10. return the confirmed state
import { serve } from '../_shared/http.ts';
import { HttpError } from '../_shared/errors.ts';
import { parseSubmitMoveBody } from '../_shared/validation.ts';
import { computeMove } from '../_shared/game-logic.ts';
import { loadGameForPlayer, loadSanHistory, loadUsernames } from '../_shared/games.ts';

const MAX_ATTEMPTS = 3;

serve(
  { name: 'submit-move', rateLimit: { action: 'submit-move', max: 120, windowSeconds: 60 } },
  async ({ userId, admin, body }) => {
    const input = parseSubmitMoveBody(body);

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      const { game, color } = await loadGameForPlayer(admin, input.gameId, userId);
      if (game.status !== 'active') throw new HttpError(409, 'game_not_active');
      if (game.current_turn !== color) throw new HttpError(409, 'not_your_turn');
      // The client tells us which position it moved from; a mismatch means it is
      // behind (e.g. a duplicate submission after a reconnect).
      if (input.expectedPly !== null && input.expectedPly !== game.ply_count) {
        throw new HttpError(409, 'stale_state');
      }

      const [history, names] = await Promise.all([
        loadSanHistory(admin, game.id),
        loadUsernames(admin, [game.white_player_id, game.black_player_id]),
      ]);

      const computed = computeMove({
        history,
        storedFen: game.fen,
        playerColor: color,
        move: { from: input.from, to: input.to, promotion: input.promotion },
        headers: {
          white: names[game.white_player_id] ?? 'White',
          black: names[game.black_player_id] ?? 'Black',
          date: game.created_at,
          gameId: game.id,
        },
      });

      const { data, error } = await admin.rpc('apply_move', {
        p_game_id: game.id,
        p_player_id: userId,
        p_expected_revision: game.revision,
        p_from: computed.from,
        p_to: computed.to,
        p_promotion: computed.promotion,
        p_san: computed.san,
        p_fen_after: computed.fenAfter,
        p_pgn: computed.pgn,
        p_status: computed.outcome.status,
        p_result: computed.outcome.result,
        p_termination: computed.outcome.termination,
      });

      if (!error) return { game: data };
      // Another state change (e.g. a draw offer) landed between read and write:
      // re-read and re-validate from the fresh state.
      if (error.message === 'revision_conflict' && attempt < MAX_ATTEMPTS) continue;
      throw error;
    }
    throw new HttpError(409, 'revision_conflict');
  },
);
