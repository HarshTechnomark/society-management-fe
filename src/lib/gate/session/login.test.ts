import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { gateSignals } from '../api';
import { gateConnectivity } from '../connectivity';
import { createFakeEngine } from '../fakeEngine';
import { saveVerifier, verifyLocalPin } from './localGuards';
import {
  isValidMobile,
  languageOf,
  loginFailureOf,
  minutesLeft,
  normaliseMobile,
  OtherPersonError,
  otpErrorKey,
  sendLoginOtp,
  setFirstPin,
  shiftSignIn,
  verifyLoginOtp,
} from './login';
import { loginResult } from './testUtils';

const T0 = Date.UTC(2026, 11, 16, 8);
const pinErr = (left: number) =>
  new ApiError(401, 'PIN_INVALID', 'x', [{ field: 'pin', message: 'Wrong PIN', attemptsLeft: left }]);

afterEach(() => gateConnectivity.unblock());

describe('loginFailureOf', () => {
  it('maps every login answer', () => {
    expect(loginFailureOf(pinErr(2))).toEqual({ kind: 'WRONG_PIN', attemptsLeft: 2 });
    expect(
      loginFailureOf(
        new ApiError(429, 'PIN_LOCKED', 'x', [
          { field: 'pin', message: 'Locked', lockedUntil: '2026-12-16T08:15:00.000Z' },
        ]),
      ),
    ).toEqual({ kind: 'PIN_LOCKED', lockedUntil: Date.parse('2026-12-16T08:15:00.000Z') });
    expect(loginFailureOf(new ApiError(429, 'PIN_LOCKED', 'x'))).toEqual({
      kind: 'PIN_LOCKED',
      lockedUntil: null,
    });
    expect(loginFailureOf(new ApiError(409, 'GUARD_ON_DUTY_ELSEWHERE', 'x')).kind).toBe('TAKEOVER');
    expect(loginFailureOf(new ApiError(409, 'PIN_NOT_SET', 'x')).kind).toBe('NEED_OTP');
    expect(loginFailureOf(new ApiError(403, 'NOT_A_GUARD', 'x')).kind).toBe('NOT_ALLOWED');
    expect(loginFailureOf(new ApiError(0, 'NETWORK_ERROR', 'x')).kind).toBe('OFFLINE');
    expect(loginFailureOf(new ApiError(401, 'DEVICE_REVOKED', 'x')).kind).toBe('REVOKED');
    expect(loginFailureOf(new ApiError(401, 'DEVICE_NOT_PAIRED', 'x')).kind).toBe('NOT_PAIRED');
    expect(loginFailureOf(new ApiError(500, 'INTERNAL', 'x', undefined, 'req-1'))).toEqual({
      kind: 'OTHER',
      code: 'INTERNAL',
      requestId: 'req-1',
    });
    expect(loginFailureOf('boom')).toEqual({ kind: 'OTHER', code: 'UNKNOWN_ERROR' });
  });

  it('helpers', () => {
    expect(languageOf('hi-IN')).toBe('hi');
    expect(minutesLeft(T0 + 14 * 60_000 + 1, T0)).toBe(15);
    expect(minutesLeft(T0 - 5, T0)).toBe(1);
    expect(minutesLeft(null, T0)).toBe(15);
    expect(normaliseMobile('+91 98765-43210')).toBe('9876543210');
    expect(normaliseMobile('09876543210')).toBe('9876543210');
    expect(isValidMobile('919876543210')).toBe(true);
    expect(isValidMobile('5876543210')).toBe(false);
  });
});

describe('shiftSignIn', () => {
  it('logs in with the PIN and language, saves the local verifier, lifts a session block', async () => {
    const engine = createFakeEngine();
    gateConnectivity.block('SESSION');
    const login = vi.fn().mockResolvedValue(loginResult());
    const r = await shiftSignIn(
      engine,
      { userId: 31, pin: '2580', language: 'hi' },
      { login, now: () => T0 },
    );
    expect(r.ok).toBe(true);
    expect(login).toHaveBeenCalledWith({ userId: 31, pin: '2580', language: 'hi' });
    const [db, key] = [await engine.db(), await engine.dataKey()];
    expect(await verifyLocalPin(db, key, 31, '2580', T0)).toEqual({ ok: true });
    expect(gateConnectivity.getFacts().blocked).toBeNull();
  });

  it('sends takeOver only when asked', async () => {
    const login = vi.fn().mockResolvedValue(loginResult());
    await shiftSignIn(
      createFakeEngine(),
      { userId: 31, pin: '2580', language: 'en', takeOver: true },
      { login },
    );
    expect(login.mock.calls[0][0]).toMatchObject({ takeOver: true });
  });

  it('a server PIN_INVALID for a PIN the tablet knows deletes the verifier (PIN changed)', async () => {
    const engine = createFakeEngine();
    const [db, key] = [await engine.db(), await engine.dataKey()];
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    const r = await shiftSignIn(
      engine,
      { userId: 31, pin: '2580', language: 'en' },
      { login: vi.fn().mockRejectedValue(pinErr(4)) },
    );
    expect(r).toEqual({ ok: false, failure: { kind: 'WRONG_PIN', attemptsLeft: 4 } });
    expect((await db.get('guards', 31))?.sealed).toBeUndefined();
  });

  it('a different wrong PIN keeps the verifier', async () => {
    const engine = createFakeEngine();
    const [db, key] = [await engine.db(), await engine.dataKey()];
    await saveVerifier(db, key, { userId: 31, name: 'Ravi' }, '2580', T0);
    await shiftSignIn(
      engine,
      { userId: 31, pin: '1357', language: 'en' },
      { login: vi.fn().mockRejectedValue(pinErr(4)) },
    );
    expect((await db.get('guards', 31))?.sealed).toBeDefined();
  });

  it('a revoked device raises the revoked signal', async () => {
    const seen: string[] = [];
    const off = gateSignals.on(s => seen.push(s));
    const r = await shiftSignIn(
      createFakeEngine(),
      { userId: 31, pin: '2580', language: 'en' },
      { login: vi.fn().mockRejectedValue(new ApiError(401, 'DEVICE_REVOKED', 'x')) },
    );
    off();
    expect(r).toEqual({ ok: false, failure: { kind: 'REVOKED' } });
    expect(seen).toEqual(['revoked']);
    expect(gateConnectivity.getFacts().blocked).toBe('REVOKED');
  });
});

describe('first-time OTP and PIN', () => {
  it('sends the normalised mobile, checks the OTP user, sets the PIN twice', async () => {
    const sendOtp = vi.fn().mockResolvedValue({ challengeId: 'otp_x' });
    await sendLoginOtp('+91 98765 43210', { sendOtp });
    expect(sendOtp).toHaveBeenCalledWith('9876543210');
    const me = { user: { id: 31 } };
    const verifyOtp = vi.fn().mockResolvedValue({ status: 'SIGNED_IN', me });
    await expect(verifyLoginOtp('otp_x', '123456', 31, { verifyOtp })).resolves.toBeUndefined();
    await expect(verifyLoginOtp('otp_x', '123456', 32, { verifyOtp })).rejects.toBeInstanceOf(
      OtherPersonError,
    );
    verifyOtp.mockResolvedValueOnce({ status: 'MFA_REQUIRED' });
    await expect(verifyLoginOtp('otp_x', '123456', 31, { verifyOtp })).rejects.toMatchObject({
      code: 'LOGIN_METHOD_NOT_ALLOWED',
    });
    const setPin = vi.fn().mockResolvedValue({});
    await setFirstPin('2580', { setPin });
    expect(setPin).toHaveBeenCalledWith({ pin: '2580', confirmPin: '2580' });
  });

  it('maps OTP and PIN errors', () => {
    expect(otpErrorKey(new ApiError(401, 'OTP_INVALID', 'x'))).toBe('gate.auth.error.otpWrong');
    expect(otpErrorKey(new ApiError(401, 'OTP_EXPIRED', 'x'))).toBe('gate.auth.error.otpExpired');
    expect(otpErrorKey(new ApiError(429, 'OTP_RESEND_TOO_SOON', 'x'))).toBe('gate.auth.error.tooMany');
    expect(otpErrorKey(new ApiError(0, 'NETWORK_ERROR', 'x'))).toBe('gate.auth.error.offline');
    expect(otpErrorKey(new ApiError(422, 'PIN_TOO_WEAK', 'x'))).toBe('gate.auth.error.pinWeak');
    expect(otpErrorKey(new ApiError(403, 'NOT_A_GUARD', 'x'))).toBe('gate.auth.error.notAllowed');
    expect(otpErrorKey(new OtherPersonError())).toBe('gate.auth.error.otherPerson');
    expect(otpErrorKey(new Error('x'))).toBe('gate.auth.error.generic');
  });
});
