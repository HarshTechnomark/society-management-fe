'use client';
import { useEffect, useRef } from 'react';

/**
 * Calls `fn` every `ms` while the page is visible (BR-25-17: Home and Now poll every 30 s, the approval page every 5 s while
 * the socket is down; the FE has no socket client yet, so they always poll). Stops when hidden or when `on` is false.
 */
export function usePolling(fn: () => void, ms: number, on = true) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!on) return;
    let id: number | undefined;
    const start = () => {
      if (id === undefined && document.visibilityState !== 'hidden')
        id = window.setInterval(() => ref.current(), ms);
    };
    const stop = () => {
      if (id !== undefined) window.clearInterval(id);
      id = undefined;
    };
    const vis = () => (document.visibilityState === 'hidden' ? stop() : start());
    start();
    document.addEventListener('visibilitychange', vis);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', vis);
    };
  }, [ms, on]);
}
