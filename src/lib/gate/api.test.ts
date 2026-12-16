import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  classifyError,
  configureGateApi,
  gateApi,
  gateFetch,
  gateSignals,
  gateUrl,
  retryDelayMs,
  signalFor,
} from './api';
import { ClockService } from './clock';
import { ConnectivityService } from './connectivity';

describe('error classes (BR-27-29)', () => {
  it.each([
    [0, 'NETWORK_ERROR', 'item', 'RETRY'],
    [0, 'TIMEOUT', 'batch', 'RETRY'],
    [408, 'X', 'item', 'RETRY'],
    [429, 'RATE_LIMITED', 'batch', 'RETRY'],
    [500, 'INTERNAL_ERROR', 'item', 'RETRY'],
    [503, 'X', 'item', 'RETRY'],
    [409, 'REQUEST_IN_PROGRESS', 'item', 'RETRY_SOON'],
    [409, 'BATCH_IN_PROGRESS', 'batch', 'RETRY_SOON'],
    [423, 'SOCIETY_SUSPENDED', 'item', 'HOLD'],
    [400, 'VALIDATION_FAILED', 'item', 'TERMINAL'],
    [402, 'FEATURE_NOT_IN_PLAN', 'item', 'TERMINAL'],
    [403, 'PERMISSION_DENIED', 'item', 'TERMINAL'],
    [404, 'ENTRY_NOT_FOUND', 'item', 'TERMINAL'],
    [409, 'INVALID_STATE', 'item', 'TERMINAL'],
    [422, 'BATCH_ORDER_INVALID', 'batch', 'TERMINAL'],
  ] as const)('%i %s on %s → %s', (status, code, kind, cls) => {
    expect(classifyError(status, code, kind).cls).toBe(cls);
  });

  it('pauses the engine for session, device, closed society and a plan without the batch route', () => {
    expect(classifyError(401, 'UNAUTHENTICATED')).toEqual({ cls: 'PAUSE', pause: 'SESSION' });
    expect(classifyError(401, 'DEVICE_NOT_PAIRED')).toEqual({ cls: 'PAUSE', pause: 'NOT_PAIRED' });
    expect(classifyError(401, 'DEVICE_REVOKED')).toEqual({ cls: 'PAUSE', pause: 'REVOKED' });
    expect(classifyError(423, 'SOCIETY_CLOSED')).toEqual({ cls: 'PAUSE', pause: 'SOCIETY_CLOSED' });
    expect(classifyError(402, 'FEATURE_NOT_IN_PLAN', 'batch')).toEqual({ cls: 'PAUSE', pause: 'PLAN' });
    expect(classifyError(423, 'SOCIETY_SUSPENDED').waitMs).toBe(300_000);
    expect(classifyError(409, 'REQUEST_IN_PROGRESS').waitMs).toBe(1_000);
  });

  it('maps responses to console signals', () => {
    expect(signalFor(401, 'DEVICE_NOT_PAIRED')).toBe('notPaired');
    expect(signalFor(401, 'DEVICE_REVOKED')).toBe('revoked');
    expect(signalFor(401, 'SESSION_EXPIRED')).toBe('sessionLost');
    expect(signalFor(401, 'REAUTH_REQUIRED')).toBe('reauthRequired');
    expect(signalFor(423, 'SOCIETY_CLOSED')).toBe('societyClosed');
    expect(signalFor(423, 'SOCIETY_SUSPENDED')).toBe('societySuspended');
    expect(signalFor(404, 'X')).toBeNull();
  });
});

describe('backoff (BR-27-28)', () => {
  it('doubles from 2 s to 256 s, then 300 s, with ±20 % jitter, and honours a larger Retry-After', () => {
    const mid = () => 0.5;
    expect([1, 2, 3, 8, 9, 50].map(n => retryDelayMs(n, undefined, mid))).toEqual([
      2_000, 4_000, 8_000, 256_000, 300_000, 300_000,
    ]);
    expect(retryDelayMs(1, undefined, () => 0)).toBe(1_600);
    expect(retryDelayMs(1, undefined, () => 1)).toBe(2_400);
    expect(retryDelayMs(1, 30, mid)).toBe(30_000);
    expect(retryDelayMs(9, 30, mid)).toBe(300_000);
  });
});

describe('gateFetch', () => {
  let wall = 1_000_000;
  let clock: ClockService;
  let conn: ConnectivityService;
  const fetchFn = vi.fn<typeof fetch>();
  const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json', ...headers },
    });

  beforeEach(() => {
    fetchFn.mockReset();
    clock = new ClockService({ wallNow: () => wall, monoNow: () => 0 });
    conn = new ConnectivityService(() => wall);
    configureGateApi({ fetch: fetchFn, clock, connectivity: conn, wallNow: () => wall });
  });
  afterEach(() => {
    configureGateApi({ fetch: (...a) => globalThis.fetch(...a) });
  });

  it('sends with credentials, no-store, the app version and the idempotency key; feeds clock and connectivity', async () => {
    fetchFn.mockImplementationOnce(async () => {
      wall += 200;
      return reply(200, { success: true, data: { serverTime: new Date(wall - 100 + 60_000).toISOString() } });
    });
    const r = await gateFetch<{ serverTime: string }>('/gate/devices/heartbeat', {
      method: 'POST',
      body: { appVersion: '1.0.0', pendingQueueSize: 0 },
      idempotencyKey: 'k-1',
      serverTimeOf: d => (d as { serverTime: string }).serverTime,
    });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://localhost:4000/api/v1/gate/devices/heartbeat');
    expect(init).toMatchObject({ method: 'POST', credentials: 'include', cache: 'no-store' });
    const headers = init!.headers as Record<string, string>;
    expect(headers['Idempotency-Key']).toBe('k-1');
    expect(headers['X-App-Version']).toMatch(/^\d+\.\d+\.\d+$/);
    expect(r.rttMs).toBe(200);
    expect(clock.offsetMs).toBe(60_000);
    expect(conn.get()).toBe('ONLINE');
  });

  it('uses the Date header when there is no body serverTime', async () => {
    const date = new Date(Math.floor((wall + 120_000) / 1000) * 1000).toUTCString();
    fetchFn.mockResolvedValueOnce(reply(200, { success: true, data: [] }, { Date: date }));
    await gateApi('/gate/shift/guards');
    expect(Math.abs(clock.offsetMs - 120_000)).toBeLessThan(1_000);
  });

  it('counts network errors and 5xx as failures; a network error is status 0', async () => {
    fetchFn.mockRejectedValue(new TypeError('Failed to fetch'));
    for (let i = 0; i < 3; i++)
      await expect(gateApi('/gate/summary')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(conn.get()).toBe('OFFLINE');
    fetchFn.mockResolvedValueOnce(reply(503, { success: false, code: 'X' }));
    await expect(gateApi('/gate/summary')).rejects.toMatchObject({ status: 503 });
    expect(conn.getFacts().consecutiveFailures).toBe(4);
  });

  it('times out after the limit as TIMEOUT', async () => {
    fetchFn.mockImplementationOnce(
      (_u, init) =>
        new Promise((_r, reject) =>
          init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))),
        ),
    );
    await expect(gateApi('/gate/summary', { timeoutMs: 5 })).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 0,
    });
  });

  it('refreshes once on 401 UNAUTHENTICATED and retries', async () => {
    fetchFn
      .mockResolvedValueOnce(reply(401, { success: false, code: 'UNAUTHENTICATED' }))
      .mockResolvedValueOnce(reply(200, { success: true, data: {} }))
      .mockResolvedValueOnce(reply(200, { success: true, data: { ok: 1 } }));
    await expect(gateApi('/gate/summary')).resolves.toEqual({ ok: 1 });
    expect(String(fetchFn.mock.calls[1][0])).toContain('/auth/refresh');
  });

  it('raises sessionLost when the refresh fails, never redirects, and blocks the engine', async () => {
    const seen: string[] = [];
    const off = gateSignals.on(s => seen.push(s));
    fetchFn
      .mockResolvedValueOnce(reply(401, { success: false, code: 'UNAUTHENTICATED' }))
      .mockResolvedValueOnce(reply(401, { success: false, code: 'UNAUTHENTICATED' }));
    await expect(gateApi('/gate/summary')).rejects.toBeInstanceOf(ApiError);
    expect(seen).toEqual(['sessionLost']);
    expect(conn.get()).toBe('BLOCKED');
    off();
  });

  it('raises notPaired and revoked from the device middleware', async () => {
    const seen: string[] = [];
    const off = gateSignals.on(s => seen.push(s));
    fetchFn
      .mockResolvedValueOnce(reply(401, { success: false, code: 'DEVICE_NOT_PAIRED' }))
      .mockResolvedValueOnce(reply(401, { success: false, code: 'DEVICE_REVOKED' }));
    await expect(gateApi('/gate/shift/guards')).rejects.toMatchObject({ code: 'DEVICE_NOT_PAIRED' });
    await expect(gateApi('/gate/shift/guards')).rejects.toMatchObject({ code: 'DEVICE_REVOKED' });
    expect(seen).toEqual(['notPaired', 'revoked']);
    off();
  });

  it('keeps recover:false calls quiet', async () => {
    const seen: string[] = [];
    const off = gateSignals.on(s => seen.push(s));
    fetchFn.mockResolvedValueOnce(reply(401, { success: false, code: 'DEVICE_NOT_PAIRED' }));
    await expect(gateApi('/gate/devices/pair', { method: 'POST', recover: false })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(seen).toEqual([]);
    off();
  });

  it('builds query strings with arrays joined by commas', () => {
    expect(gateUrl('/gate/visitors/entries', { status: ['WAITING', 'INSIDE'], q: undefined, page: 2 })).toBe(
      'http://localhost:4000/api/v1/gate/visitors/entries?status=WAITING%2CINSIDE&page=2',
    );
  });
});
