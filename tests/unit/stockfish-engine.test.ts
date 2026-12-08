import { afterEach, describe, expect, it, vi } from 'vitest';
import { StockfishEngine, SearchAbortedError, type WorkerLike } from '@/lib/stockfish/engine';
import { AI_LEVELS, goCommand, HINT_STRENGTH, strengthCommands } from '@/lib/stockfish/levels';
import { parseBestMove, parseOption, uciToMove, type UciOption } from '@/lib/stockfish/uci';

const STOCKFISH_OPTIONS = [
  'id name Stockfish 19 Lite WASM',
  'option name Threads type spin default 1 min 1 max 1',
  'option name Hash type spin default 16 min 1 max 33554432',
  'option name Skill Level type spin default 20 min 0 max 20',
  'option name UCI_LimitStrength type check default false',
  'option name UCI_Elo type spin default 1320 min 1320 max 3190',
];

/** Scriptable fake that speaks enough UCI for the wrapper. */
class FakeWorker implements WorkerLike {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: string[] = [];
  terminated = false;
  autoBestMove: string | null = 'e7e5';

  constructor(private readonly optionLines = STOCKFISH_OPTIONS) {}

  emit(line: string) {
    queueMicrotask(() => this.onmessage?.({ data: line }));
  }

  postMessage(message: string) {
    this.sent.push(message);
    if (message === 'uci') {
      for (const line of this.optionLines) this.emit(line);
      this.emit('uciok');
    } else if (message === 'isready') {
      this.emit('readyok');
    } else if (message.startsWith('go') && this.autoBestMove !== null) {
      this.emit(`bestmove ${this.autoBestMove} ponder g1f3`);
    } else if (message === 'stop') {
      this.emit('bestmove a7a6');
    }
  }

  terminate() {
    this.terminated = true;
  }
}

let engine: StockfishEngine | null = null;
afterEach(() => engine?.terminate());

describe('UCI parsing', () => {
  it('parses option declarations', () => {
    expect(parseOption('option name Skill Level type spin default 20 min 0 max 20')).toEqual({
      name: 'Skill Level',
      type: 'spin',
      default: '20',
      min: 0,
      max: 20,
    });
    expect(parseOption('option name UCI_LimitStrength type check default false')).toMatchObject({ type: 'check' });
    expect(parseOption('info depth 1')).toBeNull();
  });

  it('parses bestmove lines', () => {
    expect(parseBestMove('bestmove e2e4 ponder e7e5')).toEqual({ move: 'e2e4', ponder: 'e7e5' });
    expect(parseBestMove('bestmove e7e8q')).toEqual({ move: 'e7e8q', ponder: null });
    expect(parseBestMove('bestmove (none)')).toEqual({ move: null, ponder: null });
    expect(parseBestMove('info depth 3')).toBeUndefined();
  });

  it('splits UCI moves including promotions', () => {
    expect(uciToMove('e2e4')).toEqual({ from: 'e2', to: 'e4' });
    expect(uciToMove('b7a8n')).toEqual({ from: 'b7', to: 'a8', promotion: 'n' });
    expect(uciToMove('zz')).toBeNull();
  });
});

describe('difficulty configuration', () => {
  const options = new Map<string, UciOption>(
    STOCKFISH_OPTIONS.map((l) => parseOption(l)).filter((o): o is UciOption => o !== null).map((o) => [o.name, o]),
  );

  it('maps the five levels to Skill Level 0 / 4 / 9 / 14 / 20', () => {
    const skills = Object.values(AI_LEVELS).map((s) => s.skillLevel);
    expect(skills).toEqual([0, 4, 9, 14, 20]);
    for (const strength of Object.values(AI_LEVELS)) {
      expect(strengthCommands(options, strength)).toEqual([
        'setoption name UCI_LimitStrength value false',
        `setoption name Skill Level value ${strength.skillLevel}`,
      ]);
    }
  });

  it('uses bounded searches that get stronger with each level', () => {
    const levels = Object.values(AI_LEVELS);
    for (let i = 1; i < levels.length; i += 1) {
      expect(levels[i].depth).toBeGreaterThan(levels[i - 1].depth);
      expect(levels[i].moveTimeMs).toBeGreaterThanOrEqual(levels[i - 1].moveTimeMs);
    }
    expect(Math.max(...levels.map((l) => l.moveTimeMs))).toBeLessThanOrEqual(2000);
    expect(goCommand(AI_LEVELS.medium)).toBe('go depth 7 movetime 500');
  });

  it('falls back to UCI_Elo when Skill Level is not supported', () => {
    const eloOnly = new Map([...options].filter(([name]) => name !== 'Skill Level'));
    expect(strengthCommands(eloOnly, AI_LEVELS.easy)).toEqual([
      'setoption name UCI_LimitStrength value true',
      'setoption name UCI_Elo value 1500',
    ]);
    // Clamped into the engine's advertised range.
    expect(strengthCommands(eloOnly, { ...AI_LEVELS.beginner, fallbackElo: 800 })[1]).toBe(
      'setoption name UCI_Elo value 1320',
    );
  });

  it('relies on search limits alone if no strength option exists', () => {
    expect(strengthCommands(new Map(), AI_LEVELS.hard)).toEqual([]);
  });
});

describe('StockfishEngine', () => {
  it('initialises with the UCI handshake and single-threaded settings', async () => {
    const worker = new FakeWorker();
    engine = new StockfishEngine(() => worker);
    await engine.init();
    expect(worker.sent.slice(0, 1)).toEqual(['uci']);
    expect(worker.sent).toContain('setoption name Threads value 1');
    expect(worker.sent).toContain('setoption name Hash value 16');
    expect(worker.sent.at(-1)).toBe('isready');
    expect(engine.supports('Skill Level')).toBe(true);
    // init is idempotent
    await engine.init();
    expect(worker.sent.filter((m) => m === 'uci')).toHaveLength(1);
  });

  it('sends position + go with the configured strength and returns the reply', async () => {
    const worker = new FakeWorker();
    engine = new StockfishEngine(() => worker);
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const move = await engine.bestMove(fen, AI_LEVELS.easy);
    expect(move).toBe('e7e5');
    expect(worker.sent).toContain('setoption name Skill Level value 4');
    expect(worker.sent).toContain(`position fen ${fen}`);
    expect(worker.sent).toContain('go depth 3 movetime 250');
  });

  it('returns null when there is no legal move', async () => {
    const worker = new FakeWorker();
    worker.autoBestMove = '(none)';
    engine = new StockfishEngine(() => worker);
    expect(await engine.bestMove('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', HINT_STRENGTH)).toBeNull();
  });

  it('serialises searches so replies never cross positions', async () => {
    const worker = new FakeWorker();
    engine = new StockfishEngine(() => worker);
    const [a, b] = await Promise.all([
      engine.bestMove('8/8/8/8/8/8/8/K6k w - - 0 1', AI_LEVELS.beginner),
      engine.bestMove('8/8/8/8/8/8/8/K6k b - - 0 1', AI_LEVELS.beginner),
    ]);
    expect([a, b]).toEqual(['e7e5', 'e7e5']);
    const order = worker.sent.filter((m) => m.startsWith('position') || m.startsWith('go'));
    expect(order.map((m) => m.split(' ')[0])).toEqual(['position', 'go', 'position', 'go']);
  });

  it('stops the search and rejects when aborted', async () => {
    const worker = new FakeWorker();
    worker.autoBestMove = null; // engine "thinks" until stopped
    engine = new StockfishEngine(() => worker);
    await engine.init();
    const controller = new AbortController();
    const pending = engine.bestMove('8/8/8/8/8/8/8/K6k w - - 0 1', AI_LEVELS.master, controller.signal);
    await vi.waitFor(() => expect(engine?.isSearching).toBe(true));
    controller.abort();
    await expect(pending).rejects.toBeInstanceOf(SearchAbortedError);
    expect(worker.sent).toContain('stop');
  });

  it('terminates the worker and rejects pending work on cleanup', async () => {
    const worker = new FakeWorker();
    worker.autoBestMove = null;
    engine = new StockfishEngine(() => worker);
    await engine.init();
    const pending = engine.bestMove('8/8/8/8/8/8/8/K6k w - - 0 1', AI_LEVELS.master);
    await vi.waitFor(() => expect(engine?.isSearching).toBe(true));
    engine.terminate();
    await expect(pending).rejects.toThrow('engine terminated');
    expect(worker.terminated).toBe(true);
    expect(worker.sent.slice(-2)).toEqual(['stop', 'quit']);
    await expect(engine.init()).rejects.toThrow('engine terminated');
  });

  it('fails initialisation cleanly when the engine never answers', async () => {
    const silent: WorkerLike = { postMessage() {}, terminate() {}, onmessage: null, onerror: null };
    engine = new StockfishEngine(() => silent, { initTimeoutMs: 30 });
    await expect(engine.init()).rejects.toThrow('did not respond');
  });
});
