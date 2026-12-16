import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { getMe, setMe } from '@/lib/auth';
import type { Me } from '@/types/auth';
import { createFakeEngine } from '../fakeEngine';
import { endShift, flushFor, fullChecklist } from './endShift';

const ISO = '2026-12-16T20:00:00.000Z';
const deps = (end = vi.fn().mockResolvedValue({}), logout = vi.fn().mockResolvedValue(null)) => ({
  end,
  logout,
  nowIso: () => ISO,
  sleep: () => new Promise<void>(() => undefined),
});

describe('end shift (BR-27-6)', () => {
  it('every checklist key is answered', () => {
    expect(fullChecklist({ gateKeys: true })).toEqual({
      gateKeys: true,
      keyRegisterChecked: false,
      cctvWorking: false,
      torchCharged: false,
      barrierWorking: false,
      tabletOnCharger: false,
    });
  });

  it('flushes first, ends with a clientEventId, then logs out and forgets the user', async () => {
    const engine = createFakeEngine();
    const sync = vi.spyOn(engine, 'syncNow');
    setMe({ user: { id: 31 } } as Me);
    const d = deps();
    const r = await endShift(engine, { note: '  All quiet  ', checklist: { gateKeys: true } }, d);
    expect(r).toEqual({ kind: 'ENDED' });
    expect(sync).toHaveBeenCalled();
    const body = d.end.mock.calls[0][0];
    expect(body).toMatchObject({ note: 'All quiet', deviceRecordedAt: ISO, checklist: { gateKeys: true } });
    expect(body.clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    expect(d.logout).toHaveBeenCalled();
    expect(getMe()).toBeNull();
  });

  it('a slow flush stops waiting after the limit', async () => {
    const engine = createFakeEngine();
    vi.spyOn(engine, 'syncNow').mockReturnValue(new Promise(() => undefined));
    await expect(flushFor(engine, 5, ms => new Promise(r => setTimeout(r, ms)))).resolves.toBeUndefined();
  });

  it('no network: stores a lane B SHIFT_END with the same id and does not log out', async () => {
    const engine = createFakeEngine({ online: false });
    const d = deps(vi.fn().mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x')));
    const r = await endShift(engine, {}, d);
    expect(r.kind).toBe('SAVED_OFFLINE');
    const item = engine.fake.items[0];
    expect(item).toMatchObject({ type: 'SHIFT_END', status: 'PENDING' });
    if (r.kind === 'SAVED_OFFLINE') expect(item.clientEventId).toBe(r.clientEventId);
    expect(d.logout).not.toHaveBeenCalled();
  });

  it('no open shift still signs out; another refusal fails without signing out', async () => {
    const engine = createFakeEngine();
    const gone = deps(vi.fn().mockRejectedValue(new ApiError(404, 'SHIFT_NOT_FOUND', 'x')));
    expect(await endShift(engine, {}, gone)).toEqual({ kind: 'ENDED' });
    const bad = deps(vi.fn().mockRejectedValue(new ApiError(500, 'INTERNAL', 'x', undefined, 'r-1')));
    expect(await endShift(engine, {}, bad)).toEqual({ kind: 'FAILED', code: 'INTERNAL', requestId: 'r-1' });
    expect(bad.logout).not.toHaveBeenCalled();
    const odd = deps(vi.fn().mockRejectedValue(new Error('x')));
    expect(await endShift(engine, {}, odd)).toEqual({ kind: 'FAILED', code: 'UNKNOWN_ERROR' });
  });

  it('a failing logout is ignored', async () => {
    const d = deps(undefined, vi.fn().mockRejectedValue(new Error('offline')));
    expect(await endShift(createFakeEngine(), {}, d)).toEqual({ kind: 'ENDED' });
  });
});
