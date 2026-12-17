/**
 * An in-memory `GateEngine` for screen tests and for part c until part b's real engine lands. It keeps the contract's
 * observable behaviour (ids made once, outbox first, direct send when "online", PENDING when "offline", REJECTED on a
 * server refusal, `sendDirect` throws `GateOfflineError` offline) without IndexedDB, crypto or timers.
 *
 *   const engine = createFakeEngine({ online: true, respond: (type, payload) => ({ entries: [...] }) });
 *   render(<GateProvider engine={engine}>…</GateProvider>);
 *   engine.fake.setOnline(false); engine.fake.items; engine.fake.emit('revoked', { quarantined: 0 });
 */
import { ApiError } from '@/lib/apiClient';
import type { GateEventType, OutboxItemType, OutboxPayload } from '@/types/gate';
import { isLaneBType, PRIORITY_TYPES } from '@/types/gate';
import { generateDataKey, uuid } from './crypto';
import { memoryGateStore, type GateStore } from './db';
import type {
  CachedPass,
  DeviceFacts,
  DirectResponse,
  EngineError,
  EngineEventName,
  EngineEvents,
  EngineSession,
  EngineState,
  GateCacheReader,
  GateEngine,
  InsideNowItem,
  OutboxView,
  RecordOptions,
  RecordResult,
} from './engine.types';
import { GateOfflineError } from './errors';
import { countsOf, initialEngineState } from './state';
import type {
  BootstrapBlacklistItem,
  BootstrapUnit,
  ConsoleConfig,
  GateVisitorSettings,
  GuardTile,
} from '@/types/gate';

export interface FakeCacheData {
  units: BootstrapUnit[];
  gates: { id: number; name: string }[];
  passes: CachedPass[];
  revokedPassIds: number[];
  blacklist: BootstrapBlacklistItem[];
  insideNow: InsideNowItem[];
  guards: GuardTile[];
  config: ConsoleConfig | null;
  settings: GateVisitorSettings | null;
  device: DeviceFacts | null;
}

export type FakeResponder = (
  type: OutboxItemType,
  payload: Record<string, unknown>,
  opts: RecordOptions,
) => unknown | Promise<unknown>;

export interface FakeEngineOptions {
  online?: boolean;
  /** Answers direct sends; throw an `ApiError` to simulate a refusal (status 0 = network error). */
  respond?: FakeResponder;
  cache?: Partial<FakeCacheData>;
  state?: Partial<EngineState>;
  /** Corrected time for `deviceRecordedAt` (default `Date.now`). */
  now?: () => number;
}

export interface FakeControls {
  /** Every recorded item, oldest first. */
  readonly items: OutboxView[];
  /** Photos added (`photoLocalId` → blob). */
  readonly photos: Map<string, Blob>;
  readonly session: EngineSession | null;
  readonly syncCalls: number;
  setOnline(online: boolean): void;
  setState(patch: Partial<EngineState>): void;
  setCache(patch: Partial<FakeCacheData>): void;
  setRespond(fn: FakeResponder | undefined): void;
  emit<E extends EngineEventName>(event: E, data: EngineEvents[E]): void;
}

export type FakeEngine = GateEngine & { fake: FakeControls };

const emptyCache = (): FakeCacheData => ({
  units: [],
  gates: [],
  passes: [],
  revokedPassIds: [],
  blacklist: [],
  insideNow: [],
  guards: [],
  config: null,
  settings: null,
  device: null,
});

function errorOf(e: unknown): EngineError {
  if (e instanceof ApiError)
    return {
      code: e.code,
      status: e.status,
      fields: e.errors?.map(x => x.field),
      requestId: e.requestId,
    };
  return { code: 'UNKNOWN_ERROR', status: 0 };
}

export function createFakeEngine(opts: FakeEngineOptions = {}): FakeEngine {
  let online = opts.online ?? true;
  let respond = opts.respond;
  const now = opts.now ?? (() => Date.now());
  const cache: FakeCacheData = { ...emptyCache(), ...opts.cache };
  const items: OutboxView[] = [];
  const photos = new Map<string, Blob>();
  const listeners = new Set<() => void>();
  const handlers = new Map<EngineEventName, Set<(d: never) => void>>();
  let session: EngineSession | null = null;
  let seq = 0;
  let syncCalls = 0;
  let store: GateStore | null = null;
  let key: Promise<CryptoKey> | null = null;
  let state: EngineState = {
    ...initialEngineState(),
    ready: true,
    connectivity: online ? 'ONLINE' : 'OFFLINE',
    cache: { state: 'FRESH', lastBootstrapAt: now(), vehiclesAt: null },
    ...opts.state,
  };

  const publish = (patch: Partial<EngineState> = {}) => {
    const queued = items.filter(i => ['PENDING', 'SENDING', 'HELD'].includes(i.status));
    const oldest = queued[0]?.deviceRecordedAt ?? null;
    state = {
      ...state,
      counts: countsOf(items.map(i => i.status)),
      oldestQueuedAt: oldest,
      oldestAgeMs: oldest ? Math.max(0, now() - Date.parse(oldest)) : null,
      ...patch,
    };
    listeners.forEach(l => l());
  };
  const emit = <E extends EngineEventName>(event: E, data: EngineEvents[E]) =>
    handlers.get(event)?.forEach(h => (h as (d: EngineEvents[E]) => void)(data));

  const reader: GateCacheReader = {
    units: async () => cache.units,
    gates: async () => cache.gates,
    passes: async () => cache.passes,
    revokedPassIds: async () => cache.revokedPassIds,
    blacklist: async () => cache.blacklist,
    insideNow: async () => cache.insideNow,
    guards: async () => cache.guards,
    config: async () => cache.config,
    settings: async () => cache.settings,
    device: async () => cache.device,
    markPassUsed: async (passId, localDate) => {
      cache.passes = cache.passes.map(p =>
        p.id === passId
          ? { ...p, entriesUsedLocal: p.entriesUsedLocal + 1, lastUsedDateLocal: localDate }
          : p,
      );
    },
  };

  const engine: FakeEngine = {
    init: async () => publish({ ready: true }),
    setSession: s => {
      session = s;
    },
    stop: () => undefined,

    savePairing: async facts => {
      const wiped = !!cache.device && cache.device.societyId !== facts.societyId;
      if (wiped) {
        Object.assign(cache, emptyCache());
        items.length = 0;
        store = null;
        key = null;
      }
      cache.device = facts;
      publish();
      return { wiped };
    },
    db: async () => (store ??= memoryGateStore()),
    dataKey: () => (key ??= generateDataKey()),

    async recordEvent<T extends OutboxItemType>(
      type: T,
      payload: OutboxPayload<T>,
      o: RecordOptions = {},
    ): Promise<RecordResult<T>> {
      const clientEventId = o.clientEventId ?? uuid();
      const deviceRecordedAt = o.deviceRecordedAt ?? new Date(now()).toISOString();
      const body = { ...(payload as Record<string, unknown>) };
      // lane A payloads always carry both ids (BR-27-22); lane B routes are strict, so only the keys they have
      if ('clientEventId' in body || !isLaneBType(type)) body.clientEventId = clientEventId;
      if ('deviceRecordedAt' in body || !isLaneBType(type)) body.deviceRecordedAt = deviceRecordedAt;
      const item: OutboxView = {
        seq: ++seq,
        clientEventId,
        type,
        lane: isLaneBType(type) ? 'B' : 'A',
        status: 'PENDING',
        attempts: 0,
        deviceRecordedAt,
        recordedByUserId: o.recordedByUserId ?? null,
        resultCode: null,
        resultEntityId: null,
        timeSuspect: false,
        targetId: o.targetId ?? null,
        targetClientEventId: o.targetClientEventId ?? null,
        payload: body,
      };
      items.push(item);
      publish();
      const earlierQueued = items.some(
        i => i.seq < item.seq && ['PENDING', 'SENDING', 'HELD'].includes(i.status),
      );
      const direct =
        o.direct !== false && online && (!earlierQueued || PRIORITY_TYPES.includes(type)) && !!respond;
      const result: RecordResult<T> = { clientEventId, seq: item.seq, deviceRecordedAt, status: 'PENDING' };
      if (!direct) return result;
      try {
        const response = (await respond!(type, body, o)) as DirectResponse<T>;
        item.status = 'APPLIED';
        item.attempts = 1;
        result.status = 'APPLIED';
        result.response = response;
      } catch (e) {
        item.attempts = 1;
        if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) {
          result.status = 'PENDING';
        } else {
          item.status = 'REJECTED';
          item.resultCode = e instanceof ApiError ? e.code : 'UNKNOWN_ERROR';
          item.requestId = e instanceof ApiError ? e.requestId : undefined;
          result.status = 'REJECTED';
          result.error = errorOf(e);
        }
      }
      publish();
      emitSettled(item);
      return result;
    },

    async sendDirect<T extends GateEventType>(
      type: T,
      payload: OutboxPayload<T>,
      o: Pick<RecordOptions, 'targetId' | 'clientEventId'> = {},
    ): Promise<DirectResponse<T>> {
      if (!online || !respond) throw new GateOfflineError();
      const body = { ...(payload as Record<string, unknown>), clientEventId: o.clientEventId ?? uuid() };
      try {
        return (await respond(type, body, o)) as DirectResponse<T>;
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) throw new GateOfflineError();
        throw e;
      }
    },

    getState: () => state,
    subscribe: fn => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    on: (event, handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler as (d: never) => void);
      return () => handlers.get(event)!.delete(handler as (d: never) => void);
    },

    getCache: () => reader,
    refreshCache: async () => {
      publish({ cache: { ...state.cache, state: 'FRESH', lastBootstrapAt: now() } });
      emit('cacheUpdated', { generatedAt: now() });
    },

    addPhoto: async blob => {
      const id = uuid();
      photos.set(id, blob);
      return id;
    },
    getPhoto: async id => photos.get(id) ?? null,
    removePhoto: async id => void photos.delete(id),

    syncNow: async () => {
      syncCalls++;
      if (!online || !respond) return;
      for (const item of items.filter(i => i.status === 'PENDING')) {
        try {
          await respond(item.type, item.payload, {});
          item.status = 'APPLIED';
        } catch (e) {
          if (!(e instanceof ApiError && (e.status === 0 || e.status >= 500))) {
            item.status = 'REJECTED';
            item.resultCode = e instanceof ApiError ? e.code : 'UNKNOWN_ERROR';
          }
        }
        emitSettled(item);
      }
      publish({ lastSyncAt: now() });
    },

    listOutbox: async filter =>
      items.filter(i => !filter?.status || filter.status.includes(i.status)).map(i => ({ ...i })),
    discard: async id => {
      const it = items.find(i => i.clientEventId === id);
      if (it) it.status = 'DISCARDED';
      publish();
    },
    retry: async id => {
      const it = items.find(i => i.clientEventId === id);
      if (it && it.status === 'REJECTED') it.status = 'PENDING';
      publish();
    },

    fake: {
      get items() {
        return items;
      },
      photos,
      get session() {
        return session;
      },
      get syncCalls() {
        return syncCalls;
      },
      setOnline: v => {
        online = v;
        publish({ connectivity: v ? 'ONLINE' : 'OFFLINE' });
      },
      setState: patch => publish(patch),
      setCache: patch => Object.assign(cache, patch),
      setRespond: fn => {
        respond = fn;
      },
      emit,
    },
  };

  function emitSettled(item: OutboxView) {
    if (['APPLIED', 'CONFLICT', 'REJECTED', 'SUPERSEDED', 'EXPIRED'].includes(item.status))
      emit('itemSettled', {
        clientEventId: item.clientEventId,
        type: item.type,
        status: item.status,
        code: item.resultCode,
      });
  }

  return engine;
}
