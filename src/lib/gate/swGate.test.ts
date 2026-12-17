/**
 * Module 27 additions to the one service worker (`public/sw.js` + `public/sw-rules.js`): gate pages, the console
 * shell precache and offline fallback, no API cache for the console, Background Sync `sa-gate-sync`. The resident
 * rules keep their own suite (`src/lib/resident/pwa/sw*.test.ts`).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

interface Rules {
  PRECACHE: string[];
  GATE_SYNC_TAG: string;
  isGateHost(h: string): boolean;
  isGatePage(p: string, h: string): boolean;
  isResidentPage(p: string, h: string): boolean;
  gateShellUrl(h: string): string;
  gateShellUrls(h: string): string[];
  gateWarmList(urls: unknown[], origin: string, host: string): string[];
  GATE_ROUTES: string[];
  GATE_TEXTS: string[];
  isGateText(p: string): boolean;
  gateAssetsIn(html: string, origin: string): string[];
  gateCacheKeys(url: string, host: string): string[];
  precacheFor(h: string): string[];
  isGateRequest(swHost: string, referrer: string | null): boolean;
  syncMessageFor(tag: string): { type: string } | null;
  cacheRuleFor(method: string, url: string): unknown;
}
const rulesCode = readFileSync(join(process.cwd(), 'public/sw-rules.js'), 'utf8');
const swCode = readFileSync(join(process.cwd(), 'public/sw.js'), 'utf8');
const loadRules = (): Rules => {
  const self: { SWRules?: Rules } = {};
  new Function('self', rulesCode)(self);
  return self.SWRules!;
};
const R = loadRules();

describe('gate rules (pure)', () => {
  it('knows the console pages on the gate host, the single sign-in address and localhost', () => {
    expect(R.isGatePage('/', 'gate.societyapp.in')).toBe(true);
    expect(R.isGatePage('/vehicles', 'gate.societyapp.in')).toBe(true);
    expect(R.isGatePage('/gate/staff/inside', 'app.societyapp.in')).toBe(true);
    expect(R.isGatePage('/gate', 'localhost')).toBe(true);
    expect(R.isGatePage('/login', 'gate.societyapp.in')).toBe(false);
    expect(R.isGatePage('/pay/AB12', 'gate.societyapp.in')).toBe(false);
    expect(R.isGatePage('/p/tok', 'gate.societyapp.in')).toBe(false);
    expect(R.isGatePage('/', 'my.societyapp.in')).toBe(false);
    expect(R.isGatePage('/gatekeeper', 'app.societyapp.in')).toBe(false);
    // a console page is never a resident page
    expect(R.isResidentPage('/', 'gate.societyapp.in')).toBe(false);
  });

  it('precaches the console shell only on the gate host; the resident list is unchanged elsewhere', () => {
    expect(R.precacheFor('my.societyapp.in')).toBe(R.PRECACHE);
    expect(R.precacheFor('app.societyapp.in')).toBe(R.PRECACHE);
    expect(R.precacheFor('gate.societyapp.in')).toEqual([
      ...R.PRECACHE,
      '/',
      '/gate.webmanifest',
      '/icons/icon-maskable-512.png',
      '/gate-i18n/hi-IN.json',
      '/gate-i18n/mr-IN.json',
      '/gate-i18n/gu-IN.json',
    ]);
    expect(R.gateShellUrl('gate.societyapp.in')).toBe('/');
    expect(R.gateShellUrl('app.societyapp.in')).toBe('/gate');
  });

  it('offline fallback order: the gate host serves the console at / then /gate; other hosts at /gate', () => {
    expect(R.gateShellUrls('gate.societyapp.in')).toEqual(['/', '/gate']);
    expect(R.gateShellUrls('localhost')).toEqual(['/gate']);
  });

  it('warm list: same-origin chunks, manifest, icons and console pages only (no API, no other origin, no query on pages)', () => {
    const o = 'https://gate.societyapp.in';
    expect(
      R.gateWarmList(
        [
          `${o}/_next/static/chunks/app-1.js`,
          `${o}/_next/static/css/a.css?dpl=1`,
          `${o}/_next/static/chunks/app-1.js`,
          `${o}/gate/visitors/new?x=1`,
          `${o}/inside`,
          `${o}/gate.webmanifest`,
          `${o}/icons/icon-192.png`,
          `${o}/api/v1/gate/bootstrap`,
          `${o}/_next/image?url=x`,
          `${o}/login`,
          'https://cdn.example.com/_next/static/x.js',
          'not a url ::',
          42,
        ],
        o,
        'gate.societyapp.in',
      ),
    ).toEqual([
      `${o}/_next/static/chunks/app-1.js`,
      `${o}/_next/static/css/a.css?dpl=1`,
      `${o}/gate/visitors/new`,
      `${o}/inside`,
      `${o}/gate.webmanifest`,
      `${o}/icons/icon-192.png`,
    ]);
    // on another host only /gate pages count as console pages
    expect(
      R.gateWarmList(['https://app.x/resident', 'https://app.x/gate'], 'https://app.x', 'app.x'),
    ).toEqual(['https://app.x/gate']);
  });

  it('never caches console API calls', () => {
    expect(R.isGateRequest('gate.societyapp.in', null)).toBe(true);
    expect(R.isGateRequest('app.societyapp.in', 'https://app.societyapp.in/gate/vehicles')).toBe(true);
    expect(R.isGateRequest('app.societyapp.in', 'https://app.societyapp.in/resident')).toBe(false);
    expect(R.isGateRequest('my.societyapp.in', null)).toBe(false);
    expect(R.isGateRequest('my.societyapp.in', 'not a url')).toBe(false);
  });

  it('answers the sa-gate-sync tag only', () => {
    expect(R.GATE_SYNC_TAG).toBe('sa-gate-sync');
    expect(R.syncMessageFor('sa-gate-sync')).toEqual({ type: 'GATE_SYNC', tag: 'sa-gate-sync' });
    expect(R.syncMessageFor('other')).toBeNull();
  });
});

// ------------------------------------------------------------------ the worker on a host

type Listener = (e: unknown) => void;
class FakeCache {
  entries = new Map<string, Response>();
  constructor(private origin: string) {}
  private key = (k: RequestInfo | URL) =>
    typeof k === 'string' ? new URL(k, this.origin).href : k instanceof URL ? k.href : k.url;
  async match(k: RequestInfo | URL, opts?: { ignoreSearch?: boolean }) {
    const want = this.key(k);
    if (!opts?.ignoreSearch) return this.entries.get(want)?.clone();
    const bare = (u: string) => u.split('?')[0];
    for (const [key, r] of this.entries) if (bare(key) === bare(want)) return r.clone();
    return undefined;
  }
  async put(k: RequestInfo | URL, r: Response) {
    this.entries.set(this.key(k), r);
  }
  async addAll(urls: string[]) {
    for (const u of urls) await this.put(u, new Response(`file:${u}`));
  }
  async delete(k: RequestInfo | URL) {
    return this.entries.delete(this.key(k));
  }
}

function boot(host: string) {
  const origin = `https://${host}`;
  const listeners = new Map<string, Listener[]>();
  const stores = new Map<string, FakeCache>();
  const caches = {
    open: async (n: string) => {
      if (!stores.has(n)) stores.set(n, new FakeCache(origin));
      return stores.get(n)!;
    },
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  const fetchFn = vi.fn<(req: unknown) => Promise<Response>>();
  const win = { url: `${origin}/`, postMessage: vi.fn(), focus: vi.fn(), navigate: vi.fn() };
  const self = {
    location: new URL(`${origin}/sw.js`),
    addEventListener: (t: string, fn: Listener) => listeners.set(t, [...(listeners.get(t) ?? []), fn]),
    skipWaiting: vi.fn(async () => undefined),
    clients: { matchAll: vi.fn(async () => [win]), openWindow: vi.fn(), claim: vi.fn() },
    registration: { showNotification: vi.fn() },
  };
  new Function('self', 'caches', 'fetch', 'importScripts', swCode)(self, caches, fetchFn, () =>
    new Function('self', rulesCode)(self),
  );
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
    for (let i = 0; i < waits.length; i++) await waits[i];
    return { response: res as Response | null, responded: response !== null };
  }
  return { dispatch, fetchFn, stores, win, origin, self };
}

describe('the worker on the gate host', () => {
  it('precaches the console shell at install', async () => {
    const env = boot('gate.societyapp.in');
    await env.dispatch('install');
    const shell = [...env.stores.entries()].find(([n]) => n.startsWith('shell-'))![1];
    expect(await shell.match('/')).toBeDefined();
    expect(await shell.match('/gate.webmanifest')).toBeDefined();
    expect(await shell.match('/offline.html')).toBeDefined();
  });

  it('opens the cached console shell for any console page when offline', async () => {
    const env = boot('gate.societyapp.in');
    await env.dispatch('install');
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const { response } = await env.dispatch('fetch', {
      request: { url: `${env.origin}/vehicles`, method: 'GET', mode: 'navigate' },
    });
    expect(await response!.text()).toBe('file:/');
  });

  it('offline: a /gate/... address opens the cached page when it was visited, else the console shell', async () => {
    const env = boot('gate.societyapp.in');
    await env.dispatch('install');
    // an earlier online visit cached the page
    const shell = [...env.stores.entries()].find(([n]) => n.startsWith('shell-'))![1];
    await shell.put(`${env.origin}/gate/inside`, new Response('inside-page'));
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const visited = await env.dispatch('fetch', {
      request: { url: `${env.origin}/gate/inside`, method: 'GET', mode: 'navigate' },
    });
    expect(await visited.response!.text()).toBe('inside-page');
    for (const path of ['/gate', '/gate/visitors/new', '/']) {
      const { response } = await env.dispatch('fetch', {
        request: { url: `${env.origin}${path}`, method: 'GET', mode: 'navigate' },
      });
      expect(await response!.text()).toBe('file:/');
    }
  });

  it('GATE_WARM caches the chunks and pages the tab loaded before the worker took over', async () => {
    const env = boot('gate.societyapp.in');
    env.fetchFn.mockImplementation(async () => new Response('body', { status: 200 }));
    await env.dispatch('message', {
      data: {
        type: 'GATE_WARM',
        urls: [
          `${env.origin}/_next/static/chunks/main.js`,
          `${env.origin}/gate/visitors/new`,
          `${env.origin}/api/v1/gate/summary`,
        ],
      },
    });
    const shell = [...env.stores.entries()].find(([n]) => n.startsWith('shell-'))![1];
    expect(await shell.match(`${env.origin}/_next/static/chunks/main.js`)).toBeDefined();
    expect(await shell.match(`${env.origin}/gate/visitors/new`)).toBeDefined();
    expect(await shell.match(`${env.origin}/api/v1/gate/summary`)).toBeUndefined();
    // the two loaded files plus every other console screen
    expect(env.fetchFn).toHaveBeenCalledTimes(2 + R.GATE_ROUTES.length - 1 + R.GATE_TEXTS.length);
    // offline, the warmed chunk is served from the cache
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const { response } = await env.dispatch('fetch', {
      request: { url: `${env.origin}/_next/static/chunks/main.js`, method: 'GET', mode: 'no-cors' },
    });
    expect(await response!.text()).toBe('body');
  });

  it('GATE_WARM caches every console screen and the built files its HTML names', async () => {
    const env = boot('app.societyapp.in');
    env.fetchFn.mockImplementation(async (req: unknown) => {
      const url = String(req);
      if (url.includes('/_next/static/')) return new Response(`chunk:${url}`, { status: 200 });
      const html = `<script src="/_next/static/chunks/page-${url.split('/').pop()}.js"></script>\
<script>self.__next_f.push([1,"0:[\\"/_next/static/chunks/shared.js\\"]"])</script>`;
      return new Response(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
    });
    await env.dispatch('message', { data: { type: 'GATE_WARM', urls: [] } });
    const shell = [...env.stores.entries()].find(([n]) => n.startsWith('shell-'))![1];
    for (const p of [
      '/gate/emergency',
      '/gate/parking/violations',
      '/gate/keys',
      '/gate/patrol',
      '/gate/incident',
      '/gate/logbook',
      '/gate/handover',
      '/gate/sync',
      '/gate/sync/failed',
      '/gate/settings',
      '/gate/emergency-contacts',
    ])
      expect(await shell.match(`${env.origin}${p}`)).toBeDefined();
    expect(await shell.match(`${env.origin}/_next/static/chunks/page-emergency.js`)).toBeDefined();
    expect(await shell.match(`${env.origin}/_next/static/chunks/shared.js`)).toBeDefined();
    // offline: an address with a query opens its own cached page, not the Home shell
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const { response } = await env.dispatch('fetch', {
      request: { url: `${env.origin}/gate/emergency?broadcast=2`, method: 'GET', mode: 'navigate' },
    });
    expect(await response!.text()).toContain('page-emergency.js');
  });

  it('cache keys: the address without query; on the gate host a short address is its /gate page', () => {
    expect(R.gateCacheKeys('https://app.x/gate/emergency?broadcast=2', 'app.x')).toEqual([
      'https://app.x/gate/emergency',
    ]);
    expect(R.gateCacheKeys('https://gate.x/vehicles', 'gate.x')).toEqual([
      'https://gate.x/vehicles',
      'https://gate.x/gate/vehicles',
    ]);
    expect(
      R.gateAssetsIn('<script src="/_next/static/a.js"></script>"/_next/static/a.js"', 'https://o'),
    ).toEqual(['https://o/_next/static/a.js']);
  });

  it('passes console API calls to the network untouched (no cache)', async () => {
    const env = boot('gate.societyapp.in');
    const r = await env.dispatch('fetch', {
      request: {
        url: `${env.origin}/api/v1/notifications`,
        method: 'GET',
        mode: 'cors',
        referrer: `${env.origin}/`,
      },
    });
    expect(r.responded).toBe(false);
  });

  it('language texts: precached at install, fresh online, the cached copy offline (language switch at shift change)', async () => {
    const env = boot('gate.societyapp.in');
    let version = 'v1';
    env.fetchFn.mockImplementation(async (req: unknown) => {
      const url = String(req instanceof Request ? req.url : ((req as { url?: string })?.url ?? req));
      return new Response(JSON.stringify({ 'gate.home.title': `${url.split('/').pop()} ${version}` }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    await env.dispatch('install');
    const shell = [...env.stores.entries()].find(([n]) => n.startsWith('shell-'))![1];
    for (const p of R.GATE_TEXTS) expect(await shell.match(`${env.origin}${p}`)).toBeDefined();
    expect(R.isGateText('/gate-i18n/hi-IN.json')).toBe(true);
    expect(R.isGateText('/gate-i18n/x.json')).toBe(false);
    // online: the network copy (a new deploy's texts) is served and stored
    version = 'v2';
    const online = await env.dispatch('fetch', {
      request: { url: `${env.origin}/gate-i18n/hi-IN.json`, method: 'GET', mode: 'cors' },
    });
    expect(await online.response!.json()).toEqual({ 'gate.home.title': 'hi-IN.json v2' });
    // offline: the stored copy
    env.fetchFn.mockRejectedValue(new TypeError('offline'));
    const offline = await env.dispatch('fetch', {
      request: { url: `${env.origin}/gate-i18n/hi-IN.json`, method: 'GET', mode: 'cors' },
    });
    expect(await offline.response!.json()).toEqual({ 'gate.home.title': 'hi-IN.json v2' });
  });

  it('27.8 update handshake: a new worker waits while a console tab is open; SKIP_WAITING lets it in', async () => {
    const env = boot('gate.societyapp.in');
    await env.dispatch('install');
    expect(env.self.skipWaiting).not.toHaveBeenCalled();
    await env.dispatch('message', { data: { type: 'SKIP_WAITING' } });
    expect(env.self.skipWaiting).toHaveBeenCalledTimes(1);

    const admin = boot('admin.societyapp.in');
    admin.win.url = `${admin.origin}/dashboard`;
    await admin.dispatch('install');
    expect(admin.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('posts GATE_SYNC to the open tabs on the sa-gate-sync tag only', async () => {
    const env = boot('gate.societyapp.in');
    await env.dispatch('sync', { tag: 'sa-gate-sync' });
    expect(env.win.postMessage).toHaveBeenCalledWith({ type: 'GATE_SYNC', tag: 'sa-gate-sync' });
    env.win.postMessage.mockClear();
    await env.dispatch('sync', { tag: 'something-else' });
    expect(env.win.postMessage).not.toHaveBeenCalled();
  });

  it('keeps the resident host as before: the allow-listed API read is still served by the worker', async () => {
    const env = boot('my.societyapp.in');
    env.fetchFn.mockResolvedValue(new Response('{}', { status: 200 }));
    const r = await env.dispatch('fetch', {
      request: {
        url: `${env.origin}/api/v1/me/home`,
        method: 'GET',
        mode: 'cors',
        referrer: `${env.origin}/`,
      },
    });
    expect(r.responded).toBe(true);
  });
});
