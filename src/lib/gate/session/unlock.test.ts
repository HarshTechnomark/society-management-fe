import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { createFakeEngine } from '../fakeEngine';
import { saveVerifier } from './localGuards';
import { reliefPinCheck, unlockWithPin } from './unlock';
import { loginResult } from './testUtils';

const T0 = Date.UTC(2026, 11, 16, 8);

describe('unlock (BR-27-8)', () => {
  it('uses the local verifier, also offline, and never calls the server for it', async () => {
    const engine = createFakeEngine();
    await saveVerifier(await engine.db(), await engine.dataKey(), { userId: 31, name: 'Ravi' }, '2580', T0);
    const login = vi.fn();
    const base = { userId: 31, online: false, language: 'en' as const, now: T0 };
    expect(await unlockWithPin(engine, { ...base, pin: '2580' }, { login })).toEqual({ ok: true });
    expect(await unlockWithPin(engine, { ...base, pin: '1357', online: true }, { login })).toEqual({
      ok: false,
      reason: 'WRONG',
      attemptsLeft: 4,
    });
    expect(login).not.toHaveBeenCalled();
  });

  it('no verifier: offline says so; online checks the PIN with the server and saves a verifier', async () => {
    const engine = createFakeEngine();
    const base = { userId: 31, pin: '2580', language: 'en' as const, now: T0 };
    expect(await unlockWithPin(engine, { ...base, online: false })).toEqual({ ok: false, reason: 'NONE' });
    const login = vi.fn().mockResolvedValue(loginResult());
    expect(await unlockWithPin(engine, { ...base, online: true }, { login })).toEqual({ ok: true });
    expect(login).toHaveBeenCalledWith({ userId: 31, pin: '2580', language: 'en' });
    expect(await reliefPinCheck(engine, { userId: 31, pin: '2580', now: T0 })).toEqual({ ok: true });
  });

  it('a server refusal comes back as SERVER', async () => {
    const engine = createFakeEngine();
    const login = vi.fn().mockRejectedValue(new ApiError(429, 'PIN_LOCKED', 'x'));
    expect(
      await unlockWithPin(
        engine,
        { userId: 31, pin: '2580', language: 'en', now: T0, online: true },
        { login },
      ),
    ).toEqual({ ok: false, reason: 'SERVER', failure: { kind: 'PIN_LOCKED', lockedUntil: null } });
  });

  it('relief guard without a verifier → NONE', async () => {
    expect(await reliefPinCheck(createFakeEngine(), { userId: 40, pin: '2580', now: T0 })).toEqual({
      ok: false,
      reason: 'NONE',
    });
  });
});
