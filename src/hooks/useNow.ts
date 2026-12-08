import { useEffect, useState } from 'react';

/** Current time (ms), re-rendering every `intervalMs` while `enabled`. */
export function useNow(intervalMs = 1000, enabled = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, intervalMs);
    const kick = setTimeout(tick, 0);
    return () => {
      clearInterval(timer);
      clearTimeout(kick);
    };
  }, [intervalMs, enabled]);
  return now;
}
