'use client';
/**
 * Polling for the 27.6 reads (BE D21; no socket client yet): runs `fn` at once and then every `ms` while `enabled`,
 * the server is reachable (ONLINE or DEGRADED) and the page is visible. One call at a time; the next starts `ms`
 * after the previous one ended (a new `ms` applies from the next wait). `refresh()` runs it now (after an action).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useEngineState } from '@/lib/gate/GateProvider';

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export function usePoll(fn: () => Promise<void>, ms: number, enabled: boolean): () => void {
  const c = useEngineState().connectivity;
  const reachable = c === 'ONLINE' || c === 'DEGRADED';
  const run = useRef(fn);
  const every = useRef(ms);
  useEffect(() => {
    run.current = fn;
    every.current = ms;
  });
  const [nonce, setNonce] = useState(0);
  const [shown, setShown] = useState(visible);

  useEffect(() => {
    const on = () => setShown(visible());
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);

  const active = enabled && reachable && shown;
  const timer = useRef<{ id: ReturnType<typeof setTimeout>; endedAt: number; fire: () => void } | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    const tick = async () => {
      timer.current = null;
      try {
        await run.current();
      } catch {
        /* the next tick tries again */
      }
      if (!live) return;
      const fire = () => void tick();
      timer.current = { id: setTimeout(fire, every.current), endedAt: Date.now(), fire };
    };
    void tick();
    return () => {
      live = false;
      if (timer.current) clearTimeout(timer.current.id);
      timer.current = null;
    };
  }, [active, nonce]);

  // a shorter interval (an SOS opened on screen) applies to the wait already running
  useEffect(() => {
    const t = timer.current;
    if (!t) return;
    const due = t.endedAt + ms - Date.now();
    clearTimeout(t.id);
    t.id = setTimeout(t.fire, Math.max(0, due));
  }, [ms]);

  return useCallback(() => setNonce(n => n + 1), []);
}
