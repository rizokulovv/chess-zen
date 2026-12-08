import { AI_LEVEL_IDS, type AiGameRecord, type AiLevel } from '@/types/domain';
import { readJson, removeKey, writeJson } from '@/utils/storage';
import { parseStoredGame, type AiGameState } from './ai-game';

/** Local-only persistence for games against the computer (never sent to a server). */
export const AI_CURRENT_KEY = 'chesszen:ai-current';
export const AI_HISTORY_KEY = 'chesszen:ai-history';
export const AI_HISTORY_LIMIT = 50;

export function loadCurrentAiGame(): AiGameState | null {
  return parseStoredGame(readJson<unknown>(AI_CURRENT_KEY, null));
}

export function saveCurrentAiGame(state: AiGameState): void {
  writeJson(AI_CURRENT_KEY, state);
}

export function clearCurrentAiGame(): void {
  removeKey(AI_CURRENT_KEY);
}

function isRecord(value: unknown): value is AiGameRecord {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<AiGameRecord>;
  return (
    typeof v.id === 'string' &&
    AI_LEVEL_IDS.includes(v.level as AiLevel) &&
    (v.playerColor === 'w' || v.playerColor === 'b') &&
    typeof v.result === 'string' &&
    typeof v.termination === 'string' &&
    typeof v.pgn === 'string' &&
    typeof v.moveCount === 'number' &&
    typeof v.finishedAt === 'string'
  );
}

export function loadAiHistory(): AiGameRecord[] {
  const list = readJson<unknown>(AI_HISTORY_KEY, []);
  return Array.isArray(list) ? list.filter(isRecord) : [];
}

/** Adds a finished game (newest first). Re-saving the same id replaces it. */
export function recordAiGame(record: AiGameRecord): void {
  const list = loadAiHistory().filter((item) => item.id !== record.id);
  writeJson(AI_HISTORY_KEY, [record, ...list].slice(0, AI_HISTORY_LIMIT));
}

export function findAiRecord(id: string): AiGameRecord | null {
  return loadAiHistory().find((item) => item.id === id) ?? null;
}
