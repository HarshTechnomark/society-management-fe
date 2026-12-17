/**
 * The real `GateEngine` (spec 27 sections 5.3, 5.4, 5.6, 5.9, 6.1 to 6.3, 7.3; contract `../engine.types.ts`).
 *
 *   const engine = createGateEngine();         // browser defaults: IndexedDB sa_gate, gateClock, gateConnectivity
 *   const engine = createGateEngine({ openStore: async () => memoryGateStore(), env: testEnv(), clock, connectivity });
 *
 * Parts: `core.ts` (outbox rows, mutex), `sync.ts` (the loop), `refCache.ts` (bootstrap, vehicles, staff cards),
 * `media.ts` (photo queue), `pure.ts` (rules without I/O), `env.ts` (browser hooks), `net.ts` (server calls).
 */
import { ApiError } from '@/lib/apiClient';
import {
  isLaneBType,
  PRIORITY_TYPES,
  type ConsoleConfig,
  type GateEventType,
  type OutboxItemType,
  type OutboxPayload,
} from '@/types/gate';
import { gateSignals, type GateSignal } from '../api';
import { gateClock, type ClockService } from '../clock';
import { gateConnectivity, type BlockReason, type ConnectivityService } from '../connectivity';
import { generateDataKey, sealRecord, uuid } from '../crypto';
import {
  getMeta,
  memoryGateStore,
  openGateDb,
  REFERENCE_STORES,
  setMeta,
  STORE_NAMES,
  type GateStore,
  type MetaValues,
  type OutboxRecord,
  type QuarantineRecord,
  type StoreName,
} from '../db';
import type {
  DeviceFacts,
  DirectResponse,
  DiscardReason,
  EngineError,
  EngineEventName,
  EngineEvents,
  EngineSession,
  EngineState,
  GateEngine,
  OutboxView,
  RecordOptions,
  RecordResult,
} from '../engine.types';
import { GateOfflineError, GatePhotoUploadError, LocalStorageFullError } from '../errors';
import { ageLevel, cacheStateOf, countsOf, initialEngineState } from '../state';
import { GATE_APP_VERSION } from '../version';
import {
  allItems,
  insertItem,
  itemByCid,
  limitsOf,
  mutex,
  openSecret,
  toView,
  updateItem,
  type Core,
} from './core';
import { browserEnv, SYNC_LOCK, SYNC_TAG, type EngineEnv } from './env';
import {
  addPhoto,
  getPhoto,
  mediaUsage,
  resizePhoto,
  uploadMedia,
  withFileId,
  type PhotoPurpose,
} from './media';
import { gateNet, type EngineNet } from './net';
import {
  ACTIVE,
  CLIENT_CODE,
  conflictOf,
  QUARANTINE_MS,
  QUEUED,
  RETRYABLE_BY_GUARD,
  routeFor,
  uploadRefused,
} from './pure';
import { createRefCache, type EngineCacheReader } from './refCache';
import {
  cleanup,
  expireOld,
  newSyncMemory,
  releasePaused,
  resetBackoff,
  sendItem,
  syncRun,
  type SyncHost,
} from './sync';

export const HEARTBEAT_MS = 60_000;
export const BOOTSTRAP_MS = 300_000;
export const VEHICLES_MS = 900_000;
export const CONFIG_MS = 600_000;
export const STORAGE_MS = 600_000;
export const JUMP_MS = 30_000;
export const TICK_MS = 10_000;
export const HOUSEKEEPING_MS = 60_000;
export const REALTIME_DEBOUNCE_MS = 5_000;
export const VEHICLES_DEBOUNCE_MS = 10_000;
export const LOW_DISK_BYTES = 50 * 1024 * 1024;

export interface EngineDeps {
  openStore?: () => Promise<GateStore>;
  clock?: ClockService;
  connectivity?: ConnectivityService;
  net?: EngineNet;
  env?: EngineEnv;
  signals?: { on(fn: (s: GateSignal, e: ApiError) => void): () => void };
  random?: () => number;
  wallNow?: () => number;
  appVersion?: string;
  resizePhoto?: (blob: Blob) => Promise<Blob>;
}

/** Realtime events the console reacts to (spec 8.10). No socket client exists yet: whoever gets one calls this. */
export type RealtimeName =
  | 'gate.pass.changed'
  | 'gate.blacklist.changed'
  | 'gate.move.updated'
  | 'gate.renovation.updated'
  | 'parking.vehicles.changed'
  | 'staff.changed'
  | 'reconnect';

/** The engine plus what is not (yet) in the contract: realtime hook, discard link, extended cache reader. */
export interface RealGateEngine extends GateEngine {
  getCache(): EngineCacheReader;
  realtime(name: RealtimeName, data?: { personType?: string; personId?: number }): void;
  refreshVehicles(opts?: { full?: boolean }): Promise<void>;
  quarantineCount(): Promise<number>;
  /** True while background work (sync, refresh, heartbeat, housekeeping) runs. */
  busy(): boolean;
}

const SELF_QUOTA_FREE: readonly OutboxItemType[] = PRIORITY_TYPES;

export function createGateEngine(deps: EngineDeps = {}): RealGateEngine {
  const clock = deps.clock ?? gateClock;
  const conn = deps.connectivity ?? gateConnectivity;
  const env = deps.env ?? browserEnv();
  const net = deps.net ?? gateNet();
  const signals = deps.signals ?? gateSignals;
  const wall = deps.wallNow ?? (() => Date.now());
  const resize = deps.resizePhoto ?? resizePhoto;
  const openStore = deps.openStore ?? (() => openGateDb().catch(() => memoryGateStore()));

  let db: GateStore | null = null;
  let opening: Promise<void> | null = null;
  let keyP: Promise<CryptoKey | null> | null = null;
  let config: ConsoleConfig | null = null;
  let session: EngineSession | null = null;
  let state: EngineState = initialEngineState();
  let revoked = false;
  let notPairedAt: number | null = null;
  let lastBootstrapAt: number | null = null;
  let vehiclesAt: number | null = null;
  let storageFacts = { outboxPct: 0, mediaPct: 0, lowDisk: false };
  let hbFailures = 0;
  let quarantineKey: CryptoKey | null = null;

  /** Background work in flight (timers, triggers): `idle()` waits for it (tests, the 27.7 spinner). */
  let inFlight = 0;
  function bg(p: Promise<unknown>) {
    inFlight++;
    void p.catch(() => undefined).finally(() => inFlight--);
  }
  const listeners = new Set<() => void>();
  const handlers = new Map<EngineEventName, Set<(d: never) => void>>();
  const emit = <E extends EngineEventName>(event: E, data: EngineEvents[E]) =>
    handlers.get(event)?.forEach(h => (h as (d: EngineEvents[E]) => void)(data));

  // ------------------------------------------------------------ core

  async function loadKey(create: boolean): Promise<CryptoKey | null> {
    const row = await db!.get('keys', 'sa_gate_key');
    if (row) return row.key;
    if (!create) return null;
    const key = await generateDataKey();
    await db!.put('keys', { id: 'sa_gate_key', key, createdAt: wall() });
    return key;
  }

  const core: Core = {
    get db() {
      return db!;
    },
    clock,
    conn,
    net,
    env,
    appVersion: deps.appVersion ?? GATE_APP_VERSION,
    wall,
    now: () => clock.now(),
    random: deps.random ?? Math.random,
    key: async () => {
      let k = await (keyP ??= loadKey(false));
      if (!k) {
        keyP = loadKey(true);
        k = await keyP;
      }
      return k!;
    },
    keyIfAny: () => (keyP ??= loadKey(false)).then(k => k ?? null),
    forgetKey: () => {
      keyP = null;
    },
    lock: mutex(),
    changed: () => void publish(),
    emit,
    limits: () => limitsOf(config),
    config: () => config,
    // the file belongs to the guard whose session sends the event (the server checks the owner)
    uploader: () => (session?.userId ? { societyId: session.societyId, userId: session.userId } : null),
  };
  const cache = createRefCache(core);

  // ------------------------------------------------------------ state

  let computing: Promise<void> | null = null;
  let dirty = false;
  function publish(): Promise<void> {
    if (!db) return Promise.resolve();
    if (computing) {
      dirty = true;
      return computing;
    }
    computing = (async () => {
      do {
        dirty = false;
        await Promise.resolve();
        await compute();
      } while (dirty);
    })().finally(() => {
      computing = null;
    });
    return computing;
  }

  async function compute() {
    const rows = await allItems(core);
    const counts = countsOf(rows.map(r => r.status));
    let oldest: string | null = null;
    for (const r of rows)
      if (QUEUED.includes(r.status) && (!oldest || r.deviceRecordedAt < oldest)) oldest = r.deviceRecordedAt;
    const now = core.now();
    const oldestAgeMs = oldest ? Math.max(0, now - Date.parse(oldest)) : null;
    const lim = core.limits();
    const active = rows.filter(r => ACTIVE.includes(r.status)).length;
    const media = await mediaUsage(core);
    const snap = clock.snapshot();
    const facts = conn.getFacts();
    storageFacts = {
      ...storageFacts,
      outboxPct: Math.round((active / lim.outboxEvents) * 100),
      mediaPct: Math.round(Math.max(media.files / lim.mediaFiles, media.bytes / lim.mediaBytes) * 100),
    };
    state = {
      ready: true,
      counts,
      oldestQueuedAt: oldest,
      oldestAgeMs,
      ageLevel: ageLevel(oldestAgeMs),
      connectivity: conn.get(),
      blocked: facts.blocked,
      clock: { trust: snap.trust, offsetMs: snap.offsetMs, measuredAt: snap.measuredAt },
      cache: {
        state: revoked
          ? 'WIPED'
          : cacheStateOf({ lastBootstrapAt, now, offlineMaxHours: lim.offlineMaxHours, notPairedAt }),
        lastBootstrapAt,
        vehiclesAt,
      },
      syncing: running !== null,
      lastSyncAt: mem.lastSyncAt,
      storage: { ...storageFacts },
    };
    listeners.forEach(l => l());
  }

  // ------------------------------------------------------------ sync host and single flight

  const mem = newSyncMemory();
  let running: Promise<void> | null = null;
  let again = false;
  let againForce = false;
  let backoffTimer: ReturnType<typeof setTimeout> | null = null;

  const canSend = () =>
    !stopped &&
    !!db &&
    !revoked &&
    notPairedAt === null &&
    !!session?.userId &&
    conn.get() !== 'BLOCKED' &&
    env.onLine() !== false;

  const host: SyncHost = {
    core,
    mem,
    canSend,
    pause: async (reason: BlockReason) => {
      if (reason === 'REVOKED' || reason === 'SOCIETY_CLOSED') await revoke();
      else if (reason === 'NOT_PAIRED') await markNotPaired();
      else if (reason === 'PLAN') conn.block('PLAN');
      // SESSION: the fetch wrapper already blocked and signalled; HELD items wait for setSession
    },
    wakeAt: at => {
      if (stopped) return;
      if (backoffTimer) clearTimeout(backoffTimer);
      backoffTimer = setTimeout(
        () => {
          backoffTimer = null;
          bg(requestSync());
        },
        Math.max(0, at - wall()),
      );
    },
    follow: (type, payload, opts) => record(type, payload, opts),
  };

  function requestSync(force = false): Promise<void> {
    if (running) {
      again = true;
      againForce ||= force;
      return running;
    }
    running = (async () => {
      let f = force;
      do {
        again = false;
        void publish();
        await env.withLock(SYNC_LOCK, () => syncRun(host, f));
        f = againForce;
        againForce = false;
      } while (again);
    })()
      .catch(() => undefined)
      .finally(() => {
        running = null;
        void publish();
      });
    return running;
  }

  // ------------------------------------------------------------ recording (BR-27-21 to 25)

  async function record<T extends OutboxItemType>(
    type: T,
    payload: OutboxPayload<T>,
    o: RecordOptions = {},
  ): Promise<RecordResult<T>> {
    await ready();
    const clientEventId = o.clientEventId ?? uuid();
    const deviceRecordedAt = o.deviceRecordedAt ?? clock.nowIso();
    const laneB = isLaneBType(type);
    const priority = PRIORITY_TYPES.includes(type);
    const body: Record<string, unknown> = { ...(payload as Record<string, unknown>) };
    if ('clientEventId' in body || !laneB) body.clientEventId = clientEventId;
    if ('deviceRecordedAt' in body || !laneB) body.deviceRecordedAt = deviceRecordedAt;

    let targetId = o.targetId ?? null;
    let preRejected = false;
    if (o.targetClientEventId && targetId == null) {
      const t = await itemByCid(core, o.targetClientEventId);
      if (t && ['APPLIED', 'CONFLICT', 'SUPERSEDED'].includes(t.status) && t.resultEntityId)
        targetId = t.resultEntityId;
      else if (t && ['REJECTED', 'EXPIRED', 'DISCARDED'].includes(t.status)) preRejected = true;
    }
    const route = routeFor(type, targetId) ?? routeFor(type, null) ?? '';
    const resolved = routeFor(type, targetId) !== null;
    const c = conn.get();
    const wantDirect =
      o.direct !== false &&
      !preRejected &&
      canSend() &&
      resolved &&
      (priority ? c !== 'OFFLINE' : c === 'ONLINE');
    const snap = clock.snapshot();

    let rec: OutboxRecord;
    try {
      rec = await insertItem(core, {
        clientEventId,
        type,
        lane: laneB ? 'B' : 'A',
        priority,
        deviceRecordedAt,
        recordedByUserId: o.recordedByUserId ?? reliefActor(),
        targetClientEventId: o.targetClientEventId ?? null,
        targetId,
        photoLocalId: o.photoLocalId ?? null,
        morePhotoLocalIds: type === 'INCIDENT_CREATE' ? o.morePhotoLocalIds : undefined,
        timeSuspect: snap.jumpAt !== null,
        secret: { payload: body, route: resolved ? routeFor(type, targetId)! : route },
        ignoreQuota: SELF_QUOTA_FREE.includes(type) || (o.direct === false && !!o.deviceRecordedAt),
        resultCode: preRejected ? CLIENT_CODE.targetRejected : null,
        decide: queued =>
          preRejected ? 'REJECTED' : wantDirect && (priority || queued === 0) ? 'SENDING' : 'PENDING',
      });
    } catch (e) {
      if (e instanceof LocalStorageFullError && !priority) throw e;
      if (!priority) throw new LocalStorageFullError();
      return sendUnstored(type, body, clientEventId, deviceRecordedAt, targetId);
    }
    env.registerSync(SYNC_TAG);
    const result: RecordResult<T> = { clientEventId, seq: rec.seq, deviceRecordedAt, status: rec.status };
    if (preRejected) {
      emit('itemSettled', { clientEventId, type, status: 'REJECTED', code: CLIENT_CODE.targetRejected });
      result.error = { code: CLIENT_CODE.targetRejected, status: 0 };
      return result;
    }
    if (rec.status === 'SENDING') {
      const out = await sendItem(host, rec.seq, { background: false });
      const now = out.rec ?? (await core.db.get('outbox', rec.seq)) ?? rec;
      result.status = now.status;
      if (out.data !== undefined && (now.status === 'APPLIED' || now.status === 'CONFLICT'))
        result.response = out.data as DirectResponse<T>;
      if (now.status === 'REJECTED' || now.status === 'EXPIRED' || now.status === 'SUPERSEDED') {
        result.error = errorOf(out.error, now.resultCode);
      }
      if (now.status === 'PENDING') bg(requestSync());
      if (o.photoLocalId && !now.photoLocalId) {
        const m = await core.db.get('media', o.photoLocalId);
        // still in the queue (not linked to the entry): the upload was refused and the entry goes without it
        if (m && m.status !== 'LINKED') result.photoDropped = true;
      }
    } else if (canSend()) bg(requestSync());
    await publish();
    return result;
  }

  function errorOf(e: ApiError | undefined, code: string | null): EngineError {
    return {
      code: code ?? e?.code ?? 'UNKNOWN_ERROR',
      status: e?.status ?? 0,
      fields: e?.errors?.map(x => x.field),
      requestId: e?.requestId,
    };
  }

  /** BR-27-21: SOS when nothing can be stored is sent directly. */
  /** BR-27-7 / 27-37: the local actor when it differs from the session user. */
  function reliefActor(): number | null {
    const a = session?.localActorUserId ?? null;
    return a != null && a !== session?.userId ? a : null;
  }

  async function sendUnstored<T extends OutboxItemType>(
    type: T,
    body: Record<string, unknown>,
    clientEventId: string,
    deviceRecordedAt: string,
    targetId: number | null,
  ): Promise<RecordResult<T>> {
    const path = routeFor(type, targetId);
    const result: RecordResult<T> = { clientEventId, seq: 0, deviceRecordedAt, status: 'REJECTED' };
    if (!path) {
      result.error = { code: CLIENT_CODE.storageFull, status: 0 };
      return result;
    }
    try {
      const data = await net.route(path, body, clientEventId);
      result.status = conflictOf(type, data) ? 'CONFLICT' : 'APPLIED';
      result.response = data as DirectResponse<T>;
    } catch (e) {
      result.error = errorOf(e instanceof ApiError ? e : undefined, CLIENT_CODE.storageFull);
    }
    return result;
  }

  async function sendDirect<T extends GateEventType>(
    type: T,
    payload: OutboxPayload<T>,
    o: Pick<RecordOptions, 'targetId' | 'clientEventId' | 'photoLocalId'> = {},
  ): Promise<DirectResponse<T>> {
    await ready();
    if (conn.get() === 'OFFLINE' || env.onLine() === false) throw new GateOfflineError();
    const clientEventId = o.clientEventId ?? uuid();
    let body: Record<string, unknown> = {
      ...(payload as Record<string, unknown>),
      clientEventId,
      deviceRecordedAt: clock.nowIso(),
    };
    const path = routeFor(type, o.targetId);
    if (!path) throw new Error(`${type} needs targetId`);
    // media first (BR-27-54): the photo row stays until the route answered
    if (o.photoLocalId && (await core.db.get('media', o.photoLocalId))) {
      try {
        body = withFileId(body, type, await uploadMedia(core, o.photoLocalId));
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        if (err && uploadRefused(err.status, err.code)) throw new GatePhotoUploadError(err.status);
        throw new GateOfflineError();
      }
    }
    try {
      const data = (await net.route(path, body, clientEventId)) as DirectResponse<T>;
      if (o.photoLocalId) await core.db.delete('media', o.photoLocalId);
      return data;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) throw new GateOfflineError();
      throw e;
    }
  }

  // ------------------------------------------------------------ revoke, not paired, pairing (BR-27-19, 27-20)

  let revoking: Promise<void> | null = null;
  function revoke(): Promise<void> {
    if (revoked) return Promise.resolve();
    revoking ??= (async () => {
      await ready();
      stopTimers();
      const queued = (await allItems(core)).filter(r => QUEUED.includes(r.status));
      const qKey = await generateDataKey();
      const rows: QuarantineRecord[] = [];
      for (const r of queued) {
        const s = await openSecret(core, r);
        if (!s) continue;
        rows.push({
          seq: r.seq,
          type: r.type,
          clientEventId: r.clientEventId,
          quarantinedAt: wall(),
          sealed: await sealRecord(qKey, 'quarantine', r.seq, {
            ...r,
            sealed: undefined,
            payload: s.payload,
            route: s.route,
          }),
        });
      }
      const seq = (await getMeta(core.db, 'seqCounter')) ?? 0;
      const society = await getMeta(core.db, 'societyId');
      await core.db.write([...STORE_NAMES], async tx => {
        for (const s of [
          'ref',
          'guards',
          'drafts',
          'logbook',
          'media',
          'outbox',
          'batches',
          'meta',
        ] as StoreName[])
          await tx.clear(s);
        await setMeta(tx, 'seqCounter', seq);
        // the society stays known: pairing to ANOTHER society deletes the quarantine (BR-27-19)
        if (society !== undefined) await setMeta(tx, 'societyId', society);
        await tx.delete('keys', 'sa_gate_key');
        await tx.put('keys', {
          id: 'quarantine_wrap',
          key: qKey,
          createdAt: wall(),
          expiresAt: wall() + QUARANTINE_MS,
        });
        for (const q of rows) await tx.put('quarantine', q);
      });
      quarantineKey = qKey;
      keyP = null;
      cache.forget();
      revoked = true;
      config = null;
      lastBootstrapAt = null;
      vehiclesAt = null;
      notPairedAt = null;
      await publish();
      emit('revoked', { quarantined: rows.length });
    })().finally(() => {
      revoking = null;
    });
    return revoking;
  }

  async function markNotPaired() {
    await ready();
    if (notPairedAt !== null || revoked) return;
    notPairedAt = core.now();
    await setMeta(core.db, 'notPairedAt', notPairedAt);
    await publish();
    emit('notPaired', { since: notPairedAt });
  }

  async function wipeReference() {
    await core.db.write([...REFERENCE_STORES], async tx => {
      for (const s of REFERENCE_STORES) await tx.clear(s);
    });
    cache.forget();
  }

  async function savePairing(facts: DeviceFacts): Promise<{ wiped: boolean }> {
    await ready();
    const oldSociety = (await getMeta(core.db, 'societyId')) ?? null;
    const wiped = oldSociety !== null && oldSociety !== facts.societyId;
    if (wiped) {
      const seq = (await getMeta(core.db, 'seqCounter')) ?? 0;
      await core.db.write([...STORE_NAMES], async tx => {
        for (const s of STORE_NAMES) await tx.clear(s);
        await setMeta(tx, 'seqCounter', seq);
      });
      keyP = null;
      cache.forget();
      config = null;
      lastBootstrapAt = null;
      vehiclesAt = null;
    }
    const meta: Partial<MetaValues> = {
      deviceId: facts.deviceId,
      societyId: facts.societyId,
      societyName: facts.societyName,
      timezone: facts.timezone,
      gateId: facts.gateId,
      gateName: facts.gateName,
      passPublicKey: facts.passPublicKey,
    };
    if (facts.offlineSalt) meta.offlineSalt = facts.offlineSalt;
    await core.db.write(['meta'], async tx => {
      for (const [k, v] of Object.entries(meta)) await setMeta(tx, k as keyof MetaValues, v as never);
      await tx.delete('meta', 'notPairedAt');
    });
    await core.key();
    notPairedAt = null;
    revoked = false;
    const b = conn.getFacts().blocked;
    if (b === 'NOT_PAIRED' || b === 'REVOKED' || b === 'SOCIETY_CLOSED') conn.unblock();
    await releasePaused(host);
    void env.persist();
    if (stopped === false) startTimers();
    await publish();
    return { wiped };
  }

  // ------------------------------------------------------------ refresh: bootstrap, config, vehicles, heartbeat

  const bootLock = mutex();
  function refreshCache(o: { full?: boolean } = {}): Promise<void> {
    return bootLock(async () => {
      await ready();
      if (revoked || notPairedAt !== null) return;
      try {
        const r = await cache.bootstrap(o.full);
        lastBootstrapAt = r.generatedAt;
        try {
          await cache.reader.saveGuardTiles(await net.guards());
        } catch {
          /* tiles are optional */
        }
        await publish();
        if (session?.userId) await refreshConfig(); // config travels with every refresh
        emit('cacheUpdated', { generatedAt: r.generatedAt });
      } catch {
        /* BR-27-15: a failed refresh keeps the data */
      }
    });
  }

  async function refreshVehicles(o: { full?: boolean } = {}) {
    await ready();
    if (revoked || notPairedAt !== null) return;
    if (config && !config.features.vehicleLookup) return;
    try {
      await cache.refreshVehicles(o.full);
      const since = await getMeta(core.db, 'vehiclesSince');
      vehiclesAt = since ? Date.parse(since) : core.now();
      await publish();
    } catch {
      /* keep the data */
    }
  }

  async function refreshConfig() {
    try {
      config = await net.config();
      await setMeta(core.db, 'lastConfig', config);
      if (config.features.offlineConsole && conn.getFacts().blocked === 'PLAN') {
        conn.unblock();
        await releasePaused(host);
      }
      await publish();
    } catch {
      /* keep the last one */
    }
  }

  async function heartbeat() {
    if (!session?.userId || !env.visible() || revoked) return;
    const s = state;
    try {
      const r = await net.heartbeat({
        appVersion: core.appVersion,
        pendingQueueSize: s.counts.queued,
        ...(s.oldestQueuedAt ? { oldestQueuedAt: s.oldestQueuedAt } : {}),
      });
      const recovered = hbFailures > 0;
      hbFailures = 0;
      if (r.passPublicKey) await setMeta(core.db, 'passPublicKey', r.passPublicKey);
      const sv = await getMeta(core.db, 'settingsVersion');
      if (typeof r.settingsVersion === 'number' && r.settingsVersion !== sv) {
        await setMeta(core.db, 'settingsVersion', r.settingsVersion);
        if (sv !== undefined) {
          bg(refreshConfig());
          bg(refreshCache());
        }
      }
      if (recovered) bg(requestSync());
    } catch {
      hbFailures++;
    }
  }

  // ------------------------------------------------------------ clock (BR-27-43, 27-44)

  let lastSavedMeasure: number | null = null;
  function onClock() {
    const snap = clock.snapshot();
    if (db && snap.measuredAt !== null && snap.measuredAt !== lastSavedMeasure) {
      lastSavedMeasure = snap.measuredAt;
      void core.db
        .write(['meta'], async tx => {
          await setMeta(tx, 'clockOffsetMs', snap.offsetMs);
          await setMeta(tx, 'clockMeasuredAt', snap.measuredAt!);
        })
        .catch(() => undefined);
    }
    void publish();
  }

  /** JUMP (BR-27-44): events recorded since the last good measurement get `timeSuspect`. */
  async function checkJump() {
    const before = clock.snapshot().measuredAt;
    if (!clock.checkJump()) return;
    const since = before ?? 0;
    for (const r of await allItems(core))
      if (!r.timeSuspect && r.createdAt >= since && (QUEUED.includes(r.status) || r.status === 'REJECTED'))
        await updateItem(core, r.seq, { timeSuspect: true });
    await publish();
  }

  // ------------------------------------------------------------ housekeeping, storage

  async function housekeeping() {
    if (!db || revoked) return;
    await expireOld(host);
    await cleanup(host);
    const now = core.now();
    const st = cacheStateOf({
      lastBootstrapAt,
      now,
      offlineMaxHours: core.limits().offlineMaxHours,
      notPairedAt,
    });
    if (st === 'WIPED' && (await core.db.count('ref')) > 0) await wipeReference();
    await publish();
  }

  async function checkStorage() {
    const e = await env.estimate();
    storageFacts = { ...storageFacts, lowDisk: !!e && e.quota > 0 && e.quota - e.usage < LOW_DISK_BYTES };
    await publish();
  }

  // ------------------------------------------------------------ timers and triggers (BR-27-33, 27-34)

  let stopped = true;
  const timers: ReturnType<typeof setInterval>[] = [];
  const offs: (() => void)[] = [];
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let vehDebounce: ReturnType<typeof setTimeout> | null = null;
  let lastConn = conn.get();

  function every(ms: number, fn: () => unknown) {
    timers.push(setInterval(() => bg(Promise.resolve(fn())), ms));
  }

  function startTimers() {
    if (timers.length) return;
    every(JUMP_MS, checkJump);
    every(TICK_MS, () => {
      if (env.visible()) conn.tick();
      return publish(); // ages and cache state move with time
    });
    every(HOUSEKEEPING_MS, housekeeping);
    every(HEARTBEAT_MS, heartbeat);
    every(BOOTSTRAP_MS, () => session?.userId && conn.get() !== 'OFFLINE' && refreshCache());
    every(VEHICLES_MS, () => session?.userId && conn.get() !== 'OFFLINE' && refreshVehicles());
    every(CONFIG_MS, () => session?.userId && conn.get() !== 'OFFLINE' && refreshConfig());
    every(STORAGE_MS, checkStorage);
  }
  function stopTimers() {
    timers.splice(0).forEach(t => clearInterval(t));
    if (backoffTimer) clearTimeout(backoffTimer);
    if (debounce) clearTimeout(debounce);
    if (vehDebounce) clearTimeout(vehDebounce);
    backoffTimer = debounce = vehDebounce = null;
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    if (!revoked) startTimers();
    offs.push(
      env.listen('window', 'online', () => {
        conn.hint(true);
        bg(requestSync());
      }),
      env.listen('window', 'offline', () => conn.hint(false)),
      env.listen('document', 'visibilitychange', () => {
        if (!env.visible()) return;
        conn.tick();
        bg(heartbeat());
        bg(requestSync());
      }),
      env.onWorkerMessage(d => {
        if ((d as { type?: string } | null)?.type === 'GATE_SYNC') bg(requestSync());
      }),
      signals.on(sig => {
        if (sig === 'revoked' || sig === 'societyClosed') bg(revoke());
        else if (sig === 'notPaired') bg(markNotPaired());
      }),
      clock.subscribe(onClock),
      conn.subscribe(() => {
        const c = conn.get();
        if (c === 'ONLINE' && lastConn !== 'ONLINE') bg(requestSync());
        lastConn = c;
        void publish();
      }),
    );
  }

  async function ready() {
    opening ??= (async () => {
      db = await openStore();
      const g = <K extends keyof MetaValues>(k: K) => getMeta(db!, k);
      const off = await g('clockOffsetMs');
      if (off !== undefined) clock.restore(off, (await g('clockMeasuredAt')) ?? null);
      config = ((await g('lastConfig')) as ConsoleConfig | undefined) ?? null;
      lastBootstrapAt = (await g('lastBootstrapAt')) ?? null;
      notPairedAt = (await g('notPairedAt')) ?? null;
      mem.lastSyncAt ??= (await g('lastSyncAt')) ?? null;
      const vs = await g('vehiclesSince');
      vehiclesAt = vs ? Date.parse(vs) : null;
      revoked = (await g('deviceId')) === undefined && !!(await db.get('keys', 'quarantine_wrap'));
      // a crash while sending: those items are sent again (the server answers DUPLICATE when they arrived)
      for (const r of await allItems(core))
        if (r.status === 'SENDING') await updateItem(core, r.seq, { status: 'PENDING' });
      await cleanup(host);
      await compute();
    })();
    return opening;
  }

  // ------------------------------------------------------------ the engine

  const engine: RealGateEngine = {
    async init() {
      await ready();
      start();
      bg(housekeeping());
      bg(checkStorage());
    },
    setSession(s) {
      const prevUser = session?.userId ?? null;
      session = s;
      if (!s?.userId || prevUser === s.userId) return;
      bg(
        (async () => {
          await ready();
          if (conn.getFacts().blocked === 'SESSION') conn.unblock();
          resetBackoff(host);
          await releasePaused(host);
          await refreshConfig();
          bg(refreshCache());
          bg(refreshVehicles());
          bg(heartbeat());
          bg(requestSync());
        })(),
      );
    },
    stop() {
      stopped = true;
      stopTimers();
      offs.splice(0).forEach(off => off());
    },
    savePairing,
    db: async () => {
      await ready();
      return core.db;
    },
    dataKey: async () => {
      await ready();
      return core.keyIfAny();
    },
    recordEvent: (type, payload, opts) => record(type, payload, opts),
    sendDirect,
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
    getCache: () => cache.reader,
    refreshCache,
    refreshVehicles,
    async addPhoto(blob, opts = {}) {
      await ready();
      return addPhoto(core, blob, (opts.purpose ?? 'VISITOR_PHOTO') as PhotoPurpose, resize);
    },
    async getPhoto(id) {
      await ready();
      return getPhoto(core, id);
    },
    async removePhoto(id) {
      await ready();
      await core.db.delete('media', id);
      await publish();
    },
    async syncNow() {
      await ready();
      await requestSync(true);
      await publish();
    },
    async listOutbox(filter) {
      await ready();
      const rows = (await allItems(core)).filter(r => !filter?.status || filter.status.includes(r.status));
      const out: OutboxView[] = [];
      for (const r of rows.sort((a, b) => a.seq - b.seq)) out.push(await toView(core, r));
      return out;
    },
    async discard(clientEventId: string, reason: DiscardReason, opts?: { linkedClientEventId?: string }) {
      await ready();
      const rec = await itemByCid(core, clientEventId);
      if (!rec || !['REJECTED', 'EXPIRED', 'CONFLICT'].includes(rec.status)) return;
      await updateItem(
        core,
        rec.seq,
        { status: 'DISCARDED' },
        {
          when: r => ['REJECTED', 'EXPIRED', 'CONFLICT'].includes(r.status),
          secret: s => ({
            ...s,
            errorDetail: {
              ...s.errorDetail,
              discardReason: reason,
              linkedClientEventId: opts?.linkedClientEventId,
            },
          }),
        },
      );
      await publish();
    },
    async retry(clientEventId) {
      await ready();
      const rec = await itemByCid(core, clientEventId);
      if (!rec || rec.status !== 'REJECTED' || !RETRYABLE_BY_GUARD.includes(rec.resultCode ?? '')) return;
      await updateItem(
        core,
        rec.seq,
        { status: 'PENDING', resultCode: null, nextAttemptAt: 0, batchId: null },
        { when: r => r.status === 'REJECTED' },
      );
      // its dependants failed only because of it
      for (const d of await allItems(core))
        if (
          d.targetClientEventId === clientEventId &&
          d.status === 'REJECTED' &&
          d.resultCode === CLIENT_CODE.targetRejected
        )
          await updateItem(core, d.seq, { status: 'PENDING', resultCode: null, nextAttemptAt: 0 });
      await publish();
      bg(requestSync());
    },
    realtime(name, data) {
      if (name === 'parking.vehicles.changed') {
        if (vehDebounce) clearTimeout(vehDebounce);
        vehDebounce = setTimeout(() => bg(refreshVehicles()), VEHICLES_DEBOUNCE_MS);
      } else if (name === 'staff.changed') {
        if (data?.personType && data.personId != null)
          bg(cache.reader.markStaffStale(data.personType, data.personId));
      } else if (name === 'reconnect') {
        bg(requestSync());
        bg(refreshCache());
      } else {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => bg(refreshCache()), REALTIME_DEBOUNCE_MS);
      }
    },
    busy: () => inFlight > 0 || running !== null,
    async quarantineCount() {
      await ready();
      return core.db.count('quarantine');
    },
  };
  return engine;
}
