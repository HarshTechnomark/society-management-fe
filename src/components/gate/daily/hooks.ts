'use client';
/** Small hooks of the daily screens: the outbox view, the relief actor, the corrected clock. */
import { useCallback, useEffect, useState } from 'react';
import { gateClock } from '@/lib/gate/clock';
import type { OutboxView } from '@/lib/gate/engine.types';
import { useEngineState, useGateEngine, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';

/** The outbox (for "not sent yet" rows), re-read after every change and every settled item. */
export function useOutbox(): { items: OutboxView[]; refresh: () => void } {
  const engine = useGateEngine();
  const state = useEngineState();
  const [items, setItems] = useState<OutboxView[]>([]);
  const [bump, setBump] = useState(0);
  const refresh = useCallback(() => setBump(b => b + 1), []);
  const tick = `${state.counts.pending}:${state.counts.sending}:${state.counts.held}:${state.counts.failed}:${state.lastSyncAt}`;
  useEffect(() => {
    let live = true;
    engine
      .listOutbox()
      .then(v => live && setItems(v))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [engine, tick, bump]);
  useEffect(() => engine.on('itemSettled', () => setBump(b => b + 1)), [engine]);
  return { items, refresh };
}

/** `...actorOptions(useGateSession())` for every write (relief attribution, BR-27-37). */
export const useActor = () => actorOptions(useGateSession());

/** Corrected time now (BR-27-43), as ms. */
export const correctedNow = (): number => {
  try {
    return gateClock.now();
  } catch {
    return Date.now();
  }
};
