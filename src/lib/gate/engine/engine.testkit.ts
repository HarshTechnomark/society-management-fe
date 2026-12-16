/**
 * Test kit for the engine: a fake gate server behind a fake `fetch` (batch route with server-side idempotency,
 * online routes, bootstrap, config, heartbeat, vehicles, file upload), and `makeHarness()` that wires the real engine
 * to the in-memory store, a test environment, its own clock and connectivity, and fake timers. Test-only.
 */
import { vi } from 'vitest';
import type { BatchEnvelope, BatchItemResult, BootstrapResult, ConsoleConfig } from '@/types/gate';
import { CONSOLE_DEFAULTS } from '@/types/gate';
import { configureGateApi } from '../api';
import { ClockService } from '../clock';
import { ConnectivityService } from '../connectivity';
import { memoryGateStore, type GateStore } from '../db';
import { createGateEngine, type RealGateEngine } from './engine';
import { testEnv, type TestEnv } from './env';
import { gateNet } from './net';

export interface FakeReq {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
  url: string;
  at: number;
}
export interface FakeRes {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
}
type Handler = (req: FakeReq) => FakeRes | Promise<FakeRes>;

export const ok = (data: unknown, status = 200): FakeRes => ({
  status,
  body: { success: true, message: 'OK', data },
});
export const fail = (
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
  headers?: Record<string, string>,
): FakeRes => ({
  status,
  body: { success: false, message: code, code, requestId: 'req-1', ...extra },
  headers,
});

export function makeConfig(over: Partial<ConsoleConfig['limits']> = {}, offlineMaxHours = 72): ConsoleConfig {
  const t = true;
  return {
    serverTime: new Date().toISOString(),
    society: { id: 2, name: 'Sky Heights', timezone: 'Asia/Kolkata', status: 'ACTIVE' },
    device: { id: 14, name: 'Main Gate tablet', gateNodeId: 77, gateName: 'Main Gate' },
    settings: { idleLockSeconds: 120, offlineMaxHours, requireFullscreen: true, emergencyContacts: [] },
    features: {
      offlineConsole: t,
      walkIn: t,
      preApproved: t,
      parcelRoom: t,
      blacklist: t,
      handover: t,
      patrol: t,
      incidents: t,
      keysAndCards: t,
      dashboard: t,
      vehicleLookup: t,
      guestParking: t,
      parkingFines: t,
      staffEntry: t,
      amenityCheckIn: t,
      moves: t,
      renovations: t,
      buildingIssues: t,
      sos: t,
    },
    limits: {
      outboxEvents: CONSOLE_DEFAULTS.outboxEvents,
      mediaFiles: CONSOLE_DEFAULTS.mediaFiles,
      mediaMegabytes: CONSOLE_DEFAULTS.mediaMegabytes,
      batchEvents: CONSOLE_DEFAULTS.batchEvents,
      ...over,
    },
    app: { minAppVersion: '1.0.0', latestAppVersion: '1.0.0' },
  };
}

export function makeBootstrap(over: Partial<BootstrapResult> = {}): BootstrapResult {
  return {
    generatedAt: new Date().toISOString(),
    society: { id: 2, name: 'Sky Heights', timezone: 'Asia/Kolkata' },
    settings: {
      approvalMode: 'RESIDENT_APPROVAL',
      approvalTimeoutSeconds: 120,
      capturePhoto: true,
      deliveryDefault: 'LEAVE_AT_GATE',
      passGraceMinutes: 15,
      overstayMinutes: 240,
    },
    gates: [{ id: 77, name: 'Main Gate' }],
    units: [{ id: 412, label: 'A-412', buildingId: 1, floor: 4, approverCount: 2 }],
    offlineSalt: 'salt-1',
    passPublicKey: 'pk',
    passes: [],
    revokedPassIds: [],
    blacklist: [],
    removedBlacklistIds: [],
    moveRequests: [],
    renovationPermits: [],
    insideNow: [],
    ...over,
  };
}

/** A gate server that remembers what it applied (idempotent by `clientEventId`). */
export function fakeServer() {
  let nextId = 9000;
  let nextBatch = 300;
  const applied = new Map<string, { id: number; status: 'APPLIED' | 'REJECTED'; code: string | null }>();
  const batches = new Map<string, string>();
  const calls: FakeReq[] = [];
  const overrides: { match: (r: FakeReq) => boolean; handler: Handler; times: number }[] = [];
  const srv = {
    calls,
    applied,
    down: false,
    /** Server clock ahead of the tablet by this much (ms). */
    skewMs: 0,
    /** Fault injection per request: drop it, answer 500, or apply it and lose the answer. */
    chaos: (_req: FakeReq): 'down' | '500' | 'lost' | null => null,
    config: makeConfig(),
    boot: () => makeBootstrap(),
    vehicles: (since: string | null) => ({
      full: !since,
      serverTime: new Date(Date.now() + srv.skewMs).toISOString(),
      items: [] as unknown[],
    }),
    /** Per-event verdict for batch items and online routes: return a code to reject. */
    reject: (_type: string, _payload: Record<string, unknown>): string | null => null,
    conflict: (_type: string): string | null => null,
    /** Envelope-level 400 for a batch (BR-27-26 split). */
    invalid: (_env: BatchEnvelope): boolean => false,
    entries: new Map<number, { status: string; decisionSource: string | null }>(),
    resetOverrides() {
      overrides.length = 0;
    },
    /** One-shot (or `times`) answer for matching requests. */
    when(match: (r: FakeReq) => boolean, handler: Handler | FakeRes, times = 1) {
      overrides.push({ match, handler: typeof handler === 'function' ? handler : () => handler, times });
    },
    callsTo: (path: string | RegExp, method?: string) =>
      calls.filter(
        c =>
          (typeof path === 'string' ? c.path === path : path.test(c.path)) &&
          (!method || c.method === method),
      ),
    fetch: vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
      const req: FakeReq = {
        method: init?.method ?? 'GET',
        path: url.pathname.replace(/^\/api\/v1/, ''),
        query: url.searchParams,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
        headers: (init?.headers ?? {}) as Record<string, string>,
        url: url.href,
        at: Date.now(),
      };
      if (srv.down) throw new TypeError('Failed to fetch');
      calls.push(req);
      const fault = srv.chaos(req);
      if (fault === 'down') throw new TypeError('Failed to fetch');
      if (fault === '500')
        return new Response(JSON.stringify({ success: false, code: 'INTERNAL_ERROR' }), { status: 500 });
      const o = overrides.find(x => x.times > 0 && x.match(req));
      let res: FakeRes;
      if (o) {
        o.times--;
        res = await o.handler(req);
      } else res = route(req);
      if (fault === 'lost') throw new TypeError('connection reset');
      return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
        status: res.status,
        headers: { 'Content-Type': 'application/json', ...res.headers },
      });
    }),
  };

  const rejected = new Map<string, string>();
  function applyOne(type: string, cid: string, payload: Record<string, unknown>, target?: string) {
    const prev = applied.get(cid);
    if (prev) return { ...prev, duplicate: true };
    const code = target && rejected.has(target) ? 'TARGET_REJECTED' : srv.reject(type, payload);
    if (code) {
      rejected.set(cid, code); // a rejection rolls back: a later resend runs again
      return { id: 0, status: 'REJECTED' as const, code, duplicate: false };
    }
    rejected.delete(cid);
    const r = {
      id: target ? (applied.get(target)?.id ?? ++nextId) : ++nextId,
      status: 'APPLIED' as const,
      code: null,
    };
    applied.set(cid, r);
    return { ...r, duplicate: false };
  }

  function route(req: FakeReq): FakeRes {
    const p = req.path;
    if (req.url.startsWith('https://storage.test/')) return { status: 200 };
    if (p === '/gate/console/config')
      return ok({ ...srv.config, serverTime: new Date(Date.now() + srv.skewMs).toISOString() });
    if (p === '/gate/bootstrap') return ok(srv.boot());
    if (p === '/gate/shift/guards') return ok([]);
    if (p === '/gate/vehicles/cache') return ok(srv.vehicles(req.query.get('since')));
    if (p === '/gate/devices/heartbeat')
      return ok({
        serverTime: new Date(Date.now() + srv.skewMs).toISOString(),
        passPublicKey: 'pk',
        settingsVersion: 1,
      });
    if (p === '/files/upload-url')
      return ok({ fileId: ++nextId, uploadUrl: `https://storage.test/put/${nextId}`, method: 'PUT' }, 201);
    if (/^\/files\/\d+\/complete$/.test(p)) return ok({ id: Number(p.split('/')[2]), status: 'UPLOADED' });
    // backend development upload (module 01 files not built): raw body → { fileId }
    if (p === '/dev/files' && req.method === 'POST') return ok({ fileId: ++nextId }, 201);
    const entryGet = /^\/gate\/visitors\/entries\/(\d+)$/.exec(p);
    if (entryGet && req.method === 'GET') {
      const e = srv.entries.get(Number(entryGet[1]));
      return e ? ok({ id: Number(entryGet[1]), ...e }) : fail(404, 'VISITOR_ENTRY_NOT_FOUND');
    }
    if (p === '/gate/sync/batch') {
      const env = req.body as unknown as BatchEnvelope;
      if (srv.invalid(env))
        return fail(400, 'VALIDATION_FAILED', { errors: [{ field: 'events.0.payload', message: 'bad' }] });
      const hash = JSON.stringify(env.events);
      const seen = batches.get(env.clientBatchId);
      if (seen !== undefined && seen !== hash) return fail(409, 'BATCH_PAYLOAD_MISMATCH');
      batches.set(env.clientBatchId, hash);
      const results: BatchItemResult[] = env.events.map((ev, i) => {
        const r = applyOne(
          ev.type,
          ev.clientEventId,
          ev.payload as unknown as Record<string, unknown>,
          ev.targetClientEventId,
        );
        const conflict = r.status === 'APPLIED' ? srv.conflict(ev.type) : null;
        return {
          i,
          clientEventId: ev.clientEventId,
          status:
            r.status === 'REJECTED'
              ? 'REJECTED'
              : conflict
                ? 'CONFLICT'
                : r.duplicate
                  ? 'DUPLICATE'
                  : 'APPLIED',
          entityType: 'visitor_entry',
          entityId: r.status === 'REJECTED' ? null : r.id,
          code: r.status === 'REJECTED' ? r.code : conflict,
          message: null,
        };
      });
      const rejected = results.filter(r => r.status === 'REJECTED').length;
      return ok({
        batchId: ++nextBatch,
        clientBatchId: env.clientBatchId,
        status: rejected === 0 ? 'COMPLETED' : rejected === results.length ? 'FAILED' : 'PARTIAL',
        duplicate: seen !== undefined,
        attemptCount: 1,
        counts: { applied: 0, duplicate: 0, conflict: 0, rejected },
        results,
        serverTime: new Date(Date.now() + srv.skewMs).toISOString(),
      });
    }
    if (req.method === 'POST' && p.startsWith('/gate/')) {
      const cid = String(req.headers['Idempotency-Key'] ?? req.body?.clientEventId ?? `${p}:${calls.length}`);
      const type = typeOf(p);
      const r = applyOne(type, cid, req.body ?? {});
      if (r.status === 'REJECTED') return fail(r.code === 'PERMISSION_DENIED' ? 403 : 422, r.code!);
      const conflict = srv.conflict(type);
      if (p === '/gate/visitors/entries')
        return ok(
          { entries: [{ id: r.id, syncConflict: conflict }], approverCounts: {}, callFlat: false },
          201,
        );
      if (p === '/gate/passes/admit')
        return ok({ entry: { id: r.id, syncConflict: conflict }, pass: { id: 1 } }, 201);
      return ok({ id: r.id, syncConflict: conflict });
    }
    return fail(404, 'NOT_FOUND');
  }
  return srv;
}
export type FakeServer = ReturnType<typeof fakeServer>;

const TYPES: [RegExp, string][] = [
  [/^\/gate\/visitors\/entries$/, 'VISITOR_ENTRY_CREATE'],
  [/record-decision$/, 'VISITOR_ENTRY_DECISION'],
  [/check-in$/, 'VISITOR_ENTRY_CHECK_IN'],
  [/\/exit$/, 'VISITOR_ENTRY_EXIT'],
  [/^\/gate\/passes\/admit$/, 'PASS_ADMIT'],
  [/^\/gate\/sos$/, 'SOS_RAISE'],
  [/^\/gate\/shift\/end$/, 'SHIFT_END'],
  [/^\/gate\/staff\/entries$/, 'STAFF_ENTRY'],
  [/^\/gate\/building-issues$/, 'BUILDING_ISSUE'],
];
const typeOf = (p: string) => TYPES.find(([re]) => re.test(p))?.[1] ?? 'OTHER';

/** Lets WebCrypto (libuv thread pool) and the fake-timer microtasks run. */
export async function flush(rounds = 30) {
  for (let i = 0; i < rounds; i++) await new Promise<void>(r => setImmediate(r));
}

export async function waitFor(cond: () => boolean, rounds = 2_000) {
  for (let i = 0; i < rounds && !cond(); i++) await new Promise<void>(r => setImmediate(r));
}

export interface Harness {
  engine: RealGateEngine;
  server: FakeServer;
  env: TestEnv;
  store: GateStore;
  clock: ClockService;
  conn: ConnectivityService;
  /** Shifts the monotonic clock (a wall-clock jump is `vi.setSystemTime` without this). */
  mono: { shift: number };
  /** Advances fake time and lets the async work run. */
  advance(ms: number): Promise<void>;
  /** A new engine over the same store and server (a restart). */
  restart(signedIn?: boolean): Promise<Harness>;
  signIn(): Promise<void>;
}

export const T0 = Date.UTC(2026, 10, 5, 9, 0, 0);

export async function makeHarness(
  o: { store?: GateStore; server?: FakeServer; signedIn?: boolean; pair?: boolean } = {},
): Promise<Harness> {
  const server = o.server ?? fakeServer();
  const store = o.store ?? memoryGateStore();
  const mono = { shift: 0 };
  const clock = new ClockService({ wallNow: () => Date.now(), monoNow: () => Date.now() + mono.shift });
  const conn = new ConnectivityService(() => Date.now());
  configureGateApi({
    fetch: server.fetch as unknown as typeof fetch,
    clock,
    connectivity: conn,
    wallNow: () => Date.now(),
  });
  const env = testEnv();
  const engine = createGateEngine({
    openStore: async () => store,
    clock,
    connectivity: conn,
    env,
    net: gateNet(() => server.fetch as unknown as typeof fetch),
    random: () => 0.5,
    resizePhoto: async b => b,
  });
  const h: Harness = {
    engine,
    server,
    env,
    store,
    clock,
    conn,
    mono,
    async advance(ms) {
      const idle = async () => {
        for (let n = 0; n < 3; n++) {
          await waitFor(() => !engine.busy());
          await flush(5);
        }
      };
      const step = 250;
      for (let t = 0; t < ms; t += step) {
        await vi.advanceTimersByTimeAsync(Math.min(step, ms - t));
        await idle();
      }
      await flush();
    },
    async restart(signedIn = o.signedIn) {
      engine.stop();
      return makeHarness({ store, server, signedIn, pair: false });
    },
    async signIn() {
      const boots = server.callsTo('/gate/bootstrap').length;
      engine.setSession({ deviceId: 14, societyId: 2, userId: 7 });
      // the background start: config, bootstrap, vehicles, heartbeat
      await waitFor(
        () =>
          server.down ||
          (server.callsTo('/gate/bootstrap').length > boots && engine.getState().cache.state === 'FRESH'),
      );
      await flush(80);
      await engine.syncNow();
      await flush();
    },
  };
  await engine.init();
  if (o.pair !== false)
    await engine.savePairing({
      deviceId: 14,
      societyId: 2,
      societyName: 'Sky Heights',
      timezone: 'Asia/Kolkata',
      gateId: 77,
      gateName: 'Main Gate',
      passPublicKey: 'pk',
      offlineSalt: 'salt-1',
    });
  if (o.signedIn !== false) await h.signIn();
  return h;
}
