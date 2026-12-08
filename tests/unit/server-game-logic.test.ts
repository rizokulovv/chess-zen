import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  buildPgn,
  computeMove,
  evaluateOutcome,
  type GameRuleError,
  replayMoves,
  START_FEN,
} from '../../supabase/functions/_shared/game-logic';
import {
  ERROR_STATUS,
  knownErrorCode,
  normalizeChessId,
  parseDrawBody,
  parseLookupBody,
  parseRespondInvitationBody,
  parseSubmitMoveBody,
  type ValidationError,
} from '../../supabase/functions/_shared/validation';

const headers = { white: 'Alice', black: 'Bob', date: '2026-12-08T10:00:00Z', gameId: 'g-1' };

function fenAfter(...moves: string[]): string {
  return replayMoves(moves).fen();
}

function codeOf(fn: () => unknown): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as GameRuleError | ValidationError).code;
  }
}

describe('server move validation (computeMove)', () => {
  it('accepts a legal move and computes SAN, FEN and PGN on the server', () => {
    const result = computeMove({
      history: [],
      storedFen: START_FEN,
      playerColor: 'w',
      move: { from: 'e2', to: 'e4', promotion: null },
      headers,
    });
    expect(result.san).toBe('e4');
    expect(result.fenAfter).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(result.outcome).toEqual({ status: 'active', result: null, termination: null });
    expect(result.pgn).toContain('[White "Alice"]');
    expect(result.pgn).toContain('[Date "2026.12.08"]');
    expect(result.pgn).toContain('1. e4 *');
  });

  it('rejects a move by the player whose turn it is not', () => {
    expect(
      codeOf(() =>
        computeMove({ history: [], storedFen: START_FEN, playerColor: 'b', move: { from: 'e7', to: 'e5', promotion: null }, headers }),
      ),
    ).toBe('not_your_turn');
  });

  it('rejects illegal moves (including moving the opponent’s pieces)', () => {
    const base = { history: [], storedFen: START_FEN, playerColor: 'w' as const, headers };
    expect(codeOf(() => computeMove({ ...base, move: { from: 'e2', to: 'e5', promotion: null } }))).toBe('illegal_move');
    expect(codeOf(() => computeMove({ ...base, move: { from: 'e7', to: 'e5', promotion: null } }))).toBe('illegal_move');
    expect(codeOf(() => computeMove({ ...base, move: { from: 'a3', to: 'a4', promotion: null } }))).toBe('illegal_move');
  });

  it('requires an explicit promotion piece and ignores it on normal moves', () => {
    const history = ['a4', 'h5', 'a5', 'h4', 'a6', 'h3', 'axb7', 'hxg2'];
    const storedFen = fenAfter(...history);
    expect(
      codeOf(() => computeMove({ history, storedFen, playerColor: 'w', move: { from: 'b7', to: 'a8', promotion: null }, headers })),
    ).toBe('promotion_required');
    const promoted = computeMove({ history, storedFen, playerColor: 'w', move: { from: 'b7', to: 'a8', promotion: 'q' }, headers });
    expect(promoted.san).toBe('bxa8=Q');
    expect(promoted.promotion).toBe('q');

    const normal = computeMove({ history: [], storedFen: START_FEN, playerColor: 'w', move: { from: 'g1', to: 'f3', promotion: 'q' }, headers });
    expect(normal.promotion).toBeNull();
  });

  it('detects checkmate and stamps the result into the PGN', () => {
    const history = ['f3', 'e5', 'g4'];
    const result = computeMove({
      history,
      storedFen: fenAfter(...history),
      playerColor: 'b',
      move: { from: 'd8', to: 'h4', promotion: null },
      headers,
    });
    expect(result.san).toBe('Qh4#');
    expect(result.outcome).toEqual({ status: 'finished', result: '0-1', termination: 'checkmate' });
    expect(result.pgn).toContain('[Result "0-1"]');
    expect(result.pgn.trimEnd().endsWith('0-1')).toBe(true);
  });

  it('detects a draw by threefold repetition', () => {
    const history = ['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1'];
    const result = computeMove({
      history,
      storedFen: fenAfter(...history),
      playerColor: 'b',
      move: { from: 'f6', to: 'g8', promotion: null },
      headers,
    });
    expect(result.outcome).toEqual({ status: 'finished', result: '1/2-1/2', termination: 'threefold_repetition' });
  });

  it('refuses to continue from a corrupted state (FEN does not match move log)', () => {
    expect(
      codeOf(() =>
        computeMove({ history: ['e4'], storedFen: START_FEN, playerColor: 'b', move: { from: 'e7', to: 'e5', promotion: null }, headers }),
      ),
    ).toBe('corrupt_state');
    expect(codeOf(() => replayMoves(['e4', 'e4']))).toBe('corrupt_state');
  });

  it('evaluates stalemate and insufficient material', () => {
    expect(evaluateOutcome(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toMatchObject({ termination: 'stalemate' });
    expect(evaluateOutcome(new Chess('8/8/8/4k3/8/8/8/4K3 w - - 0 1'))).toMatchObject({ termination: 'insufficient_material' });
  });

  it('buildPgn appends the result for non-mate endings', () => {
    const chess = replayMoves(['e4', 'e5']);
    const pgn = buildPgn(chess, headers, { status: 'finished', result: '1/2-1/2', termination: 'draw_agreement' });
    expect(pgn).toContain('[Termination "draw_agreement"]');
    expect(pgn.trimEnd().endsWith('1/2-1/2')).toBe(true);
  });
});

describe('request validation', () => {
  it('normalises Chess IDs', () => {
    expect(normalizeChessId('CH-739281')).toBe('CH-739281');
    expect(normalizeChessId(' ch 739281 ')).toBe('CH-739281');
    expect(normalizeChessId('739281')).toBe('CH-739281');
    expect(normalizeChessId('CH-12')).toBeNull();
    expect(normalizeChessId('CH-739281; drop table')).toBeNull();
    expect(normalizeChessId(42)).toBeNull();
  });

  it('validates lookup and invitation bodies', () => {
    expect(parseLookupBody({ chessId: 'ch-123456' })).toEqual({ chessId: 'CH-123456' });
    expect(codeOf(() => parseLookupBody({ chessId: 'nope' }))).toBe('invalid_chess_id');
    expect(codeOf(() => parseLookupBody(null))).toBe('invalid_body');
    expect(codeOf(() => parseRespondInvitationBody({ invitationId: 'x', action: 'accept' }))).toBe('invalid_input');
    expect(
      codeOf(() => parseRespondInvitationBody({ invitationId: '7d0f1a3e-2b4c-4d5e-8f60-718293a4b5c6', action: 'hack' })),
    ).toBe('invalid_action');
  });

  it('validates move submissions', () => {
    const gameId = '7d0f1a3e-2b4c-4d5e-8f60-718293a4b5c6';
    expect(parseSubmitMoveBody({ gameId, from: 'e2', to: 'e4', expectedPly: 0 })).toEqual({
      gameId,
      from: 'e2',
      to: 'e4',
      promotion: null,
      expectedPly: 0,
    });
    expect(codeOf(() => parseSubmitMoveBody({ gameId, from: 'e9', to: 'e4' }))).toBe('invalid_square');
    expect(codeOf(() => parseSubmitMoveBody({ gameId, from: 'e2', to: 'e2' }))).toBe('invalid_square');
    expect(codeOf(() => parseSubmitMoveBody({ gameId, from: 'e7', to: 'e8', promotion: 'k' }))).toBe('invalid_promotion');
    expect(codeOf(() => parseSubmitMoveBody({ gameId, from: 'e2', to: 'e4', expectedPly: -1 }))).toBe('invalid_input');
    expect(codeOf(() => parseDrawBody({ gameId, action: 'force' }))).toBe('invalid_action');
  });

  it('maps every SQL error code to an HTTP status', () => {
    expect(knownErrorCode('not_your_turn')).toBe('not_your_turn');
    expect(ERROR_STATUS.not_your_turn).toBe(409);
    expect(ERROR_STATUS.illegal_move).toBe(422);
    expect(ERROR_STATUS.rate_limited).toBe(429);
    expect(ERROR_STATUS.invitation_expired).toBe(410);
    expect(knownErrorCode('permission denied for table games')).toBeNull();
  });
});
