/**
 * The console's local database (spec 27 section 7.3, BR-27-65): IndexedDB `sa_gate`, version 1, ten stores. One
 * interface (`GateStore`) with two adapters: `openGateDb()` (IndexedDB, promise wrapper, no npm package) and
 * `memoryGateStore()` (tests, and the fallback when IndexedDB is blocked). Both behave the same: keyPaths, indexes,
 * unique `outbox.clientEventId`, atomic multi-store writes.
 *
 * Encryption is NOT done here: callers seal the private part with `crypto.ts` BEFORE opening a transaction (an
 * IndexedDB transaction commits as soon as the code awaits anything that is not one of its own requests, so never
 * await WebCrypto, fetch or timers inside `write()`).
 */
import type { OutboxItemType } from '@/types/gate';
import type { Sealed } from './crypto';

export const GATE_DB_NAME = 'sa_gate';
export const GATE_DB_VERSION = 1;

export const STORE_NAMES = [
  'meta',
  'keys',
  'ref',
  'outbox',
  'batches',
  'media',
  'drafts',
  'guards',
  'logbook',
  'quarantine',
] as const;
export type StoreName = (typeof STORE_NAMES)[number];

interface IndexDef {
  name: string;
  keyPath: string;
  unique?: boolean;
}
interface StoreDef {
  keyPath: string;
  indexes: IndexDef[];
}

/** Spec 7.3 keys and indexes. */
export const STORE_SCHEMA: Record<StoreName, StoreDef> = {
  meta: { keyPath: 'key', indexes: [] },
  keys: { keyPath: 'id', indexes: [] },
  ref: { keyPath: 'id', indexes: [{ name: 'dataset', keyPath: 'dataset' }] },
  outbox: {
    keyPath: 'seq',
    indexes: [
      { name: 'clientEventId', keyPath: 'clientEventId', unique: true },
      { name: 'status', keyPath: 'status' },
      { name: 'nextAttemptAt', keyPath: 'nextAttemptAt' },
    ],
  },
  batches: { keyPath: 'clientBatchId', indexes: [{ name: 'status', keyPath: 'status' }] },
  media: {
    keyPath: 'id',
    indexes: [
      { name: 'ownerClientEventId', keyPath: 'ownerClientEventId' },
      { name: 'status', keyPath: 'status' },
    ],
  },
  drafts: { keyPath: 'screen', indexes: [] },
  guards: { keyPath: 'userId', indexes: [] },
  logbook: { keyPath: 'id', indexes: [{ name: 'at', keyPath: 'at' }] },
  quarantine: { keyPath: 'seq', indexes: [] },
};

/** Stores deleted when the cache becomes WIPED (BR-27-14); the outbox, batches and quarantine stay. */
export const REFERENCE_STORES: readonly StoreName[] = ['ref', 'guards', 'drafts', 'logbook'];

// ------------------------------------------------------------------ record shapes

/** Plain `meta` values (spec 7.3). Read and write them with `getMeta` / `setMeta`. */
export interface MetaValues {
  deviceId: number;
  societyId: number;
  societyName: string;
  timezone: string;
  gateId: number | null;
  gateName: string | null;
  passPublicKey: string;
  offlineSalt: string;
  /** Wall time of the last send the server answered ("Last sync"), ms. */
  lastSyncAt: number;
  /** `generatedAt` of the last successful bootstrap, ms. */
  lastBootstrapAt: number;
  vehiclesSince: string;
  vehiclesFullAt: number;
  clockOffsetMs: number;
  clockMeasuredAt: number;
  /** Monotonic outbox counter; survives wipes (BR-27-23). */
  seqCounter: number;
  language: string;
  theme: string;
  textSize: string;
  settingsVersion: number;
  schemaVersion: number;
  /** Last `GET /gate/console/config` data. */
  lastConfig: unknown;
  /** When `401 DEVICE_NOT_PAIRED` was first seen (BR-27-20: 24 hours of grace). */
  notPairedAt: number;
  /**
   * The console was on the Lock screen (BR-27-8): a reload with the SAME server session opens the Lock screen again.
   * A fresh sign-in has another session id and is not locked by it.
   */
  lockedFor: { userId: number; sessionId: number | null };
  /** BR-27-7: the relief guard of an offline handover, preselected on Shift Login once the shift end is sent. */
  reliefUserId: number;
  /** BR-27-55: the language each guard picked on this device (user id → UI locale). */
  guardLanguages: Record<string, string>;
}
export type MetaKey = keyof MetaValues;
export interface MetaRecord<K extends MetaKey = MetaKey> {
  key: K;
  value: MetaValues[K];
}

export interface KeyRecord {
  id: 'sa_gate_key' | 'quarantine_wrap';
  /** Non-extractable `CryptoKey` (structured-cloned by IndexedDB). */
  key: CryptoKey;
  createdAt: number;
  expiresAt?: number;
}

/** Reference datasets of spec 7.3 (chunks of 500 records). */
export const REF_DATASETS = [
  'units',
  'passes',
  'revoked',
  'blacklist',
  'insideNow',
  'moves',
  'renovations',
  'vehicles',
  'staff',
  'rounds',
  'amenityToday',
  'deliveriesAtGate',
  'keysOut',
  'notices',
  'gates',
  'settings',
] as const;
export type RefDataset = (typeof REF_DATASETS)[number];
export const REF_CHUNK_SIZE = 500;
export const refId = (dataset: RefDataset, chunk: number) => `${dataset}:${chunk}`;
export interface RefRecord {
  /** `dataset:chunk` */
  id: string;
  dataset: RefDataset;
  chunk: number;
  count: number;
  updatedAt: number;
  /** The chunk's records as a JSON array. */
  sealed: Sealed;
}

/** Spec 6.1 outbox item states. */
export const OUTBOX_STATUSES = [
  'PENDING',
  'SENDING',
  'HELD',
  'APPLIED',
  'CONFLICT',
  'REJECTED',
  'SUPERSEDED',
  'EXPIRED',
  'DISCARDED',
] as const;
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number];
/** Lane A: batch events (8.9 table A). Lane B: one by one to their own routes (table B). */
export type Lane = 'A' | 'B';
export interface OutboxRecord {
  seq: number;
  clientEventId: string;
  lane: Lane;
  type: OutboxItemType;
  status: OutboxStatus;
  priority: boolean;
  attempts: number;
  /** ms; 0 = now. */
  nextAttemptAt: number;
  deviceRecordedAt: string;
  recordedByUserId: number | null;
  targetClientEventId: string | null;
  targetId: number | null;
  batchId: string | null;
  resultEntityId: number | null;
  resultCode: string | null;
  timeSuspect: boolean;
  photoLocalId: string | null;
  createdAt: number;
  updatedAt: number;
  /** `OutboxSecret` sealed for `outbox:<seq>`. */
  sealed: Sealed;
}
/** The encrypted part of an outbox item. */
export interface OutboxSecret {
  payload: Record<string, unknown>;
  /** Online route with `:id` filled, e.g. `/gate/visitors/entries/9031/exit`. */
  route: string;
  errorDetail?: {
    requestId?: string;
    fields?: string[];
    discardReason?: string;
    linkedClientEventId?: string;
  };
}

export interface BatchRecord {
  clientBatchId: string;
  eventSeqs: number[];
  status: 'SENT' | 'CONFIRMED';
  attempts: number;
  sentAt: number;
  confirmedAt?: number;
}

export type MediaStatus = 'QUEUED' | 'UPLOADING' | 'UPLOADED' | 'LINKED' | 'DROPPED';
export interface MediaRecord {
  id: string;
  ownerClientEventId: string | null;
  purpose: 'VISITOR_PHOTO' | 'SECURITY_EVIDENCE' | 'TICKET_PHOTO';
  mime: string;
  sizeBytes: number;
  status: MediaStatus;
  fileId: number | null;
  attempts: number;
  createdAt: number;
  /** The JPEG bytes sealed for `media:<id>` (`encryptBytes`). */
  sealed: Sealed;
}

export interface DraftRecord {
  screen: string;
  updatedAt: number;
  sealed: Sealed;
}

export interface GuardRecord {
  userId: number;
  name: string;
  hasPin: boolean;
  /** ms; the local verifier is unusable after it (BR-27-9). */
  validUntil: number | null;
  failedCount: number;
  lockedUntil: number | null;
  /** `{ salt, verifier, iterations, createdAt }` sealed for `guards:<userId>`; absent without a verifier. */
  sealed?: Sealed;
}

export interface LogbookRecord {
  /** `clientEventId` or `entry:<id>` */
  id: string;
  at: number;
  kind: string;
  sealed: Sealed;
}

export interface QuarantineRecord {
  seq: number;
  type: OutboxItemType;
  clientEventId: string;
  quarantinedAt: number;
  sealed: Sealed;
}

export interface StoreRecords {
  meta: MetaRecord;
  keys: KeyRecord;
  ref: RefRecord;
  outbox: OutboxRecord;
  batches: BatchRecord;
  media: MediaRecord;
  drafts: DraftRecord;
  guards: GuardRecord;
  logbook: LogbookRecord;
  quarantine: QuarantineRecord;
}
export type StoreRecord<S extends StoreName> = StoreRecords[S];
export type StoreKey = IDBValidKey;

// ------------------------------------------------------------------ interface

/** Index lookup: `only` (equal), or a `lower` / `upper` range (inclusive). */
export interface IndexQuery {
  index: string;
  only?: IDBValidKey;
  lower?: IDBValidKey;
  upper?: IDBValidKey;
  limit?: number;
}

export interface GateReadTx {
  get<S extends StoreName>(store: S, key: StoreKey): Promise<StoreRecord<S> | undefined>;
  /** All rows by primary key order, or the rows of an index query in index order. */
  getAll<S extends StoreName>(store: S, query?: IndexQuery): Promise<StoreRecord<S>[]>;
  count<S extends StoreName>(store: S, query?: IndexQuery): Promise<number>;
}
export interface GateWriteTx extends GateReadTx {
  put<S extends StoreName>(store: S, value: StoreRecord<S>): Promise<void>;
  /** Like `put` but fails with `ConstraintError` when the key exists. */
  add<S extends StoreName>(store: S, value: StoreRecord<S>): Promise<void>;
  delete<S extends StoreName>(store: S, key: StoreKey): Promise<void>;
  clear(store: StoreName): Promise<void>;
}
/**
 * One API over IndexedDB and memory. The single-operation methods run in their own transaction; `write()` runs
 * several operations atomically (all or nothing; throw inside `fn` to roll back).
 */
export interface GateStore extends GateWriteTx {
  readonly kind: 'indexeddb' | 'memory';
  read<T>(stores: readonly StoreName[], fn: (tx: GateReadTx) => Promise<T>): Promise<T>;
  write<T>(stores: readonly StoreName[], fn: (tx: GateWriteTx) => Promise<T>): Promise<T>;
  close(): void;
}

export class GateStoreError extends Error {
  constructor(
    public readonly code: 'ConstraintError' | 'QuotaExceededError' | 'UnknownError' | 'VersionError',
    message: string,
  ) {
    super(message);
    this.name = code;
  }
}

/** `meta` helpers. */
export async function getMeta<K extends MetaKey>(db: GateReadTx, key: K): Promise<MetaValues[K] | undefined> {
  const row = (await db.get('meta', key)) as MetaRecord<K> | undefined;
  return row?.value;
}
export function setMeta<K extends MetaKey>(db: GateWriteTx, key: K, value: MetaValues[K]): Promise<void> {
  return db.put('meta', { key, value } as MetaRecord);
}

// ------------------------------------------------------------------ migrations (BR-27-65)

type Migration = (db: IDBDatabase, tx: IDBTransaction) => void;

/** Creates every store and index of `STORE_SCHEMA` that is missing. */
function ensureSchema(db: IDBDatabase, tx: IDBTransaction) {
  for (const name of STORE_NAMES) {
    const def = STORE_SCHEMA[name];
    const store = db.objectStoreNames.contains(name)
      ? tx.objectStore(name)
      : db.createObjectStore(name, { keyPath: def.keyPath });
    for (const ix of def.indexes)
      if (!store.indexNames.contains(ix.name))
        store.createIndex(ix.name, ix.keyPath, { unique: ix.unique ?? false });
  }
}

/**
 * One function per version, run in order inside the one `versionchange` transaction. A throwing step aborts the
 * upgrade and keeps the old database (the outbox is never dropped by a migration). Add `2: (db, tx) => …` here.
 */
export const MIGRATIONS: Record<number, Migration> = {
  1: ensureSchema,
};

/** The versions to run when upgrading from `oldVersion` to `newVersion` (pure). */
export function migrationSteps(oldVersion: number, newVersion: number): number[] {
  const out: number[] = [];
  for (let v = Math.max(1, oldVersion + 1); v <= newVersion; v++) out.push(v);
  return out;
}

// ------------------------------------------------------------------ IndexedDB adapter

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(wrapError(r.error));
  });

function wrapError(e: DOMException | Error | null | undefined): Error {
  const name = e?.name;
  if (name === 'ConstraintError' || name === 'QuotaExceededError' || name === 'VersionError')
    return new GateStoreError(name, e?.message ?? name);
  if (e instanceof Error) return e;
  return new GateStoreError('UnknownError', (e as { message?: string } | null)?.message ?? 'IndexedDB error');
}

function rangeOf(q: IndexQuery): IDBKeyRange | IDBValidKey | undefined {
  if (q.only !== undefined) return q.only;
  if (q.lower !== undefined && q.upper !== undefined) return IDBKeyRange.bound(q.lower, q.upper);
  if (q.lower !== undefined) return IDBKeyRange.lowerBound(q.lower);
  if (q.upper !== undefined) return IDBKeyRange.upperBound(q.upper);
  return undefined;
}

function idbTx(t: IDBTransaction): GateWriteTx {
  return {
    get: (s, key) => req(t.objectStore(s).get(key)),
    getAll: (s, q) => {
      const st = t.objectStore(s);
      if (!q) return req(st.getAll());
      return req(st.index(q.index).getAll(rangeOf(q) ?? null, q.limit));
    },
    count: (s, q) => {
      const st = t.objectStore(s);
      return req(q ? st.index(q.index).count(rangeOf(q)) : st.count());
    },
    put: async (s, v) => void (await req(t.objectStore(s).put(v))),
    add: async (s, v) => void (await req(t.objectStore(s).add(v))),
    delete: async (s, key) => void (await req(t.objectStore(s).delete(key))),
    clear: async s => void (await req(t.objectStore(s).clear())),
  } as GateWriteTx;
}

async function runTx<T>(
  db: IDBDatabase,
  stores: readonly StoreName[],
  mode: IDBTransactionMode,
  fn: (tx: GateWriteTx) => Promise<T>,
): Promise<T> {
  const t = db.transaction([...stores], mode);
  const done = new Promise<void>((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onabort = () => reject(wrapError(t.error ?? new DOMException('Transaction aborted', 'AbortError')));
    t.onerror = () => undefined; // reported by onabort
  });
  let result: T;
  try {
    result = await fn(idbTx(t));
  } catch (e) {
    try {
      t.abort();
    } catch {
      /* already finished */
    }
    await done.catch(() => undefined);
    throw e;
  }
  await done;
  return result;
}

/**
 * Opens (and upgrades) `sa_gate`. Rejects with `GateStoreError` when IndexedDB is missing or blocked, or when a
 * migration failed (the old database stays; the console shows the update error screen with Retry).
 */
export function openGateDb(
  opts: { name?: string; version?: number; factory?: IDBFactory } = {},
): Promise<GateStore> {
  const factory = opts.factory ?? (typeof indexedDB !== 'undefined' ? indexedDB : undefined);
  const version = opts.version ?? GATE_DB_VERSION;
  if (!factory) return Promise.reject(new GateStoreError('UnknownError', 'IndexedDB is not available'));
  return new Promise((resolve, reject) => {
    const open = factory.open(opts.name ?? GATE_DB_NAME, version);
    open.onupgradeneeded = ev => {
      const db = open.result;
      const tx = open.transaction!;
      try {
        for (const v of migrationSteps(ev.oldVersion, ev.newVersion ?? version)) MIGRATIONS[v]?.(db, tx);
      } catch (e) {
        tx.abort();
        reject(wrapError(e as Error));
      }
    };
    open.onblocked = () => reject(new GateStoreError('UnknownError', 'sa_gate is open in an older tab'));
    open.onerror = () => reject(wrapError(open.error));
    open.onsuccess = () => {
      const db = open.result;
      db.onversionchange = () => db.close();
      const single =
        <A extends unknown[], R>(mode: IDBTransactionMode, fn: (tx: GateWriteTx, ...a: A) => Promise<R>) =>
        (store: StoreName, ...a: A) =>
          runTx(db, [store], mode, tx => fn(tx, ...a));
      const store: GateStore = {
        kind: 'indexeddb',
        get: (s, k) => single('readonly', (tx, kk: StoreKey) => tx.get(s, kk))(s, k),
        getAll: (s, q) => single('readonly', (tx, qq?: IndexQuery) => tx.getAll(s, qq))(s, q),
        count: (s, q) => single('readonly', (tx, qq?: IndexQuery) => tx.count(s, qq))(s, q),
        put: (s, v) => single('readwrite', (tx, vv: typeof v) => tx.put(s, vv))(s, v),
        add: (s, v) => single('readwrite', (tx, vv: typeof v) => tx.add(s, vv))(s, v),
        delete: (s, k) => single('readwrite', (tx, kk: StoreKey) => tx.delete(s, kk))(s, k),
        clear: s => single('readwrite', tx => tx.clear(s))(s),
        read: (stores, fn) => runTx(db, stores, 'readonly', fn),
        write: (stores, fn) => runTx(db, stores, 'readwrite', fn),
        close: () => db.close(),
      };
      resolve(store);
    };
  });
}

// ------------------------------------------------------------------ memory adapter

const cmp = (a: IDBValidKey, b: IDBValidKey): number => {
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
};
/** Records are copied in and out, as IndexedDB does (CryptoKey and buffers stay usable). */
const copy = <T>(v: T): T => {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
};

/** In-memory `GateStore` with the same keys, indexes, unique checks and all-or-nothing `write()`. */
export function memoryGateStore(): GateStore {
  const data = new Map<StoreName, Map<IDBValidKey, unknown>>(STORE_NAMES.map(n => [n, new Map()]));

  const keyOf = (s: StoreName, v: unknown) => (v as Record<string, IDBValidKey>)[STORE_SCHEMA[s].keyPath];
  const sorted = (m: Map<IDBValidKey, unknown>) => [...m.entries()].sort((a, b) => cmp(a[0], b[0]));
  const matches = (s: StoreName, v: unknown, q: IndexQuery) => {
    const ix = STORE_SCHEMA[s].indexes.find(i => i.name === q.index);
    if (!ix) throw new GateStoreError('UnknownError', `${s} has no index ${q.index}`);
    const k = (v as Record<string, IDBValidKey | null | undefined>)[ix.keyPath];
    if (k === undefined || k === null) return { ok: false, k: 0 as IDBValidKey };
    if (q.only !== undefined) return { ok: cmp(k, q.only) === 0, k };
    if (q.lower !== undefined && cmp(k, q.lower) < 0) return { ok: false, k };
    if (q.upper !== undefined && cmp(k, q.upper) > 0) return { ok: false, k };
    return { ok: true, k };
  };

  function txOver(view: Map<StoreName, Map<IDBValidKey, unknown>>): GateWriteTx {
    const m = (s: StoreName) => view.get(s)!;
    const select = (s: StoreName, q?: IndexQuery) => {
      if (!q) return sorted(m(s)).map(([, v]) => v);
      const hits = sorted(m(s))
        .map(([, v]) => ({ v, r: matches(s, v, q) }))
        .filter(x => x.r.ok)
        .sort((a, b) => cmp(a.r.k, b.r.k))
        .map(x => x.v);
      return q.limit ? hits.slice(0, q.limit) : hits;
    };
    const checkUnique = (s: StoreName, v: unknown) => {
      const key = keyOf(s, v);
      for (const ix of STORE_SCHEMA[s].indexes.filter(i => i.unique)) {
        const val = (v as Record<string, unknown>)[ix.keyPath];
        for (const [k, other] of m(s))
          if (cmp(k, key) !== 0 && (other as Record<string, unknown>)[ix.keyPath] === val)
            throw new GateStoreError('ConstraintError', `${s}.${ix.name} must be unique`);
      }
    };
    return {
      get: async (s, k) => copy(m(s).get(k)) as never,
      getAll: async (s, q) => select(s, q).map(copy) as never,
      count: async (s, q) => select(s, q).length,
      put: async (s, v) => {
        if (keyOf(s, v) === undefined) throw new GateStoreError('UnknownError', `${s}: missing key`);
        checkUnique(s, v);
        m(s).set(keyOf(s, v), copy(v));
      },
      add: async (s, v) => {
        if (m(s).has(keyOf(s, v))) throw new GateStoreError('ConstraintError', `${s}: key exists`);
        checkUnique(s, v);
        m(s).set(keyOf(s, v), copy(v));
      },
      delete: async (s, k) => void m(s).delete(k),
      clear: async s => m(s).clear(),
    };
  }

  const live = txOver(data);
  let queue: Promise<unknown> = Promise.resolve();
  /** Transactions run one after another, like overlapping readwrite transactions in IndexedDB. */
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  return {
    kind: 'memory',
    ...live,
    read: (_stores, fn) => serial(() => fn(live)),
    write: (stores, fn) =>
      serial(async () => {
        const staged = new Map(data);
        for (const s of stores) staged.set(s, new Map(data.get(s)));
        const result = await fn(txOver(staged));
        for (const s of stores) data.set(s, staged.get(s)!);
        return result;
      }),
    close: () => undefined,
  };
}
