/**
 * Engine cache and device: bootstrap full / delta, cache states, encryption and tampering, vehicles, staff cards,
 * revoke quarantine, not paired, clock jump, media queue, conflict handlers (BR-27-13 to 27-20, 27-43, 27-44, 27-54, 5.9).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BootstrapPass } from '@/types/gate';
import {
  fail,
  flush,
  makeBootstrap,
  makeConfig,
  makeHarness,
  ok,
  T0,
  waitFor,
  type Harness,
} from './engine.testkit';
import { incidentOffer } from './pure';

let h: Harness;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(T0);
});
afterEach(async () => {
  h?.engine.stop();
  if (h) await waitFor(() => !h.engine.busy());
  await flush(60);
  vi.useRealTimers();
});

const HOUR = 3_600_000;
const pass = (id: number, over: Partial<BootstrapPass> = {}): BootstrapPass => ({
  id,
  passType: 'ONE_TIME',
  unitId: 412,
  visitorName: `Guest ${id}`,
  visitorType: 'GUEST',
  codeHashOffline: 'h',
  qrNonce: 'n',
  validFrom: null,
  validUntil: null,
  maxEntries: 1,
  entriesUsed: 0,
  guestCount: 1,
  startDate: null,
  endDate: null,
  daysOfWeek: null,
  windowStart: null,
  windowEnd: null,
  lastUsedDate: null,
  status: 'ACTIVE',
  ...over,
});
const offlineRecord = async <T>(x: Harness, fn: () => Promise<T>) => {
  x.env.online = false;
  try {
    return await fn();
  } finally {
    x.env.online = true;
  }
};

describe('bootstrap and cache states (BR-27-14, 27-15, 6.3)', () => {
  it('first bootstrap is full; the next one is a delta that merges passes, revoked ids and the blacklist', async () => {
    h = await makeHarness({ signedIn: false });
    h.server.boot = () =>
      makeBootstrap({
        passes: [pass(1), pass(2)],
        blacklist: [
          {
            id: 5,
            action: 'BLOCK',
            mobileHashOffline: 'x',
            mobileLast4: '1234',
            vehicleNumber: null,
            personName: 'A',
            reason: 'r',
          },
        ],
      });
    await h.signIn();
    const calls = h.server.callsTo('/gate/bootstrap');
    expect(calls[0].query.get('since')).toBeNull();
    expect((await h.engine.getCache().passes()).map(p => p.id)).toEqual([1, 2]);
    expect(h.engine.getState().cache.state).toBe('FRESH');

    await h.engine.getCache().markPassUsed(1, '2026-11-05');
    vi.setSystemTime(T0 + 60_000);
    h.server.boot = () =>
      makeBootstrap({ passes: [pass(3)], revokedPassIds: [2], blacklist: [], removedBlacklistIds: [5] });
    await h.engine.refreshCache();
    const since = h.server.callsTo('/gate/bootstrap').at(-1)!.query.get('since');
    expect(since).toBe(new Date(T0).toISOString());
    const passes = await h.engine.getCache().passes();
    expect(passes.map(p => p.id).sort()).toEqual([1, 3]);
    expect(passes.find(p => p.id === 1)).toMatchObject({
      entriesUsedLocal: 1,
      lastUsedDateLocal: '2026-11-05',
    });
    expect(await h.engine.getCache().revokedPassIds()).toEqual([2]);
    // the cancelled pass keeps its code hash for the offline "cancelled" answer
    expect(await h.engine.getCache().revokedPasses!()).toEqual([{ passId: 2, codeHashOffline: 'h' }]);
    expect(await h.engine.getCache().blacklist()).toEqual([]);
  });

  it('a changed offlineSalt or a cache older than 24 hours gives a full bootstrap', async () => {
    h = await makeHarness();
    h.server.boot = () => makeBootstrap({ offlineSalt: 'salt-2' });
    await h.engine.refreshCache();
    const q = h.server
      .callsTo('/gate/bootstrap')
      .slice(-2)
      .map(c => c.query.get('since'));
    expect(q[0]).not.toBeNull();
    expect(q[1]).toBeNull();
    vi.setSystemTime(T0 + 25 * HOUR);
    await h.engine.refreshCache();
    expect(h.server.callsTo('/gate/bootstrap').at(-1)!.query.get('since')).toBeNull();
  });

  it('a failed refresh keeps the data; FRESH → EXPIRED at offlineMaxHours → WIPED at 7 days (outbox kept)', async () => {
    h = await makeHarness();
    h.server.config = makeConfig({}, 12);
    h.engine.setSession(null);
    await h.signIn();
    await offlineRecord(h, () => h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 1 }));
    h.engine.setSession(null);
    h.server.down = true;
    await h.engine.refreshCache();
    expect(await h.engine.getCache().units()).toHaveLength(1);
    vi.setSystemTime(T0 + 12 * HOUR + 1_000);
    await h.advance(10_000);
    expect(h.engine.getState().cache.state).toBe('EXPIRED');
    expect(await h.engine.getCache().units()).toHaveLength(1);
    vi.setSystemTime(T0 + 7 * 24 * HOUR + 1_000);
    await h.advance(61_000);
    expect(h.engine.getState().cache.state).toBe('WIPED');
    expect(await h.store.count('ref')).toBe(0);
    expect(await h.store.count('outbox')).toBe(1);
    h.server.down = false;
    await h.engine.refreshCache({ full: true });
    expect(h.engine.getState().cache.state).toBe('FRESH');
  });

  it('reference rows are encrypted; a tampered chunk is dropped and the next bootstrap is full (T27-32)', async () => {
    h = await makeHarness();
    const rows = await h.store.getAll('ref');
    expect(rows.length).toBeGreaterThan(0);
    const units = rows.find(r => r.dataset === 'units')!;
    expect(JSON.stringify(Array.from(new Uint8Array(units.sealed.ct)))).not.toContain('A-412');
    const ct = new Uint8Array(units.sealed.ct.slice(0));
    ct[0] ^= 0xff;
    await h.store.put('ref', { ...units, sealed: { iv: units.sealed.iv, ct: ct.buffer } });
    h = await h.restart(false);
    expect(await h.engine.getCache().units()).toEqual([]);
    expect(await h.store.get('ref', 'units:0')).toBeUndefined();
    await h.engine.refreshCache();
    expect(h.server.callsTo('/gate/bootstrap').at(-1)!.query.get('since')).toBeNull();
    expect(await h.engine.getCache().units()).toHaveLength(1);
  });

  it('Inside Now = server rows + local offline entries − queued exits', async () => {
    h = await makeHarness();
    h.server.boot = () =>
      makeBootstrap({
        insideNow: [
          { entryId: 70, visitorName: 'Server A', unitLabel: 'A-1', checkedInAt: null },
          { entryId: 71, visitorName: 'Server B', unitLabel: 'A-2', checkedInAt: null },
        ],
      });
    await h.engine.refreshCache({ full: true });
    await offlineRecord(h, async () => {
      await h.engine.recordEvent('VISITOR_ENTRY_CREATE', {
        clientEventId: '',
        visitorType: 'GUEST',
        name: 'Local C',
        unitIds: [412],
        admitMode: 'GUARD_DISCRETION',
      });
      await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 71 });
    });
    const inside = await h.engine.getCache().insideNow();
    expect(inside.map(i => i.visitorName)).toEqual(['Local C', 'Server A']);
    expect(inside[0]).toMatchObject({ entryId: null, unitLabel: 'A-412' });
  });

  it('realtime pass changes refresh within 5 seconds (debounced)', async () => {
    h = await makeHarness();
    const n = h.server.callsTo('/gate/bootstrap').length;
    h.engine.realtime('gate.pass.changed');
    h.engine.realtime('gate.blacklist.changed');
    await h.advance(4_000);
    expect(h.server.callsTo('/gate/bootstrap')).toHaveLength(n);
    await h.advance(1_500);
    expect(h.server.callsTo('/gate/bootstrap')).toHaveLength(n + 1);
  });
});

describe('vehicles and staff cards (BR-27-16, 27-17)', () => {
  it('stores the full snapshot in encrypted chunks of 500 and applies deltas', async () => {
    h = await makeHarness({ signedIn: false });
    const items = Array.from({ length: 1_201 }, (_, i) => ({
      regNo: `MH12AB${String(i).padStart(4, '0')}`,
      vehicleClass: 'CAR',
      make: 'X',
      colour: 'Red',
      unitLabel: 'A-1',
      slots: [],
      ownerFirstName: null,
      status: 'VERIFIED',
      deleted: false,
    }));
    h.server.vehicles = since =>
      since
        ? {
            full: false,
            serverTime: new Date().toISOString(),
            items: [
              { ...items[0], deleted: true },
              { ...items[1], colour: 'Blue' },
            ],
          }
        : { full: true, serverTime: new Date().toISOString(), items };
    await h.signIn();
    const chunks = (await h.store.getAll('ref')).filter(r => r.dataset === 'vehicles');
    expect(chunks.map(c => c.count)).toEqual([500, 500, 201]);
    expect(h.engine.getState().cache.vehiclesAt).toBe(T0);
    await h.engine.refreshVehicles();
    const v = await h.engine.getCache().vehicles();
    expect(v).toHaveLength(1_200);
    expect(v.find(x => x.regNo === items[1].regNo)!.colour).toBe('Blue');
  });

  it('keeps the last 500 staff cards (LRU) and marks a card stale on staff.changed', async () => {
    h = await makeHarness();
    const c = h.engine.getCache();
    for (let i = 0; i < 502; i++) {
      vi.setSystemTime(T0 + i * 1_000);
      await c.rememberStaffCard({ personType: 'HELPER', personId: i, name: `P${i}` });
    }
    const cards = await c.staffCards();
    expect(cards).toHaveLength(500);
    expect(cards.some(x => x.personId === 0 || x.personId === 1)).toBe(false);
    h.engine.realtime('staff.changed', { personType: 'HELPER', personId: 501 });
    await waitFor(() => !h.engine.busy());
    await flush();
    expect((await c.staffCards()).find(x => x.personId === 501)!.stale).toBe(true);
    vi.setSystemTime(T0 + 15 * 24 * HOUR);
    expect(await c.staffCards()).toHaveLength(0);
  });
});

describe('revoke and not paired (BR-27-19, 27-20)', () => {
  it('DEVICE_REVOKED: quarantines unsent events with a fresh key, wipes the rest, emits revoked', async () => {
    h = await makeHarness();
    await offlineRecord(h, async () => {
      await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 1 });
      await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 2 });
    });
    const photo = await h.engine.addPhoto(new Blob(['jpeg'], { type: 'image/jpeg' }));
    expect(photo).toBeTruthy();
    const events: number[] = [];
    h.engine.on('revoked', e => events.push(e.quarantined));
    const seqBefore = (await h.store.get('meta', 'seqCounter'))!.value;
    h.server.when(r => r.path === '/gate/sync/batch', fail(401, 'DEVICE_REVOKED'));
    await h.engine.syncNow();
    await waitFor(() => !h.engine.busy());
    expect(events).toEqual([2]);
    expect(await h.store.count('quarantine')).toBe(2);
    for (const s of ['outbox', 'ref', 'media', 'batches', 'guards', 'drafts'] as const)
      expect(await h.store.count(s)).toBe(0);
    expect(await h.store.get('keys', 'sa_gate_key')).toBeUndefined();
    expect(await h.store.get('keys', 'quarantine_wrap')).toBeDefined();
    expect((await h.store.get('meta', 'seqCounter'))!.value).toBe(seqBefore);
    expect(h.engine.getState().cache.state).toBe('WIPED');
    expect(await h.engine.quarantineCount()).toBe(2);
    expect(await h.engine.getCache().device()).toBeNull();

    // pairing to another society deletes the quarantine too
    const r = await h.engine.savePairing({
      deviceId: 99,
      societyId: 3,
      societyName: 'Other',
      timezone: 'Asia/Kolkata',
      gateId: null,
      gateName: null,
      passPublicKey: 'pk',
      offlineSalt: null,
    });
    expect(r.wiped).toBe(true);
    expect(await h.store.count('quarantine')).toBe(0);
  });

  it('DEVICE_NOT_PAIRED is soft: LOCKED, sync stopped, data kept; same society re-pair unlocks', async () => {
    h = await makeHarness();
    await offlineRecord(h, () => h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 1 }));
    const since: number[] = [];
    h.engine.on('notPaired', e => since.push(e.since));
    h.server.when(r => r.path === '/gate/sync/batch', fail(401, 'DEVICE_NOT_PAIRED'));
    await h.engine.syncNow();
    await waitFor(() => !h.engine.busy());
    expect(since).toHaveLength(1);
    expect(h.engine.getState().cache.state).toBe('LOCKED');
    expect(await h.store.count('outbox')).toBe(1);
    expect(await h.engine.getCache().units()).toHaveLength(1);
    const r = await h.engine.savePairing({
      deviceId: 14,
      societyId: 2,
      societyName: 'Sky Heights',
      timezone: 'Asia/Kolkata',
      gateId: 77,
      gateName: 'Main Gate',
      passPublicKey: 'pk',
      offlineSalt: 'salt-1',
    });
    expect(r.wiped).toBe(false);
    expect(h.engine.getState().cache.state).toBe('FRESH');
    await h.engine.syncNow();
    expect((await h.store.getAll('outbox'))[0].status).toBe('APPLIED');
  });

  it('LOCKED becomes WIPED after 24 hours', async () => {
    h = await makeHarness();
    h.server.when(r => r.path === '/gate/devices/heartbeat', fail(401, 'DEVICE_NOT_PAIRED'));
    await h.advance(61_000);
    expect(h.engine.getState().cache.state).toBe('LOCKED');
    vi.setSystemTime(Date.now() + 24 * HOUR + 1_000);
    await h.advance(61_000);
    expect(h.engine.getState().cache.state).toBe('WIPED');
    expect(await h.store.count('ref')).toBe(0);
  });
});

describe('clock (BR-27-43, 27-44)', () => {
  it('uses corrected time for deviceRecordedAt and persists the offset', async () => {
    h = await makeHarness({ signedIn: false });
    h.server.skewMs = 130_000;
    await h.signIn();
    expect(Math.abs(h.clock.offsetMs - 130_000)).toBeLessThan(1_000);
    expect(h.engine.getState().clock.trust).toBe('DRIFT');
    const r = await offlineRecord(h, () => h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 3 }));
    expect(Math.abs(Date.parse(r.deviceRecordedAt) - (Date.now() + 130_000))).toBeLessThan(1_000);
    await flush();
    expect((await h.store.get('meta', 'clockOffsetMs'))!.value).toBe(h.clock.offsetMs);
  });

  it('JUMP: a wall-clock change of 2 minutes flags queued and later events timeSuspect (T27-26)', async () => {
    h = await makeHarness();
    const before = await offlineRecord(h, () =>
      h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 3 }),
    );
    h.server.down = true; // no new measurement
    vi.setSystemTime(Date.now() + 120_000);
    h.mono.shift -= 120_000; // performance.now() did not move
    await h.advance(30_000);
    expect(h.engine.getState().clock.trust).toBe('JUMP');
    const after = await offlineRecord(h, () =>
      h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 4 }),
    );
    const rows = await h.engine.listOutbox();
    expect(rows.find(r => r.clientEventId === before.clientEventId)!.timeSuspect).toBe(true);
    expect(rows.find(r => r.clientEventId === after.clientEventId)!.timeSuspect).toBe(true);
  });
});

describe('media queue (BR-27-54)', () => {
  it('uploads the photo first (upload-url, PUT, complete), then sends the event with photoFileId', async () => {
    h = await makeHarness();
    const id = await h.engine.addPhoto(new Blob(['jpeg-bytes'], { type: 'image/jpeg' }));
    const media = await h.store.get('media', id);
    expect(media).toMatchObject({ status: 'QUEUED', purpose: 'VISITOR_PHOTO' });
    expect(await (await h.engine.getPhoto(id))!.text()).toBe('jpeg-bytes');
    const r = await offlineRecord(h, () =>
      h.engine.recordEvent(
        'VISITOR_ENTRY_CREATE',
        { clientEventId: '', visitorType: 'GUEST', name: 'P', unitIds: [412], admitMode: 'GUARD_DISCRETION' },
        { photoLocalId: id },
      ),
    );
    await h.engine.syncNow();
    const order = h.server.calls.filter(c => c.method !== 'GET').map(c => c.path);
    const up = order.indexOf('/files/upload-url');
    const put = order.findIndex(p => p.startsWith('/put/'));
    const done = order.findIndex(p => /^\/files\/\d+\/complete$/.test(p));
    const batch = order.indexOf('/gate/sync/batch');
    expect(up).toBeGreaterThan(-1);
    expect([up < put, put < done, done < batch]).toEqual([true, true, true]);
    const uploadCall = h.server.callsTo('/files/upload-url')[0];
    expect(uploadCall.headers['Idempotency-Key']).toBe(id);
    const fileId = Number(
      h.server.calls.find(c => /\/files\/\d+\/complete/.test(c.path))!.path.split('/')[2],
    );
    const ev = (
      h.server.callsTo('/gate/sync/batch')[0].body!.events as { payload: { photoFileId?: number } }[]
    )[0];
    expect(ev.payload.photoFileId).toBe(fileId);
    expect((await h.engine.listOutbox()).find(x => x.clientEventId === r.clientEventId)!.status).toBe(
      'APPLIED',
    );
    expect(await h.store.get('media', id)).toBeUndefined();
  });

  const walkIn = (x: Harness, photoLocalId: string) =>
    offlineRecord(x, () =>
      x.engine.recordEvent(
        'VISITOR_ENTRY_CREATE',
        { clientEventId: '', visitorType: 'GUEST', name: 'P', unitIds: [412], admitMode: 'GUARD_DISCRETION' },
        { photoLocalId },
      ),
    );
  const batchEvents = (x: Harness) =>
    x.server
      .callsTo('/gate/sync/batch')
      .flatMap(c => c.body!.events as { payload: Record<string, unknown> }[]);

  it('no /files/upload-url on the backend (404): the photo goes through POST /dev/files and the walk-in carries it', async () => {
    h = await makeHarness();
    h.server.when(r => r.path === '/files/upload-url', fail(404, 'NOT_FOUND'), 1_000);
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    const r = await walkIn(h, id);
    await h.engine.syncNow();
    const dev = h.server.callsTo('/dev/files', 'POST');
    expect(dev).toHaveLength(1);
    expect(dev[0].query.get('societyId')).toBe('2');
    expect(dev[0].query.get('ownerUserId')).toBe('7');
    expect(dev[0].query.get('purpose')).toBe('VISITOR_PHOTO');
    expect(batchEvents(h)[0].payload.photoFileId).toEqual(expect.any(Number));
    expect((await h.engine.listOutbox()).find(x => x.clientEventId === r.clientEventId)!.status).toBe(
      'APPLIED',
    );
    expect(await h.store.get('media', id)).toBeUndefined();
  });

  it('a retryable upload failure (5xx, network) keeps the walk-in and its photo queued, however long it lasts', async () => {
    h = await makeHarness();
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    const r = await walkIn(h, id);
    h.server.when(r => r.path === '/files/upload-url', fail(503, 'X'), 1_000);
    await h.engine.syncNow();
    vi.setSystemTime(Date.now() + 2 * HOUR);
    await h.engine.syncNow();
    expect(h.server.callsTo('/gate/sync/batch')).toHaveLength(0);
    const item = (await h.engine.listOutbox()).find(x => x.clientEventId === r.clientEventId)!;
    expect(item.status).toBe('PENDING');
    expect(await h.store.get('media', id)).toMatchObject({ status: 'QUEUED' });
    h.server.resetOverrides(); // uploads work again → sent WITH the photo
    vi.setSystemTime(Date.now() + 10 * 60_000);
    await h.engine.syncNow();
    expect(batchEvents(h)[0].payload.photoFileId).toEqual(expect.any(Number));
  });

  it('a photo refused for good is sent without it; the walk-in is applied and the photo attached later', async () => {
    h = await makeHarness();
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    await walkIn(h, id);
    h.server.when(r => r.path === '/files/upload-url', fail(400, 'FILE_TYPE_NOT_ALLOWED'), 1);
    await h.engine.syncNow();
    expect(batchEvents(h)[0].payload.photoFileId).toBeUndefined();
    const entryId = (await h.engine.listOutbox())[0].resultEntityId;
    expect(entryId).toEqual(expect.any(Number));
    await h.engine.syncNow();
    expect(h.server.callsTo(`/gate/visitors/entries/${entryId}/photo`)).toHaveLength(1);
    expect(await h.store.get('media', id)).toBeUndefined();
  });

  it('online, no upload route at all (production backend): the walk-in goes through the batch without the photo', async () => {
    h = await makeHarness();
    // the online route asks for the photo; the batch route does not (BE 27.1 D19)
    h.server.when(r => r.path === '/gate/visitors/entries', fail(422, 'PHOTO_REQUIRED'), 1_000);
    h.server.when(r => r.path === '/files/upload-url', fail(404, 'NOT_FOUND'), 1_000);
    h.server.when(r => r.path === '/dev/files', fail(404, 'NOT_FOUND'), 1_000);
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    const r = await h.engine.recordEvent(
      'VISITOR_ENTRY_CREATE',
      {
        clientEventId: '',
        visitorType: 'GUEST',
        name: 'P',
        unitIds: [412],
        admitMode: 'PHONE_APPROVED',
        decidedByName: 'Neha',
      },
      { photoLocalId: id },
    );
    expect(r.status).toBe('PENDING');
    expect(r.photoDropped).toBe(true);
    expect(h.server.callsTo('/gate/visitors/entries', 'POST')).toHaveLength(0);
    await h.engine.syncNow();
    expect(batchEvents(h)[0].payload.photoFileId).toBeUndefined();
    expect((await h.engine.listOutbox()).find(x => x.clientEventId === r.clientEventId)!.status).toBe(
      'APPLIED',
    );
  });

  it('the photo belongs to the guard whose session sends the event, also for a relief guard', async () => {
    h = await makeHarness();
    h.engine.setSession({ deviceId: 14, societyId: 2, userId: 7, localActorUserId: 9 });
    h.server.when(r => r.path === '/files/upload-url', fail(404, 'NOT_FOUND'), 1_000);
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    await walkIn(h, id);
    await h.engine.syncNow();
    expect(h.server.callsTo('/dev/files', 'POST')[0].query.get('ownerUserId')).toBe('7');
  });

  it('an item that still ends REJECTED keeps its photo for "Edit and resubmit"', async () => {
    h = await makeHarness();
    h.server.reject = type => (type === 'VISITOR_ENTRY_CREATE' ? 'PHOTO_REQUIRED' : null);
    const id = await h.engine.addPhoto(new Blob(['x'], { type: 'image/jpeg' }));
    const r = await walkIn(h, id);
    h.server.when(r => r.path === '/files/upload-url', fail(400, 'FILE_TYPE_NOT_ALLOWED'), 1_000);
    h.server.when(r => r.path === '/dev/files', fail(400, 'FILE_TYPE_NOT_ALLOWED'), 1_000);
    await h.engine.syncNow();
    await h.engine.syncNow();
    const item = (await h.engine.listOutbox()).find(x => x.clientEventId === r.clientEventId)!;
    expect(item.status).toBe('REJECTED');
    expect(await h.store.get('media', id)).toMatchObject({ ownerClientEventId: r.clientEventId });
    expect(await h.engine.getPhoto(id)).not.toBeNull();
  });

  it('orphan media: a photo no item took is removed after an hour, one in use is kept', async () => {
    h = await makeHarness();
    const draft = await h.engine.addPhoto(new Blob(['d'], { type: 'image/jpeg' }));
    const used = await h.engine.addPhoto(new Blob(['u'], { type: 'image/jpeg' }));
    h.server.down = true;
    await walkIn(h, used);
    vi.setSystemTime(Date.now() + 2 * HOUR);
    h = await h.restart();
    expect(await h.store.get('media', draft)).toBeUndefined();
    expect(await h.store.get('media', used)).toBeDefined();
  });

  it('media quota: refuses a photo above the file limit', async () => {
    h = await makeHarness({ signedIn: false });
    h.server.config = makeConfig({ mediaFiles: 1 });
    await h.signIn();
    await h.engine.addPhoto(new Blob(['a'], { type: 'image/jpeg' }));
    await expect(h.engine.addPhoto(new Blob(['b'], { type: 'image/jpeg' }))).rejects.toMatchObject({
      code: 'LOCAL_STORAGE_FULL',
    });
    expect(h.engine.getState().storage.mediaPct).toBe(100);
  });
});

describe('conflict handlers (5.9)', () => {
  const decide = (x: Harness, targetId: number) =>
    offlineRecord(x, () =>
      x.engine.recordEvent(
        'VISITOR_ENTRY_DECISION',
        { decision: 'PHONE_APPROVED', decidedByName: 'Riya' },
        { targetId },
      ),
    );

  it('resident already approved → SUPERSEDED and a check-in is queued with the original time', async () => {
    h = await makeHarness();
    h.server.entries.set(900, { status: 'APPROVED', decisionSource: 'APP' });
    h.server.reject = t => (t === 'VISITOR_ENTRY_DECISION' ? 'VISITOR_ALREADY_DECIDED' : null);
    const d = await decide(h, 900);
    await h.engine.syncNow();
    await h.engine.syncNow();
    const rows = await h.engine.listOutbox();
    expect(rows.find(r => r.clientEventId === d.clientEventId)).toMatchObject({
      status: 'SUPERSEDED',
      resultCode: 'RESIDENT_ALREADY_APPROVED',
    });
    const checkIn = rows.find(r => r.type === 'VISITOR_ENTRY_CHECK_IN')!;
    expect(checkIn.deviceRecordedAt).toBe(d.deviceRecordedAt);
    expect(checkIn.status).toBe('APPLIED');
  });

  it('resident denied → failure queue item with a one-tap incident', async () => {
    h = await makeHarness();
    h.server.entries.set(901, { status: 'DENIED', decisionSource: 'APP' });
    h.server.reject = t => (t === 'VISITOR_ENTRY_DECISION' ? 'INVALID_STATE' : null);
    await decide(h, 901);
    await h.engine.syncNow();
    const [row] = await h.engine.listOutbox();
    expect(row).toMatchObject({ status: 'REJECTED', resultCode: 'ENTERED_AFTER_DENIED' });
    expect(incidentOffer(row)).toMatchObject({ category: 'OTHER', severity: 'MEDIUM' });
  });

  it('blacklisted walk-in → REJECTED with a TRESPASS incident offer; EXIT_DUPLICATE conflict is done', async () => {
    h = await makeHarness();
    h.server.reject = t => (t === 'VISITOR_ENTRY_CREATE' ? 'VISITOR_BLACKLISTED' : null);
    h.server.conflict = t => (t === 'VISITOR_ENTRY_EXIT' ? 'EXIT_DUPLICATE' : null);
    await offlineRecord(h, async () => {
      await h.engine.recordEvent('VISITOR_ENTRY_CREATE', {
        clientEventId: '',
        visitorType: 'GUEST',
        name: 'Bad',
        unitIds: [412],
        admitMode: 'GUARD_DISCRETION',
      });
      await h.engine.recordEvent('VISITOR_ENTRY_EXIT', {}, { targetId: 77 });
    });
    await h.engine.syncNow();
    const rows = await h.engine.listOutbox();
    expect(rows[0].status).toBe('REJECTED');
    expect(incidentOffer(rows[0])).toMatchObject({
      category: 'TRESPASS',
      title: 'Blocked visitor was let in',
    });
    expect(rows[1]).toMatchObject({ status: 'CONFLICT', resultCode: 'EXIT_DUPLICATE' });
    expect(h.engine.getState().counts).toMatchObject({ conflict: 1, rejected: 1, failed: 1 });
  });

  it('offline staff IN twice → SUPERSEDED when the open visit began earlier, else a failure item (27.5)', async () => {
    h = await makeHarness();
    const inAt = (ms: number) => new Date(ms).toISOString();
    const staffIn = (personId: number) =>
      h.engine.recordEvent('STAFF_ENTRY', {
        clientEventId: '',
        personType: 'HELP',
        personId,
        method: 'GUARD_SEARCH',
        direction: 'IN',
        occurredAt: new Date(Date.now()).toISOString(),
      });
    const [a, b] = await offlineRecord(h, async () => [await staffIn(7), await staffIn(8)]);
    h.server.when(r => r.path === '/gate/staff/entries', fail(409, 'ALREADY_INSIDE'), 2);
    h.server.when(
      r => r.path === '/gate/staff/inside',
      ok({
        staff: [],
        help: [
          { personId: 7, name: 'A', inAt: inAt(Date.now() - 60_000) },
          { personId: 8, name: 'B', inAt: inAt(Date.now() + 60_000) },
        ],
      }),
      2,
    );
    await h.engine.syncNow();
    await h.engine.syncNow();
    const rows = await h.engine.listOutbox();
    expect(rows.find(r => r.clientEventId === a.clientEventId)).toMatchObject({
      status: 'SUPERSEDED',
      resultCode: 'STAFF_ALREADY_INSIDE',
    });
    expect(rows.find(r => r.clientEventId === b.clientEventId)).toMatchObject({
      status: 'REJECTED',
      resultCode: 'ALREADY_INSIDE',
    });
    // the lane B body carries its own clientEventId (module 20 replay key)
    const sent = h.server.callsTo('/gate/staff/entries', 'POST');
    expect((sent[0].body as { clientEventId: string }).clientEventId).toBe(a.clientEventId);
  });
});
