/**
 * Pure helpers shared by the engine (part b), the fake engine and the shell: outbox counts, the oldest-event age level
 * (BR-27-30), the cache state (BR-27-14) and the starting `EngineState`.
 */
import type { AgeLevel, CacheState, EngineState, OutboxCounts } from './engine.types';
import type { OutboxStatus } from './db';

export const HOUR_MS = 3_600_000;
export const AGE_AMBER_MS = 48 * HOUR_MS;
export const AGE_RED_MS = 66 * HOUR_MS;
export const AGE_EXPIRE_MS = 72 * HOUR_MS;
export const WIPE_AFTER_MS = 7 * 24 * HOUR_MS;
export const NOT_PAIRED_GRACE_MS = 24 * HOUR_MS;

export const emptyCounts = (): OutboxCounts => ({
  pending: 0,
  sending: 0,
  held: 0,
  conflict: 0,
  rejected: 0,
  expired: 0,
  queued: 0,
  failed: 0,
});

/** Counts of a list of outbox statuses. */
export function countsOf(statuses: Iterable<OutboxStatus>): OutboxCounts {
  const c = emptyCounts();
  for (const s of statuses) {
    if (s === 'PENDING') c.pending++;
    else if (s === 'SENDING') c.sending++;
    else if (s === 'HELD') c.held++;
    else if (s === 'CONFLICT') c.conflict++;
    else if (s === 'REJECTED') c.rejected++;
    else if (s === 'EXPIRED') c.expired++;
  }
  c.queued = c.pending + c.sending + c.held;
  c.failed = c.rejected + c.expired;
  return c;
}

/** BR-27-30: amber banner at 48 hours, red at 66 hours. */
export function ageLevel(oldestAgeMs: number | null): AgeLevel {
  if (oldestAgeMs === null) return 'OK';
  if (oldestAgeMs >= AGE_RED_MS) return 'RED';
  if (oldestAgeMs >= AGE_AMBER_MS) return 'AMBER';
  return 'OK';
}

/** Hours left before the oldest event is lost (red banner text), at least 0. */
export const hoursLeft = (oldestAgeMs: number): number =>
  Math.max(0, Math.ceil((AGE_EXPIRE_MS - oldestAgeMs) / HOUR_MS));

/**
 * BR-27-14 on corrected time: EMPTY without a bootstrap, FRESH below `offlineMaxHours`, EXPIRED up to 7 days, WIPED
 * after. `notPairedAt` (BR-27-20) gives LOCKED for 24 hours, then WIPED.
 */
export function cacheStateOf(input: {
  lastBootstrapAt: number | null;
  now: number;
  offlineMaxHours: number;
  notPairedAt?: number | null;
}): CacheState {
  if (input.notPairedAt != null)
    return input.now - input.notPairedAt >= NOT_PAIRED_GRACE_MS ? 'WIPED' : 'LOCKED';
  if (input.lastBootstrapAt === null) return 'EMPTY';
  const age = input.now - input.lastBootstrapAt;
  const limit = Math.min(72, Math.max(12, input.offlineMaxHours)) * HOUR_MS;
  if (age >= WIPE_AFTER_MS) return 'WIPED';
  if (age >= limit) return 'EXPIRED';
  return 'FRESH';
}

/** The state before `init()` finishes. */
export function initialEngineState(): EngineState {
  return {
    ready: false,
    counts: emptyCounts(),
    oldestQueuedAt: null,
    oldestAgeMs: null,
    ageLevel: 'OK',
    connectivity: 'OFFLINE',
    blocked: null,
    clock: { trust: 'STALE', offsetMs: 0, measuredAt: null },
    cache: { state: 'EMPTY', lastBootstrapAt: null, vehiclesAt: null },
    syncing: false,
    lastSyncAt: null,
    storage: { outboxPct: 0, mediaPct: 0, lowDisk: false },
  };
}
