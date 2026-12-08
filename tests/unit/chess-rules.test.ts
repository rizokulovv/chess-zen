import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import {
  buildLocalPgn,
  capturedPieces,
  chessFromPgn,
  getOutcome,
  isLegalMove,
  isPromotionMove,
  kingSquare,
  legalTargets,
  parseUserMove,
  resultFor,
  toMoveRows,
} from '@/lib/chess/game-utils';

function play(...moves: string[]): Chess {
  const chess = new Chess();
  for (const m of moves) chess.move(m);
  return chess;
}

describe('legal and illegal moves', () => {
  it('lists legal targets for a piece and rejects illegal ones', () => {
    const chess = new Chess();
    expect(legalTargets(chess, 'e2').map((t) => t.to).sort()).toEqual(['e3', 'e4']);
    expect(legalTargets(chess, 'g1').map((t) => t.to).sort()).toEqual(['f3', 'h3']);
    expect(isLegalMove(chess, 'e2', 'e5')).toBe(false);
    expect(isLegalMove(chess, 'e7', 'e5')).toBe(false); // not black's turn
    expect(() => chess.move({ from: 'e2', to: 'e5' })).toThrow();
  });

  it('does not allow moving into check or leaving the king in check', () => {
    const chess = new Chess('4k3/8/8/8/8/8/4r3/4K3 w - - 0 1');
    expect(isLegalMove(chess, 'e1', 'd2')).toBe(false); // d2 is attacked by the rook on e2? no — rook covers rank 2
    expect(isLegalMove(chess, 'e1', 'e2')).toBe(true); // capture the checking rook
    const pinned = new Chess('4k3/4r3/8/8/8/8/4B3/4K3 w - - 0 1');
    expect(isLegalMove(pinned, 'e2', 'd3')).toBe(false); // bishop is pinned to the king
  });
});

describe('special moves', () => {
  it('castles king-side and queen-side', () => {
    const chess = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(isLegalMove(chess, 'e1', 'g1')).toBe(true);
    expect(isLegalMove(chess, 'e1', 'c1')).toBe(true);
    const move = chess.move({ from: 'e1', to: 'g1' });
    expect(move.san).toBe('O-O');
    expect(chess.get('f1')).toEqual({ type: 'r', color: 'w' });
    chess.move({ from: 'e8', to: 'c8' });
    expect(chess.history()).toEqual(['O-O', 'O-O-O']);
  });

  it('forbids castling through check', () => {
    const chess = new Chess('4k3/8/8/8/8/8/5r2/R3K2R w KQ - 0 1');
    expect(isLegalMove(chess, 'e1', 'g1')).toBe(false);
  });

  it('supports en passant captures', () => {
    const chess = play('e4', 'a6', 'e5', 'd5');
    expect(isLegalMove(chess, 'e5', 'd6')).toBe(true);
    const move = chess.move({ from: 'e5', to: 'd6' });
    expect(move.isEnPassant()).toBe(true);
    expect(chess.get('d5')).toBeUndefined();
    expect(capturedPieces(chess.history({ verbose: true })).byWhite).toEqual(['p']);
  });

  it('detects and performs pawn promotion', () => {
    const chess = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
    expect(isPromotionMove(chess, 'a7', 'a8')).toBe(true);
    expect(isPromotionMove(chess, 'h1', 'h2')).toBe(false);
    const move = chess.move({ from: 'a7', to: 'a8', promotion: 'n' });
    expect(move.san).toBe('a8=N');
    expect(chess.get('a8')).toEqual({ type: 'n', color: 'w' });
    expect(capturedPieces(chess.history({ verbose: true })).balance).toBe(2);
  });
});

describe('game end detection', () => {
  it('detects check', () => {
    const chess = play('e4', 'f5', 'Qh5+');
    expect(chess.inCheck()).toBe(true);
    expect(kingSquare(chess, 'b')).toBe('e8');
    expect(getOutcome(chess)).toEqual({ over: false });
  });

  it("detects checkmate (fool's mate) with the right winner", () => {
    const chess = play('f3', 'e5', 'g4', 'Qh4#');
    expect(getOutcome(chess)).toEqual({ over: true, result: '0-1', termination: 'checkmate' });
    expect(resultFor('0-1', 'b')).toBe('win');
    expect(resultFor('0-1', 'w')).toBe('loss');
  });

  it('detects stalemate', () => {
    const chess = new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
    expect(getOutcome(chess)).toEqual({ over: true, result: '1/2-1/2', termination: 'stalemate' });
    expect(resultFor('1/2-1/2', 'w')).toBe('draw');
  });

  it('detects insufficient material', () => {
    expect(getOutcome(new Chess('8/8/8/4k3/8/8/2B5/4K3 b - - 0 1'))).toMatchObject({ termination: 'insufficient_material' });
  });

  it('detects threefold repetition', () => {
    const chess = play('Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8');
    expect(getOutcome(chess)).toMatchObject({ over: true, result: '1/2-1/2', termination: 'threefold_repetition' });
  });

  it('detects the fifty-move rule', () => {
    const chess = new Chess('8/8/4k3/8/8/4K3/4R3/8 w - - 99 80');
    chess.move('Ra2');
    expect(getOutcome(chess)).toMatchObject({ over: true, termination: 'fifty_move_rule' });
  });
});

describe('keyboard move input', () => {
  const chess = new Chess();
  it.each([
    ['e4', { from: 'e2', to: 'e4' }],
    ['Nf3', { from: 'g1', to: 'f3' }],
    ['e2e4', { from: 'e2', to: 'e4' }],
    ['g1-f3', { from: 'g1', to: 'f3' }],
  ])('parses %s', (text, expected) => {
    expect(parseUserMove(chess, text)).toMatchObject(expected);
  });

  it('rejects illegal or garbage input', () => {
    expect(parseUserMove(chess, 'e5')).toBeNull();
    expect(parseUserMove(chess, 'Ke2')).toBeNull();
    expect(parseUserMove(chess, 'hello')).toBeNull();
    expect(parseUserMove(chess, '')).toBeNull();
  });

  it('handles castling written with zeros and promotion suffixes', () => {
    const castle = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
    expect(parseUserMove(castle, '0-0')).toMatchObject({ from: 'e1', to: 'g1' });
    const promo = new Chess('8/P7/8/8/8/8/8/k6K w - - 0 1');
    expect(parseUserMove(promo, 'a7a8r')).toEqual({ from: 'a7', to: 'a8', promotion: 'r' });
    expect(parseUserMove(promo, 'a8=Q')).toEqual({ from: 'a7', to: 'a8', promotion: 'q' });
  });
});

describe('history helpers', () => {
  it('groups moves into numbered rows', () => {
    expect(toMoveRows(['e4', 'e5', 'Nf3'])).toEqual([
      { number: 1, white: 'e4', black: 'e5', whitePly: 1, blackPly: 2 },
      { number: 2, white: 'Nf3', black: undefined, whitePly: 3, blackPly: 4 },
    ]);
  });

  it('builds a PGN with headers and result that round-trips', () => {
    const pgn = buildLocalPgn(['f3', 'e5', 'g4', 'Qh4#'], {
      white: 'Siz',
      black: 'Stockfish',
      event: 'Chess Zen vs Computer',
      result: '0-1',
      date: new Date(2026, 11, 8),
    });
    expect(pgn).toContain('[White "Siz"]');
    expect(pgn).toContain('[Date "2026.12.08"]');
    expect(pgn.trimEnd().endsWith('0-1')).toBe(true);
    expect(chessFromPgn(pgn).history()).toEqual(['f3', 'e5', 'g4', 'Qh4#']);
  });

  it('summarises captured material', () => {
    const chess = play('e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qxa2', 'Rxa2');
    const summary = capturedPieces(chess.history({ verbose: true }));
    expect(summary.byWhite).toEqual(['q', 'p']);
    expect(summary.byBlack).toEqual(['p', 'p']);
    expect(summary.balance).toBe(8);
  });
});
