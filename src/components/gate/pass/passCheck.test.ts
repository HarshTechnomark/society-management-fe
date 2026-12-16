import { describe, expect, it } from 'vitest';
import { offlineHash } from '@/lib/gate/crypto';
import type { CachedPass } from '@/lib/gate/engine.types';
import {
  checkPassOffline,
  codeLockLeft,
  passIdOfToken,
  passValidAt,
  type PassCheckContext,
} from './passCheck';
import { zonedDate, zonedMinutes, zonedToUtc, zonedWeekday } from './zoned';

const TZ = 'Asia/Kolkata';
const b64url = (b: Uint8Array) => Buffer.from(b).toString('base64url');

async function keys() {
  const kp = (await crypto.subtle.generateKey({ name: 'Ed25519' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const spki = Buffer.from(await crypto.subtle.exportKey('spki', kp.publicKey)).toString('base64');
  const sign = async (payload: object) => {
    const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
    const sig = new Uint8Array(
      await crypto.subtle.sign({ name: 'Ed25519' }, kp.privateKey, new TextEncoder().encode(body)),
    );
    return `${body}.${b64url(sig)}`;
  };
  return { spki, sign };
}

const pass = (p: Partial<CachedPass>): CachedPass => ({
  id: 41,
  passType: 'ONE_TIME',
  unitId: 7,
  visitorName: 'Anil Shah',
  visitorType: 'GUEST',
  codeHashOffline: '',
  qrNonce: 'nonce-1',
  validFrom: '2026-12-16T04:30:00.000Z',
  validUntil: '2026-12-16T16:30:00.000Z',
  maxEntries: 1,
  entriesUsed: 0,
  guestCount: 2,
  startDate: null,
  endDate: null,
  daysOfWeek: null,
  windowStart: null,
  windowEnd: null,
  lastUsedDate: null,
  status: 'ACTIVE',
  entriesUsedLocal: 0,
  lastUsedDateLocal: null,
  ...p,
});

// 2026-12-16 (Wednesday) 12:00 IST
const NOW = Date.parse('2026-12-16T06:30:00.000Z');

describe('society-time helpers', () => {
  it('reads date, minutes and weekday in the zone and converts back', () => {
    expect(zonedDate(NOW, TZ)).toBe('2026-12-16');
    expect(zonedMinutes(NOW, TZ)).toBe(12 * 60);
    expect(zonedWeekday(NOW, TZ)).toBe(3);
    expect(new Date(zonedToUtc('2026-12-16', '23:59:59', TZ)).toISOString()).toBe('2026-12-16T18:29:59.000Z');
    expect(new Date(zonedToUtc('2026-07-01', '10:00', 'Europe/London')).toISOString()).toBe(
      '2026-07-01T09:00:00.000Z',
    );
  });
});

describe('offline pass check (BR-27-47)', () => {
  it('QR: valid signature, society, nonce, expiry, revocation', async () => {
    const { spki, sign } = await keys();
    const e = Math.floor(Date.parse('2026-12-16T16:30:00Z') / 1000);
    const ctx: PassCheckContext = {
      passes: [pass({})],
      revokedPassIds: [],
      societyId: 2,
      offlineSalt: 's',
      passPublicKey: spki,
      now: NOW,
      timezone: TZ,
      graceMinutes: 15,
    };
    const good = await sign({ p: 41, s: 2, n: 'nonce-1', e });
    expect(await checkPassOffline({ qrToken: good }, ctx)).toMatchObject({ ok: true, pass: { id: 41 } });
    // forged: payload changed after signing
    const [, sig] = good.split('.');
    const forged = `${b64url(new TextEncoder().encode(JSON.stringify({ p: 41, s: 2, n: 'nonce-1', e: e + 999 })))}.${sig}`;
    expect(await checkPassOffline({ qrToken: forged }, ctx)).toEqual({ ok: false, code: 'PASS_INVALID' });
    expect(await checkPassOffline({ qrToken: await sign({ p: 41, s: 3, n: 'nonce-1', e }) }, ctx)).toEqual({
      ok: false,
      code: 'PASS_INVALID',
    });
    expect(await checkPassOffline({ qrToken: await sign({ p: 41, s: 2, n: 'rotated', e }) }, ctx)).toEqual({
      ok: false,
      code: 'PASS_INVALID',
    });
    expect(await checkPassOffline({ qrToken: await sign({ p: 99, s: 2, n: 'nonce-1', e }) }, ctx)).toEqual({
      ok: false,
      code: 'PASS_INVALID',
    });
    expect(
      await checkPassOffline({ qrToken: await sign({ p: 41, s: 2, n: 'nonce-1', e: NOW / 1000 - 1 }) }, ctx),
    ).toMatchObject({ ok: false, code: 'PASS_EXPIRED' });
    expect(await checkPassOffline({ qrToken: good }, { ...ctx, revokedPassIds: [41] })).toMatchObject({
      ok: false,
      code: 'PASS_CANCELLED',
    });
    expect(passIdOfToken(good)).toBe(41);
  });

  it('a pass cancelled since (removed from the cache) says cancelled, by code and by QR', async () => {
    const { spki, sign } = await keys();
    const salt = 'salt-x';
    const hash = await offlineHash(salt, '482913');
    const ctx: PassCheckContext = {
      passes: [],
      revokedPassIds: [41],
      revokedPasses: [{ passId: 41, codeHashOffline: hash }],
      societyId: 2,
      offlineSalt: salt,
      passPublicKey: spki,
      now: NOW,
      timezone: TZ,
      graceMinutes: 15,
    };
    expect(await checkPassOffline({ code: '482913' }, ctx)).toEqual({ ok: false, code: 'PASS_CANCELLED' });
    expect(await checkPassOffline({ code: '111111' }, ctx)).toEqual({ ok: false, code: 'PASS_INVALID' });
    const e = Math.floor(Date.parse('2026-12-16T16:30:00Z') / 1000);
    const qr = await sign({ p: 41, s: 2, n: 'nonce-1', e });
    expect(await checkPassOffline({ qrToken: qr }, ctx)).toEqual({ ok: false, code: 'PASS_CANCELLED' });
  });

  it('QR without Ed25519 in the browser: online only', async () => {
    const r = await checkPassOffline(
      { qrToken: 'a.b' },
      {
        passes: [],
        revokedPassIds: [],
        societyId: 2,
        offlineSalt: 's',
        passPublicKey: 'pk',
        now: NOW,
        timezone: TZ,
        graceMinutes: 0,
      },
      { verifyQr: async () => null, hash: offlineHash },
    );
    expect(r).toEqual({ ok: false, code: 'ONLINE_ONLY' });
  });

  it('code: SHA-256(salt:code) match, then the use rules with local counters', async () => {
    const salt = 'salt-x';
    const hash = await offlineHash(salt, '482913');
    const ctx: PassCheckContext = {
      passes: [pass({ codeHashOffline: hash })],
      revokedPassIds: [],
      societyId: 2,
      offlineSalt: salt,
      passPublicKey: null,
      now: NOW,
      timezone: TZ,
      graceMinutes: 15,
    };
    expect(await checkPassOffline({ code: '482913' }, ctx)).toMatchObject({ ok: true });
    expect(await checkPassOffline({ code: '000000' }, ctx)).toEqual({ ok: false, code: 'PASS_INVALID' });
    expect(await checkPassOffline({ code: '12' }, ctx)).toEqual({ ok: false, code: 'PASS_INVALID' });
    expect(await checkPassOffline({ code: '482913' }, { ...ctx, offlineSalt: null })).toEqual({
      ok: false,
      code: 'ONLINE_ONLY',
    });
    const usedHere = { ...ctx, passes: [pass({ codeHashOffline: hash, entriesUsedLocal: 1 })] };
    expect(await checkPassOffline({ code: '482913' }, usedHere)).toMatchObject({
      ok: false,
      code: 'PASS_USED',
    });
  });

  it('one-time window with grace, status and expiry', () => {
    const p = pass({ validFrom: '2026-12-16T07:00:00.000Z' });
    expect(passValidAt(p, NOW, TZ, 15)).toEqual({ ok: false, code: 'PASS_NOT_VALID_NOW' });
    expect(passValidAt(p, NOW, TZ, 30)).toEqual({ ok: true });
    expect(passValidAt(pass({ status: 'CANCELLED' }), NOW, TZ, 0)).toEqual({
      ok: false,
      code: 'PASS_CANCELLED',
    });
    expect(passValidAt(pass({ validUntil: '2026-12-16T06:00:00Z' }), NOW, TZ, 0)).toEqual({
      ok: false,
      code: 'PASS_EXPIRED',
    });
    expect(passValidAt(pass({ maxEntries: 3, entriesUsed: 2, entriesUsedLocal: 1 }), NOW, TZ, 0)).toEqual({
      ok: false,
      code: 'PASS_USED',
    });
  });

  it('recurring: days, daily window, used today (server or this tablet)', () => {
    const r = pass({
      passType: 'RECURRING',
      validFrom: null,
      validUntil: null,
      maxEntries: null,
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      daysOfWeek: ['MON', 'WED', 'FRI'],
      windowStart: '11:00',
      windowEnd: '13:00',
    });
    expect(passValidAt(r, NOW, TZ, 0)).toEqual({ ok: true });
    expect(passValidAt({ ...r, daysOfWeek: ['TUE'] }, NOW, TZ, 0).ok).toBe(false);
    expect(passValidAt({ ...r, windowStart: '12:30', windowEnd: '14:00' }, NOW, TZ, 0).ok).toBe(false);
    expect(passValidAt({ ...r, windowStart: '12:30', windowEnd: '14:00' }, NOW, TZ, 30).ok).toBe(true);
    expect(passValidAt({ ...r, lastUsedDateLocal: '2026-12-16' }, NOW, TZ, 0)).toEqual({
      ok: false,
      code: 'PASS_USED',
    });
    expect(passValidAt({ ...r, startDate: '2026-12-20' }, NOW, TZ, 0).ok).toBe(false);
    expect(passValidAt({ ...r, endDate: '2026-12-15' }, NOW, TZ, 0)).toEqual({
      ok: false,
      code: 'PASS_EXPIRED',
    });
  });

  it('blocks code entry after 10 wrong codes in 5 minutes, for 5 minutes', () => {
    const t0 = NOW;
    const nine = Array.from({ length: 9 }, (_, i) => t0 + i * 1000);
    expect(codeLockLeft(nine, t0 + 10_000)).toBe(0);
    const ten = [...nine, t0 + 9000];
    expect(codeLockLeft(ten, t0 + 10_000)).toBe(5 * 60_000 - 1000);
    expect(codeLockLeft(ten, t0 + 9000 + 5 * 60_000)).toBe(0);
    const spread = Array.from({ length: 10 }, (_, i) => t0 + i * 40_000);
    expect(codeLockLeft(spread, t0 + 400_000)).toBe(0);
  });
});
