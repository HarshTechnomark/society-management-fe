/**
 * `public/sw.js` run in a fake worker scope: module 16 push keeps working, and module 25 adds the API cache,
 * the deep link hand-off, visitor Allow / Deny and cache clearing (spec 25 sections 10, 11.2, 11.14, BR-25-28, 29).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Listener = (e: unknown) => void;

class FakeCache {
  entries = new Map<string, Response>();
  private key = (k: RequestInfo | URL) =>
    typeof k === 'string' ? new URL(k, 'https://my.societyapp.in').href : k instanceof URL ? k.href : k.url;
  async match(k: RequestInfo | URL) {
    return this.entries.get(this.key(k))?.clone();
  }
  async put(k: RequestInfo | URL, r: Response) {
    this.entries.set(this.key(k), r);
  }
  async addAll(urls: string[]) {
    for (const u of urls) await this.put(u, new Response('file'));
  }
  async delete(k: RequestInfo | URL) {
    return this.entries.delete(this.key(k));
  }
}
class FakeCaches {
  stores = new Map<string, FakeCache>();
  async open(n: string) {
    if (!this.stores.has(n)) this.stores.set(n, new FakeCache());
    return this.stores.get(n)!;
  }
  async keys() {
    return [...this.stores.keys()];
  }
  async delete(n: string) {
    return this.stores.delete(n);
  }
}

interface FakeWindow {
  url: string;
  focus: ReturnType<typeof vi.fn>;
  navigate: ReturnType<typeof vi.fn>;
  postMessage: ReturnType<typeof vi.fn>;
}
const win = (url: string): FakeWindow => ({ url, focus: vi.fn(), navigate: vi.fn(), postMessage: vi.fn() });

function boot(opts: { windows?: FakeWindow[]; csrf?: string | null } = {}) {
  const listeners = new Map<string, Listener[]>();
  const caches = new FakeCaches();
  const fetchFn = vi.fn<(req: RequestInfo, init?: RequestInit) => Promise<Response>>();
  const windows = opts.windows ?? [];
  const self = {
    location: new URL('https://my.societyapp.in/sw.js'),
    addEventListener: (t: string, fn: Listener) => listeners.set(t, [...(listeners.get(t) ?? []), fn]),
    skipWaiting: vi.fn(async () => undefined),
    clients: { matchAll: vi.fn(async () => windows), openWindow: vi.fn(async () => null), claim: vi.fn() },
    registration: { showNotification: vi.fn(async () => undefined), pushManager: { subscribe: vi.fn() } },
    crypto: { randomUUID: () => 'uuid-1' },
    cookieStore:
      opts.csrf === undefined ? undefined : { get: async () => (opts.csrf ? { value: opts.csrf } : null) },
  } as Record<string, unknown>;
  const rules = readFileSync(join(process.cwd(), 'public/sw-rules.js'), 'utf8');
  const sw = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
  const importScripts = () => new Function('self', rules)(self);
  new Function('self', 'caches', 'fetch', 'importScripts', sw)(self, caches, fetchFn, importScripts);

  async function dispatch(type: string, props: Record<string, unknown> = {}) {
    const waits: Promise<unknown>[] = [];
    let response: Promise<Response> | null = null;
    const event = {
      ...props,
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      respondWith: (p: Promise<Response>) => {
        response = p;
      },
    };
    for (const fn of listeners.get(type) ?? []) fn(event);
    const res = response ? await response : null;
    // settle nested waitUntil calls too
    for (let i = 0; i < waits.length; i++) await waits[i];
    return { response: res as Response | null, waits };
  }
  return { self, caches, fetchFn, dispatch, windows };
}

const API = 'https://my.societyapp.in/api/v1';
const getReq = (path: string) => ({ url: `${API}${path}`, method: 'GET', mode: 'cors' });
const json = (data: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify({ success: true, data }), { status: 200, headers });

let env: ReturnType<typeof boot>;
beforeEach(() => {
  env = boot();
});

describe('push (module 16, BR-25-29)', () => {
  it('shows the title and body unchanged, with Allow and Deny on a visitor approval', async () => {
    await env.dispatch('push', {
      data: {
        json: () => ({
          title: 'Visitor at the gate',
          body: 'Ramesh Kumar for B-1204',
          url: '/visitors/9021?s=1&u=51',
          tag: 'gate.visitor_approval_request',
          requireInteraction: true,
        }),
      },
    });
    const reg = env.self.registration as { showNotification: ReturnType<typeof vi.fn> };
    expect(reg.showNotification).toHaveBeenCalledWith(
      'Visitor at the gate',
      expect.objectContaining({
        body: 'Ramesh Kumar for B-1204',
        data: { url: '/visitors/9021?s=1&u=51' },
        tag: 'gate.visitor_approval_request',
        renotify: true,
        requireInteraction: true,
        actions: [
          { action: 'allow', title: 'Allow' },
          { action: 'deny', title: 'Deny' },
        ],
      }),
    );
  });

  it('falls back to text for a payload that is not JSON and adds no actions', async () => {
    await env.dispatch('push', {
      data: {
        json: () => {
          throw new Error('bad');
        },
        text: () => 'Plain text',
      },
    });
    const reg = env.self.registration as { showNotification: ReturnType<typeof vi.fn> };
    const [title, opts] = reg.showNotification.mock.calls[0];
    expect(title).toBe('SocietyApp');
    expect(opts.body).toBe('Plain text');
    expect(opts.actions).toBeUndefined();
  });
});

describe('notification click → deep link router (spec 11.14)', () => {
  const click = (url: string | null, action = '') => ({
    action,
    notification: { close: vi.fn(), data: { url } },
  });

  it('hands the link to an open resident tab, which switches society and flat itself', async () => {
    env = boot({ windows: [win('https://my.societyapp.in/pay')] });
    await env.dispatch('notificationclick', click('/visitors/9021?s=2&u=77'));
    const w = env.windows[0];
    expect(w.focus).toHaveBeenCalled();
    expect(w.postMessage).toHaveBeenCalledWith({ type: 'DEEP_LINK', url: '/visitors/9021?s=2&u=77' });
    expect(w.navigate).not.toHaveBeenCalled();
  });

  it('opens `/resident?dl=` when no tab is open', async () => {
    await env.dispatch('notificationclick', click('/notices/12'));
    const clients = env.self.clients as { openWindow: ReturnType<typeof vi.fn> };
    expect(clients.openWindow).toHaveBeenCalledWith('/resident?dl=%2Fnotices%2F12');
  });

  it('keeps the admin rules for an admin tab', async () => {
    env = boot({ windows: [win('https://my.societyapp.in/admin/today')] });
    await env.dispatch('notificationclick', click('/notices/12'));
    expect(env.windows[0].navigate).toHaveBeenCalledWith('/admin/notices');
  });

  it('Allow calls the API with the CSRF cookie and a fresh Idempotency-Key', async () => {
    env = boot({ csrf: 'tok123' });
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1, apiBase: API } });
    env.fetchFn.mockResolvedValueOnce(json({ status: 'APPROVED' }));
    await env.dispatch('notificationclick', click('/visitors/9021', 'allow'));
    const [url, init] = env.fetchFn.mock.calls[0];
    expect(url).toBe(`${API}/me/visitors/9021/approve`);
    expect(init).toMatchObject({
      method: 'POST',
      credentials: 'include',
      headers: { 'X-CSRF-Token': 'tok123', 'Idempotency-Key': 'uuid-1' },
    });
    const clients = env.self.clients as { openWindow: ReturnType<typeof vi.fn> };
    expect(clients.openWindow).not.toHaveBeenCalled();
  });

  it('opens the approval page when the action cannot be sent (no cookieStore, or 401 / 403)', async () => {
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1, apiBase: API } });
    await env.dispatch('notificationclick', click('/visitors/9021', 'deny'));
    const clients = env.self.clients as { openWindow: ReturnType<typeof vi.fn> };
    expect(env.fetchFn).not.toHaveBeenCalled();
    expect(clients.openWindow).toHaveBeenCalledWith('/resident?dl=%2Fvisitors%2Fapproval%2F9021');

    env = boot({ csrf: 'tok' });
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1, apiBase: API } });
    env.fetchFn.mockResolvedValueOnce(new Response('{}', { status: 403 }));
    await env.dispatch('notificationclick', click('/visitors/9021', 'deny'));
    expect((env.self.clients as { openWindow: ReturnType<typeof vi.fn> }).openWindow).toHaveBeenCalledWith(
      '/resident?dl=%2Fvisitors%2Fapproval%2F9021',
    );
  });
});

describe('API cache (spec 11.2, BR-25-28)', () => {
  it('stores allow-listed reads per user and society and serves them when the network fails', async () => {
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1, apiBase: API } });
    env.fetchFn.mockResolvedValueOnce(json({ cards: 1 }, { 'cache-control': 'private, max-age=5' }));
    const first = await env.dispatch('fetch', { request: getReq('/me/home?unitId=51') });
    expect(first.response?.status).toBe(200);
    const cache = env.caches.stores.get('api-v1:101:1')!;
    const stored = await cache.match(`${API}/me/home?unitId=51`);
    expect(Number(stored?.headers.get('x-sw-stored-at'))).toBeGreaterThan(0);

    const tab = win('https://my.societyapp.in/');
    env.windows.push(tab);
    env.fetchFn.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const offline = await env.dispatch('fetch', { request: getReq('/me/home?unitId=51') });
    expect(await offline.response?.json()).toEqual({ success: true, data: { cards: 1 } });
    expect(tab.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CACHE_HIT', path: '/me/home', key: 'home', stale: false }),
    );
  });

  it('does not store no-store answers, reads outside the list, writes, or anything before sign-in', async () => {
    env.fetchFn.mockResolvedValue(json({}));
    await env.dispatch('fetch', { request: getReq('/me/home') }); // no scope yet
    expect([...env.caches.stores.keys()].some(k => k.startsWith('api-v1'))).toBe(false);

    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1 } });
    env.fetchFn.mockResolvedValueOnce(json({}, { 'cache-control': 'no-store' }));
    await env.dispatch('fetch', { request: getReq('/me/units') });
    expect(await (await env.caches.open('api-v1:101:1')).match(`${API}/me/units`)).toBeUndefined();

    const outside = await env.dispatch('fetch', { request: getReq('/auth/me') });
    expect(outside.response).toBeNull(); // not intercepted: straight to the network
    const write = await env.dispatch('fetch', { request: { ...getReq('/me/tickets'), method: 'POST' } });
    expect(write.response).toBeNull();
  });

  it('passes the network error on when nothing is cached', async () => {
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1 } });
    env.fetchFn.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(env.dispatch('fetch', { request: getReq('/me/units') })).rejects.toThrow('Failed to fetch');
  });

  it('CLEAR (logout, society switch) drops every API cache and the scope; the shell stays', async () => {
    await env.dispatch('install');
    await env.dispatch('message', { data: { type: 'SCOPE', userId: 101, societyId: 1 } });
    await env.caches.open('api-v1:101:1');
    await env.caches.open('api-v1:101:2');
    await env.dispatch('message', { data: { type: 'CLEAR' } });
    const names = await env.caches.keys();
    expect(names.filter(n => n.startsWith('api-v1'))).toEqual([]);
    expect(names.some(n => n.startsWith('shell-'))).toBe(true);
    // without a scope nothing is cached any more
    env.fetchFn.mockResolvedValueOnce(json({}));
    await env.dispatch('fetch', { request: getReq('/me/home') });
    expect(names.filter(n => n.startsWith('api-v1'))).toEqual([]);
  });
});

describe('update flow (spec 11.2)', () => {
  it('waits while a resident tab is open (the page asks with SKIP_WAITING) and takes over otherwise', async () => {
    env = boot({ windows: [win('https://my.societyapp.in/pay')] });
    await env.dispatch('install');
    expect(env.self.skipWaiting).not.toHaveBeenCalled();
    await env.dispatch('message', { data: { type: 'SKIP_WAITING' } });
    expect(env.self.skipWaiting).toHaveBeenCalledTimes(1);

    env = boot({ windows: [win('https://admin.societyapp.in/admin/today')] });
    await env.dispatch('install');
    expect(env.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('precaches the offline page and serves it for a resident navigation without network or cached page', async () => {
    await env.dispatch('install');
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const nav = await env.dispatch('fetch', {
      request: { url: 'https://my.societyapp.in/visitors', method: 'GET', mode: 'navigate' },
    });
    expect(await nav.response?.text()).toBe('file');
  });
});
