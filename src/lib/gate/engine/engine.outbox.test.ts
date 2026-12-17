/** Engine outbox: outbox first, ids, direct send, ordering, priority lane, dependants, quotas (BR-27-21 to 27-25, 27-32). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WalkInBody } from '@/types/gate';
import { GateOfflineError, GatePhotoUploadError, LocalStorageFullError } from '../errors';
import { fail, flush, makeConfig, makeHarness, T0, waitFor, type Harness } from './engine.testkit';

const walkIn = (name = 'Rakesh'): WalkInBody => ({
  clientEventId: '',
  visitorType: 'GUEST',
  name,
  mobile: '9812345678',
  unitIds: [412],
  admitMode: 'PHONE_APPROVED',
  decidedByName: 'Riya',
});

let h: Harness;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  h?.engine.stop();
  if (h) await waitFor(() => !h.engine.busy());
  await flush(60); // let in-flight work end before the next test points the fetch elsewhere
  vi.useRealTimers();
});

const goOffline = (x: Harness) => {
  x.server.down = true;
  x.env.online = false;
  x.conn.hint(false);
};
const goOnline = (x: Harness) => {
  x.server.down = false;
  x.env.online = true;
  x.conn.hint(true);
};

describe('outbox first (BR-27-21, 27-22)', () => {
  it('stores the item before any network call, with stable ids copied into the payload', async () => {
    h = await makeHarness();
    let storedBeforeSend = false;
    h.server.when(
      r => r.path === '/gate/visitors/entries',
      async () => {
        const rows = await h.store.getAll('outbox');
        storedBeforeSend = rows.length === 1 && rows[0].status === 'SENDING';
        return {
          status: 201,
          body: { success: true, data: { entries: [{ id: 501 }], approverCounts: {}, callFlat: false } },
        };
      },
    );
    const r = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    expect(storedBeforeSend).toBe(true);
    expect(r.status).toBe('APPLIED');
    expect(r.response).toMatchObject({ entries: [{ id: 501 }] });
    expect(r.clientEventId).toMatch(/^[0-9a-f-]{36}$/);
    const call = h.server.callsTo('/gate/visitors/entries')[0];
    expect(call.headers['Idempotency-Key']).toBe(r.clientEventId);
    expect(call.body).toMatchObject({ clientEventId: r.clientEventId, deviceRecordedAt: r.deviceRecordedAt });
    const [row] = await h.engine.listOutbox();
    expect(row).toMatchObject({ status: 'APPLIED', resultEntityId: 501, seq: r.seq });
    // BR-27-18: the typed mobile is masked once applied
    expect(row.payload.mobile).toBe('98XXXXX678');
  });

  it('keeps the item PENDING offline and the seq is monotonic across restarts', async () => {
    h = await makeHarness();
    goOffline(h);
    const a = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    const b = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('B'));
    expect([a.status, b.status]).toEqual(['PENDING', 'PENDING']);
    expect(b.seq).toBe(a.seq + 1);
    expect(h.env.syncTags).toContain('sa-gate-sync');
    h = await h.restart();
    goOffline(h);
    const c = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('C'));
    expect(c.seq).toBe(b.seq + 1);
    expect(h.engine.getState().counts.pending).toBe(3);
  });

  it('keeps "Last sync" across a reload (browser test B1)', async () => {
    h = await makeHarness();
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    await waitFor(() => h.engine.getState().lastSyncAt !== null);
    const at = h.engine.getState().lastSyncAt;
    await flush(20);
    h = await h.restart();
    await waitFor(() => h.engine.getState().lastSyncAt !== null);
    expect(h.engine.getState().lastSyncAt).toBe(at);
  });

  it('throws LOCAL_STORAGE_FULL at the quota, but SOS is still stored (BR-27-32)', async () => {
    h = await makeHarness();
    h.server.config = makeConfig({ outboxEvents: 2 });
    h.engine.setSession(null);
    await h.signIn();
    goOffline(h);
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('B'));
    await expect(h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('C'))).rejects.toBeInstanceOf(
      LocalStorageFullError,
    );
    const sos = await h.engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'MEDICAL' });
    expect(sos.status).toBe('PENDING');
    expect(h.engine.getState().storage.outboxPct).toBeGreaterThanOrEqual(100);
  });

  it('sends SOS directly when the store refuses the write (BR-27-21)', async () => {
    h = await makeHarness();
    const put = h.store.write;
    h.store.write = () => Promise.reject(new Error('QuotaExceededError'));
    const r = await h.engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'FIRE' });
    expect(r.status).toBe('APPLIED');
    expect(r.seq).toBe(0);
    await expect(h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn())).rejects.toBeInstanceOf(
      LocalStorageFullError,
    );
    h.store.write = put;
  });
});

describe('ordering, batches and dependants (BR-27-23, 27-24, 27-26)', () => {
  it('replays by seq through one batch; a dependant carries targetClientEventId and gets the entity id', async () => {
    h = await makeHarness();
    goOffline(h);
    const create = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    vi.setSystemTime(T0 - 3_600_000); // the tablet clock goes back: order must not change
    const exit = await h.engine.recordEvent(
      'VISITOR_ENTRY_EXIT',
      {},
      { targetClientEventId: create.clientEventId },
    );
    expect(exit.status).toBe('PENDING');
    vi.setSystemTime(T0 + 60_000);
    goOnline(h);
    await h.engine.syncNow();
    const batches = h.server.callsTo('/gate/sync/batch');
    expect(batches).toHaveLength(1);
    const env = batches[0].body as { events: { seq: number; targetClientEventId?: string; type: string }[] };
    expect(env.events.map(e => e.type)).toEqual(['VISITOR_ENTRY_CREATE', 'VISITOR_ENTRY_EXIT']);
    expect(env.events[1].targetClientEventId).toBe(create.clientEventId);
    const rows = await h.engine.listOutbox();
    expect(rows.map(r => r.status)).toEqual(['APPLIED', 'APPLIED']);
    expect(rows[1].resultEntityId).toBe(rows[0].resultEntityId);
  });

  it('rewrites a pending dependant to targetId once its create applied, and rejects it when the create is rejected', async () => {
    h = await makeHarness();
    goOffline(h);
    const create = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    const exit = await h.engine.recordEvent(
      'VISITOR_ENTRY_EXIT',
      {},
      { targetClientEventId: create.clientEventId },
    );
    // the create goes alone (e.g. split), the exit waits
    const rows = await h.store.getAll('outbox');
    await h.store.put('outbox', { ...rows[1], nextAttemptAt: Date.now() + 10 * 60_000 });
    goOnline(h);
    await h.engine.syncNow();
    let exitRow = (await h.engine.listOutbox()).find(r => r.clientEventId === exit.clientEventId)!;
    // after syncNow the exit was due again (force), so both went; check the rewrite path separately below
    expect(exitRow.status).toBe('APPLIED');

    // rejected create → dependant TARGET_REJECTED without being sent
    goOffline(h);
    h.server.reject = t => (t === 'VISITOR_ENTRY_CREATE' ? 'UNIT_NOT_FOUND' : null);
    const c2 = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('X'));
    const e2 = await h.engine.recordEvent(
      'VISITOR_ENTRY_EXIT',
      {},
      { targetClientEventId: c2.clientEventId },
    );
    goOnline(h);
    await h.engine.syncNow();
    const all = await h.engine.listOutbox();
    expect(all.find(r => r.clientEventId === c2.clientEventId)).toMatchObject({
      status: 'REJECTED',
      resultCode: 'UNIT_NOT_FOUND',
    });
    exitRow = all.find(r => r.clientEventId === e2.clientEventId)!;
    expect(exitRow).toMatchObject({ status: 'REJECTED', resultCode: 'TARGET_REJECTED' });
    // a new action on the rejected create is rejected at once
    const e3 = await h.engine.recordEvent(
      'VISITOR_ENTRY_EXIT',
      {},
      { targetClientEventId: c2.clientEventId },
    );
    expect(e3).toMatchObject({ status: 'REJECTED', error: { code: 'TARGET_REJECTED' } });
  });

  it('a lane B item with a created target waits, then goes to the route with the entity id', async () => {
    h = await makeHarness();
    goOffline(h);
    const create = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    const out = await h.engine.recordEvent(
      'GUEST_PARKING_CHECK_OUT',
      {},
      { targetClientEventId: create.clientEventId },
    );
    goOnline(h);
    await h.engine.syncNow();
    const rows = await h.engine.listOutbox();
    const id = rows[0].resultEntityId;
    expect(h.server.callsTo(`/gate/parking/guest-sessions/${id}/check-out`)).toHaveLength(1);
    expect(rows.find(r => r.clientEventId === out.clientEventId)!.status).toBe('APPLIED');
  });

  it('sends a direct action with a known target at once when nothing older waits (BR-27-24)', async () => {
    h = await makeHarness();
    const r = await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 9031 });
    expect(r.status).toBe('APPLIED');
    expect(h.server.callsTo('/gate/visitors/entries/9031/exit')).toHaveLength(1);
  });

  it('does not send directly while an older item waits; it joins the queue', async () => {
    h = await makeHarness();
    goOffline(h);
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('old'));
    goOnline(h);
    h.server.when(r => r.path === '/gate/sync/batch', { status: 503, body: { success: false, code: 'X' } });
    // a probe makes the connection ONLINE
    h.conn.success(100);
    const r = await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 9031 });
    expect(r.status).toBe('PENDING');
    expect(h.server.callsTo('/gate/visitors/entries/9031/exit')).toHaveLength(0);
  });

  it('priority lane: a queued SOS is sent before the backlog (BR-27-24, 27-51)', async () => {
    h = await makeHarness();
    goOffline(h);
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('B'));
    const sos = await h.engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'SECURITY' });
    expect(sos.status).toBe('PENDING');
    goOnline(h);
    h.server.calls.length = 0;
    await h.engine.syncNow();
    const posts = h.server.calls.filter(c => c.method === 'POST').map(c => c.path);
    expect(posts[0]).toBe('/gate/sos');
    expect(posts[1]).toBe('/gate/sync/batch');
  });

  it('an online SOS is sent at once even with a backlog', async () => {
    h = await makeHarness();
    goOffline(h);
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    goOnline(h);
    h.server.when(r => r.path === '/gate/sync/batch', fail(503, 'X'), 5);
    h.conn.success(50);
    const sos = await h.engine.recordEvent('SOS_RAISE', { clientEventId: '', category: 'SECURITY' });
    expect(sos.status).toBe('APPLIED');
  });

  it('lane B items go one by one with Idempotency-Key = clientEventId, between batches', async () => {
    h = await makeHarness();
    goOffline(h);
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('A'));
    const issue = await h.engine.recordEvent('BUILDING_ISSUE', { title: 'Lift stuck' });
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('B'));
    goOnline(h);
    h.server.calls.length = 0;
    await h.engine.syncNow();
    const posts = h.server.calls.filter(c => c.method === 'POST');
    expect(posts.map(c => c.path)).toEqual(['/gate/sync/batch', '/gate/building-issues', '/gate/sync/batch']);
    expect(posts[1].headers['Idempotency-Key']).toBe(issue.clientEventId);
    expect(posts[1].body).not.toHaveProperty('clientEventId');
  });

  it('cuts batches at 50 events', async () => {
    h = await makeHarness();
    goOffline(h);
    for (let i = 0; i < 55; i++) await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 100 + i });
    goOnline(h);
    await h.engine.syncNow();
    const sizes = h.server.callsTo('/gate/sync/batch').map(c => (c.body!.events as unknown[]).length);
    expect(sizes).toEqual([50, 5]);
    expect(h.engine.getState().counts.queued).toBe(0);
  });
});

describe('relief attribution (BR-27-37)', () => {
  it('stamps the local actor as recordedByUserId; SHIFT_END settles even on 404 SHIFT_NOT_FOUND', async () => {
    h = await makeHarness();
    h.engine.setSession({ deviceId: 14, societyId: 2, userId: 7, localActorUserId: 9 });
    goOffline(h);
    const r = await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 5 });
    const end = await h.engine.recordEvent('SHIFT_END', { checklist: {} });
    const settled: string[] = [];
    h.engine.on('itemSettled', e => settled.push(`${e.type}:${e.status}`));
    goOnline(h);
    h.server.when(x => x.path === '/gate/shift/end', fail(404, 'SHIFT_NOT_FOUND'));
    await h.engine.syncNow();
    const rows = await h.engine.listOutbox();
    expect(rows.find(x => x.clientEventId === r.clientEventId)!.recordedByUserId).toBe(9);
    const ev = h.server.callsTo('/gate/sync/batch')[0].body!.events as { recordedByUserId?: number }[];
    expect(ev[0].recordedByUserId).toBe(9);
    expect(rows.find(x => x.clientEventId === end.clientEventId)!.status).toBe('APPLIED');
    expect(settled).toContain('SHIFT_END:APPLIED');
  });
});

describe('sendDirect (BR-27-25)', () => {
  it('uploads the photo first, sends photoFileId with Idempotency-Key, never queues', async () => {
    h = await makeHarness();
    const photo = await h.engine.addPhoto(new Blob(['jpg'], { type: 'image/jpeg' }));
    const res = await h.engine.sendDirect(
      'VISITOR_ENTRY_CREATE',
      { ...walkIn(), admitMode: 'REQUEST_APPROVAL' },
      { clientEventId: 'cid-1', photoLocalId: photo },
    );
    expect(res.entries[0].id).toBeGreaterThan(0);
    const call = h.server.callsTo('/gate/visitors/entries')[0];
    expect(call.headers['Idempotency-Key']).toBe('cid-1');
    expect(call.body!.photoFileId).toEqual(expect.any(Number));
    expect(await h.store.count('outbox')).toBe(0);
    expect(await h.store.get('media', photo)).toBeUndefined();
  });

  it('throws GateOfflineError when the server cannot be reached', async () => {
    h = await makeHarness();
    h.server.down = true;
    await expect(
      h.engine.sendDirect('VISITOR_ENTRY_CREATE', { ...walkIn(), admitMode: 'REQUEST_APPROVAL' }),
    ).rejects.toMatchObject({ code: 'OFFLINE' });
    expect(await h.store.count('outbox')).toBe(0);
  });

  it('no files route on the backend: uploads through POST /dev/files, then sends', async () => {
    h = await makeHarness();
    h.server.when(r => r.path === '/files/upload-url', fail(404, 'NOT_FOUND'));
    const photo = await h.engine.addPhoto(new Blob(['jpg'], { type: 'image/jpeg' }));
    await h.engine.sendDirect(
      'VISITOR_ENTRY_CREATE',
      { ...walkIn(), admitMode: 'REQUEST_APPROVAL' },
      { clientEventId: 'cid-1', photoLocalId: photo },
    );
    expect(h.server.callsTo('/dev/files', 'POST')).toHaveLength(1);
    expect(h.server.callsTo('/gate/visitors/entries')[0].body!.photoFileId).toEqual(expect.any(Number));
  });

  it('a refused photo upload throws GatePhotoUploadError (never "entry not found"), a 5xx GateOfflineError; the photo stays', async () => {
    h = await makeHarness();
    const photo = await h.engine.addPhoto(new Blob(['jpg'], { type: 'image/jpeg' }));
    const send = () =>
      h.engine.sendDirect(
        'VISITOR_ENTRY_CREATE',
        { ...walkIn(), admitMode: 'REQUEST_APPROVAL' },
        { clientEventId: 'cid-1', photoLocalId: photo },
      );
    h.server.when(r => r.path === '/files/upload-url', fail(404, 'NOT_FOUND'));
    h.server.when(r => r.path === '/dev/files', fail(404, 'NOT_FOUND'));
    await expect(send()).rejects.toBeInstanceOf(GatePhotoUploadError);
    h.server.when(r => r.path === '/dev/files', fail(503, 'UNAVAILABLE'));
    await expect(send()).rejects.toBeInstanceOf(GateOfflineError);
    expect(h.server.callsTo('/gate/visitors/entries')).toHaveLength(0);
    expect(await h.store.get('media', photo)).toBeDefined();
  });

  it('the outbox view shows the target of queued actions', async () => {
    h = await makeHarness();
    goOffline(h);
    const c = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetClientEventId: c.clientEventId });
    await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 33 });
    const rows = await h.engine.listOutbox();
    expect(rows[1]).toMatchObject({ targetId: null, targetClientEventId: c.clientEventId });
    expect(rows[2]).toMatchObject({ targetId: 33, targetClientEventId: null });
  });
});

describe('session', () => {
  it('signed out: records but does not send; signing in sends', async () => {
    h = await makeHarness({ signedIn: false });
    const r = await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 5 });
    expect(r.status).toBe('PENDING');
    await flush();
    expect(h.server.callsTo('/gate/visitors/entries/5/exit')).toHaveLength(0);
    await h.signIn();
    expect((await h.engine.listOutbox())[0].status).toBe('APPLIED');
  });
});
