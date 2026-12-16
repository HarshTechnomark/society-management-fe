import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureGateApi } from '@/lib/gate/api';
import { ClockService } from '@/lib/gate/clock';
import { ConnectivityService } from '@/lib/gate/connectivity';
import {
  gateConsoleService,
  gateDevicesService,
  gatePassesService,
  gateShiftService,
  gateSyncService,
  gateVisitorsService,
} from './index';

const fetchFn = vi.fn<typeof fetch>();
const ok = (data: unknown, extra: object = {}) =>
  new Response(JSON.stringify({ success: true, data, ...extra }), { status: 200 });
const call = (i = 0) => {
  const [url, init] = fetchFn.mock.calls[i];
  return {
    url: String(url).replace('http://localhost:4000/api/v1', ''),
    method: init?.method,
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
    headers: init?.headers as Record<string, string>,
    credentials: init?.credentials,
  };
};

describe('gate console services', () => {
  const clock = new ClockService();
  beforeEach(() => {
    fetchFn.mockReset();
    configureGateApi({ fetch: fetchFn, clock, connectivity: new ConnectivityService() });
  });
  afterEach(() => configureGateApi({ fetch: (...a) => globalThis.fetch(...a) }));

  it('pairs and beats with the device cookie (credentials include); heartbeat feeds the clock', async () => {
    fetchFn.mockResolvedValueOnce(ok({ deviceId: 14 }));
    await gateDevicesService.pair({ pairingCode: 'ABCD2345' });
    expect(call()).toMatchObject({ url: '/gate/devices/pair', method: 'POST', credentials: 'include' });
    const server = new Date(Date.now() + 600_000).toISOString();
    fetchFn.mockResolvedValueOnce(ok({ serverTime: server, passPublicKey: 'k', settingsVersion: 3 }));
    await gateDevicesService.heartbeat({ appVersion: '1.0.0', pendingQueueSize: 2 });
    expect(call(1)).toMatchObject({
      url: '/gate/devices/heartbeat',
      body: { appVersion: '1.0.0', pendingQueueSize: 2 },
    });
    expect(Math.abs(clock.offsetMs - 600_000)).toBeLessThan(2_000);
  });

  it('shift guards, login, PIN and end (end carries the clientEventId as Idempotency-Key)', async () => {
    fetchFn.mockImplementation(async () => ok({}));
    await gateShiftService.guards();
    await gateShiftService.login({ userId: 31, pin: '2580', language: 'hi' });
    await gateShiftService.setPin({ pin: '2580', confirmPin: '2580' });
    await gateShiftService.end({ checklist: {}, clientEventId: 'c-1' });
    expect([0, 1, 2, 3].map(i => `${call(i).method ?? 'GET'} ${call(i).url}`)).toEqual([
      'GET /gate/shift/guards',
      'POST /gate/shift/login',
      'POST /gate/shift/pin',
      'POST /gate/shift/end',
    ]);
    expect(call(3).headers['Idempotency-Key']).toBe('c-1');
  });

  it('bootstrap, summary and console config', async () => {
    fetchFn.mockImplementation(async () => ok({ serverTime: new Date().toISOString() }));
    await gateConsoleService.bootstrap('2026-11-05T09:00:00.000Z');
    await gateConsoleService.summary('all');
    await gateConsoleService.config();
    expect(call(0).url).toBe('/gate/bootstrap?since=2026-11-05T09%3A00%3A00.000Z');
    expect(call(1).url).toBe('/gate/summary?gateNodeId=all');
    expect(call(2).url).toBe('/gate/console/config');
  });

  it('visitor entries and passes; create and admit send the Idempotency-Key', async () => {
    fetchFn.mockImplementation(async () =>
      ok([], { pagination: { page: 1, limit: 20, total: 0, totalPages: 0 } }),
    );
    await gateVisitorsService.createEntry({
      clientEventId: 'e-1',
      visitorType: 'GUEST',
      name: 'Rakesh',
      unitIds: [412],
      admitMode: 'REQUEST_APPROVAL',
    });
    const list = await gateVisitorsService.listEntries({ status: ['INSIDE'], page: 2 });
    await gateVisitorsService.exit(9031, { clientEventId: 'x-1' });
    await gatePassesService.admit({ clientEventId: 'p-1', code: '123456' });
    await gatePassesService.verify({ code: '123456' });
    expect(call(0).headers['Idempotency-Key']).toBe('e-1');
    expect(call(1).url).toBe('/gate/visitors/entries?status=INSIDE&page=2');
    expect(list.pagination?.total).toBe(0);
    expect(call(2).url).toBe('/gate/visitors/entries/9031/exit');
    expect(call(3)).toMatchObject({ url: '/gate/passes/admit' });
    expect(call(3).headers['Idempotency-Key']).toBe('p-1');
    expect(call(4).headers['Idempotency-Key']).toBeUndefined();
  });

  it('sync batch (no Idempotency-Key) and history', async () => {
    fetchFn.mockImplementation(async () => ok([]));
    await gateSyncService.batch({
      clientBatchId: 'b-1',
      schemaVersion: 1,
      appVersion: '1.0.0',
      deviceSentAt: new Date().toISOString(),
      clockOffsetMs: 0,
      events: [],
    });
    await gateSyncService.batches({ status: 'PARTIAL' });
    expect(call(0)).toMatchObject({ url: '/gate/sync/batch', method: 'POST' });
    expect(call(0).headers['Idempotency-Key']).toBeUndefined();
    expect(call(1).url).toBe('/gate/sync/batches?status=PARTIAL');
  });
});
