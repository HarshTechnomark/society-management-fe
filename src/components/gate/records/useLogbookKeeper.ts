'use client';
/**
 * Keeps the 7-day logbook copies of this tablet's events (spec 27 7.3) while the console runs: the outbox deletes
 * applied items after 24 hours, the `logbook` store keeps them for the week. Runs once on mount and a few seconds
 * after items settle (one outbox read per burst).
 */
import { useEffect } from 'react';
import { useGateEngine } from '@/lib/gate/GateProvider';
import { lazyGate } from '../shell/lazy';

export const KEEPER_DELAY_MS = 5_000;

export function useLogbookKeeper(): void {
  const engine = useGateEngine();
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const run = () => {
      timer = null;
      // the records code is a lazy chunk (BR-27-64)
      void lazyGate
        .records()
        .then(m => m.keepLocalCopies(engine))
        .catch(() => undefined);
    };
    const first = setTimeout(run, KEEPER_DELAY_MS);
    const off = engine.on('itemSettled', () => {
      if (!timer) timer = setTimeout(run, KEEPER_DELAY_MS);
    });
    return () => {
      clearTimeout(first);
      if (timer) clearTimeout(timer);
      off();
    };
  }, [engine]);
}
