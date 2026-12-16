import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import type { Me } from '@/types/auth';
import type { DeviceFacts } from './engine.types';
import {
  actingGuard,
  bootSession,
  createSessionStore,
  initialSession,
  routeFor,
  sessionReducer,
  type GateSessionState,
  type SessionEvent,
} from './sessionState';

const device: DeviceFacts = {
  deviceId: 14,
  societyId: 2,
  societyName: 'Green Park CHS',
  timezone: 'Asia/Kolkata',
  gateId: 77,
  gateName: 'Main Gate',
  passPublicKey: 'pk',
  offlineSalt: null,
};
const ravi = { userId: 31, name: 'Ravi' };
const run = (events: SessionEvent[], from: GateSessionState = initialSession()) =>
  events.reduce(sessionReducer, from);

describe('console session (spec 6.4)', () => {
  it('pairs, signs in, locks, unlocks and ends the shift', () => {
    let s = run([{ type: 'PAIRED', device }]);
    expect(s.phase).toBe('LOGGED_OUT');
    s = run([{ type: 'SIGNED_IN', guard: ravi }], s);
    expect(s).toMatchObject({ phase: 'UNLOCKED', guard: ravi });
    s = run([{ type: 'LOCK' }], s);
    expect(s.phase).toBe('LOCKED');
    s = run([{ type: 'UNLOCK' }], s);
    expect(s.phase).toBe('UNLOCKED');
    s = run([{ type: 'SIGNED_OUT' }], s);
    expect(s).toMatchObject({ phase: 'LOGGED_OUT', guard: null, device });
  });

  it('a lost session goes to Shift Login with the guard preselected; the device stays', () => {
    const s = run([
      { type: 'PAIRED', device },
      { type: 'SIGNED_IN', guard: ravi },
      { type: 'LOCK' },
      { type: 'SESSION_LOST' },
    ]);
    expect(s).toMatchObject({ phase: 'LOGGED_OUT', preselectUserId: 31, guard: null, device });
  });

  it('revoke is terminal until Pair again; not paired keeps its first time', () => {
    let s = run([{ type: 'PAIRED', device }, { type: 'REVOKED' }, { type: 'SIGNED_IN', guard: ravi }]);
    expect(s.phase).toBe('REVOKED');
    s = run([{ type: 'PAIR_AGAIN' }], s);
    expect(s.phase).toBe('UNPAIRED');
    s = run([
      { type: 'NOT_PAIRED', at: 5 },
      { type: 'NOT_PAIRED', at: 9 },
    ]);
    expect(s.notPairedSince).toBe(5);
    expect(run([{ type: 'PAIRED', device }], s).notPairedSince).toBeNull();
  });

  it('ignores events that do not apply', () => {
    const s = run([{ type: 'PAIRED', device }]);
    expect(sessionReducer(s, { type: 'LOCK' })).toBe(s);
    expect(sessionReducer(s, { type: 'UNLOCK' })).toBe(s);
    expect(sessionReducer(s, { type: 'SIGNED_OUT' })).toBe(s);
  });

  it('a local actor (offline shift change, BR-27-7) acts under the session', () => {
    const s = run([
      { type: 'PAIRED', device },
      { type: 'SIGNED_IN', guard: ravi },
      { type: 'LOCAL_ACTOR', actor: { userId: 32, name: 'Suresh' } },
    ]);
    expect(actingGuard(s)?.userId).toBe(32);
    expect(s.guard?.userId).toBe(31);
    expect(run([{ type: 'SESSION_LOST' }], s).preselectUserId).toBe(32);
  });

  it('routes every phase to its screen', () => {
    expect(
      ['BOOT', 'UNPAIRED', 'REVOKED', 'LOGGED_OUT', 'LOCKED', 'UNLOCKED'].map(p => routeFor(p as never)),
    ).toEqual(['boot', 'pairing', 'revoked', 'shiftLogin', 'lock', 'ready']);
  });

  it('the store notifies on change only', () => {
    const store = createSessionStore();
    const fn = vi.fn();
    store.subscribe(fn);
    store.dispatch({ type: 'LOCK' });
    store.dispatch({ type: 'PAIRED', device });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('boot probe (BR-27-2)', () => {
  const me = { user: { id: 31, name: 'Ravi' }, session: { clientApp: 'GATE' } } as unknown as Me;
  const deps = (over: Partial<Parameters<typeof bootSession>[1]> = {}) => ({
    guards: async () => [],
    me: async () => null,
    device: async () => device,
    now: () => 1,
    ...over,
  });

  it('paired with a GATE session → signed in', async () => {
    const store = createSessionStore();
    await bootSession(store, deps({ me: async () => me }));
    expect(store.get()).toMatchObject({ phase: 'UNLOCKED', guard: { userId: 31 }, device });
  });

  it('paired without a session (or with another app session) → Shift Login', async () => {
    const store = createSessionStore();
    await bootSession(
      store,
      deps({ me: async () => ({ ...me, session: { clientApp: 'ADMIN' } }) as unknown as Me }),
    );
    expect(store.get().phase).toBe('LOGGED_OUT');
  });

  it('a cancelled or unfinished pairing (meta notPairedAt) keeps the Pairing screen even with a working cookie', async () => {
    const store = createSessionStore();
    await bootSession(store, deps({ me: async () => me, notPairedAt: async () => 5 }));
    expect(store.get()).toMatchObject({ phase: 'UNPAIRED', notPairedSince: 5, guard: null });
    const fine = createSessionStore();
    await bootSession(fine, deps({ me: async () => me, notPairedAt: async () => null }));
    expect(fine.get().phase).toBe('UNLOCKED');
  });

  it('401 DEVICE_NOT_PAIRED → Pairing; DEVICE_REVOKED → Device Revoked', async () => {
    const a = createSessionStore();
    await bootSession(a, deps({ guards: () => Promise.reject(new ApiError(401, 'DEVICE_NOT_PAIRED', 'x')) }));
    expect(a.get().phase).toBe('UNPAIRED');
    const b = createSessionStore();
    await bootSession(b, deps({ guards: () => Promise.reject(new ApiError(401, 'DEVICE_REVOKED', 'x')) }));
    expect(b.get().phase).toBe('REVOKED');
  });

  it('offline with a known device starts from what the tablet has; unknown tablet → Pairing', async () => {
    const net = () => Promise.reject(new ApiError(0, 'NETWORK_ERROR', 'x'));
    const a = createSessionStore();
    await bootSession(a, deps({ guards: net, me: async () => ({ ...me, offline: true }) as Me }));
    expect(a.get()).toMatchObject({ phase: 'UNLOCKED', offlineBoot: true });
    const b = createSessionStore();
    await bootSession(b, deps({ guards: net, device: async () => null }));
    expect(b.get()).toMatchObject({ phase: 'UNPAIRED', offlineBoot: true });
  });
});
