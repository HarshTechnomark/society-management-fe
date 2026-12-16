/**
 * BR-27-47 offline pass check on cached data only, on corrected time in the society timezone. It runs the same rules
 * as module 17 BR-17-30 / BR-17-31 (`passValidNow`) and answers with the online codes.
 *
 * QR: Ed25519 signature with `passPublicKey`, `s` = this society, `e` in the future, `p` cached with the same nonce,
 * `p` not revoked. Code: `SHA-256(offlineSalt + ':' + code)` equals a cached `codeHashOffline`. Then status, expiry,
 * window, `maxEntries` and `lastUsedDate`, counting the local admits of this tablet (`entriesUsedLocal`,
 * `lastUsedDateLocal`).
 */
import { offlineHash, verifyPassQr } from '@/lib/gate/crypto';
import type { CachedPass, RevokedPass } from '@/lib/gate/engine.types';
import type { QrPayload, Weekday } from '@/types/gate';
import { hhmmToMinutes, zonedDate, zonedMinutes, zonedToUtc, zonedWeekday } from './zoned';

export type PassCode =
  'PASS_INVALID' | 'PASS_NOT_VALID_NOW' | 'PASS_USED' | 'PASS_EXPIRED' | 'PASS_CANCELLED';

export type PassCheckResult =
  | { ok: true; pass: CachedPass }
  | { ok: false; code: PassCode; pass?: CachedPass }
  /** Ed25519 is missing (QR) or there is no salt (code): the pass can only be checked online. */
  | { ok: false; code: 'ONLINE_ONLY' };

export type PassInput = { qrToken: string } | { code: string };

export interface PassCheckContext {
  passes: readonly CachedPass[];
  revokedPassIds: readonly number[];
  /** Cancelled passes with their code hash: a code of a cancelled pass says "cancelled", not "not valid". */
  revokedPasses?: readonly RevokedPass[];
  societyId: number;
  offlineSalt: string | null;
  passPublicKey: string | null;
  /** Corrected now (ms). */
  now: number;
  timezone: string;
  graceMinutes: number;
}

export interface PassCheckDeps {
  verifyQr: (token: string, key: string) => Promise<QrPayload | false | null>;
  hash: (salt: string, value: string) => Promise<string>;
}
const defaultDeps: PassCheckDeps = { verifyQr: verifyPassQr, hash: offlineHash };

const WEEKDAYS: Weekday[] = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
const MIN = 60_000;

/** The later of the server and local "last used" dates. */
const lastUsedOf = (p: CachedPass): string | null =>
  [p.lastUsedDate, p.lastUsedDateLocal]
    .filter((d): d is string => !!d)
    .sort()
    .pop() ?? null;

/** Expiry instant (BR-17-30): `validUntil`, or `endDate` 23:59:59 society time. */
export function passExpiryMs(p: CachedPass, tz: string): number | null {
  if (p.passType === 'ONE_TIME') return p.validUntil ? Date.parse(p.validUntil) : null;
  return p.endDate ? zonedToUtc(p.endDate, '23:59:59', tz) : null;
}

/** BR-17-31 on a cached pass. */
export function passValidAt(
  p: CachedPass,
  now: number,
  tz: string,
  graceMinutes: number,
): { ok: true } | { ok: false; code: Exclude<PassCode, 'PASS_INVALID'> } {
  if (p.status === 'CANCELLED') return { ok: false, code: 'PASS_CANCELLED' };
  if (p.status === 'EXPIRED') return { ok: false, code: 'PASS_EXPIRED' };
  if (p.status === 'USED') return { ok: false, code: 'PASS_USED' };
  const expiry = passExpiryMs(p, tz);
  if (expiry !== null && now > expiry) return { ok: false, code: 'PASS_EXPIRED' };
  if (p.passType === 'ONE_TIME') {
    const used = (p.entriesUsed ?? 0) + (p.entriesUsedLocal ?? 0);
    if (used >= (p.maxEntries ?? 1)) return { ok: false, code: 'PASS_USED' };
    if (p.validFrom && now < Date.parse(p.validFrom) - graceMinutes * MIN)
      return { ok: false, code: 'PASS_NOT_VALID_NOW' };
    return { ok: true };
  }
  const today = zonedDate(now, tz);
  if (p.startDate && today < p.startDate) return { ok: false, code: 'PASS_NOT_VALID_NOW' };
  if (lastUsedOf(p) === today) return { ok: false, code: 'PASS_USED' };
  const minutes = zonedMinutes(now, tz);
  const day = WEEKDAYS[zonedWeekday(now, tz) - 1];
  const inDay = !p.daysOfWeek || p.daysOfWeek.includes(day);
  const inWindow =
    !p.windowStart ||
    !p.windowEnd ||
    (minutes >= hhmmToMinutes(p.windowStart) - graceMinutes && minutes <= hhmmToMinutes(p.windowEnd) + 0.999);
  if (!inDay || !inWindow) return { ok: false, code: 'PASS_NOT_VALID_NOW' };
  return { ok: true };
}

/** Finds the cached pass of a QR token or code, then applies the BR-17-31 rules. */
export async function checkPassOffline(
  input: PassInput,
  ctx: PassCheckContext,
  deps: PassCheckDeps = defaultDeps,
): Promise<PassCheckResult> {
  let pass: CachedPass | undefined;
  if ('qrToken' in input) {
    if (!ctx.passPublicKey) return { ok: false, code: 'ONLINE_ONLY' };
    const q = await deps.verifyQr(input.qrToken.trim(), ctx.passPublicKey);
    if (q === null) return { ok: false, code: 'ONLINE_ONLY' };
    if (!q || q.s !== ctx.societyId) return { ok: false, code: 'PASS_INVALID' };
    pass = ctx.passes.find(p => p.id === q.p);
    // a signed QR of this society whose pass was cancelled since
    if (!pass && ctx.revokedPassIds.includes(q.p)) return { ok: false, code: 'PASS_CANCELLED' };
    if (!pass || pass.qrNonce !== q.n) return { ok: false, code: 'PASS_INVALID' };
    if (ctx.revokedPassIds.includes(pass.id)) return { ok: false, code: 'PASS_CANCELLED', pass };
    if (q.e * 1000 <= ctx.now) return { ok: false, code: 'PASS_EXPIRED', pass };
  } else {
    if (!/^\d{6}$/.test(input.code)) return { ok: false, code: 'PASS_INVALID' };
    if (!ctx.offlineSalt) return { ok: false, code: 'ONLINE_ONLY' };
    const h = await deps.hash(ctx.offlineSalt, input.code);
    const matches = ctx.passes.filter(p => p.codeHashOffline === h);
    pass = matches.find(p => p.status === 'ACTIVE') ?? matches.sort((a, b) => b.id - a.id)[0];
    if (!pass) {
      const cancelled = ctx.revokedPasses?.some(r => !!r.codeHashOffline && r.codeHashOffline === h);
      return { ok: false, code: cancelled ? 'PASS_CANCELLED' : 'PASS_INVALID' };
    }
    if (ctx.revokedPassIds.includes(pass.id)) return { ok: false, code: 'PASS_CANCELLED', pass };
  }
  const check = passValidAt(pass, ctx.now, ctx.timezone, ctx.graceMinutes);
  return check.ok ? { ok: true, pass } : { ok: false, code: check.code, pass };
}

/** BR-17-33 on the tablet: 10 wrong codes within 5 minutes block code entry for 5 minutes. */
export const CODE_FAIL_LIMIT = 10;
export const CODE_FAIL_WINDOW_MS = 5 * MIN;
export const CODE_LOCK_MS = 5 * MIN;

/** Milliseconds left in the lock, or 0 when code entry is open. `failures` are the times of wrong codes. */
export function codeLockLeft(failures: readonly number[], now: number): number {
  const recent = failures.filter(t => now - t < CODE_FAIL_WINDOW_MS + CODE_LOCK_MS).sort((a, b) => a - b);
  for (let i = 0; i + CODE_FAIL_LIMIT - 1 < recent.length; i++) {
    const tenth = recent[i + CODE_FAIL_LIMIT - 1];
    if (tenth - recent[i] < CODE_FAIL_WINDOW_MS) {
      const until = tenth + CODE_LOCK_MS;
      if (until > now) return until - now;
    }
  }
  return 0;
}

/** The pass id inside a QR token without checking the signature (to label a queued admit in Inside Now). */
export function passIdOfToken(token: string): number | null {
  const body = token.split('.')[0];
  if (!body) return null;
  try {
    const b64 = body.replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4))) as { p?: unknown };
    return Number.isInteger(json.p) ? (json.p as number) : null;
  } catch {
    return null;
  }
}
