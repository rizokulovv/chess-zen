/** Minimal, well-tested parsers for the UCI text protocol. */

export interface UciOption {
  name: string;
  type: 'spin' | 'check' | 'combo' | 'button' | 'string';
  default?: string;
  min?: number;
  max?: number;
}

/** Parses `option name Skill Level type spin default 20 min 0 max 20`. */
export function parseOption(line: string): UciOption | null {
  const match = /^option name (.+?) type (spin|check|combo|button|string)(.*)$/.exec(line.trim());
  if (!match) return null;
  const [, name, type, rest] = match;
  const option: UciOption = { name, type: type as UciOption['type'] };
  const def = /\bdefault (\S*)/.exec(rest);
  const min = /\bmin (-?\d+)/.exec(rest);
  const max = /\bmax (-?\d+)/.exec(rest);
  if (def) option.default = def[1];
  if (min) option.min = Number(min[1]);
  if (max) option.max = Number(max[1]);
  return option;
}

export type BestMove = { move: string; ponder: string | null } | { move: null; ponder: null };

/** Parses `bestmove e2e4 ponder e7e5` / `bestmove (none)`. Returns undefined for other lines. */
export function parseBestMove(line: string): BestMove | undefined {
  const match = /^bestmove\s+(\S+)(?:\s+ponder\s+(\S+))?/.exec(line.trim());
  if (!match) return undefined;
  if (match[1] === '(none)' || match[1] === '0000') return { move: null, ponder: null };
  return { move: match[1], ponder: match[2] ?? null };
}

/** Splits a UCI long-algebraic move such as `e7e8q`. */
export function uciToMove(uci: string): { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null {
  const match = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/.exec(uci);
  if (!match) return null;
  return match[3]
    ? { from: match[1], to: match[2], promotion: match[3] as 'q' | 'r' | 'b' | 'n' }
    : { from: match[1], to: match[2] };
}
