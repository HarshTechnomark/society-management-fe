import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { routeOf } from './engineFactory';
import { GateOfflineError } from './errors';
import { createFakeEngine } from './fakeEngine';

const walkIn = {
  clientEventId: '',
  visitorType: 'GUEST' as const,
  name: 'Rakesh Kumar',
  unitIds: [412],
  admitMode: 'PHONE_APPROVED' as const,
  decidedByName: 'Neha',
};

describe('fake engine (the engine contract in memory)', () => {
  it('online: sends directly and returns the route data; ids are made once and copied into the payload', async () => {
    const respond = vi.fn(async () => ({ entries: [], approverCounts: {}, callFlat: false }));
    const engine = createFakeEngine({ online: true, respond, now: () => Date.parse('2026-11-05T09:12:03Z') });
    const r = await engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn);
    expect(r.status).toBe('APPLIED');
    expect(r.response?.callFlat).toBe(false);
    expect(r.deviceRecordedAt).toBe('2026-11-05T09:12:03.000Z');
    const sent = respond.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(sent[0]).toBe('VISITOR_ENTRY_CREATE');
    expect(sent[1]).toMatchObject({ clientEventId: r.clientEventId, deviceRecordedAt: r.deviceRecordedAt });
    expect(engine.getState().counts.queued).toBe(0);
  });

  it('offline: queues (PENDING) and counts; later items wait behind it; SOS jumps the queue', async () => {
    const respond = vi.fn(async () => ({}));
    const engine = createFakeEngine({ online: false, respond });
    const a = await engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 9 });
    expect(a.status).toBe('PENDING');
    engine.fake.setOnline(true);
    const b = await engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 10 });
    expect(b.status).toBe('PENDING');
    const sos = await engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'MEDICAL' });
    expect(sos.status).toBe('APPLIED');
    expect(engine.getState().counts).toMatchObject({ pending: 2, queued: 2 });
    await engine.syncNow();
    expect(engine.getState().counts.queued).toBe(0);
  });

  it('a server refusal is REJECTED with the code; a network error stays PENDING', async () => {
    const engine = createFakeEngine({
      online: true,
      respond: async () => {
        throw new ApiError(422, 'PASS_EXPIRED', 'x', undefined, 'req-1');
      },
    });
    const settled = vi.fn();
    engine.on('itemSettled', settled);
    const r = await engine.recordEvent('PASS_ADMIT', { clientEventId: '', code: '123456' });
    expect(r).toMatchObject({ status: 'REJECTED', error: { code: 'PASS_EXPIRED', requestId: 'req-1' } });
    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'REJECTED', code: 'PASS_EXPIRED' }),
    );
    expect(engine.getState().counts.failed).toBe(1);
    engine.fake.setRespond(async () => {
      throw new ApiError(0, 'NETWORK_ERROR', 'x');
    });
    expect((await engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 1 })).status).toBe('PENDING');
  });

  it('sendDirect never queues and throws GateOfflineError offline', async () => {
    const engine = createFakeEngine({ online: false, respond: async () => ({ ok: true }) });
    await expect(
      engine.sendDirect('VISITOR_ENTRY_CREATE', { ...walkIn, admitMode: 'REQUEST_APPROVAL' }),
    ).rejects.toBeInstanceOf(GateOfflineError);
    expect(engine.fake.items).toHaveLength(0);
    engine.fake.setOnline(true);
    await expect(engine.sendDirect('VISITOR_ENTRY_CREATE', walkIn)).resolves.toEqual({ ok: true });
  });

  it('photos, cache readers, pairing, events and the outbox view', async () => {
    const engine = createFakeEngine({
      cache: { units: [{ id: 1, label: 'A-101', buildingId: 1, floor: 1, approverCount: 2 }] },
    });
    const id = await engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    expect(await engine.getPhoto(id)).not.toBeNull();
    await engine.removePhoto(id);
    expect(await engine.getPhoto(id)).toBeNull();
    expect((await engine.getCache().units())[0].label).toBe('A-101');
    const facts = {
      deviceId: 1,
      societyId: 2,
      societyName: 'G',
      timezone: 'Asia/Kolkata',
      gateId: null,
      gateName: null,
      passPublicKey: 'k',
      offlineSalt: null,
    };
    expect(await engine.savePairing(facts)).toEqual({ wiped: false });
    expect(await engine.savePairing({ ...facts, societyId: 3 })).toEqual({ wiped: true });
    expect((await engine.dataKey())?.extractable).toBe(false);
    expect((await engine.db()).kind).toBe('memory');
    const revoked = vi.fn();
    engine.on('revoked', revoked);
    engine.fake.emit('revoked', { quarantined: 3 });
    expect(revoked).toHaveBeenCalledWith({ quarantined: 3 });
    engine.fake.setOnline(false);
    const r = await engine.recordEvent('VISITOR_ENTRY_CANCEL', { reason: 'Left' }, { targetId: 5 });
    await engine.discard(r.clientEventId, 'MISTAKE');
    expect((await engine.listOutbox({ status: ['DISCARDED'] }))[0].clientEventId).toBe(r.clientEventId);
  });

  it('fills :id from targetId for the online route', () => {
    expect(routeOf('VISITOR_ENTRY_EXIT', 9031)).toBe('/gate/visitors/entries/9031/exit');
    expect(routeOf('VISITOR_ENTRY_EXIT')).toBeNull();
    expect(routeOf('PASS_ADMIT')).toBe('/gate/passes/admit');
    expect(routeOf('SHIFT_END')).toBe('/gate/shift/end');
  });
});
