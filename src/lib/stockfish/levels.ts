import type { AiLevel } from '@/types/domain';
import type { UciOption } from './uci';

/**
 * Engine strength for one difficulty level.
 *
 * `skillLevel` is Stockfish's own "Skill Level" UCI option (0–20). `depth` and
 * `moveTimeMs` cap every search (the engine stops at whichever comes first), which
 * keeps CPU use modest on phones. `fallbackElo` is used ONLY if an engine build
 * lacks "Skill Level" but supports UCI_LimitStrength/UCI_Elo. These settings do
 * not correspond to an exact rating.
 */
export interface EngineStrength {
  skillLevel: number;
  depth: number;
  moveTimeMs: number;
  /** Minimum time before the reply appears, so fast levels don't feel abrupt. */
  minReplyDelayMs: number;
  fallbackElo: number;
}

export const AI_LEVELS: Record<AiLevel, EngineStrength> = {
  beginner: { skillLevel: 0, depth: 1, moveTimeMs: 120, minReplyDelayMs: 650, fallbackElo: 1320 },
  easy: { skillLevel: 4, depth: 3, moveTimeMs: 250, minReplyDelayMs: 600, fallbackElo: 1500 },
  medium: { skillLevel: 9, depth: 7, moveTimeMs: 500, minReplyDelayMs: 500, fallbackElo: 1800 },
  hard: { skillLevel: 14, depth: 12, moveTimeMs: 900, minReplyDelayMs: 400, fallbackElo: 2200 },
  master: { skillLevel: 20, depth: 20, moveTimeMs: 1500, minReplyDelayMs: 300, fallbackElo: 3190 },
};

/** Strength used for the "Hint" button — always full strength, short search. */
export const HINT_STRENGTH: EngineStrength = {
  skillLevel: 20,
  depth: 16,
  moveTimeMs: 900,
  minReplyDelayMs: 0,
  fallbackElo: 3190,
};

function clamp(value: number, min = -Infinity, max = Infinity): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * UCI commands that apply `strength` to an engine advertising `options`.
 * Prefers "Skill Level"; falls back to UCI_LimitStrength + UCI_Elo; otherwise
 * relies on the depth/time limits alone.
 */
export function strengthCommands(options: ReadonlyMap<string, UciOption>, strength: EngineStrength): string[] {
  const skill = options.get('Skill Level');
  const limit = options.get('UCI_LimitStrength');
  const elo = options.get('UCI_Elo');

  if (skill) {
    const commands: string[] = [];
    if (limit) commands.push('setoption name UCI_LimitStrength value false');
    commands.push(`setoption name Skill Level value ${clamp(strength.skillLevel, skill.min, skill.max)}`);
    return commands;
  }
  if (limit && elo) {
    return [
      'setoption name UCI_LimitStrength value true',
      `setoption name UCI_Elo value ${clamp(strength.fallbackElo, elo.min, elo.max)}`,
    ];
  }
  return [];
}

export function goCommand(strength: EngineStrength): string {
  return `go depth ${strength.depth} movetime ${strength.moveTimeMs}`;
}
