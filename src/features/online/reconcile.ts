import { Chess, type Move } from 'chess.js';
import { chessFromPgn } from '@/lib/chess/game-utils';
import type { OnlineGame, PromotionPiece } from '@/types/domain';

/**
 * Server state always wins, and only newer states are applied: `revision`
 * increases on every change (move, draw offer, resignation…), so late or
 * duplicated Realtime events and HTTP responses can never roll the board back.
 */
export function shouldApplyIncoming(
  current: Pick<OnlineGame, 'id' | 'revision'> | null,
  incoming: Pick<OnlineGame, 'id' | 'revision'>,
): boolean {
  if (!current) return true;
  if (current.id !== incoming.id) return false;
  return incoming.revision > current.revision;
}

export interface DerivedPosition {
  chess: Chess;
  sans: string[];
  history: Move[];
  /** False if the PGN could not be replayed to the stored FEN (history then hidden). */
  consistent: boolean;
}

/** Rebuilds the move history from the server PGN, cross-checked against the FEN. */
export function derivePosition(game: Pick<OnlineGame, 'pgn' | 'fen'>): DerivedPosition {
  try {
    const chess = chessFromPgn(game.pgn);
    if (chess.fen() === game.fen) {
      return { chess, sans: chess.history(), history: chess.history({ verbose: true }), consistent: true };
    }
  } catch {
    /* fall through to FEN-only */
  }
  return { chess: new Chess(game.fen), sans: [], history: [], consistent: false };
}

export interface PendingMove {
  from: string;
  to: string;
  promotion?: PromotionPiece;
  san: string;
  fenAfter: string;
  captured: boolean;
  /** Ply count the move was made against (sent to the server as expectedPly). */
  basePly: number;
}

/** Validates a local move for optimistic display. Returns null if illegal. */
export function optimisticMove(
  fen: string,
  basePly: number,
  move: { from: string; to: string; promotion?: PromotionPiece },
): PendingMove | null {
  try {
    const chess = new Chess(fen);
    const played = chess.move({ from: move.from, to: move.to, promotion: move.promotion });
    return {
      from: played.from,
      to: played.to,
      promotion: played.promotion as PromotionPiece | undefined,
      san: played.san,
      fenAfter: chess.fen(),
      captured: Boolean(played.captured),
      basePly,
    };
  } catch {
    return null;
  }
}

/** Error codes after which the client must re-read the authoritative state. */
export const RESYNC_CODES: ReadonlySet<string> = new Set([
  'stale_state',
  'revision_conflict',
  'not_your_turn',
  'game_not_active',
  'illegal_move',
]);
