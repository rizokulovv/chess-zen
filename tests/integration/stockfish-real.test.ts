/**
 * Runs the REAL vendored engine (public/engine/stockfish-19-lite-single.{js,wasm})
 * under Node through the same StockfishEngine wrapper the browser uses.
 */
import { Chess } from 'chess.js';
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StockfishEngine, type WorkerLike } from '@/lib/stockfish/engine';
import { AI_LEVELS, HINT_STRENGTH } from '@/lib/stockfish/levels';
import { uciToMove } from '@/lib/stockfish/uci';
import { AI_LEVEL_IDS } from '@/types/domain';

const engineDir = resolve(import.meta.dirname, '..', '..', 'public', 'engine');
let workDir: string;
let enginePath: string;

beforeAll(() => {
  // The project is ESM ("type": "module"); the engine is CommonJS, so run it from a temp dir.
  workDir = mkdtempSync(join(tmpdir(), 'chesszen-engine-test-'));
  writeFileSync(join(workDir, 'package.json'), '{"type":"commonjs"}');
  for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
    copyFileSync(join(engineDir, file), join(workDir, file));
  }
  enginePath = join(workDir, 'stockfish-19-lite-single.js');
});

afterAll(() => {
  rmSync(workDir, { recursive: true, force: true });
});

/** Adapts the Node build (processCommand/listener) to the Worker-like interface. */
function nodeWorker(): WorkerLike & { terminated: boolean } {
  const require = createRequire(import.meta.url);
  const factory = require(enginePath) as () => {
    processCommand(cmd: string): void;
    listener: (line: string) => void;
    terminate?: () => void;
  };
  const instance = factory();
  const worker: WorkerLike & { terminated: boolean } = {
    onmessage: null,
    onerror: null,
    terminated: false,
    postMessage(message: string) {
      instance.processCommand(message);
    },
    terminate() {
      worker.terminated = true;
      instance.terminate?.();
    },
  };
  instance.listener = (line: string) => worker.onmessage?.({ data: line });
  return worker;
}

describe('real Stockfish 19 (lite, single-threaded)', () => {
  let engine: StockfishEngine;
  let worker: ReturnType<typeof nodeWorker>;

  beforeAll(async () => {
    engine = new StockfishEngine(() => {
      worker = nodeWorker();
      return worker;
    });
    await engine.init();
  }, 60_000);

  afterAll(() => engine.terminate());

  it('advertises the options used for difficulty levels', () => {
    expect(engine.supports('Skill Level')).toBe(true);
    expect(engine.getOptions().get('Skill Level')).toMatchObject({ min: 0, max: 20 });
    expect(engine.supports('UCI_Elo')).toBe(true);
  });

  it.each(AI_LEVEL_IDS)('plays a legal reply at level "%s"', async (level) => {
    const chess = new Chess();
    chess.move('e4');
    const uci = await engine.bestMove(chess.fen(), AI_LEVELS[level]);
    expect(uci).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    const move = uciToMove(uci as string);
    expect(() => chess.move(move as { from: string; to: string })).not.toThrow();
  });

  it('finds the mate in one for a hint', async () => {
    // White to move: Qxf7# (scholar's mate pattern)
    const chess = new Chess('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4');
    const uci = await engine.bestMove(chess.fen(), HINT_STRENGTH);
    expect(uci).toBe('h5f7');
  });

  it('promotes correctly (c8=Q# / c8=R# is mate in one)', async () => {
    const chess = new Chess('k7/2P5/1K6/8/8/8/8/8 w - - 0 1');
    const uci = await engine.bestMove(chess.fen(), HINT_STRENGTH);
    expect(uci).toMatch(/^c7c8[qr]$/);
    const move = chess.move(uciToMove(uci as string) as { from: string; to: string; promotion: string });
    expect(move.san).toMatch(/^c8=[QR]#$/);
  });

  it('reports no move in a checkmated position', async () => {
    const mated = new Chess('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
    expect(await engine.bestMove(mated.fen(), AI_LEVELS.beginner)).toBeNull();
  });

  it('cleans up the worker on terminate', () => {
    engine.terminate();
    expect(worker.terminated).toBe(true);
    expect(engine.isTerminated).toBe(true);
  });
});
