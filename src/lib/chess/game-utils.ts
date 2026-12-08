import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';
import type { Color, GameResult, PromotionPiece, Termination } from '@/types/domain';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export const PIECE_VALUES: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

export type Outcome =
  | { over: false }
  | { over: true; result: GameResult; termination: Termination };

/** Detects checkmate, stalemate and every automatic draw rule. */
export function getOutcome(chess: Chess): Outcome {
  if (chess.isCheckmate()) {
    return { over: true, result: chess.turn() === 'w' ? '0-1' : '1-0', termination: 'checkmate' };
  }
  if (chess.isStalemate()) return { over: true, result: '1/2-1/2', termination: 'stalemate' };
  if (chess.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', termination: 'insufficient_material' };
  if (chess.isThreefoldRepetition()) return { over: true, result: '1/2-1/2', termination: 'threefold_repetition' };
  if (chess.isDrawByFiftyMoves()) return { over: true, result: '1/2-1/2', termination: 'fifty_move_rule' };
  return { over: false };
}

/** Result from one player's perspective. */
export function resultFor(result: GameResult, color: Color): 'win' | 'loss' | 'draw' {
  if (result === '1/2-1/2') return 'draw';
  return (result === '1-0') === (color === 'w') ? 'win' : 'loss';
}

export function opposite(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export interface CapturedSummary {
  /** Pieces captured BY white (i.e. black pieces), sorted by value. */
  byWhite: PieceSymbol[];
  byBlack: PieceSymbol[];
  /** Material balance from white's perspective (positive = white ahead). */
  balance: number;
}

const ORDER: PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];
const sortByValue = (pieces: PieceSymbol[]) => pieces.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));

/** Captured pieces and material balance from a verbose move history. */
export function capturedPieces(history: readonly Move[]): CapturedSummary {
  const byWhite: PieceSymbol[] = [];
  const byBlack: PieceSymbol[] = [];
  let balance = 0;
  for (const move of history) {
    if (move.captured) {
      (move.color === 'w' ? byWhite : byBlack).push(move.captured);
      balance += (move.color === 'w' ? 1 : -1) * PIECE_VALUES[move.captured];
    }
    if (move.promotion) {
      balance += (move.color === 'w' ? 1 : -1) * (PIECE_VALUES[move.promotion] - 1);
    }
  }
  return { byWhite: sortByValue(byWhite), byBlack: sortByValue(byBlack), balance };
}

/** The square of `color`'s king, if present. */
export function kingSquare(chess: Chess, color: Color): Square | null {
  return chess.findPiece({ type: 'k', color })[0] ?? null;
}

/** Legal destination squares for the piece on `from`. */
export function legalTargets(chess: Chess, from: string): { to: Square; capture: boolean }[] {
  try {
    return chess
      .moves({ square: from as Square, verbose: true })
      .map((m) => ({ to: m.to, capture: m.isCapture() || m.isEnPassant() }));
  } catch {
    return [];
  }
}

export function isPromotionMove(chess: Chess, from: string, to: string): boolean {
  try {
    return chess.moves({ square: from as Square, verbose: true }).some((m) => m.to === to && Boolean(m.promotion));
  } catch {
    return false;
  }
}

export function isLegalMove(chess: Chess, from: string, to: string): boolean {
  return legalTargets(chess, from).some((t) => t.to === to);
}

/**
 * Parses keyboard input (SAN like "Nf3", "exd5", "O-O", or coordinates like
 * "e7e8q" / "e2-e4") into a legal move for the current position, or null.
 */
export function parseUserMove(
  chess: Chess,
  text: string,
): { from: string; to: string; promotion?: PromotionPiece } | null {
  const input = text.trim().replace(/0/g, 'O');
  if (!input) return null;
  const legal = chess.moves({ verbose: true });

  const coords = /^([a-h][1-8])-?([a-h][1-8])=?([qrbnQRBN])?$/.exec(input);
  if (coords) {
    const [, from, to, promo] = coords;
    const wanted = promo?.toLowerCase() ?? 'q';
    const match = legal.find((m) => m.from === from && m.to === to && (!m.promotion || m.promotion === wanted));
    return match ? { from: match.from, to: match.to, promotion: match.promotion as PromotionPiece | undefined } : null;
  }

  const clean = (san: string) => san.replace(/[+#!?]/g, '');
  const wanted = clean(input);
  const match = legal.find((m) => clean(m.san) === wanted);
  return match ? { from: match.from, to: match.to, promotion: match.promotion as PromotionPiece | undefined } : null;
}

export interface MoveRow {
  number: number;
  white?: string;
  black?: string;
  whitePly: number;
  blackPly: number;
}

/** Groups SAN moves into numbered rows (1. e4 e5 …). */
export function toMoveRows(sans: readonly string[]): MoveRow[] {
  const rows: MoveRow[] = [];
  for (let i = 0; i < sans.length; i += 2) {
    rows.push({ number: i / 2 + 1, white: sans[i], black: sans[i + 1], whitePly: i + 1, blackPly: i + 2 });
  }
  return rows;
}

/** Rebuilds a Chess instance from a PGN (or an empty string). */
export function chessFromPgn(pgn: string): Chess {
  const chess = new Chess();
  if (pgn.trim()) chess.loadPgn(pgn);
  return chess;
}

export function pgnDate(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`;
}

/** PGN for a local game with standard headers. */
export function buildLocalPgn(
  history: readonly string[],
  meta: { white: string; black: string; event: string; result: GameResult | '*'; date?: Date },
): string {
  const chess = new Chess();
  for (const san of history) chess.move(san);
  chess.setHeader('Event', meta.event);
  chess.setHeader('Site', 'Chess Zen');
  chess.setHeader('Date', pgnDate(meta.date));
  chess.setHeader('White', meta.white);
  chess.setHeader('Black', meta.black);
  chess.setHeader('Result', meta.result);
  let pgn = chess.pgn();
  if (meta.result !== '*' && !pgn.trimEnd().endsWith(meta.result)) {
    pgn = pgn.replace(/\s*\*?\s*$/, ` ${meta.result}`);
  }
  return pgn;
}
