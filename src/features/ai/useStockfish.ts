import { useEffect, useRef, useState, type RefObject } from 'react';
import { StockfishEngine } from '@/lib/stockfish/engine';

export type EngineStatus = 'loading' | 'ready' | 'error';

/**
 * Owns one Stockfish Web Worker for the lifetime of the calling component.
 * The worker is terminated on unmount (leaving the page stops all searching).
 */
export function useStockfish(): { engineRef: RefObject<StockfishEngine | null>; status: EngineStatus } {
  const engineRef = useRef<StockfishEngine | null>(null);
  const [status, setStatus] = useState<EngineStatus>('loading');

  useEffect(() => {
    let engine: StockfishEngine;
    try {
      engine = new StockfishEngine();
    } catch (error) {
      console.error('engine creation failed', error);
      queueMicrotask(() => setStatus('error'));
      return;
    }
    engineRef.current = engine;
    engine
      .init()
      .then(() => {
        if (!engine.isTerminated) setStatus('ready');
      })
      .catch((error: unknown) => {
        if (engine.isTerminated) return;
        console.error('engine init failed', error);
        setStatus('error');
      });
    return () => {
      engine.terminate();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, []);

  return { engineRef, status };
}
