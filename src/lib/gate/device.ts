'use client';
/**
 * Device facts the shell shows: battery (Battery Status API where it exists, BR-27-12), the "update available" flag
 * (set by the service worker client when a new worker waits, BR-27-66) and the corrected clock for the strip.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';
import { gateClock } from './clock';

export interface BatteryInfo {
  level: number;
  charging: boolean;
}
interface BatteryManagerLike extends EventTarget {
  level: number;
  charging: boolean;
}

/** null where the browser has no Battery Status API. */
export function useBattery(): BatteryInfo | null {
  const [info, setInfo] = useState<BatteryInfo | null>(null);
  useEffect(() => {
    const nav = navigator as Navigator & { getBattery?: () => Promise<BatteryManagerLike> };
    if (typeof nav.getBattery !== 'function') return;
    let b: BatteryManagerLike | null = null;
    const read = () => b && setInfo({ level: b.level, charging: b.charging });
    void nav
      .getBattery()
      .then(m => {
        b = m;
        read();
        m.addEventListener('levelchange', read);
        m.addEventListener('chargingchange', read);
      })
      .catch(() => undefined);
    return () => {
      b?.removeEventListener('levelchange', read);
      b?.removeEventListener('chargingchange', read);
    };
  }, []);
  return info;
}

let updateReady = false;
const updateListeners = new Set<() => void>();
/** Set by whoever sees a waiting service worker (27.8 applies it on Home with an empty outbox). */
export const gateUpdate = {
  get: () => updateReady,
  set(v: boolean) {
    updateReady = v;
    updateListeners.forEach(l => l());
  },
  subscribe(fn: () => void) {
    updateListeners.add(fn);
    return () => updateListeners.delete(fn);
  },
};
export const useUpdateAvailable = () =>
  useSyncExternalStore(gateUpdate.subscribe, gateUpdate.get, () => false);

/** Corrected time, re-read every `everyMs` (strip clock, countdowns). */
export function useCorrectedNow(everyMs = 15_000): number {
  const [now, setNow] = useState(() => gateClock.now());
  useEffect(() => {
    const id = setInterval(() => setNow(gateClock.now()), everyMs);
    const off = gateClock.subscribe(() => setNow(gateClock.now()));
    return () => {
      clearInterval(id);
      off();
    };
  }, [everyMs]);
  return now;
}
