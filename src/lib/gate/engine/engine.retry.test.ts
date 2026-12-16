/** Engine retries: idempotent retry, batch reuse, split on 400, backoff, error classes, age limits, triggers (BR-27-26 to 27-34). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WalkInBody } from '@/types/gate';
import { fail, flush, makeHarness, T0, waitFor, type Harness } from './engine.testkit';

const walkIn = (name = 'Rakesh'): WalkInBody => ({
  clientEventId: '',
  visitorType: 'GUEST',
  name,
  unitIds: [412],
  admitMode: 'GUARD_DISCRETION',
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

const offline = async (x: Harness, n = 2) => {
  x.server.down = true;
  x.env.online = false;
  x.conn.hint(false);
  for (let i = 0; i < n; i++) await x.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn(`V${i}`));
  x.server.down = false;
  x.env.online = true; // the connectivity hint stays offline: nothing starts by itself
};
const record = async (x: Harness, fn: () => Promise<unknown>) => {
  x.env.online = false;
  const r = await fn();
  x.env.online = true;
  return r;
};
const batchCalls = (x: Harness) => x.server.callsTo('/gate/sync/batch');
const batchId = (x: Harness, i: number) => batchCalls(x)[i].body!.clientBatchId;

describe('retry and backoff (BR-27-26, 27-28)', () => {
  it('a failed batch is re-sent with the same clientBatchId after 2 s, then 4 s; success resets', async () => {
    h = await makeHarness();
    await offline(h);
    h.server.when(r => r.path === '/gate/sync/batch', fail(503, 'UNAVAILABLE'), 2);
    await h.engine.syncNow();
    expect(batchCalls(h)).toHaveLength(1);
    let rows = await h.store.getAll('outbox');
    expect(rows.map(r => r.status)).toEqual(['PENDING', 'PENDING']);
    expect(rows[0].batchId).toBe(batchId(h, 0));
    expect(rows[0].attempts).toBe(1);
    await h.advance(1_900);
    expect(batchCalls(h)).toHaveLength(1);
    await h.advance(200); // 2 s (jitter 0.5 → exactly the base)
    expect(batchCalls(h)).toHaveLength(2);
    await h.advance(3_900);
    expect(batchCalls(h)).toHaveLength(2);
    await h.advance(200); // 4 s
    expect(batchCalls(h)).toHaveLength(3);
    expect(new Set([0, 1, 2].map(i => batchId(h, i))).size).toBe(1);
    rows = await h.store.getAll('outbox');
    expect(rows.map(r => r.status)).toEqual(['APPLIED', 'APPLIED']);
    expect((await h.store.get('batches', batchId(h, 0) as string))?.status).toBe('CONFIRMED');
  });

  it('honours a larger Retry-After (429)', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.server.when(r => r.path === '/gate/sync/batch', fail(429, 'RATE_LIMITED', {}, { 'Retry-After': '30' }));
    await h.engine.syncNow();
    await h.advance(29_000);
    expect(batchCalls(h)).toHaveLength(1);
    await h.advance(1_500);
    expect(batchCalls(h)).toHaveLength(2);
  });

  it('Sync now ignores the backoff once', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.server.when(r => r.path === '/gate/sync/batch', fail(500, 'INTERNAL_ERROR'));
    await h.engine.syncNow();
    await h.engine.syncNow();
    expect(batchCalls(h)).toHaveLength(2);
    expect(batchId(h, 0)).toBe(batchId(h, 1));
    expect(h.engine.getState().counts.queued).toBe(0);
  });

  it('a stored batch survives a restart and is re-sent unchanged; the server answers duplicate', async () => {
    h = await makeHarness();
    await offline(h, 3);
    // the server applies it but the answer is lost
    h.server.when(
      r => r.path === '/gate/sync/batch',
      async r => {
        await h.server.fetch('http://x/api/v1/gate/sync/batch', {
          method: 'POST',
          body: JSON.stringify(r.body),
        });
        throw new TypeError('connection reset');
      },
    );
    await h.engine.syncNow();
    const first = batchId(h, 0);
    h = await h.restart();
    await h.signIn();
    const last = batchCalls(h).at(-1)!;
    expect(last.body!.clientBatchId).toBe(first);
    const rows = await h.engine.listOutbox();
    expect(rows.every(r => r.status === 'APPLIED')).toBe(true);
    expect(h.server.applied.size).toBe(3);
  });

  it('splits a batch into single events after 400 and rejects only the bad one', async () => {
    h = await makeHarness();
    await offline(h, 3);
    const bad = (await h.engine.listOutbox())[1].clientEventId;
    h.server.invalid = env => env.events.some(e => e.clientEventId === bad);
    await h.engine.syncNow();
    const sizes = batchCalls(h).map(c => (c.body!.events as unknown[]).length);
    expect(sizes[0]).toBe(3);
    expect(sizes.slice(1).every(n => n === 1)).toBe(true);
    const rows = await h.engine.listOutbox();
    expect(rows.map(r => r.status)).toEqual(['APPLIED', 'REJECTED', 'APPLIED']);
    expect(rows[1]).toMatchObject({
      resultCode: 'VALIDATION_FAILED',
      errorDetail: { fields: ['events.0.payload'] },
    });
  });
});

describe('error classes (BR-27-29)', () => {
  it('lane B 409 REQUEST_IN_PROGRESS retries after 1 second', async () => {
    h = await makeHarness();
    await record(h, () => h.engine.recordEvent('BUILDING_ISSUE', { title: 'Leak' }));
    h.server.when(r => r.path === '/gate/building-issues', fail(409, 'REQUEST_IN_PROGRESS'));
    await h.engine.syncNow();
    expect((await h.store.getAll('outbox'))[0].status).toBe('PENDING');
    await h.advance(1_200);
    expect(h.server.callsTo('/gate/building-issues')).toHaveLength(2);
    expect((await h.store.getAll('outbox'))[0].status).toBe('APPLIED');
  });

  it('batch 409 BATCH_IN_PROGRESS waits 5 seconds and re-sends the same batch', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.server.when(r => r.path === '/gate/sync/batch', fail(409, 'BATCH_IN_PROGRESS'));
    await h.engine.syncNow();
    await h.advance(4_000);
    expect(batchCalls(h)).toHaveLength(1);
    await h.advance(1_500);
    expect(batchCalls(h)).toHaveLength(2);
    expect(batchId(h, 0)).toBe(batchId(h, 1));
  });

  it('423 SOCIETY_SUSPENDED holds the item and retries every 5 minutes', async () => {
    h = await makeHarness();
    h.server.down = true;
    await h.engine.recordEvent('BUILDING_ISSUE', { title: 'Leak' });
    h.server.down = false;
    h.server.when(r => r.path === '/gate/building-issues', fail(423, 'SOCIETY_SUSPENDED'));
    await h.engine.syncNow();
    expect((await h.store.getAll('outbox'))[0].status).toBe('HELD');
    expect(h.engine.getState().counts.held).toBe(1);
    await h.advance(5 * 60_000 + 1_000);
    expect((await h.store.getAll('outbox'))[0].status).toBe('APPLIED');
  });

  it('401 session lost pauses (HELD, BLOCKED) and the next sign-in resumes', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.server.when(r => r.path === '/gate/sync/batch', fail(401, 'SESSION_EXPIRED'));
    await h.engine.syncNow();
    await flush();
    expect((await h.store.getAll('outbox'))[0].status).toBe('HELD');
    expect(h.engine.getState().connectivity).toBe('BLOCKED');
    h.engine.setSession(null);
    await h.signIn();
    expect((await h.store.getAll('outbox'))[0].status).toBe('APPLIED');
  });

  it('402 on the batch route pauses with PLAN; the data is kept', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.server.when(r => r.path === '/gate/sync/batch', fail(402, 'FEATURE_NOT_IN_PLAN'));
    await h.engine.syncNow();
    expect(h.engine.getState().blocked).toBe('PLAN');
    expect((await h.store.getAll('outbox'))[0].status).toBe('HELD');
  });

  it('a terminal item error goes to the failure queue; Retry is offered only for permission and plan', async () => {
    h = await makeHarness();
    h.server.reject = t => (t === 'VISITOR_ENTRY_CREATE' ? 'PERMISSION_DENIED' : null);
    h.server.down = true;
    const r = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    h.server.down = false;
    await h.engine.syncNow();
    expect(h.engine.getState().counts.failed).toBe(1);
    h.server.reject = () => null;
    await h.engine.retry(r.clientEventId);
    await h.engine.syncNow();
    expect((await h.engine.listOutbox())[0].status).toBe('APPLIED');

    h.server.reject = () => 'UNIT_NOT_FOUND';
    const direct = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('Z'));
    expect(direct).toMatchObject({ status: 'REJECTED', error: { code: 'UNIT_NOT_FOUND', status: 422 } });
    await h.engine.retry(direct.clientEventId);
    expect(await h.engine.listOutbox({ status: ['REJECTED'] })).toHaveLength(1);
    // edit and resubmit: new event, old one DISCARDED with a link
    h.server.reject = () => null;
    const fixed = await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn('Z2'));
    await h.engine.discard(direct.clientEventId, 'MISTAKE', { linkedClientEventId: fixed.clientEventId });
    const old = (await h.engine.listOutbox()).find(x => x.clientEventId === direct.clientEventId)!;
    expect(old).toMatchObject({
      status: 'DISCARDED',
      errorDetail: { discardReason: 'MISTAKE', linkedClientEventId: fixed.clientEventId },
    });
    expect(h.engine.getState().counts.failed).toBe(0);
  });
});

describe('age limits (BR-27-30)', () => {
  it('amber at 48 h, red at 66 h, EXPIRED at 72 h without sending', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.engine.setSession(null);
    const settled: string[] = [];
    h.engine.on('itemSettled', e => settled.push(`${e.status}:${e.code}`));
    vi.setSystemTime(T0 + 48 * 3_600_000 + 1_000);
    await h.advance(10_000);
    expect(h.engine.getState().ageLevel).toBe('AMBER');
    vi.setSystemTime(T0 + 66 * 3_600_000 + 1_000);
    await h.advance(10_000);
    expect(h.engine.getState().ageLevel).toBe('RED');
    vi.setSystemTime(T0 + 72 * 3_600_000 + 1_000);
    await h.advance(61_000);
    const [row] = await h.engine.listOutbox();
    expect(row).toMatchObject({ status: 'EXPIRED', resultCode: 'OFFLINE_EVENT_TOO_OLD' });
    expect(settled).toEqual(['EXPIRED:OFFLINE_EVENT_TOO_OLD']);
    expect(h.engine.getState().ageLevel).toBe('OK');
    expect(h.engine.getState().counts.expired).toBe(1);
    expect(batchCalls(h)).toHaveLength(0);
  });
});

describe('triggers and single flight (BR-27-33, 27-34)', () => {
  it('runs on online, the service worker GATE_SYNC message and visibility; skips when the Web Lock is busy', async () => {
    h = await makeHarness();
    await offline(h, 1);
    h.env.lockBusy = true;
    await h.engine.syncNow();
    expect(batchCalls(h)).toHaveLength(0);
    h.env.lockBusy = false;
    h.env.message({ type: 'GATE_SYNC', tag: 'sa-gate-sync' });
    await waitFor(() => batchCalls(h).length === 1);
    expect(batchCalls(h)).toHaveLength(1);
    await offline(h, 1);
    h.env.fire('window', 'online');
    await waitFor(() => batchCalls(h).length === 2);
    expect(batchCalls(h)).toHaveLength(2);
    await offline(h, 1);
    h.env.fire('document', 'visibilitychange');
    await waitFor(() => batchCalls(h).length === 3);
    expect(batchCalls(h)).toHaveLength(3);
  });

  it('two triggers at once make one run (single flight)', async () => {
    h = await makeHarness();
    await offline(h, 2);
    await Promise.all([h.engine.syncNow(), h.engine.syncNow(), h.engine.syncNow()]);
    expect(batchCalls(h)).toHaveLength(1);
  });

  it('heartbeat every 60 s with the queue size; a heartbeat after failures starts a sync', async () => {
    h = await makeHarness();
    h.server.down = true;
    await h.engine.recordEvent('VISITOR_ENTRY_CREATE', walkIn());
    await h.advance(61_000);
    h.server.down = false;
    h.server.when(r => r.path === '/gate/sync/batch', fail(503, 'X'));
    await h.engine.syncNow(); // fails, backoff
    h.server.down = true;
    await h.advance(60_000); // heartbeat fails
    h.server.down = false;
    const before = batchCalls(h).length;
    await h.advance(60_000);
    const hb = h.server.callsTo('/gate/devices/heartbeat').at(-1)!;
    expect(hb.body).toMatchObject({ appVersion: expect.any(String), pendingQueueSize: expect.any(Number) });
    expect(batchCalls(h).length).toBeGreaterThan(before);
    expect(h.engine.getState().counts.queued).toBe(0);
    expect(h.engine.getState().connectivity).toBe('ONLINE');
  });
});
