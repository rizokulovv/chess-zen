/**
 * Server-authoritative chess logic for online games.
 *
 * The client is never trusted: the position is rebuilt from the persisted move
 * log, the submitted move is validated by chess.js, and FEN/PGN/outcome are
 * computed here. Pure module (no Deno APIs) so it is unit-tested under Node.
 */
import { Chess, type Move } from 'npm:chess.js@1.4.0';
import type { PromotionPiece } from './validation.ts';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export type Color = 'w' | 'b';
export type GameResult = '1-0' | '0-1' | '1/2-1/2';
export type Termination =
  | 'checkmate'
  | 'stalemate'
  | 'threefold_repetition'
  | 'insufficient_material'
  | 'fifty_move_rule'
  | 'resignation'
  | 'draw_agreement';

export type Outcome =
  | { status: 'active'; result: null; termination: null }
  | { status: 'finished'; result: GameResult; termination: Termination };

export class GameRuleError extends Error {
  readonly code: 'illegal_move' | 'promotion_required' | 'not_your_turn' | 'corrupt_state';
  constructor(code: GameRuleError['code'], message: string = code) {
    super(message);
    this.name = 'GameRuleError';
    this.code = code;
  }
}

/** Determines whether the position is over, and how. */
export function evaluateOutcome(chess: Chess): Outcome {
  if (chess.isCheckmate()) {
    // The side to move has been mated.
    return { status: 'finished', result: chess.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  }
  if (chess.isStalemate()) return { status: 'finished', result: '1/2-1/2', termination: 'stalemate' };
  if (chess.isInsufficientMaterial()) {
    return { status: 'finished', result: '1/2-1/2', termination: 'insufficient_material' };
  }
  if (chess.isThreefoldRepetition()) {
    return { status: 'finished', result: '1/2-1/2', termination: 'threefold_repetition' };
  }
  if (chess.isDrawByFiftyMoves()) return { status: 'finished', result: '1/2-1/2', termination: 'fifty_move_rule' };
  return { status: 'active', result: null, termination: null };
}

/** Replays SAN moves from the initial position. Throws `corrupt_state` on any inconsistency. */
export function replayMoves(sanMoves: readonly string[]): Chess {
  const chess = new Chess();
  for (const san of sanMoves) {
    try {
      chess.move(san);
    } catch {
      throw new GameRuleError('corrupt_state', `stored move "${san}" is not legal`);
    }
  }
  return chess;
}

export interface MoveRequest {
  from: string;
  to: string;
  promotion: PromotionPiece | null;
}

/** Validates and plays a move on `chess` (mutates it). */
export function playValidatedMove(chess: Chess, req: MoveRequest): Move {
  const candidates = chess.moves({ square: req.from as never, verbose: true }).filter((m) => m.to === req.to);
  if (candidates.length === 0) {
    throw new GameRuleError('illegal_move', `${req.from}-${req.to} is not legal`);
  }
  const isPromotion = candidates.some((m) => m.promotion);
  if (isPromotion && !req.promotion) {
    throw new GameRuleError('promotion_required');
  }
  try {
    return chess.move({ from: req.from, to: req.to, promotion: isPromotion ? (req.promotion ?? undefined) : undefined });
  } catch {
    throw new GameRuleError('illegal_move', `${req.from}-${req.to} is not legal`);
  }
}

export interface PgnHeaders {
  white: string;
  black: string;
  /** ISO date or Date of the game start. */
  date: string | Date;
  gameId?: string;
}

function pgnDate(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return '????.??.??';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
}

/** Produces a PGN with Seven-Tag-Roster headers. */
export function buildPgn(chess: Chess, headers: PgnHeaders, outcome: Outcome): string {
  const copy = new Chess();
  for (const move of chess.history()) copy.move(move);
  copy.setHeader('Event', 'Chess Zen online game');
  copy.setHeader('Site', 'Chess Zen');
  copy.setHeader('Date', pgnDate(headers.date));
  copy.setHeader('Round', '-');
  copy.setHeader('White', headers.white);
  copy.setHeader('Black', headers.black);
  copy.setHeader('Result', outcome.result ?? '*');
  if (headers.gameId) copy.setHeader('GameId', headers.gameId);
  if (outcome.termination) copy.setHeader('Termination', outcome.termination);
  let pgn = copy.pgn();
  // chess.js only appends the result token for checkmates it detects itself.
  if (outcome.result && !pgn.trimEnd().endsWith(outcome.result)) {
    pgn = pgn.replace(/\s*\*?\s*$/, ` ${outcome.result}`);
  }
  return pgn;
}

export interface ComputeMoveInput {
  /** SAN history as persisted in game_moves, in order. */
  history: readonly string[];
  /** FEN currently stored on the game row (consistency check). */
  storedFen: string;
  playerColor: Color;
  move: MoveRequest;
  headers: PgnHeaders;
}

export interface ComputedMove {
  from: string;
  to: string;
  promotion: PromotionPiece | null;
  san: string;
  fenAfter: string;
  pgn: string;
  outcome: Outcome;
}

/** The whole authoritative move pipeline used by the submit-move Edge Function. */
export function computeMove(input: ComputeMoveInput): ComputedMove {
  const chess = replayMoves(input.history);
  if (chess.fen() !== input.storedFen) {
    throw new GameRuleError('corrupt_state', 'stored FEN does not match the move log');
  }
  if (chess.turn() !== input.playerColor) {
    throw new GameRuleError('not_your_turn');
  }
  const played = playValidatedMove(chess, input.move);
  const outcome = evaluateOutcome(chess);
  return {
    from: played.from,
    to: played.to,
    promotion: (played.promotion as PromotionPiece | undefined) ?? null,
    san: played.san,
    fenAfter: chess.fen(),
    pgn: buildPgn(chess, input.headers, outcome),
    outcome,
  };
}
