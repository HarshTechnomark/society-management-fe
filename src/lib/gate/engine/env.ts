/**
 * The browser around the engine (spec 27 BR-27-32, BR-27-33): window / document events, the service worker
 * (`GATE_SYNC` messages, the Background Sync tag `sa-gate-sync`), Web Locks and the storage manager. One small
 * interface so the engine runs the same in tests (`testEnv()`), in browsers without Web Locks or Background Sync, and
 * on the server (every call is a no-op there).
 */

export const SYNC_TAG = 'sa-gate-sync';
export const SYNC_LOCK = 'sa-gate-sync';

export interface EngineEnv {
  /** Adds a listener; returns the remover. `target` is `window` or `document`. */
  listen(target: 'window' | 'document', type: string, fn: () => void): () => void;
  /** Messages posted by the service worker to this tab (`{ type: 'GATE_SYNC', tag }`). */
  onWorkerMessage(fn: (data: unknown) => void): () => void;
  /** Registers the Background Sync tag (Chrome); silently ignored elsewhere. */
  registerSync(tag: string): void;
  /**
   * Runs `fn` holding the Web Lock `name` when no one else holds it (`ifAvailable`); returns `{ ran: false }` when the
   * lock is busy (another tab or the worker is syncing). Without Web Locks it simply runs `fn`.
   */
  withLock<T>(name: string, fn: () => Promise<T>): Promise<{ ran: boolean; value?: T }>;
  visible(): boolean;
  /** `navigator.onLine` (only `false` is trusted), null when unknown. */
  onLine(): boolean | null;
  persist(): Promise<boolean>;
  estimate(): Promise<{ usage: number; quota: number } | null>;
}

interface LockManagerLike {
  request<T>(name: string, opts: { ifAvailable: boolean }, cb: (lock: unknown) => Promise<T>): Promise<T>;
}

/** The real browser environment. Safe to create during server rendering (all calls become no-ops). */
export function browserEnv(): EngineEnv {
  const hasWindow = typeof window !== 'undefined';
  const nav = typeof navigator !== 'undefined' ? navigator : undefined;
  return {
    listen(target, type, fn) {
      if (!hasWindow) return () => undefined;
      const t: EventTarget = target === 'window' ? window : document;
      t.addEventListener(type, fn);
      return () => t.removeEventListener(type, fn);
    },
    onWorkerMessage(fn) {
      const sw = nav?.serviceWorker;
      if (!sw?.addEventListener) return () => undefined;
      const h = (ev: MessageEvent) => fn(ev.data);
      sw.addEventListener('message', h);
      return () => sw.removeEventListener('message', h);
    },
    registerSync(tag) {
      const sw = nav?.serviceWorker;
      if (!sw?.ready) return;
      void sw.ready
        .then(reg => {
          const sync = (reg as ServiceWorkerRegistration & { sync?: { register(t: string): Promise<void> } })
            .sync;
          return sync?.register(tag);
        })
        .catch(() => undefined);
    },
    async withLock(name, fn) {
      const locks = (nav as (Navigator & { locks?: LockManagerLike }) | undefined)?.locks;
      if (!locks?.request) return { ran: true, value: await fn() };
      return locks.request(name, { ifAvailable: true }, async lock =>
        lock ? { ran: true, value: await fn() } : { ran: false },
      );
    },
    visible: () => !hasWindow || typeof document === 'undefined' || document.visibilityState !== 'hidden',
    onLine: () => (nav && typeof nav.onLine === 'boolean' ? nav.onLine : null),
    async persist() {
      try {
        return (await nav?.storage?.persist?.()) ?? false;
      } catch {
        return false;
      }
    },
    async estimate() {
      try {
        const e = await nav?.storage?.estimate?.();
        return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
      } catch {
        return null;
      }
    },
  };
}

/** A controllable environment for tests: `fire('window', 'online')`, `message({ type: 'GATE_SYNC' })`, `lockBusy`. */
export interface TestEnv extends EngineEnv {
  fire(target: 'window' | 'document', type: string): void;
  message(data: unknown): void;
  readonly syncTags: string[];
  lockBusy: boolean;
  lockCalls: number;
  isVisible: boolean;
  online: boolean | null;
  storage: { usage: number; quota: number } | null;
  persisted: number;
}

export function testEnv(): TestEnv {
  const listeners = new Map<string, Set<() => void>>();
  const workers = new Set<(d: unknown) => void>();
  const env: TestEnv = {
    syncTags: [],
    lockBusy: false,
    lockCalls: 0,
    isVisible: true,
    online: true,
    storage: { usage: 0, quota: 1_000_000_000 },
    persisted: 0,
    listen(target, type, fn) {
      const k = `${target}:${type}`;
      if (!listeners.has(k)) listeners.set(k, new Set());
      listeners.get(k)!.add(fn);
      return () => listeners.get(k)!.delete(fn);
    },
    onWorkerMessage(fn) {
      workers.add(fn);
      return () => workers.delete(fn);
    },
    registerSync(tag) {
      env.syncTags.push(tag);
    },
    async withLock(_name, fn) {
      env.lockCalls++;
      if (env.lockBusy) return { ran: false };
      return { ran: true, value: await fn() };
    },
    visible: () => env.isVisible,
    onLine: () => env.online,
    async persist() {
      env.persisted++;
      return true;
    },
    estimate: async () => env.storage,
    fire(target, type) {
      listeners.get(`${target}:${type}`)?.forEach(f => f());
    },
    message(data) {
      workers.forEach(f => f(data));
    },
  };
  return env;
}
