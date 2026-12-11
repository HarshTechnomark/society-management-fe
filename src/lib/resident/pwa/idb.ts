/**
 * A tiny key-value layer over IndexedDB for the resident app stores `outbox` and `passes` (spec 25 sections 11.2 and
 * 13, BR-25-31). Falls back to memory when IndexedDB is missing or blocked (private window, tests): the app then works
 * without offline features (spec 14 "storage blocked").
 */
export type KvStoreName = 'outbox' | 'passes';
const DB_NAME = 'societyapp-resident';
const DB_VERSION = 1;
const STORES: KvStoreName[] = ['outbox', 'passes'];

export interface Kv<T> {
  all(): Promise<T[]>;
  put(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  clear(): Promise<void>;
  /** True when the data survives a reload (IndexedDB), false for the memory fallback. */
  persistent: boolean;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise(resolve => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

const done = (req: IDBRequest) =>
  new Promise<unknown>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

const memory = new Map<KvStoreName, Map<string, unknown>>();
function memoryKv<T>(name: KvStoreName): Kv<T> {
  if (!memory.has(name)) memory.set(name, new Map());
  const m = memory.get(name)!;
  return {
    persistent: false,
    all: async () => [...m.values()] as T[],
    put: async (k, v) => void m.set(k, v),
    delete: async k => void m.delete(k),
    clear: async () => m.clear(),
  };
}

/** The store `name`: IndexedDB when available, memory otherwise. */
export function kv<T>(name: KvStoreName): Kv<T> {
  const mem = memoryKv<T>(name);
  const run = async <R>(
    mode: IDBTransactionMode,
    fn: (s: IDBObjectStore) => IDBRequest,
    fallback: () => Promise<R>,
  ) => {
    const db = await openDb();
    if (!db) return fallback();
    try {
      return (await done(fn(db.transaction(name, mode).objectStore(name)))) as R;
    } catch {
      return fallback();
    }
  };
  return {
    persistent: typeof indexedDB !== 'undefined',
    all: () => run<T[]>('readonly', s => s.getAll(), mem.all),
    put: async (k, v) => {
      await run(
        'readwrite',
        s => s.put(v, k),
        () => mem.put(k, v),
      );
    },
    delete: async k => {
      await run(
        'readwrite',
        s => s.delete(k),
        () => mem.delete(k),
      );
    },
    clear: async () => {
      await run('readwrite', s => s.clear(), mem.clear);
    },
  };
}

/** Empties every resident store (logout, society switch: BR-25-28, spec 13). */
export async function clearResidentStores(): Promise<void> {
  await Promise.all(STORES.map(s => kv(s).clear()));
}

/** Tests: forget the memory stores and the open database. */
export function resetKvForTests() {
  memory.clear();
  dbPromise = null;
}
