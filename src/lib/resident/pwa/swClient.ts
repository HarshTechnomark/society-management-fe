/**
 * Page side of the service worker for the resident app (spec 25 section 11.2): registration, the "A new version is
 * ready" update flow, the user and society the worker keys its API cache by, the cached-data ages it reports, the app
 * badge, and clearing every cache and IndexedDB store on logout and society switch (BR-25-28, spec 13).
 */
import { useSyncExternalStore } from 'react';
import { createStore } from '../store';
import { clearResidentStores } from './idb';
import { outboxStore } from './outbox';

export const SW_URL = '/sw.js';

interface UpdateState {
  /** A new worker is installed and waiting. */
  waiting: boolean;
  /** `app-config.client.reloadRequired`: the update is not optional. */
  required: boolean;
}
export const updateStore = createStore<UpdateState>({ waiting: false, required: false });

/** API path → when the worker served it from the cache (offline), for "Last updated hh:mm" and "May be out of date". */
export interface CacheHit {
  path: string;
  storedAt: number;
  stale: boolean;
}
export const cacheHitStore = createStore<Record<string, CacheHit>>({});

export const swSupported = (): boolean =>
  typeof window !== 'undefined' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator;

let registration: ServiceWorkerRegistration | null = null;
let reloading = false;

function watchWaiting(reg: ServiceWorkerRegistration) {
  const mark = () => {
    if (reg.waiting && navigator.serviceWorker.controller)
      updateStore.set({ ...updateStore.get(), waiting: true });
  };
  mark();
  reg.addEventListener?.('updatefound', () => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed') mark();
    });
  });
}

export type SwMessage =
  | { type: 'DEEP_LINK'; url: string }
  | { type: 'CACHE_HIT'; path: string; storedAt: number; stale: boolean }
  | { type: 'PUSH_RESYNC' };

const messageListeners = new Set<(m: SwMessage) => void>();
/** Messages of the worker (push click deep links, cache hits, push re-subscription). */
export function onSwMessage(fn: (m: SwMessage) => void): () => void {
  messageListeners.add(fn);
  return () => {
    messageListeners.delete(fn);
  };
}
/** Handles one worker message (exported for tests). */
export function handleSwMessage(data: unknown) {
  const m = data as SwMessage | null;
  if (!m || typeof m !== 'object' || typeof m.type !== 'string') return;
  if (m.type === 'CACHE_HIT' && typeof m.path === 'string')
    cacheHitStore.set({
      ...cacheHitStore.get(),
      [m.path]: { path: m.path, storedAt: m.storedAt, stale: !!m.stale },
    });
  messageListeners.forEach(l => l(m));
}

let started = false;
/** Registers `/sw.js` once and listens to it. Safe to call on every mount; no-op without service workers. */
export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!swSupported()) return null;
  if (started) return registration;
  started = true;
  try {
    navigator.serviceWorker.addEventListener('message', e => handleSwMessage(e.data));
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!reloading) return;
      window.location.reload();
    });
    registration = await navigator.serviceWorker.register(SW_URL);
    watchWaiting(registration);
    return registration;
  } catch {
    return null;
  }
}

/** "Update": the waiting worker takes over and the page reloads once. */
export function applyUpdate() {
  const waiting = registration?.waiting;
  reloading = true;
  if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
  else if (typeof window !== 'undefined') window.location.reload();
}

/** `app-config.client.reloadRequired` (spec 14: an old shell after a release must reload before any write). */
export function markReloadRequired(required: boolean) {
  const s = updateStore.get();
  if (s.required !== required) updateStore.set({ ...s, required });
}

export function useUpdateState(): UpdateState {
  return useSyncExternalStore(updateStore.subscribe, updateStore.get, updateStore.get);
}

function post(message: Record<string, unknown>) {
  if (!swSupported()) return;
  const target = navigator.serviceWorker.controller ?? registration?.active ?? null;
  try {
    target?.postMessage(message);
  } catch {
    /* worker gone: it reads the scope again from Cache Storage */
  }
}

/** Tells the worker whose data it caches (`api-v1:<userId>:<societyId>`); null after logout stops caching. */
export function postScope(userId: number | null, societyId: number | null) {
  const apiBase = new URL(
    process.env.NEXT_PUBLIC_API_URL ?? '/api/v1',
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost',
  ).toString();
  post({ type: 'SCOPE', userId, societyId, apiBase });
}

/**
 * Drops every cached API response and the IndexedDB stores `outbox` and `passes` (logout and society switch, BR-25-28).
 * Done from the page too, so it works when the worker is not running.
 */
export async function clearOfflineData(opts: { keepScope?: boolean } = {}): Promise<void> {
  post({ type: 'CLEAR', keepScope: !!opts.keepScope });
  try {
    if (typeof caches !== 'undefined') {
      const names = await caches.keys();
      await Promise.all(names.filter(n => n.startsWith('api-v1:')).map(n => caches.delete(n)));
    }
  } catch {
    /* Cache Storage blocked */
  }
  await clearResidentStores();
  outboxStore.set([]);
  cacheHitStore.set({});
}

/** The app badge (spec 11.2): unread notifications plus visitors waiting; cleared at 0. No-op where unsupported. */
export function setBadge(count: number) {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & {
    setAppBadge?: (n?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  const n = Math.max(0, Math.min(999, Math.floor(count) || 0));
  try {
    if (n > 0) void nav.setAppBadge?.(n)?.catch?.(() => undefined);
    else void nav.clearAppBadge?.()?.catch?.(() => undefined);
  } catch {
    /* not supported */
  }
}

/** When the worker last served `path` (API path without `/api/v1`, prefix match) from its cache, if it did. */
export function useCachedAt(pathPrefix: string): CacheHit | null {
  const all = useSyncExternalStore(cacheHitStore.subscribe, cacheHitStore.get, cacheHitStore.get);
  let best: CacheHit | null = null;
  for (const h of Object.values(all))
    if (h.path === pathPrefix || h.path.startsWith(`${pathPrefix}/`) || h.path.startsWith(`${pathPrefix}?`))
      if (!best || h.storedAt < best.storedAt) best = h;
  return best;
}

/** Tests: forget registration state. */
export function resetSwClientForTests() {
  started = false;
  registration = null;
  reloading = false;
  updateStore.set({ waiting: false, required: false });
  cacheHitStore.set({});
}
