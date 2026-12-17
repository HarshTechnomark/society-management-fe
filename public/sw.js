/*
 * The one service worker. Registered from every app (`src/lib/pushSubscribe.ts`, module 16) and by the resident app
 * (`src/lib/resident/pwa/swClient.ts`, module 25).
 *
 * Module 16: shows web push alerts and opens their link when tapped. The API sends `{ title, body, url, tag,
 * requireInteraction }`; `url` is app-relative (`/notices/12`). Title and body are shown unchanged (BR-25-29).
 *
 * Module 25 (spec 11.2): offline shell for the resident app (network first, 3 s timeout, cached shell, offline page),
 * API cache for the allow-list (`api-v1:<userId>:<societyId>`, network first, the cached copy when the network
 * fails), update flow (a new worker waits while a resident tab is open; the page shows "A new version is ready"),
 * push click → the resident deep link router, visitor Allow / Deny actions, `pushsubscriptionchange`, and clearing
 * every cache on logout and society switch (BR-25-28). Pure rules live in `sw-rules.js`.
 *
 * Module 27 (guard console, `gate.` host; registered by the console shell, `src/lib/gate/swRegister.ts`): precaches
 * the console shell, caches the chunks and pages a console tab loaded (`GATE_WARM`), navigations of console pages
 * fall back to the cached page or shell offline, console API calls are never cached, and Background Sync
 * `sa-gate-sync` posts `GATE_SYNC` to the open console tabs (the engine then runs its sync loop).
 */
/* global importScripts */
importScripts('/sw-rules.js');
var R = self.SWRules;
var META = 'sw-meta';
var NAV_TIMEOUT_MS = 3000;

/** `{ userId, societyId, apiBase }` posted by the resident page; null after logout. Kept in Cache Storage too. */
var scope = null;
var scopeLoaded = false;

async function readScope() {
  if (scopeLoaded) return scope;
  scopeLoaded = true;
  try {
    var hit = await (await caches.open(META)).match('/scope');
    scope = hit ? await hit.json() : null;
  } catch {
    scope = null;
  }
  return scope;
}
async function writeScope(next) {
  scope = next;
  scopeLoaded = true;
  try {
    var c = await caches.open(META);
    if (next) await c.put('/scope', new Response(JSON.stringify(next)));
    else await c.delete('/scope');
  } catch {
    /* no Cache Storage (private window): memory only */
  }
}

async function windowsOf() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}
function isResidentWindow(w) {
  var u = new URL(w.url);
  return R.isResidentPage(u.pathname, u.hostname);
}
function isConsoleWindow(w) {
  var u = new URL(w.url);
  return R.isGatePage(u.pathname, u.hostname);
}

// ------------------------------------------------------------------ lifecycle

self.addEventListener('install', function (event) {
  event.waitUntil(
    (async function () {
      try {
        var c = await caches.open(R.shellCacheName());
        // one by one: a missing icon must not drop the console shell
        await Promise.all(
          R.precacheFor(self.location.hostname).map(function (u) {
            return c.addAll([u]).catch(function () {});
          }),
        );
      } catch {
        /* a missing file must not block push */
      }
      // A resident tab decides when to update (the "A new version is ready" toast), and so does an open guard console
      // (spec 27 BR-27-66: on Gate Home with an empty outbox, or Update now; it posts SKIP_WAITING); otherwise take
      // over at once.
      var wins = await windowsOf();
      if (!wins.some(isResidentWindow) && !wins.some(isConsoleWindow)) await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async function () {
      try {
        var names = await caches.keys();
        await Promise.all(
          R.staleShellCaches(names).map(function (n) {
            return caches.delete(n);
          }),
        );
      } catch {
        /* ignore */
      }
      await self.clients.claim();
    })(),
  );
});

async function clearApiCaches() {
  var names = await caches.keys();
  await Promise.all(
    names.filter(R.isApiCache).map(function (n) {
      return caches.delete(n);
    }),
  );
}

self.addEventListener('message', function (event) {
  var msg = event.data || {};
  if (msg.type === 'SKIP_WAITING') self.skipWaiting();
  else if (msg.type === 'SCOPE') {
    var next =
      msg.userId && Number(msg.userId) > 0
        ? { userId: Number(msg.userId), societyId: Number(msg.societyId) || 0, apiBase: msg.apiBase || null }
        : null;
    event.waitUntil(writeScope(next));
  } else if (msg.type === 'GATE_WARM') {
    // module 27: the console tab tells what it loaded before this worker controlled it
    event.waitUntil(warmGate(msg.urls));
  } else if (msg.type === 'CLEAR') {
    // logout and society switch (BR-25-28)
    event.waitUntil(Promise.all([clearApiCaches(), msg.keepScope ? null : writeScope(null)]));
  }
});

/**
 * Caches the console files a tab loaded (chunks, pages) and every console screen with the built files its HTML
 * names, so a reload or a tap on any tile without internet opens the real screen.
 */
async function warmGate(urls) {
  try {
    var origin = self.location.origin;
    var list = R.gateWarmList(urls, origin, self.location.hostname);
    R.gateRouteUrls(origin).forEach(function (u) {
      if (list.indexOf(u) < 0) list.push(u);
    });
    var cache = await caches.open(R.shellCacheName());
    for (var i = 0; i < list.length && i < 2000; i++) {
      if (await cache.match(list[i])) continue;
      try {
        var res = await fetch(list[i], { credentials: 'same-origin' });
        if (!res || !res.ok || res.redirected) continue;
        var isPage =
          list[i].indexOf(origin + '/_next/') !== 0 &&
          /text\/html/.test(res.headers.get('content-type') || '');
        if (isPage) {
          var html = await res.clone().text();
          R.gateAssetsIn(html, origin).forEach(function (a) {
            if (list.indexOf(a) < 0) list.push(a);
          });
        }
        await cache.put(list[i], res);
      } catch {
        /* offline or gone: the next load tries again */
      }
    }
  } catch {
    /* no Cache Storage */
  }
}

// ------------------------------------------------------------------ fetch

async function broadcast(message) {
  var wins = await windowsOf();
  wins.forEach(function (w) {
    w.postMessage(message);
  });
}

/**
 * Navigation: network first with a 3 s timeout, then the cached page, the cached Home shell (resident) or console
 * shell (`gate`, module 27), the offline page.
 */
async function navigate(event, gate) {
  var req = event.request;
  var cache = await caches.open(R.shellCacheName());
  var network = fetch(req).then(function (res) {
    if (res && res.ok && !res.redirected && res.type === 'basic') {
      var copy = res.clone();
      event.waitUntil(cache.put(req.url, copy).catch(function () {}));
    }
    return res;
  });
  var timeout = new Promise(function (resolve) {
    setTimeout(function () {
      resolve(null);
    }, NAV_TIMEOUT_MS);
  });
  try {
    var first = await Promise.race([network, timeout]);
    if (first) return first;
  } catch {
    /* offline: fall back below */
  }
  var origin = self.location.origin;
  var cached = gate
    ? await gateShell(cache, req.url, origin)
    : (await cache.match(req.url)) ||
      (await cache.match(origin + '/resident')) ||
      (await cache.match(origin + '/'));
  if (cached) return cached;
  try {
    return await network;
  } catch {
    return (await cache.match('/offline.html')) || Response.error();
  }
}

/**
 * The cached console page itself (query ignored: `/gate/emergency?broadcast=2` is the roll-call page), else the
 * cached console shell (any `/gate/...` address opens the console).
 */
async function gateShell(cache, url, origin) {
  var keys = R.gateCacheKeys(url, self.location.hostname);
  var hit;
  for (var k = 0; k < keys.length; k++) {
    hit = await cache.match(keys[k], { ignoreSearch: true });
    if (hit) return hit;
  }
  var shells = R.gateShellUrls(self.location.hostname);
  for (var i = 0; i < shells.length; i++) {
    hit = await cache.match(origin + shells[i]);
    if (hit) return hit;
  }
  return null;
}

/** Built JS / CSS chunks: cache first (their names change with every build). */
async function staticAsset(req) {
  var cache = await caches.open(R.shellCacheName());
  var hit = await cache.match(req);
  if (hit) return hit;
  var res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone()).catch(function () {});
  return res;
}

/** The console's language texts (module 27): the network (fresh after a deploy), the cached copy offline. */
async function gateText(req) {
  var cache = await caches.open(R.shellCacheName());
  try {
    var res = await fetch(req);
    if (res && res.ok) await cache.put(req.url, res.clone()).catch(function () {});
    return res;
  } catch (e) {
    var hit = await cache.match(req.url, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

/** Allow-listed API GET: the network, the cached copy when the network fails (the page is told its age). */
async function apiRead(event, rule) {
  var req = event.request;
  var s = await readScope();
  var name = R.cacheNameFor(s);
  try {
    var res = await fetch(req);
    if (name && R.responseCacheable(res.status, res.headers.get('cache-control'))) {
      var copy = res.clone();
      event.waitUntil(
        (async function () {
          var headers = new Headers(copy.headers);
          headers.set('x-sw-stored-at', String(Date.now()));
          var body = await copy.arrayBuffer();
          var c = await caches.open(name);
          await c.put(req.url, new Response(body, { status: copy.status, headers: headers }));
        })().catch(function () {}),
      );
    }
    return res;
  } catch (e) {
    if (name) {
      var hit = await (await caches.open(name)).match(req.url);
      if (hit) {
        var storedAt = Number(hit.headers.get('x-sw-stored-at')) || 0;
        event.waitUntil(
          broadcast({
            type: 'CACHE_HIT',
            path: R.apiPathOf(req.url),
            key: rule.key,
            storedAt: storedAt,
            stale: R.staleness(storedAt, rule.ttl, Date.now()) === 'stale',
          }),
        );
        return hit;
      }
    }
    throw e;
  }
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  var sameOrigin = url.origin === self.location.origin;
  if (req.mode === 'navigate') {
    if (sameOrigin && R.isResidentPage(url.pathname, url.hostname)) event.respondWith(navigate(event, false));
    else if (sameOrigin && R.isGatePage(url.pathname, url.hostname)) event.respondWith(navigate(event, true));
    return;
  }
  if (sameOrigin && url.pathname.indexOf('/_next/static/') === 0) {
    event.respondWith(staticAsset(req));
    return;
  }
  if (sameOrigin && R.isGateText(url.pathname)) {
    event.respondWith(gateText(req));
    return;
  }
  // the guard console keeps its data in encrypted IndexedDB: its API calls always go to the network (module 27)
  if (R.isGateRequest(self.location.hostname, req.referrer)) return;
  var rule = R.cacheRuleFor(req.method, req.url);
  if (rule) event.respondWith(apiRead(event, rule));
});

// ------------------------------------------------------------------ background sync (module 27, BR-27-33)

self.addEventListener('sync', function (event) {
  var msg = R.syncMessageFor(event.tag);
  if (msg) event.waitUntil(broadcast(msg));
});

// ------------------------------------------------------------------ push

self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'SocietyApp', body: event.data ? event.data.text() : '' };
  }
  var url = data.url || data.deepLink || null;
  var options = {
    body: data.body || '',
    data: { url: url },
    requireInteraction: data.requireInteraction === true,
    icon: '/icons/icon-192.png',
  };
  var actions = R.actionsFor({ tag: data.tag, url: url });
  if (actions.length) options.actions = actions;
  // One alert per `tag` (a new one with the same tag replaces the old one, and alerts again).
  if (data.tag) {
    options.tag = data.tag;
    options.renotify = true;
  }
  event.waitUntil(self.registration.showNotification(data.title || 'SocietyApp', options));
});

/** The app (`admin`, `resident`, ...) this browser registered push from: an open tab first, else what the page saved. */
async function appOf(windows) {
  for (var i = 0; i < windows.length; i++) {
    var u = new URL(windows[i].url);
    if (R.isResidentPage(u.pathname, u.hostname)) return 'resident';
    var first = u.pathname.split('/')[1];
    if (R.APPS.indexOf(first) >= 0) return first;
  }
  try {
    var hit = await (await caches.open('push-meta')).match('/push-app');
    var app = hit ? (await hit.text()).toLowerCase() : '';
    if (R.APPS.indexOf(app) >= 0) return app;
  } catch {
    /* no Cache Storage */
  }
  return 'resident';
}

/** The `sa_csrf` cookie through the worker's `cookieStore` (Chrome); null elsewhere, then the tap opens the page. */
async function csrfToken() {
  try {
    if (!self.cookieStore) return null;
    var c = await self.cookieStore.get('sa_csrf');
    return c ? decodeURIComponent(c.value) : null;
  } catch {
    return null;
  }
}

/** Allow / Deny straight from the notification (spec 10). True when the API accepted it. */
async function decide(action, url) {
  var s = await readScope();
  var call = R.actionRequest(action, url, s && s.apiBase);
  if (!call) return false;
  var csrf = await csrfToken();
  if (!csrf) return false;
  try {
    var key = self.crypto && self.crypto.randomUUID ? self.crypto.randomUUID() : 'k-' + Date.now();
    var res = await fetch(call.url, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf, 'Idempotency-Key': key },
      body: JSON.stringify(call.body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function openLink(url) {
  var windows = await windowsOf();
  var app = await appOf(windows);
  if (app === 'resident') {
    var mine = windows.filter(isResidentWindow);
    if (mine.length) {
      // the open app routes the link itself (society and flat switch, spec 11.14)
      var w = mine[0];
      if ('focus' in w) await w.focus();
      w.postMessage({ type: 'DEEP_LINK', url: url });
      return;
    }
    await self.clients.openWindow(R.pushTarget('resident', url));
    return;
  }
  var to = R.pushTarget(app, url);
  var open = windows.find(function (w) {
    return new URL(w.url).origin === self.location.origin;
  });
  if (open && 'navigate' in open) {
    await open.focus();
    await open.navigate(to);
  } else await self.clients.openWindow(to);
}

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var data = event.notification.data || {};
  var url = data.url || null;
  event.waitUntil(
    (async function () {
      if (event.action === 'allow' || event.action === 'deny') {
        if (await decide(event.action, url)) return;
        var id = R.visitorEntryId(url);
        return openLink(id ? '/visitors/approval/' + id : url);
      }
      return openLink(url);
    })(),
  );
});

/** The browser replaced the subscription: subscribe again and let the page register it (`POST /me/push-subscriptions`). */
self.addEventListener('pushsubscriptionchange', function (event) {
  event.waitUntil(
    (async function () {
      try {
        var old = event.oldSubscription;
        var key = old && old.options ? old.options.applicationServerKey : null;
        if (key)
          await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        await (await caches.open(META)).put('/push-resync', new Response('1'));
        await broadcast({ type: 'PUSH_RESYNC' });
      } catch {
        /* the page subscribes again on its next start (spec 6.2 ON → NOT_ASKED) */
      }
    })(),
  );
});
