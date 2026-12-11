/** The outbox (spec 25 section 11.2, T25-47): queued offline writes are sent once, in order, with one Idempotency-Key. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAll, sampleMe } from '@/test/helpers';
import { ApiError } from '@/lib/apiClient';
import { setMe } from '@/lib/auth';
import { resetKvForTests } from './idb';
import {
  enqueue,
  flushOutbox,
  loadOutbox,
  outboxAllows,
  outboxStore,
  removeOutboxEntry,
  sendOrQueue,
} from './outbox';

const ticket = (title = 'Leaking tap') => ({
  kind: 'TICKET' as const,
  path: '/me/tickets',
  body: { unitId: 51, categoryId: 3, title, description: 'Water drips all night' },
  label: title,
});

function setOnline(on: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });
}

/** A fetch stub that records headers too (T25-47 checks the Idempotency-Key). */
function stubFetch(replies: (() => Response | Promise<Response>)[]) {
  const calls: { url: string; method: string; headers: Record<string, string>; body: unknown }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({
        url,
        method: init.method ?? 'GET',
        headers: init.headers as Record<string, string>,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      const next = replies.shift();
      if (!next) throw new TypeError('Failed to fetch');
      return next();
    }),
  );
  return calls;
}
const created = () =>
  new Response(JSON.stringify({ success: true, data: { id: 9 } }), { status: 201, headers: {} });

beforeEach(() => {
  resetAll();
  resetKvForTests();
  outboxStore.set([]);
  setMe(sampleMe({ activeSocietyId: 1 }));
  setOnline(true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  setOnline(true);
});

describe('outbox', () => {
  it('takes only complaints, building issues and read marks', async () => {
    expect(outboxAllows('TICKET', '/me/tickets')).toBe(true);
    expect(outboxAllows('BUILDING_ISSUE', '/me/building-issues')).toBe(true);
    expect(outboxAllows('MARK_READ', '/notifications/12/read')).toBe(true);
    expect(outboxAllows('MARK_READ', '/notifications/read-all')).toBe(true);
    expect(outboxAllows('TICKET', '/me/payments/orders')).toBe(false);
    await expect(enqueue({ ...ticket(), path: '/me/visitors/9/approve' })).rejects.toThrow();
  });

  it('T25-47: a complaint raised offline is sent once, online, with the same Idempotency-Key', async () => {
    setOnline(false);
    const r = await sendOrQueue(ticket(), () => Promise.reject(new Error('must not send offline')));
    expect(r.queued).toBe(true);
    const key = r.queued ? r.entry.idempotencyKey : '';
    expect(outboxStore.get()).toHaveLength(1);
    expect(outboxStore.get()[0]).toMatchObject({ status: 'WAITING', label: 'Leaking tap', societyId: 1 });

    setOnline(true);
    // first attempt: the network drops after sending; second: created
    const calls = stubFetch([
      () => {
        throw new TypeError('Failed to fetch');
      },
      created,
    ]);
    expect(await flushOutbox()).toBe(0);
    expect(outboxStore.get()[0].status).toBe('WAITING');
    expect(await flushOutbox()).toBe(1);
    expect(await flushOutbox()).toBe(0);
    expect(calls).toHaveLength(2);
    expect(calls.every(c => c.method === 'POST' && c.url.endsWith('/me/tickets'))).toBe(true);
    expect(calls.map(c => c.headers['Idempotency-Key'])).toEqual([key, key]);
    expect(outboxStore.get()).toEqual([]);
  });

  it('keeps the key of a request that failed on the network, so a retry is not created twice', async () => {
    const send = vi.fn(async (key: string) => {
      void key;
      throw new ApiError(0, 'NETWORK_ERROR', 'offline');
    });
    const r = await sendOrQueue(ticket(), send);
    expect(r.queued).toBe(true);
    expect(r.queued && r.entry.idempotencyKey).toBe(send.mock.calls[0][0]);
  });

  it('sends now when online and throws server errors to the screen', async () => {
    const r = await sendOrQueue(ticket(), async () => ({ id: 5 }));
    expect(r).toEqual({ queued: false, result: { id: 5 } });
    await expect(
      sendOrQueue(ticket(), async () => {
        throw new ApiError(422, 'VALIDATION_FAILED', 'bad');
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(outboxStore.get()).toEqual([]);
  });

  it('sends in order; a refused entry is kept as FAILED and the next one still goes', async () => {
    await enqueue(ticket('First'), 1);
    await enqueue(ticket('Second'), 2);
    await enqueue(ticket('Third'), 3);
    const sent: string[] = [];
    const n = await flushOutbox(async e => {
      sent.push(e.label);
      if (e.label === 'Second') throw new ApiError(403, 'PERMISSION_DENIED', 'no');
    });
    expect(n).toBe(2);
    expect(sent).toEqual(['First', 'Second', 'Third']);
    expect(outboxStore.get()).toEqual([
      expect.objectContaining({ label: 'Second', status: 'FAILED', error: 'PERMISSION_DENIED' }),
    ]);
    // a failed entry is not retried; the resident deletes it
    expect(await flushOutbox(async () => undefined)).toBe(0);
    await removeOutboxEntry(outboxStore.get()[0].id);
    expect(outboxStore.get()).toEqual([]);
  });

  it('stops at the first network failure and keeps the rest waiting', async () => {
    await enqueue(ticket('First'), 1);
    await enqueue(ticket('Second'), 2);
    const send = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await flushOutbox(send)).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
    expect(outboxStore.get().map(e => e.status)).toEqual(['WAITING', 'WAITING']);
  });

  it('shows only the entries of the signed-in user and active society', async () => {
    await enqueue(ticket('Mine'));
    setMe(sampleMe({ activeSocietyId: 2 }));
    expect(await loadOutbox()).toEqual([]);
    setMe(sampleMe({ activeSocietyId: 1 }));
    expect((await loadOutbox()).map(e => e.label)).toEqual(['Mine']);
  });
});
