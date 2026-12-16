/**
 * The `guards` store (spec 27 7.3): guard tiles seen on this tablet and the local PIN verifier of BR-27-9.
 *
 * - After every successful online `POST /gate/shift/login` the console derives `PBKDF2-HMAC-SHA-256(pin, salt,
 *   100,000, 32 bytes)` with a new 16-byte salt and keeps `{ salt, verifier, iterations, createdAt }` sealed with
 *   `sa_gate_key` (AAD `guards:<userId>`); `validUntil` = now + 7 days.
 * - Unlock and the offline relief guard (BR-27-7, BR-27-8) check a PIN against it. Five wrong PINs lock it for 15
 *   minutes; the count and the lock are plain fields of the row, so they survive a restart.
 * - The verifier is deleted when it expires, when the server says the guard has no PIN any more, and when a correct
 *   local PIN is refused by the server (`401 PIN_INVALID`: the PIN was changed).
 */
import type { GuardTile } from '@/types/gate';
import { checkPin, openRecord, pinVerifier, sealRecord, toHex } from '../crypto';
import type { GateStore, GuardRecord } from '../db';

export const LOCAL_MAX_FAILURES = 5;
export const LOCAL_LOCK_MS = 15 * 60_000;
export const VERIFIER_VALID_MS = 7 * 24 * 3_600_000;

interface VerifierSecret {
  salt: string;
  verifier: string;
  iterations: number;
  createdAt: number;
}

export type LocalPinStatus = 'NONE' | 'EXPIRED' | 'LOCKED' | 'READY';

export type LocalPinResult =
  | { ok: true }
  | { ok: false; reason: 'NONE' | 'EXPIRED' }
  | { ok: false; reason: 'LOCKED'; lockedUntil: number }
  | { ok: false; reason: 'WRONG'; attemptsLeft: number };

const fromHex = (hex: string): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
};

const blankRow = (userId: number, name: string): GuardRecord => ({
  userId,
  name,
  hasPin: false,
  validUntil: null,
  failedCount: 0,
  lockedUntil: null,
});

/** Pure: what a row allows at `now`. */
export function localPinStatus(row: GuardRecord | undefined, now: number): LocalPinStatus {
  if (!row?.sealed || row.validUntil === null) return 'NONE';
  if (now >= row.validUntil) return 'EXPIRED';
  if (row.lockedUntil !== null && now < row.lockedUntil) return 'LOCKED';
  return 'READY';
}

/** Pure: the row after a wrong PIN. The fifth wrong PIN locks for 15 minutes; a passed lock starts a new count. */
export function afterLocalFailure(row: GuardRecord, now: number): GuardRecord {
  const lockPassed = row.lockedUntil !== null && now >= row.lockedUntil;
  const failedCount = (lockPassed ? 0 : row.failedCount) + 1;
  if (failedCount >= LOCAL_MAX_FAILURES)
    return { ...row, failedCount: LOCAL_MAX_FAILURES, lockedUntil: now + LOCAL_LOCK_MS };
  return { ...row, failedCount, lockedUntil: lockPassed ? null : row.lockedUntil };
}

/** Pure: the row after a correct PIN. */
export const afterLocalSuccess = (row: GuardRecord): GuardRecord => ({
  ...row,
  failedCount: 0,
  lockedUntil: null,
});

/** Pure: the row without its verifier (expired, PIN changed, PIN reset). */
export const withoutVerifier = (row: GuardRecord): GuardRecord => {
  const { sealed: _drop, ...rest } = row;
  void _drop;
  return { ...rest, validUntil: null, failedCount: 0, lockedUntil: null };
};

/** BR-27-9: a new verifier after a successful online login. No-op without `sa_gate_key` (not paired, wiped). */
export async function saveVerifier(
  db: GateStore,
  key: CryptoKey | null,
  guard: { userId: number; name: string },
  pin: string,
  now: number,
): Promise<boolean> {
  if (!key) return false;
  const v = await pinVerifier(pin);
  const secret: VerifierSecret = {
    salt: toHex(v.salt),
    verifier: toHex(v.verifier),
    iterations: v.iterations,
    createdAt: now,
  };
  const sealed = await sealRecord(key, 'guards', guard.userId, secret);
  const old = await db.get('guards', guard.userId);
  await db.put('guards', {
    ...(old ?? blankRow(guard.userId, guard.name)),
    name: guard.name || old?.name || '',
    hasPin: true,
    validUntil: now + VERIFIER_VALID_MS,
    failedCount: 0,
    lockedUntil: null,
    sealed,
  });
  return true;
}

/** Checks `pin` against the local verifier of `userId`, counting wrong PINs (BR-27-8). */
export async function verifyLocalPin(
  db: GateStore,
  key: CryptoKey | null,
  userId: number,
  pin: string,
  now: number,
): Promise<LocalPinResult> {
  const row = await db.get('guards', userId);
  const status = localPinStatus(row, now);
  if (!row || !key || status === 'NONE') return { ok: false, reason: 'NONE' };
  if (status === 'EXPIRED') {
    await db.put('guards', withoutVerifier(row));
    return { ok: false, reason: 'EXPIRED' };
  }
  if (status === 'LOCKED') return { ok: false, reason: 'LOCKED', lockedUntil: row.lockedUntil! };
  let secret: VerifierSecret;
  try {
    secret = await openRecord<VerifierSecret>(key, 'guards', userId, row.sealed!);
  } catch {
    // tampered or sealed with an old key: drop it (T27-32)
    await db.put('guards', withoutVerifier(row));
    return { ok: false, reason: 'NONE' };
  }
  const good = await checkPin(pin, {
    salt: fromHex(secret.salt),
    verifier: fromHex(secret.verifier),
    iterations: secret.iterations,
  });
  if (good) {
    if (row.failedCount || row.lockedUntil) await db.put('guards', afterLocalSuccess(row));
    return { ok: true };
  }
  const next = afterLocalFailure(row, now);
  await db.put('guards', next);
  if (next.lockedUntil !== null && now < next.lockedUntil)
    return { ok: false, reason: 'LOCKED', lockedUntil: next.lockedUntil };
  return { ok: false, reason: 'WRONG', attemptsLeft: LOCAL_MAX_FAILURES - next.failedCount };
}

/** Deletes the verifier of one guard (keeps the tile). */
export async function deleteVerifier(db: GateStore, userId: number): Promise<void> {
  const row = await db.get('guards', userId);
  if (row) await db.put('guards', withoutVerifier(row));
}

/**
 * Stores the tiles of `GET /gate/shift/guards` (names shown while the next list loads, BR-27-3). Guards that left the
 * list lose their row; a guard whose PIN was reset by the admin (`hasPin` false) loses the verifier.
 */
export async function rememberTiles(db: GateStore, tiles: GuardTile[]): Promise<void> {
  const keep = new Set(tiles.map(t => t.userId));
  await db.write(['guards'], async tx => {
    const rows = await tx.getAll('guards');
    for (const row of rows) if (!keep.has(row.userId)) await tx.delete('guards', row.userId);
    for (const tile of tiles) {
      const old = rows.find(r => r.userId === tile.userId);
      let row: GuardRecord = { ...(old ?? blankRow(tile.userId, tile.name)), name: tile.name };
      if (!tile.hasPin && row.sealed) row = withoutVerifier(row);
      await tx.put('guards', { ...row, hasPin: tile.hasPin });
    }
  });
}

/** Tiles known on this tablet (no photo, no roster facts), for the first paint and offline. */
export async function cachedTiles(db: GateStore): Promise<GuardTile[]> {
  const rows = await db.getAll('guards');
  return rows
    .map(r => ({
      userId: r.userId,
      name: r.name,
      photoUrl: null,
      hasPin: r.hasPin,
      pinLocked: false,
      rosteredNow: false,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** userId → local PIN status, for the relief guard tiles (BR-27-7). */
export async function localStatuses(db: GateStore, now: number): Promise<Map<number, LocalPinStatus>> {
  const rows = await db.getAll('guards');
  return new Map(rows.map(r => [r.userId, localPinStatus(r, now)]));
}

/** True when `pin` matches the stored verifier. Does not count failures (used after a server `PIN_INVALID`). */
export async function localPinMatches(
  db: GateStore,
  key: CryptoKey | null,
  userId: number,
  pin: string,
): Promise<boolean> {
  const row = await db.get('guards', userId);
  if (!row?.sealed || !key) return false;
  try {
    const s = await openRecord<VerifierSecret>(key, 'guards', userId, row.sealed);
    return await checkPin(pin, {
      salt: fromHex(s.salt),
      verifier: fromHex(s.verifier),
      iterations: s.iterations,
    });
  } catch {
    return false;
  }
}
