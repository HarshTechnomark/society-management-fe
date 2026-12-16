import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFakeEngine } from '../fakeEngine';
import { createSessionStore } from '../sessionState';
import { actorOptions, offlineHandover, restoreOfflineHandover, watchOfflineHandover } from './handover';
import { DEVICE } from './testUtils';

afterEach(() => offlineHandover.set(null));
const flush = () => new Promise(r => setTimeout(r, 0));

describe('offline shift change (BR-27-7)', () => {
  it('relief attribution only when the local actor differs', () => {
    const ravi = { userId: 31, name: 'Ravi' };
    const anil = { userId: 40, name: 'Anil' };
    expect(actorOptions({ guard: ravi, localActor: null })).toEqual({});
    expect(actorOptions({ guard: ravi, localActor: ravi })).toEqual({});
    expect(actorOptions({ guard: ravi, localActor: anil })).toEqual({ recordedByUserId: 40 });
  });

  it('when the stored SHIFT_END settles: logout, Shift Login with the relief guard preselected', async () => {
    const engine = createFakeEngine();
    const session = createSessionStore();
    session.dispatch({ type: 'PAIRED', device: DEVICE });
    session.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi' } });
    session.dispatch({ type: 'LOCK' });
    session.dispatch({ type: 'LOCAL_ACTOR', actor: { userId: 40, name: 'Anil' } });
    const seen = vi.fn();
    const unsub = offlineHandover.subscribe(seen);
    offlineHandover.set({ outgoing: { userId: 31, name: 'Ravi' }, clientEventId: 'c-1', at: 1 });
    const logout = vi.fn().mockResolvedValue(null);
    const off = watchOfflineHandover(engine, session, logout);
    engine.fake.emit('itemSettled', {
      clientEventId: 'other',
      type: 'SOS_RAISE',
      status: 'APPLIED',
      code: null,
    });
    engine.fake.emit('itemSettled', {
      clientEventId: 'c-1',
      type: 'SHIFT_END',
      status: 'SENDING',
      code: null,
    });
    await flush();
    expect(logout).not.toHaveBeenCalled();
    engine.fake.emit('itemSettled', {
      clientEventId: 'c-1',
      type: 'SHIFT_END',
      status: 'APPLIED',
      code: null,
    });
    await vi.waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    await flush();
    expect(offlineHandover.get()).toBeNull();
    expect(session.get()).toMatchObject({ phase: 'LOGGED_OUT', preselectUserId: 40, localActor: null });
    expect(seen).toHaveBeenCalled();
    off();
    unsub();
  });

  it('the relief guard is preselected even when a reload dropped the local actor before the end was sent', async () => {
    const engine = createFakeEngine();
    const before = createSessionStore();
    before.dispatch({ type: 'PAIRED', device: DEVICE });
    before.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi' } });
    before.dispatch({ type: 'LOCK' });
    offlineHandover.set({ outgoing: { userId: 31, name: 'Ravi' }, clientEventId: 'c-1', at: 1 });
    const off1 = watchOfflineHandover(engine, before, vi.fn().mockResolvedValue(null));
    before.dispatch({ type: 'LOCAL_ACTOR', actor: { userId: 40, name: 'Anil' } });
    const db = await engine.db();
    await vi.waitFor(async () => expect(await db.get('meta', 'reliefUserId')).toMatchObject({ value: 40 }));
    off1();
    // reload: the outgoing session is back, the relief guard has not typed the PIN again yet
    const after = createSessionStore();
    after.dispatch({ type: 'PAIRED', device: DEVICE });
    after.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi' } });
    const off2 = watchOfflineHandover(engine, after, vi.fn().mockResolvedValue(null));
    engine.fake.emit('itemSettled', {
      clientEventId: 'c-1',
      type: 'SHIFT_END',
      status: 'APPLIED',
      code: null,
    });
    await vi.waitFor(() => expect(after.get()).toMatchObject({ phase: 'LOGGED_OUT', preselectUserId: 40 }));
    expect(await db.get('meta', 'reliefUserId')).toBeUndefined();
    off2();
  });

  it('after a reload the pending handover comes back from the stored SHIFT_END and the console locks', async () => {
    const engine = createFakeEngine({ online: false });
    const session = createSessionStore();
    session.dispatch({ type: 'PAIRED', device: DEVICE });
    session.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi' } });
    expect(await restoreOfflineHandover(engine, session)).toBe(false); // nothing stored
    const r = await engine.recordEvent('SHIFT_END', { checklist: {} } as never, { direct: false });
    expect(await restoreOfflineHandover(engine, session)).toBe(true);
    expect(offlineHandover.get()).toMatchObject({ outgoing: { userId: 31 }, clientEventId: r.clientEventId });
    expect(session.get().phase).toBe('LOCKED');
    expect(await restoreOfflineHandover(engine, session)).toBe(false); // once
  });
});
