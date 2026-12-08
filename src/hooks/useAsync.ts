import { useCallback, useEffect, useState } from 'react';

interface Settled<T> {
  load: () => Promise<T>;
  nonce: number;
  data?: T;
  error?: unknown;
}

/**
 * Runs `load` (memoise it with useCallback) and tracks its result. Results of
 * superseded calls are ignored; the previous data stays visible while reloading.
 */
export function useAsync<T>(load: () => Promise<T>) {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let active = true;
    load().then(
      (data) => {
        if (active) setSettled({ load, nonce, data });
      },
      (error: unknown) => {
        console.error(error);
        if (active) setSettled({ load, nonce, error });
      },
    );
    return () => {
      active = false;
    };
  }, [load, nonce]);

  const current = settled && settled.load === load && settled.nonce === nonce ? settled : null;
  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return {
    data: settled?.data,
    error: current?.error,
    loading: !current,
    reload,
  };
}
