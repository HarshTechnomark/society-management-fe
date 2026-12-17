/**
 * Patrol rules without UI (spec 27 F13, BR-27-50, BR-27-59; module 17 8.6): checkpoint tokens from QR, NFC or the
 * keypad, the rounds that are due, progress that counts queued scans by distinct token, the one-shot location, and
 * the sealed offline cache of `GET /gate/patrol/rounds` (refreshed every 5 minutes while online).
 */
import { openRecord, sealRecord } from '@/lib/gate/crypto';
import type { GateEngine, OutboxView } from '@/lib/gate/engine.types';
import type { PatrolRound } from '@/services/gate/safety.service';

export const ROUNDS_POLL_MS = 300_000;
export const CP_PREFIX = 'https://gate.societyapp.in/cp/';
const QR_TOKEN = /^[A-Za-z0-9]{16}$/;
const NFC_TOKEN = /^[0-9A-Fa-f]{8,32}$/;

/** QR text → the 16-character token (the prefix is stripped, BR-27-50); null when it is not a checkpoint code. */
export function stripToken(raw: string): string | null {
  let s = raw.trim();
  if (s.toLowerCase().startsWith(CP_PREFIX)) s = s.slice(CP_PREFIX.length);
  s = s.split(/[?#]/)[0].replace(/\/+$/, '');
  return QR_TOKEN.test(s) ? s : null;
}

/** NFC tag serial (`04:a2:…`) → hex token (8 to 32 digits), or null. */
export function nfcToken(serial: string | null | undefined): string | null {
  if (!serial) return null;
  const s = serial.replace(/[:\-\s]/g, '');
  return NFC_TOKEN.test(s) ? s : null;
}

/** Rounds the guard can still walk: scheduled or in progress, window not over. Oldest first. */
export function roundsDue(rounds: readonly PatrolRound[], nowMs: number): PatrolRound[] {
  return rounds
    .filter(r => (r.status === 'SCHEDULED' || r.status === 'IN_PROGRESS') && Date.parse(r.windowEnd) > nowMs)
    .sort((a, b) => Date.parse(a.scheduledStart) - Date.parse(b.scheduledStart));
}

/** The round accepts a start now (module 17: inside `[scheduledStart, windowEnd]` and still SCHEDULED). */
export const canStart = (r: PatrolRound, nowMs: number) =>
  r.status === 'SCHEDULED' && Date.parse(r.scheduledStart) <= nowMs && nowMs < Date.parse(r.windowEnd);

/** Queued `PATROL_SCAN` tokens per round (not yet applied). */
export function queuedTokens(items: readonly OutboxView[]): Map<number, Set<string>> {
  const out = new Map<number, Set<string>>();
  for (const i of items) {
    if (i.type !== 'PATROL_SCAN' || !['PENDING', 'SENDING', 'HELD'].includes(i.status)) continue;
    const roundId = Number(i.payload.roundId);
    const token = String(i.payload.token ?? '');
    if (!roundId || !token) continue;
    const set = out.get(roundId) ?? new Set<string>();
    set.add(token);
    out.set(roundId, set);
  }
  return out;
}

/** Progress shown on a round: server count plus queued scans by distinct token, never above the expected count. */
export function progressOf(
  r: PatrolRound,
  queued: ReadonlySet<string> | undefined,
  tokens: Readonly<Record<string, number>>,
) {
  let extra = 0;
  for (const tok of queued ?? []) {
    const cp = tokens[tok];
    const known = cp !== undefined ? r.checkpoints.find(c => c.id === cp) : undefined;
    if (!known?.scanned) extra++;
  }
  return {
    done: Math.min(r.expectedCount, r.scannedCount + extra),
    expected: r.expectedCount,
    queued: extra,
  };
}

/** The checkpoint name of a token, when a past scan taught it (offline the list has no tokens). */
export function checkpointName(
  token: string,
  tokens: Readonly<Record<string, number>>,
  rounds: readonly PatrolRound[],
): string | null {
  const id = tokens[token];
  if (id === undefined) return null;
  for (const r of rounds) {
    const c = r.checkpoints.find(x => x.id === id);
    if (c) return c.name;
  }
  return null;
}

/** Observation `OTHER` needs a note of 3+ characters; any note ≤ 300. */
export const scanNoteValid = (observation: string, note: string) =>
  note.trim().length <= 300 && (observation !== 'OTHER' || note.trim().length >= 3);

// ------------------------------------------------------------------ one-shot location (BR-27-59)

export interface Fix {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
}

/**
 * One `getCurrentPosition` (high accuracy, 8 s timeout, 30 s maximum age). The first call asks the permission.
 * Refusal, timeout or no GPS → null (the scan goes without coordinates). `watchPosition` is never used.
 */
export function oneShotLocation(
  geo: Geolocation | undefined = globalThis.navigator?.geolocation,
): Promise<Fix | null> {
  if (!geo?.getCurrentPosition) return Promise.resolve(null);
  return new Promise(resolve => {
    let done = false;
    const finish = (f: Fix | null) => {
      if (done) return;
      done = true;
      resolve(f);
    };
    const guard = setTimeout(() => finish(null), 9_000);
    try {
      geo.getCurrentPosition(
        p => {
          clearTimeout(guard);
          finish({
            latitude: p.coords.latitude,
            longitude: p.coords.longitude,
            accuracyMeters: Math.min(5000, Math.max(0, Math.round(p.coords.accuracy))),
          });
        },
        () => {
          clearTimeout(guard);
          finish(null);
        },
        { enableHighAccuracy: true, timeout: 8_000, maximumAge: 30_000 },
      );
    } catch {
      clearTimeout(guard);
      finish(null);
    }
  });
}

// ------------------------------------------------------------------ offline cache (sealed, `drafts` store)

const CACHE_KEY = 'safety.patrol';

export interface PatrolCache {
  at: number;
  rounds: PatrolRound[];
  /** token → checkpoint id, learned from applied scans. */
  tokens: Record<string, number>;
}

export async function readPatrolCache(engine: GateEngine): Promise<PatrolCache | null> {
  try {
    const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
    if (!key) return null;
    const row = await db.get('drafts', CACHE_KEY);
    if (!row) return null;
    return await openRecord<PatrolCache>(key, 'drafts', CACHE_KEY, row.sealed);
  } catch {
    return null;
  }
}

export async function writePatrolCache(engine: GateEngine, cache: PatrolCache): Promise<void> {
  try {
    const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
    if (!key) return;
    const sealed = await sealRecord(key, 'drafts', CACHE_KEY, cache);
    await db.put('drafts', { screen: CACHE_KEY, updatedAt: cache.at, sealed });
  } catch {
    /* the screen keeps its memory copy */
  }
}
