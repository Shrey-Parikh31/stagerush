import { useCallback, useEffect, useRef, useState } from 'react';

export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now;
}

/** One tap, one job: extra taps are ignored until the first one is done. */
export function useOnce<A extends unknown[]>(job: (...args: A) => Promise<unknown>) {
  const running = useRef(false), latest = useRef(job);
  const [busy, setBusy] = useState(false);
  useEffect(() => { latest.current = job; });
  const run = useCallback(async (...args: A) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try { await latest.current(...args); } finally { running.current = false; setBusy(false); }
  }, []);
  return [run, busy] as const;
}
