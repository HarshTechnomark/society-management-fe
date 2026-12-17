/**
 * Shift login (spec 27 BR-27-3 to 27-5, BR-27-9): `POST /gate/shift/login` with the guard's tile, PIN and language,
 * the takeover retry, the first-time mobile OTP (module 02, `purpose LOGIN`; the gate host makes it `clientApp GATE`)
 * followed by `POST /gate/shift/pin`, and the local verifier saved after every online login.
 *
 * The PIN is passed in, used for the request and the verifier, and never stored (BR-27-4). Callers drop their copy
 * as soon as the returned promise settles.
 */
import { ApiError } from '@/lib/apiClient';
import type { UiLocale } from '@/lib/i18n';
import { authService } from '@/services/auth.service';
import { gateShiftService } from '@/services/gate/shift.service';
import type { OtpChallenge, SignInResult, SignupVerified } from '@/types/auth';
import type { GateLanguage, ShiftLoginResult } from '@/types/gate';
import { gateSignals } from '../api';
import { gateConnectivity } from '../connectivity';
import type { GateEngine } from '../engine.types';
import { deleteVerifier, localPinMatches, saveVerifier } from './localGuards';
import { handoverInbox } from '../records/handoverInbox';

export const languageOf = (locale: UiLocale): GateLanguage => locale.slice(0, 2) as GateLanguage;

export type LoginFailure =
  | { kind: 'WRONG_PIN'; attemptsLeft: number | null }
  | { kind: 'PIN_LOCKED'; lockedUntil: number | null }
  | { kind: 'TAKEOVER' }
  | { kind: 'NEED_OTP' }
  | { kind: 'NOT_ALLOWED' }
  | { kind: 'OFFLINE' }
  | { kind: 'REVOKED' }
  | { kind: 'NOT_PAIRED' }
  | { kind: 'OTHER'; code: string; requestId?: string };

const numberDetail = (e: ApiError, field: string, key: string): number | null => {
  const v = e.entry(field)?.[key];
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v !== '' && !Number.isNaN(Number(v))) return Number(v);
  return null;
};

/** Pure: an error of the login route → what the screen shows. */
export function loginFailureOf(e: unknown): LoginFailure {
  if (!(e instanceof ApiError)) return { kind: 'OTHER', code: 'UNKNOWN_ERROR' };
  if (e.status === 0) return { kind: 'OFFLINE' };
  switch (e.code) {
    case 'PIN_INVALID':
      return { kind: 'WRONG_PIN', attemptsLeft: numberDetail(e, 'pin', 'attemptsLeft') };
    case 'PIN_LOCKED': {
      const raw = e.entry('pin')?.lockedUntil;
      const at = typeof raw === 'string' ? Date.parse(raw) : NaN;
      return { kind: 'PIN_LOCKED', lockedUntil: Number.isNaN(at) ? null : at };
    }
    case 'GUARD_ON_DUTY_ELSEWHERE':
      return { kind: 'TAKEOVER' };
    case 'PIN_NOT_SET':
      return { kind: 'NEED_OTP' };
    case 'NOT_A_GUARD':
    case 'GUARD_NOT_ELIGIBLE':
    case 'PERMISSION_DENIED':
      return { kind: 'NOT_ALLOWED' };
    case 'DEVICE_REVOKED':
    case 'SOCIETY_CLOSED':
      return { kind: 'REVOKED' };
    case 'DEVICE_NOT_PAIRED':
      return { kind: 'NOT_PAIRED' };
    default:
      return { kind: 'OTHER', code: e.code, requestId: e.requestId };
  }
}

/** Minutes left of a server or local lock, at least 1. */
export const minutesLeft = (until: number | null, now: number): number =>
  until === null ? 15 : Math.max(1, Math.ceil((until - now) / 60_000));

export interface LoginInput {
  userId: number;
  pin: string;
  language: GateLanguage;
  takeOver?: boolean;
  gateNodeId?: number;
}

export type LoginOutcome = { ok: true; result: ShiftLoginResult } | { ok: false; failure: LoginFailure };

export interface LoginDeps {
  login: typeof gateShiftService.login;
  now: () => number;
}
const loginDeps: LoginDeps = {
  login: body => gateShiftService.login(body),
  now: () => Date.now(),
};

/**
 * One login attempt. On success the local verifier is replaced (BR-27-9) and a session block of the fetch layer is
 * lifted. A wrong PIN that matches the local verifier means the PIN was changed: the verifier is deleted.
 */
export async function shiftSignIn(
  engine: GateEngine,
  input: LoginInput,
  deps: Partial<LoginDeps> = {},
): Promise<LoginOutcome> {
  const d = { ...loginDeps, ...deps };
  try {
    const result = await d.login({
      userId: input.userId,
      pin: input.pin,
      language: input.language,
      ...(input.takeOver ? { takeOver: true } : {}),
      ...(input.gateNodeId ? { gateNodeId: input.gateNodeId } : {}),
    });
    try {
      const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
      await saveVerifier(db, key, { userId: result.me.id, name: result.me.name }, input.pin, d.now());
    } catch {
      /* the verifier is a convenience: the shift has started anyway */
    }
    if (gateConnectivity.getFacts().blocked === 'SESSION') gateConnectivity.unblock();
    // 27.7: the handover summary is answered only here; keep it for the incoming guard (D26)
    void handoverInbox.capture(engine, result).catch(() => undefined);
    return { ok: true, result };
  } catch (e) {
    const failure = loginFailureOf(e);
    if (failure.kind === 'WRONG_PIN') {
      try {
        const [db, key] = await Promise.all([engine.db(), engine.dataKey()]);
        if (await localPinMatches(db, key, input.userId, input.pin)) await deleteVerifier(db, input.userId);
      } catch {
        /* nothing stored */
      }
    }
    // the login route does not raise signals (recover: false): do it here so the shell moves
    if (e instanceof ApiError && (failure.kind === 'REVOKED' || failure.kind === 'NOT_PAIRED')) {
      const signal =
        failure.kind === 'NOT_PAIRED'
          ? 'notPaired'
          : e.code === 'SOCIETY_CLOSED'
            ? 'societyClosed'
            : 'revoked';
      gateConnectivity.block(
        failure.kind === 'NOT_PAIRED'
          ? 'NOT_PAIRED'
          : e.code === 'SOCIETY_CLOSED'
            ? 'SOCIETY_CLOSED'
            : 'REVOKED',
      );
      gateSignals.emit(signal, e);
    }
    return { ok: false, failure };
  }
}

// ------------------------------------------------------------------ first-time sign-in (hasPin = false)

/** Module 02 `normaliseMobile`: spaces, hyphens and the +91 / 91 / 0 prefix removed. */
export function normaliseMobile(input: string): string {
  let s = input.replace(/[\s-]/g, '');
  if (s.startsWith('+91')) s = s.slice(3);
  else if (s.length === 12 && s.startsWith('91')) s = s.slice(2);
  else if (s.length === 11 && s.startsWith('0')) s = s.slice(1);
  return s;
}
export const isValidMobile = (mobile: string): boolean => /^[6-9]\d{9}$/.test(normaliseMobile(mobile));

export type OtpErrorKey =
  | 'gate.auth.error.otpWrong'
  | 'gate.auth.error.otpExpired'
  | 'gate.auth.error.tooMany'
  | 'gate.auth.error.offline'
  | 'gate.auth.error.notAllowed'
  | 'gate.auth.error.pinWeak'
  | 'gate.auth.error.otherPerson'
  | 'gate.auth.error.generic';

/** Pure: an OTP / PIN setup error → message key. */
export function otpErrorKey(e: unknown): OtpErrorKey {
  if (e instanceof OtherPersonError) return 'gate.auth.error.otherPerson';
  if (!(e instanceof ApiError)) return 'gate.auth.error.generic';
  if (e.status === 0) return 'gate.auth.error.offline';
  if (e.code === 'OTP_INVALID') return 'gate.auth.error.otpWrong';
  if (e.code === 'OTP_EXPIRED') return 'gate.auth.error.otpExpired';
  if (e.status === 429) return 'gate.auth.error.tooMany';
  if (e.code === 'PIN_TOO_WEAK') return 'gate.auth.error.pinWeak';
  if (
    e.code === 'LOGIN_METHOD_NOT_ALLOWED' ||
    e.code === 'NOT_A_GUARD' ||
    e.code === 'GUARD_NOT_ELIGIBLE' ||
    e.code === 'PERMISSION_DENIED' ||
    e.code === 'PIN_SETUP_NEEDS_OTP'
  )
    return 'gate.auth.error.notAllowed';
  return 'gate.auth.error.generic';
}

/** The OTP signed in somebody other than the guard of the tile. */
export class OtherPersonError extends Error {
  constructor() {
    super('OTP user is not the guard of the tile');
    this.name = 'OtherPersonError';
  }
}
/** The OTP sign-in needs a step the gate does not offer (MFA, app choice). */
export class SignInStepError extends ApiError {
  constructor() {
    super(403, 'LOGIN_METHOD_NOT_ALLOWED', 'Sign-in step not available on the gate');
  }
}

export interface OtpDeps {
  sendOtp: (mobile: string) => Promise<OtpChallenge>;
  verifyOtp: (challengeId: string, code: string) => Promise<SignInResult | SignupVerified>;
  setPin: typeof gateShiftService.setPin;
}
const otpDeps: OtpDeps = {
  sendOtp: mobile => authService.sendOtp(mobile, 'LOGIN'),
  verifyOtp: (id, code) => authService.verifyOtp(id, code),
  setPin: body => gateShiftService.setPin(body),
};

export const sendLoginOtp = (mobile: string, deps: Partial<OtpDeps> = {}) =>
  ({ ...otpDeps, ...deps }).sendOtp(normaliseMobile(mobile));

/** Verifies the code; the new session must belong to the guard of the tile. */
export async function verifyLoginOtp(
  challengeId: string,
  code: string,
  userId: number,
  deps: Partial<OtpDeps> = {},
): Promise<void> {
  const r = await { ...otpDeps, ...deps }.verifyOtp(challengeId, code);
  if (r.status !== 'SIGNED_IN') throw new SignInStepError();
  if (r.me.user.id !== userId) throw new OtherPersonError();
}

/** `POST /gate/shift/pin` under the OTP session (the PIN is sent twice, as the route asks). */
export const setFirstPin = (pin: string, deps: Partial<OtpDeps> = {}) =>
  ({ ...otpDeps, ...deps }).setPin({ pin, confirmPin: pin });
