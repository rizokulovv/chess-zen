import { goCommand, strengthCommands, type EngineStrength } from './levels';
import { parseBestMove, parseOption, type UciOption } from './uci';

/** The subset of the Worker API the engine wrapper needs (mockable in tests). */
export interface WorkerLike {
  postMessage(message: string): void;
  terminate(): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export type WorkerFactory = () => WorkerLike;

/** Single-threaded "lite" build: runs without cross-origin isolation headers. */
export const ENGINE_URL = '/engine/stockfish-19-lite-single.js';

const defaultFactory: WorkerFactory = () => new Worker(ENGINE_URL) as unknown as WorkerLike;

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

export class SearchAbortedError extends Error {
  constructor() {
    super('search aborted');
    this.name = 'SearchAbortedError';
  }
}

interface Waiter {
  match: (line: string) => boolean;
  resolve: (line: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface EngineOptions {
  initTimeoutMs?: number;
  /** Extra time allowed beyond movetime before a search is force-stopped. */
  searchGraceMs?: number;
  hashMb?: number;
}

/**
 * Promise-based wrapper around a UCI engine running in a Web Worker.
 * Searches are serialised: a new search always waits for the previous
 * `bestmove`, so replies can never be attributed to the wrong position.
 */
export class StockfishEngine {
  private worker: WorkerLike | null = null;
  private readonly options = new Map<string, UciOption>();
  private readonly waiters = new Set<Waiter>();
  private initPromise: Promise<void> | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private searching = false;
  private disposed = false;
  private readonly cfg: Required<EngineOptions>;
  private readonly factory: WorkerFactory;

  constructor(factory: WorkerFactory = defaultFactory, options: EngineOptions = {}) {
    this.factory = factory;
    this.cfg = { initTimeoutMs: 20_000, searchGraceMs: 8_000, hashMb: 16, ...options };
  }

  /** Starts the worker and performs the UCI handshake. Safe to call repeatedly. */
  init(): Promise<void> {
    if (this.disposed) return Promise.reject(new EngineError('engine terminated'));
    this.initPromise ??= this.handshake().catch((error: unknown) => {
      this.initPromise = null;
      throw error;
    });
    return this.initPromise;
  }

  get isSearching(): boolean {
    return this.searching;
  }

  supports(optionName: string): boolean {
    return this.options.has(optionName);
  }

  getOptions(): ReadonlyMap<string, UciOption> {
    return this.options;
  }

  private async handshake(): Promise<void> {
    const worker = this.factory();
    this.worker = worker;
    worker.onmessage = (event) => this.handleMessage(event.data);
    worker.onerror = () => this.failAll(new EngineError('engine worker crashed'));

    const uciok = this.waitFor((line) => line === 'uciok', this.cfg.initTimeoutMs);
    this.send('uci');
    await uciok;

    if (this.options.has('Threads')) this.send('setoption name Threads value 1');
    if (this.options.has('Hash')) this.send(`setoption name Hash value ${this.cfg.hashMb}`);
    await this.isReady();
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== 'string') return; // download-progress objects etc.
    for (const raw of data.split('\n')) {
      const line = raw.trim();
      if (!line) continue;
      if (line.startsWith('option name ')) {
        const option = parseOption(line);
        if (option) this.options.set(option.name, option);
      }
      for (const waiter of [...this.waiters]) {
        if (waiter.match(line)) {
          clearTimeout(waiter.timer);
          this.waiters.delete(waiter);
          waiter.resolve(line);
        }
      }
    }
  }

  private waitFor(match: (line: string) => boolean, timeoutMs: number): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const waiter: Waiter = {
        match,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters.delete(waiter);
          reject(new EngineError('engine did not respond in time'));
        }, timeoutMs),
      };
      this.waiters.add(waiter);
    });
  }

  private failAll(error: Error): void {
    for (const waiter of this.waiters) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
    this.waiters.clear();
  }

  private send(command: string): void {
    if (!this.worker) throw new EngineError('engine not started');
    this.worker.postMessage(command);
  }

  private async isReady(): Promise<void> {
    const ready = this.waitFor((line) => line === 'readyok', this.cfg.initTimeoutMs);
    this.send('isready');
    await ready;
  }

  /** Clears engine state between games. */
  newGame(): Promise<void> {
    return this.enqueue(async () => {
      await this.init();
      this.send('ucinewgame');
      await this.isReady();
    });
  }

  /**
   * Returns the engine's move for `fen` in UCI notation (e.g. "e7e8q"),
   * or null when the side to move has no legal moves.
   */
  bestMove(fen: string, strength: EngineStrength, signal?: AbortSignal): Promise<string | null> {
    return this.enqueue(async () => {
      if (signal?.aborted) throw new SearchAbortedError();
      await this.init();
      for (const command of strengthCommands(this.options, strength)) this.send(command);
      await this.isReady();
      if (signal?.aborted) throw new SearchAbortedError();

      const done = this.waitFor((line) => line.startsWith('bestmove'), strength.moveTimeMs + this.cfg.searchGraceMs);
      const onAbort = () => this.stop();
      signal?.addEventListener('abort', onAbort, { once: true });
      this.searching = true;
      this.send(`position fen ${fen}`);
      this.send(goCommand(strength));
      try {
        const line = await done;
        if (signal?.aborted) throw new SearchAbortedError();
        return parseBestMove(line)?.move ?? null;
      } finally {
        this.searching = false;
        signal?.removeEventListener('abort', onAbort);
      }
    });
  }

  /** Interrupts the current search; its promise then settles with the engine's answer. */
  stop(): void {
    if (this.searching && this.worker) this.worker.postMessage('stop');
  }

  /** Stops searching and frees the worker (and its WASM memory). */
  terminate(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.worker?.postMessage('stop');
      this.worker?.postMessage('quit');
    } catch {
      /* worker already gone */
    }
    this.worker?.terminate();
    this.worker = null;
    this.failAll(new EngineError('engine terminated'));
  }

  get isTerminated(): boolean {
    return this.disposed;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
