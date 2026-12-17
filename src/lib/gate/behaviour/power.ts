/**
 * Battery, motion and storage rules of the console (spec 27 BR-27-12, BR-27-56, BR-27-32). Pure helpers plus the
 * small browser reads they need; the banners themselves are in `banners.ts`.
 */
import { useSyncExternalStore } from 'react';
import type { BatteryInfo } from '../device';
import type { EngineState } from '../engine.types';

export type BatteryLevel = 'OK' | 'LOW' | 'CRITICAL' | 'CHARGING' | 'UNKNOWN';

/** BR-27-12: below 20 % and not charging = LOW (amber "Plug in the tablet"); below 10 % = CRITICAL (red). */
export function batteryLevel(b: BatteryInfo | null): BatteryLevel {
  if (!b) return 'UNKNOWN';
  if (b.charging) return 'CHARGING';
  const pct = Math.round(b.level * 100);
  if (pct < 10) return 'CRITICAL';
  if (pct < 20) return 'LOW';
  return 'OK';
}

export type MotionReason = 'ON' | 'SYSTEM' | 'BATTERY';

/** BR-27-56: `prefers-reduced-motion` and battery below 10 percent turn animations off. */
export function motionState(reducedMotion: boolean, battery: BatteryInfo | null): MotionReason {
  if (reducedMotion) return 'SYSTEM';
  if (batteryLevel(battery) === 'CRITICAL') return 'BATTERY';
  return 'ON';
}

const REDUCED = '(prefers-reduced-motion: reduce)';
function subscribeReduced(fn: () => void): () => void {
  if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
  const mq = window.matchMedia(REDUCED);
  mq.addEventListener?.('change', fn);
  return () => mq.removeEventListener?.('change', fn);
}
const readReduced = () =>
  typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(REDUCED).matches;

/** The system "reduce motion" setting, live. */
export const usePrefersReducedMotion = (): boolean =>
  useSyncExternalStore(subscribeReduced, readReduced, () => false);

// ------------------------------------------------------------------ storage (BR-27-32)

export type StorageWarning = 'FULL' | 'NEAR_FULL' | 'LOW_DISK' | null;
export const STORAGE_WARN_PCT = 80;

/**
 * Pure: at 100 % of the outbox or media quota the console blocks new writes except SOS ("Storage full. Connect to
 * the internet to sync."); at 80 % it warns; below 50 MB free on the tablet (`lowDisk`) it warns too.
 */
export function storageWarning(s: EngineState['storage']): StorageWarning {
  const pct = Math.max(s.outboxPct, s.mediaPct);
  if (pct >= 100) return 'FULL';
  if (pct >= STORAGE_WARN_PCT) return 'NEAR_FULL';
  if (s.lowDisk) return 'LOW_DISK';
  return null;
}

export interface StorageUse {
  usageBytes: number;
  quotaBytes: number;
  persisted: boolean | null;
}

/** `navigator.storage.estimate()` and `persisted()` for Settings; null where the browser has neither. */
export async function readStorageUse(
  storage: Partial<Pick<StorageManager, 'estimate' | 'persisted'>> | undefined = typeof navigator ===
  'undefined'
    ? undefined
    : navigator.storage,
): Promise<StorageUse | null> {
  if (!storage?.estimate) return null;
  try {
    const e = await storage.estimate();
    let persisted: boolean | null = null;
    try {
      persisted = storage.persisted ? await storage.persisted() : null;
    } catch {
      persisted = null;
    }
    return { usageBytes: e.usage ?? 0, quotaBytes: e.quota ?? 0, persisted };
  } catch {
    return null;
  }
}

/** "12.3 MB" with Western digits. */
export function formatBytes(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(0, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
