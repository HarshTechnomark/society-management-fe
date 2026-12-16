/**
 * Connectivity is measured, not assumed (spec 27 BR-27-34, 6.2). `navigator.onLine` is only a hint. Pure reducers and
 * the state function first, then a small service fed by the gate fetch wrapper (`api.ts`).
 */

export const ONLINE_WINDOW_MS = 90_000;
export const DEGRADED_WINDOW_MS = 5 * 60_000;
export const SLOW_RTT_MS = 4_000;
export const FAILURES_FOR_OFFLINE = 3;

export type Connectivity = 'ONLINE' | 'DEGRADED' | 'OFFLINE' | 'BLOCKED';
/** Why the engine paused (BR-27-29 pause class). */
export type BlockReason = 'SESSION' | 'NOT_PAIRED' | 'REVOKED' | 'SOCIETY_CLOSED' | 'PLAN';

export interface NetFacts {
  lastSuccessAt: number | null;
  lastRttMs: number | null;
  consecutiveFailures: number;
  /** `navigator.onLine`; only `false` is trusted. */
  onLine: boolean;
  blocked: BlockReason | null;
}

export const initialNet = (onLine = true): NetFacts => ({
  lastSuccessAt: null,
  lastRttMs: null,
  consecutiveFailures: 0,
  onLine,
  blocked: null,
});

/** Any API response that reached the server (status below 500). */
export const onSuccess = (s: NetFacts, at: number, rttMs: number): NetFacts => ({
  ...s,
  lastSuccessAt: at,
  lastRttMs: rttMs,
  consecutiveFailures: 0,
});
/** A network error, a timeout or a 5xx. */
export const onFailure = (s: NetFacts): NetFacts => ({
  ...s,
  consecutiveFailures: s.consecutiveFailures + 1,
});
export const onOnlineHint = (s: NetFacts, onLine: boolean): NetFacts => ({ ...s, onLine });
export const onBlocked = (s: NetFacts, reason: BlockReason): NetFacts => ({ ...s, blocked: reason });
/** BLOCKED → OFFLINE (guard signed in again or re-paired); the next probe decides (6.2). */
export const onUnblocked = (s: NetFacts): NetFacts => ({
  ...s,
  blocked: null,
  lastSuccessAt: null,
  consecutiveFailures: 0,
});

/** BR-27-34 state at `now`. Without any success yet the console counts as OFFLINE until the first probe answers. */
export function connectivityOf(s: NetFacts, now: number): Connectivity {
  if (s.blocked) return 'BLOCKED';
  if (!s.onLine || s.consecutiveFailures >= FAILURES_FOR_OFFLINE || s.lastSuccessAt === null)
    return 'OFFLINE';
  const age = now - s.lastSuccessAt;
  if (age < ONLINE_WINDOW_MS) return (s.lastRttMs ?? 0) > SLOW_RTT_MS ? 'DEGRADED' : 'ONLINE';
  if (age < DEGRADED_WINDOW_MS) return 'DEGRADED';
  return 'OFFLINE';
}

export type SyncDot = 'green' | 'amber' | 'red' | 'grey';

/**
 * The sync dot of the status strip (spec 11.1, BR-27-34): grey when BLOCKED, red when an item failed (REJECTED or
 * EXPIRED waiting in the failure queue), amber while items wait, green when everything is synced. Always shown with
 * an icon and a word.
 */
export function syncDot(conn: Connectivity, counts: { queued: number; failed: number }): SyncDot {
  if (conn === 'BLOCKED') return 'grey';
  if (counts.failed > 0) return 'red';
  if (counts.queued > 0) return 'amber';
  return 'green';
}

/** The connectivity chip word key: Online, Slow, Offline, Blocked. */
export const CONNECTIVITY_KEY = {
  ONLINE: 'gate.net.online',
  DEGRADED: 'gate.net.slow',
  OFFLINE: 'gate.net.offline',
  BLOCKED: 'gate.net.blocked',
} as const;

// ------------------------------------------------------------------ service

export class ConnectivityService {
  private facts: NetFacts;
  private listeners = new Set<() => void>();
  private state: Connectivity;

  constructor(private now: () => number = () => Date.now()) {
    this.facts = initialNet(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
    this.state = connectivityOf(this.facts, this.now());
  }

  success(rttMs: number) {
    this.apply(onSuccess(this.facts, this.now(), rttMs));
  }
  failure() {
    this.apply(onFailure(this.facts));
  }
  hint(onLine: boolean) {
    this.apply(onOnlineHint(this.facts, onLine));
  }
  block(reason: BlockReason) {
    this.apply(onBlocked(this.facts, reason));
  }
  unblock() {
    this.apply(onUnblocked(this.facts));
  }
  /** Re-evaluates the time-based states (call every few seconds). */
  tick() {
    this.apply(this.facts);
  }
  get(): Connectivity {
    return this.state;
  }
  getFacts(): NetFacts {
    return this.facts;
  }
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private apply(next: NetFacts) {
    this.facts = next;
    const state = connectivityOf(next, this.now());
    const changed = state !== this.state;
    this.state = state;
    if (changed) this.listeners.forEach(l => l());
  }
}

/** The console's one connectivity tracker. */
export const gateConnectivity = new ConnectivityService();
