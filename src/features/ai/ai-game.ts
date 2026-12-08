import { Chess } from 'chess.js';
import { getOutcome, type Outcome } from '@/lib/chess/game-utils';
import { AI_LEVEL_IDS, type AiLevel, type Color, type GameResult } from '@/types/domain';

export type ColorChoice = Color | 'random';

/** Serializable state of a game against the computer (persisted in localStorage). */
export interface AiGameState {
  id: string;
  level: AiLevel;
  colorChoice: ColorChoice;
  playerColor: Color;
  /** Moves in SAN, from the standard starting position. */
  sans: string[];
  /** Set when the player resigned. */
  resigned: boolean;
  startedAt: string;
}

export function createAiGame(
  level: AiLevel,
  colorChoice: ColorChoice,
  deps: { id: string; now: Date; random: () => number },
): AiGameState {
  const playerColor: Color = colorChoice === 'random' ? (deps.random() < 0.5 ? 'w' : 'b') : colorChoice;
  return { id: deps.id, level, colorChoice, playerColor, sans: [], resigned: false, startedAt: deps.now.toISOString() };
}

/** Rebuilds the position (with full history for repetition detection). Throws on illegal SAN. */
export function replaySans(sans: readonly string[]): Chess {
  const chess = new Chess();
  for (const san of sans) chess.move(san);
  return chess;
}

/** Game result including resignation. */
export function aiOutcome(state: AiGameState, chess: Chess): Outcome {
  if (state.resigned) {
    const result: GameResult = state.playerColor === 'w' ? '0-1' : '1-0';
    return { over: true, result, termination: 'resignation' };
  }
  return getOutcome(chess);
}

/**
 * How many plies "Undo" removes so that it is the player's turn again:
 * two when the computer has already replied, one while it is still thinking.
 * Returns 0 when there is nothing of the player's to take back.
 */
export function undoCount(state: AiGameState): number {
  const n = state.sans.length;
  const turn: Color = n % 2 === 0 ? 'w' : 'b';
  const remove = turn === state.playerColor ? 2 : 1;
  const minPly = state.playerColor === 'w' ? 0 : 1;
  return n - remove >= minPly ? remove : 0;
}

export function undo(state: AiGameState): AiGameState {
  const count = undoCount(state);
  if (count === 0 || state.resigned) return state;
  return { ...state, sans: state.sans.slice(0, -count) };
}

/** Validates a stored game; returns null for corrupt or unknown data. */
export function parseStoredGame(value: unknown): AiGameState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Partial<AiGameState>;
  if (
    typeof v.id !== 'string' ||
    !AI_LEVEL_IDS.includes(v.level as AiLevel) ||
    (v.playerColor !== 'w' && v.playerColor !== 'b') ||
    !Array.isArray(v.sans) ||
    !v.sans.every((s) => typeof s === 'string')
  ) {
    return null;
  }
  try {
    replaySans(v.sans);
  } catch {
    return null;
  }
  const colorChoice: ColorChoice = v.colorChoice === 'w' || v.colorChoice === 'b' || v.colorChoice === 'random' ? v.colorChoice : v.playerColor;
  return {
    id: v.id,
    level: v.level as AiLevel,
    colorChoice,
    playerColor: v.playerColor,
    sans: [...v.sans],
    resigned: v.resigned === true,
    startedAt: typeof v.startedAt === 'string' ? v.startedAt : new Date(0).toISOString(),
  };
}
