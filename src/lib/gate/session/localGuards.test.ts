import { describe, expect, it } from 'vitest';
import { generateDataKey } from '../crypto';
import { memoryGateStore, type GuardRecord } from '../db';
import {
  afterLocalFailure,
  cachedTiles,
  deleteVerifier,
  LOCAL_LOCK_MS,
  localPinMatches,
  localPinStatus,
  localStatuses,
  rememberTiles,
  saveVerifier,
  VERIFIER_VALID_MS,
  verifyLocalPin,
} from './localGuards';

const T0 = Date.UTC(2026, 11, 16, 8, 0, 0);
const row = (p: Partial<GuardRecord> = {}): GuardRecord => ({
  userId: 31,
  name: 'Ravi',
  hasPin: true,
  validUntil: T0 + VERIFIER_VALID_MS,
  failedCount: 0,
  lockedUntil: null,
  sealed: { iv: new Uint8Array(12), ct: new ArrayBuffer(16) },
  ...p,
});
const tile = (userId: number, name: string, hasPin = true) => ({
  userId,
  name,
  photoUrl: null,
  hasPin,
  pinLocked: false,
  rosteredNow: false,
});

describe('pure rules', () => {
  it('status: none, ready, locked, expired', () => {
    expect(localPinStatus(undefined, T0)).toBe('NONE');
    expect(localPinStatus(row({ sealed: undefined }), T0)).toBe('NONE');
    expect(localPinStatus(row(), T0)).toBe('READY');
    expect(localPinStatus(row({ lockedUntil: T0 + 1 }), T0)).toBe('LOCKED');
    expect(localPinStatus(row(), T0 + VERIFIER_VALID_MS)).toBe('EXPIRED');
  });

  it('the fifth wrong PIN locks for 15 minutes; a passed lock starts again', () => {
    let r = row();
    for (let i = 0; i < 4; i += 1) r = afterLocalFailure(r, T0);
    expect(r.failedCount).toBe(4);
    expect(r.lockedUntil).toBeNull();
    r = afterLocalFailure(r, T0);
    expect(r.lockedUntil).toBe(T0 + LOCAL_LOCK_MS);
    r = afterLocalFailure(r, T0 + LOCAL_LOCK_MS);
    expect(r).toMatchObject({ failedCount: 1, lockedUntil: null });
  });
});

describe('local PIN verifier on the guards store (T27-30)', () => {
  it('saves an encrypted verifier and checks it', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    expect(await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0)).toBe(true);
    const stored = await db.get('guards', 31);
    expect(stored).toMatchObject({ hasPin: true, validUntil: T0 + VERIFIER_VALID_MS, failedCount: 0 });
    expect(JSON.stringify(stored)).not.toContain('2580');
    expect(await verifyLocalPin(db, key, 31, '2580', T0 + 1000)).toEqual({ ok: true });
    expect(await localPinMatches(db, key, 31, '2580')).toBe(true);
    expect(await localPinMatches(db, key, 31, '1111')).toBe(false);
  });

  it('5 wrong PINs lock it, across a restart (same database), until 15 minutes pass', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    for (let i = 1; i <= 4; i += 1)
      expect(await verifyLocalPin(db, key, 31, '9999', T0)).toEqual({
        ok: false,
        reason: 'WRONG',
        attemptsLeft: 5 - i,
      });
    expect(await verifyLocalPin(db, key, 31, '9999', T0)).toEqual({
      ok: false,
      reason: 'LOCKED',
      lockedUntil: T0 + LOCAL_LOCK_MS,
    });
    // a "restart": nothing in memory, the row carries the lock
    expect((await db.get('guards', 31))?.lockedUntil).toBe(T0 + LOCAL_LOCK_MS);
    expect((await verifyLocalPin(db, key, 31, '2580', T0 + 60_000)).ok).toBe(false);
    expect(await verifyLocalPin(db, key, 31, '2580', T0 + LOCAL_LOCK_MS)).toEqual({ ok: true });
    expect((await db.get('guards', 31))?.failedCount).toBe(0);
  });

  it('a verifier older than 7 days is rejected and deleted', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    expect(await verifyLocalPin(db, key, 31, '2580', T0 + VERIFIER_VALID_MS)).toEqual({
      ok: false,
      reason: 'EXPIRED',
    });
    expect((await db.get('guards', 31))?.sealed).toBeUndefined();
    expect(await verifyLocalPin(db, key, 31, '2580', T0)).toEqual({ ok: false, reason: 'NONE' });
  });

  it('no key, no row, a tampered or foreign-key row → NONE', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    expect(await saveVerifier(db, null, { userId: 31, name: 'Ravi' }, '2580', T0)).toBe(false);
    expect(await verifyLocalPin(db, key, 31, '2580', T0)).toEqual({ ok: false, reason: 'NONE' });
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    expect(await verifyLocalPin(db, null, 31, '2580', T0)).toEqual({ ok: false, reason: 'NONE' });
    const other = await generateDataKey();
    expect(await verifyLocalPin(db, other, 31, '2580', T0)).toEqual({ ok: false, reason: 'NONE' });
    expect((await db.get('guards', 31))?.sealed).toBeUndefined();
  });

  it('deleteVerifier keeps the tile', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    await deleteVerifier(db, 31);
    expect(await db.get('guards', 31)).toMatchObject({ userId: 31, name: 'Ravi', validUntil: null });
    await deleteVerifier(db, 99);
  });
});

describe('guard tiles cache', () => {
  it('remembers tiles, drops guards that left, drops the verifier of a reset PIN', async () => {
    const db = memoryGateStore();
    const key = await generateDataKey();
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    await saveVerifier(db, key, { userId: 32, name: 'Suresh' }, '2580', T0);
    await rememberTiles(db, [tile(31, 'Ravi Kumar'), tile(32, 'Suresh', false), tile(33, 'Anil', false)]);
    expect((await cachedTiles(db)).map(t => [t.name, t.hasPin])).toEqual([
      ['Anil', false],
      ['Ravi Kumar', true],
      ['Suresh', false],
    ]);
    const st = await localStatuses(db, T0);
    expect([st.get(31), st.get(32), st.get(33)]).toEqual(['READY', 'NONE', 'NONE']);
    await rememberTiles(db, [tile(33, 'Anil')]);
    expect((await cachedTiles(db)).map(t => t.userId)).toEqual([33]);
  });
});
