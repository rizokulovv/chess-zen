// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { aiOutcome, createAiGame, parseStoredGame, replaySans, undo, undoCount, type AiGameState } from '@/features/ai/ai-game';
import {
  AI_HISTORY_KEY,
  AI_HISTORY_LIMIT,
  clearCurrentAiGame,
  findAiRecord,
  loadAiHistory,
  loadCurrentAiGame,
  recordAiGame,
  saveCurrentAiGame,
} from '@/features/ai/ai-storage';
import type { AiGameRecord } from '@/types/domain';

const deps = (random = 0.1) => ({ id: 'g1', now: new Date('2026-12-08T10:00:00Z'), random: () => random });
const game = (sans: string[], playerColor: 'w' | 'b' = 'w'): AiGameState => ({
  ...createAiGame('medium', playerColor, deps()),
  sans,
});

describe('createAiGame', () => {
  it('uses the chosen colour or a random one', () => {
    expect(createAiGame('easy', 'w', deps()).playerColor).toBe('w');
    expect(createAiGame('easy', 'b', deps()).playerColor).toBe('b');
    expect(createAiGame('easy', 'random', deps(0.2)).playerColor).toBe('w');
    expect(createAiGame('easy', 'random', deps(0.8)).playerColor).toBe('b');
    expect(createAiGame('easy', 'random', deps()).colorChoice).toBe('random');
  });
});

describe('undo', () => {
  it('takes back the player move and the computer reply', () => {
    const state = game(['e4', 'e5', 'Nf3', 'Nc6']);
    expect(undoCount(state)).toBe(2);
    expect(undo(state).sans).toEqual(['e4', 'e5']);
  });

  it('takes back only the player move while the computer is thinking', () => {
    const state = game(['e4', 'e5', 'Nf3']);
    expect(undoCount(state)).toBe(1);
    expect(undo(state).sans).toEqual(['e4', 'e5']);
  });

  it('has nothing to undo at the start', () => {
    expect(undoCount(game([]))).toBe(0);
    // Playing black: the computer's first move alone cannot be taken back.
    expect(undoCount(game(['e4'], 'b'))).toBe(0);
    expect(undo(game(['e4'], 'b')).sans).toEqual(['e4']);
  });

  it('works when playing black', () => {
    expect(undo(game(['e4', 'e5', 'Nf3'], 'b')).sans).toEqual(['e4']);
    expect(undo(game(['e4', 'e5'], 'b')).sans).toEqual(['e4']);
  });

  it('never undoes after resignation', () => {
    const state = { ...game(['e4', 'e5']), resigned: true };
    expect(undo(state)).toBe(state);
  });
});

describe('aiOutcome', () => {
  it('reports resignation as a loss for the player', () => {
    const white = { ...game(['e4']), resigned: true };
    expect(aiOutcome(white, replaySans(white.sans))).toEqual({ over: true, result: '0-1', termination: 'resignation' });
    const black = { ...game(['e4'], 'b'), resigned: true };
    expect(aiOutcome(black, replaySans(black.sans))).toMatchObject({ result: '1-0' });
  });

  it('detects checkmate from the move list', () => {
    const mate = game(['f3', 'e5', 'g4', 'Qh4#']);
    expect(aiOutcome(mate, replaySans(mate.sans))).toEqual({ over: true, result: '0-1', termination: 'checkmate' });
  });
});

describe('parseStoredGame', () => {
  it('accepts a valid saved game', () => {
    const state = game(['e4', 'c5']);
    expect(parseStoredGame(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('rejects corrupt or tampered data', () => {
    expect(parseStoredGame(null)).toBeNull();
    expect(parseStoredGame('x')).toBeNull();
    expect(parseStoredGame({ ...game([]), level: 'grandmaster' })).toBeNull();
    expect(parseStoredGame({ ...game([]), playerColor: 'x' })).toBeNull();
    expect(parseStoredGame({ ...game([]), sans: ['e4', 'e4'] })).toBeNull(); // illegal
    expect(parseStoredGame({ ...game([]), sans: [1, 2] })).toBeNull();
  });
});

describe('ai-storage', () => {
  beforeEach(() => localStorage.clear());

  const record = (id: string): AiGameRecord => ({
    id,
    level: 'easy',
    playerColor: 'w',
    result: '1-0',
    termination: 'checkmate',
    pgn: '1. e4 *',
    moveCount: 1,
    finishedAt: '2026-12-08T10:00:00Z',
  });

  it('persists and clears the current game', () => {
    const state = game(['d4']);
    saveCurrentAiGame(state);
    expect(loadCurrentAiGame()).toEqual(state);
    clearCurrentAiGame();
    expect(loadCurrentAiGame()).toBeNull();
  });

  it('keeps history newest-first, de-duplicated and bounded', () => {
    for (let i = 0; i < AI_HISTORY_LIMIT + 5; i += 1) recordAiGame(record(`g${i}`));
    recordAiGame(record('g10'));
    const history = loadAiHistory();
    expect(history).toHaveLength(AI_HISTORY_LIMIT);
    expect(history[0]!.id).toBe('g10');
    expect(history.filter((r) => r.id === 'g10')).toHaveLength(1);
    expect(findAiRecord('g10')?.id).toBe('g10');
  });

  it('ignores malformed history entries', () => {
    localStorage.setItem(AI_HISTORY_KEY, JSON.stringify([record('ok'), { id: 'bad' }, 42]));
    expect(loadAiHistory().map((r) => r.id)).toEqual(['ok']);
    localStorage.setItem(AI_HISTORY_KEY, '{not json');
    expect(loadAiHistory()).toEqual([]);
  });
});
