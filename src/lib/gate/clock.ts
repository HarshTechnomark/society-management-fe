/**
 * Clock offset and trust (spec 27 BR-27-43, BR-27-44). Pure functions first, then a small service that keeps the
 * samples and is fed by the gate fetch wrapper (`api.ts`). Corrected time = `Date.now() + offsetMs`.
 */

export const MAX_SAMPLES = 5;
export const DRIFT_LIMIT_MS = 120_000;
export const STALE_AFTER_MS = 6 * 3_600_000;
export const JUMP_LIMIT_MS = 60_000;
export const JUMP_CHECK_EVERY_MS = 30_000;

export interface ClockSample {
  offsetMs: number;
  rttMs: number;
  /** Device wall time (ms) when the sample was taken. */
  measuredAt: number;
}

/** GOOD, DRIFT (amber banner), STALE (no banner, last offset kept), JUMP (shows the DRIFT banner until a new sample). */
export type ClockTrust = 'GOOD' | 'DRIFT' | 'STALE' | 'JUMP';

/**
 * One sample: `offsetMs = serverTime − (requestStart + requestEnd) / 2`. `requestStart` and `requestEnd` are device
 * wall times (`Date.now()`), `serverMs` the server time in ms.
 */
export function sampleOf(requestStart: number, requestEnd: number, serverMs: number): ClockSample {
  const mid = (requestStart + requestEnd) / 2;
  return {
    offsetMs: Math.round(serverMs - mid),
    rttMs: Math.max(0, requestEnd - requestStart),
    measuredAt: requestEnd,
  };
}

/**
 * The `Date` response header in ms, or null. It has second precision: the true time is in `[t, t + 1000)`, so the
 * middle (`t + 500`) halves the error.
 */
export function dateHeaderMs(header: string | null | undefined): number | null {
  if (!header) return null;
  const t = Date.parse(header);
  return Number.isFinite(t) ? t + 500 : null;
}

/** A body `serverTime` (ISO, ms precision) in ms, or null. */
export function serverTimeMs(iso: unknown): number | null {
  if (typeof iso !== 'string') return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

/** Keeps the 5 most recent samples (newest last). */
export function addSample(samples: readonly ClockSample[], s: ClockSample, max = MAX_SAMPLES): ClockSample[] {
  return [...samples, s].slice(-max);
}

/** The sample with the smallest round trip (newest wins a tie), or null. */
export function bestSample(samples: readonly ClockSample[]): ClockSample | null {
  let best: ClockSample | null = null;
  for (const s of samples) if (!best || s.rttMs <= best.rttMs) best = s;
  return best;
}

/** Corrected time in ms. */
export const correctedMs = (offsetMs: number, deviceNow: number = Date.now()): number => deviceNow + offsetMs;

/**
 * BR-27-44 JUMP check: the wall clock moved by a different amount than the monotonic clock. True when the difference
 * is more than 60 seconds.
 */
export function isJump(
  prev: { wall: number; mono: number },
  cur: { wall: number; mono: number },
  limitMs = JUMP_LIMIT_MS,
): boolean {
  return Math.abs(cur.wall - prev.wall - (cur.mono - prev.mono)) > limitMs;
}

/** BR-27-44 trust of the current offset. */
export function clockTrust(input: {
  offsetMs: number;
  measuredAt: number | null;
  now: number;
  jump: boolean;
}): ClockTrust {
  if (input.jump) return 'JUMP';
  if (input.measuredAt === null || input.now - input.measuredAt > STALE_AFTER_MS) return 'STALE';
  return Math.abs(input.offsetMs) >= DRIFT_LIMIT_MS ? 'DRIFT' : 'GOOD';
}

/** The "Tablet clock is wrong by N minutes" banner: shown for DRIFT and JUMP; N is whole minutes, at least 1. */
export function clockBanner(trust: ClockTrust, offsetMs: number): { show: boolean; minutes: number } {
  const show = trust === 'DRIFT' || trust === 'JUMP';
  return { show, minutes: show ? Math.max(1, Math.round(Math.abs(offsetMs) / 60_000)) : 0 };
}

// ------------------------------------------------------------------ service

export interface ClockSnapshot {
  offsetMs: number;
  measuredAt: number | null;
  trust: ClockTrust;
  /** Wall time of the last JUMP; events recorded since the last good sample get `timeSuspect` (part b). */
  jumpAt: number | null;
}

export interface ClockDeps {
  wallNow: () => number;
  monoNow: () => number;
}

const defaultDeps: ClockDeps = {
  wallNow: () => Date.now(),
  monoNow: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
};

/** Keeps the samples, answers corrected time and trust, detects jumps. Persisting to `meta` is part b's job. */
export class ClockService {
  private samples: ClockSample[] = [];
  private offset = 0;
  private measuredAt: number | null = null;
  private jumpAt: number | null = null;
  private last: { wall: number; mono: number };
  private listeners = new Set<() => void>();
  private snap: ClockSnapshot;

  constructor(private deps: ClockDeps = defaultDeps) {
    this.last = { wall: deps.wallNow(), mono: deps.monoNow() };
    this.snap = this.compute();
  }

  /** Restores the stored offset (from `meta`) after a restart. */
  restore(offsetMs: number, measuredAt: number | null) {
    this.offset = offsetMs;
    this.measuredAt = measuredAt;
    this.changed();
  }

  /** Adds a sample; the offset becomes the one of the smallest round trip among the last 5. Clears a jump. */
  record(sample: ClockSample) {
    this.samples = addSample(this.samples, sample);
    const best = bestSample(this.samples)!;
    this.offset = best.offsetMs;
    this.measuredAt = sample.measuredAt;
    this.jumpAt = null;
    this.last = { wall: this.deps.wallNow(), mono: this.deps.monoNow() };
    this.changed();
  }

  /** Every 30 seconds (BR-27-44). Returns true when a jump was found. */
  checkJump(): boolean {
    const cur = { wall: this.deps.wallNow(), mono: this.deps.monoNow() };
    const jumped = isJump(this.last, cur);
    this.last = cur;
    if (jumped) {
      this.jumpAt = cur.wall;
      // the old samples were measured against the old wall clock
      this.samples = [];
      this.changed();
    }
    return jumped;
  }

  now(): number {
    return correctedMs(this.offset, this.deps.wallNow());
  }
  nowIso(): string {
    return new Date(this.now()).toISOString();
  }
  get offsetMs() {
    return this.offset;
  }
  snapshot(): ClockSnapshot {
    const fresh = this.compute();
    if (fresh.trust !== this.snap.trust) this.snap = fresh;
    return this.snap;
  }
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private compute(): ClockSnapshot {
    return {
      offsetMs: this.offset,
      measuredAt: this.measuredAt,
      jumpAt: this.jumpAt,
      trust: clockTrust({
        offsetMs: this.offset,
        measuredAt: this.measuredAt,
        now: this.deps.wallNow(),
        jump: this.jumpAt !== null,
      }),
    };
  }
  private changed() {
    this.snap = this.compute();
    this.listeners.forEach(l => l());
  }
}

/** The console's one clock. */
export const gateClock = new ClockService();
