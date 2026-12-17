/*
 * Pure rules of the one service worker (`sw.js`): which requests are cached and for how long, cache names, the
 * notification click target and the visitor Allow / Deny actions. Loaded by `sw.js` with `importScripts` and by the
 * vitest suite (`src/lib/resident/pwa/swRules.test.ts`), so the rules are tested as plain functions.
 *
 * Spec 25 section 11.2 (cache allow-list), BR-25-28 (GET only, keyed by user and society, never `no-store`), 11.14
 * (deep links), section 10 (push actions). Spec 27 (guard console): gate pages, the gate shell precache, no API cache
 * for the console, Background Sync tag `sa-gate-sync`. No `fetch`, `caches` or `clients` in this file.
 */
(function (root) {
  'use strict';
  var HOUR = 3600 * 1000;
  var DAY = 24 * HOUR;
  var ID = '(?:/\\d{1,20})?';

  /** Build id of the worker; the shell cache is per version and old ones are dropped on activate. */
  var VERSION = '2026.12.0';

  /**
   * Spec 11.2 allow-list. `ttl` is the age after which cached data is still shown but marked "May be out of date".
   * Paths are API paths without the `/api/v1` prefix; the query string (`unitId`, page) is part of the cache key.
   */
  var ALLOW = [
    { re: /^\/me\/app-config$/, ttl: DAY, key: 'appConfig' },
    { re: /^\/me\/home$/, ttl: DAY, key: 'home' },
    { re: /^\/me\/units$/, ttl: DAY, key: 'units' },
    { re: /^\/me\/(?:payables|dues)$/, ttl: DAY, key: 'payList' },
    { re: new RegExp('^/me/(?:invoices|payments)' + ID + '$'), ttl: 7 * DAY, key: 'bills' },
    { re: new RegExp('^/me/notices' + ID + '$'), ttl: 7 * DAY, key: 'notices' },
    // the pass list only: a pass detail carries its QR token, which lives in IndexedDB `passes` (BR-25-31)
    { re: new RegExp('^/me/visitors' + ID + '$'), ttl: DAY, key: 'visitors' },
    { re: /^\/me\/visitor-passes$/, ttl: DAY, key: 'passes' },
    { re: new RegExp('^/me/(?:tickets|building-issues)' + ID + '$'), ttl: DAY, key: 'tickets' },
    { re: /^\/me\/(?:household|parking|pets)$/, ttl: 7 * DAY, key: 'household' },
    { re: new RegExp('^/me/(?:amenities|bookings)' + ID + '$'), ttl: DAY, key: 'amenities' },
    { re: /^\/me\/(?:committee|rule-book|society-documents)$/, ttl: 7 * DAY, key: 'society' },
    { re: /^\/me\/emergency-profile$/, ttl: 30 * DAY, key: 'emergency' },
    // the inbox list (spec 11.5 "Offline: cached list")
    { re: /^\/notifications(?:\/unread-count)?$/, ttl: DAY, key: 'inbox' },
  ];

  /** Never cached, whatever the allow-list says (spec 11.2 "Never cached"). */
  var NEVER = [
    /^\/auth(?:\/|$)/,
    /^\/me\/security/,
    /^\/me\/data-export/,
    /^\/me\/documents(?:\/|$)/,
    /\/photo-url$/,
    /download/i,
    /-url$/,
    /\/orders?(?:\/|$)/,
    /^\/payments\/orders/,
  ];

  /** The API path (`/me/home`) of an absolute request URL, or null when it is not an `/api/v1` call. */
  function apiPathOf(url) {
    var u;
    try {
      u = new URL(url);
    } catch {
      return null;
    }
    var i = u.pathname.indexOf('/api/v1/');
    if (i < 0) return null;
    var p = u.pathname.slice(i + 7);
    return p.length > 1 ? p.replace(/\/+$/, '') : p;
  }

  function isNeverCached(path) {
    for (var i = 0; i < NEVER.length; i++) if (NEVER[i].test(path)) return true;
    return false;
  }

  /** The allow-list rule for a request, or null when it goes to the network only. */
  function cacheRuleFor(method, url) {
    if ((method || 'GET').toUpperCase() !== 'GET') return null;
    var path = apiPathOf(url);
    if (!path || isNeverCached(path)) return null;
    for (var i = 0; i < ALLOW.length; i++) if (ALLOW[i].re.test(path)) return ALLOW[i];
    return null;
  }

  /** `api-v1:<userId>:<societyId>` (BR-25-28); null without a signed-in user, so nothing is cached then. */
  function cacheNameFor(scope) {
    if (!scope || !scope.userId) return null;
    return 'api-v1:' + scope.userId + ':' + (scope.societyId || 0);
  }
  var isApiCache = function (name) {
    return /^api-v1:/.test(name);
  };
  var SHELL_PREFIX = 'shell-';
  var shellCacheName = function () {
    return SHELL_PREFIX + VERSION;
  };
  /** Old shell caches to delete on activate. */
  function staleShellCaches(names) {
    return names.filter(function (n) {
      return n.indexOf(SHELL_PREFIX) === 0 && n !== shellCacheName();
    });
  }

  /** Only a full `200` without `Cache-Control: no-store` / `private, no-cache` secrets is stored (BR-25-28). */
  function responseCacheable(status, cacheControl) {
    if (status !== 200) return false;
    return !/no-store/i.test(cacheControl || '');
  }

  /** `fresh` until the rule's TTL, then `stale` (shown with "May be out of date"). */
  function staleness(storedAt, ttl, now) {
    if (!storedAt) return 'stale';
    return now - storedAt > ttl ? 'stale' : 'fresh';
  }

  /** Files kept for the offline start (spec 11.2 precache; hashed JS and CSS chunks are cached when first loaded). */
  var PRECACHE = [
    '/offline.html',
    '/resident.webmanifest',
    '/icons/icon.svg',
    '/icons/icon-192.png',
    '/icons/icon-512.png',
  ];

  var APPS = ['admin', 'resident', 'platform', 'gate'];

  /** True for an address of the resident app (`/resident/...`, or any path on the `my.` host). */
  function isResidentPage(pathname, hostname) {
    if (pathname === '/resident' || pathname.indexOf('/resident/') === 0) return true;
    if (!/^my\./.test(hostname || '')) return false;
    return !APPS.some(function (a) {
      return a !== 'resident' && (pathname === '/' + a || pathname.indexOf('/' + a + '/') === 0);
    });
  }

  /**
   * Where a tap on a push opens when no tab of ours is open. The resident app gets `/resident?dl=<deep link>` and its
   * deep link router (spec 11.14) switches society and flat, then opens the screen. Other apps keep the module 16 rules.
   */
  function pushTarget(app, url) {
    if (!url || url.charAt(0) !== '/' || url.indexOf('//') === 0 || url.indexOf('/\\') === 0)
      return '/' + app;
    if (app === 'resident') return '/resident?dl=' + encodeURIComponent(url);
    if (
      APPS.some(function (a) {
        return url === '/' + a || url.indexOf('/' + a + '/') === 0;
      })
    )
      return url;
    var m = /^\/(notices|surveys|emergency)\/(\d+)/.exec(url);
    if (app === 'admin' && m) return '/admin/' + m[1];
    if (app === 'platform') return url.indexOf('/platform') === 0 ? url : '/platform/notifications';
    return '/' + app + url;
  }

  /** Template key of the visitor approval push (module 17); it gets Allow and Deny buttons (spec 10). */
  var VISITOR_APPROVAL_TAGS = ['gate.visitor_approval_request', 'visitor.approval_requested'];

  /** The entry id of a visitor approval deep link (`/visitors/9021`, `/visitors/approval/9021`), or null. */
  function visitorEntryId(url) {
    var m = /^\/(?:resident\/)?visitors\/(?:approval\/)?(\d{1,20})(?:[?#].*)?$/.exec(url || '');
    return m ? Number(m[1]) : null;
  }

  /** Notification action buttons for a push payload. */
  function actionsFor(data) {
    if (data && VISITOR_APPROVAL_TAGS.indexOf(data.tag) >= 0 && visitorEntryId(data.url)) {
      return [
        { action: 'allow', title: 'Allow' },
        { action: 'deny', title: 'Deny' },
      ];
    }
    return [];
  }

  /** The API call of an Allow / Deny tap, or null when the tap just opens the app. */
  function actionRequest(action, url, apiBase) {
    var id = visitorEntryId(url);
    if (!id || !apiBase || (action !== 'allow' && action !== 'deny')) return null;
    return {
      url:
        apiBase.replace(/\/+$/, '') + '/me/visitors/' + id + '/' + (action === 'allow' ? 'approve' : 'deny'),
      body: {},
      openOnFail: '/visitors/approval/' + id,
    };
  }

  /** Badge number (spec 11.2): unread notifications plus visitors waiting for approval. */
  function badgeCount(unread, pendingVisitors) {
    var n = (Number(unread) || 0) + (Number(pendingVisitors) || 0);
    return n > 0 ? Math.min(n, 999) : 0;
  }

  // ------------------------------------------------------------------ module 27: the guard console (gate host)

  /** Background Sync tag the console registers after every outbox insert (spec 27 BR-27-33). */
  var GATE_SYNC_TAG = 'sa-gate-sync';

  /** Pages of every host that are not the console even on the gate host (sign-in, pay links, status, pass links). */
  var GATE_PUBLIC = [
    '/login',
    '/forgot',
    '/reset',
    '/setup',
    '/signup',
    '/invite',
    '/verify-email',
    '/verify',
    '/support',
    '/support-handoff',
    '/status',
    '/pay',
    '/p',
  ];

  function isGateHost(hostname) {
    return /^gate\./.test(hostname || '');
  }

  /**
   * True for a page of the guard console: any non-public page on the `gate.` host (the proxy serves `/` and
   * `/vehicles` from the `/gate` group), and `/gate/...` on the single sign-in address and localhost.
   */
  function isGatePage(pathname, hostname) {
    if (pathname === '/gate' || pathname.indexOf('/gate/') === 0) return true;
    if (!isGateHost(hostname)) return false;
    return !GATE_PUBLIC.some(function (p) {
      return pathname === p || pathname.indexOf(p + '/') === 0;
    });
  }

  /** The console shell page the offline navigation falls back to (spec 27 BR-27-1). */
  function gateShellUrl(hostname) {
    return isGateHost(hostname) ? '/' : '/gate';
  }

  /**
   * Cached pages a console navigation falls back to offline, in order (spec 27 BR-27-1): the gate host serves the
   * console at `/` (and `/gate/...` addresses work there too), other hosts at `/gate`.
   */
  function gateShellUrls(hostname) {
    return isGateHost(hostname) ? ['/', '/gate'] : ['/gate'];
  }

  /** At most this many files are warmed from one console tab. */
  var GATE_WARM_MAX = 400;

  /**
   * Every console screen (spec 27 11.2, 27.4-27.8), cached when a console tab starts so an offline tap on any tile or
   * banner link opens the real screen, not the Home shell under the new address. `/gate/visitors/<id>` has an id and
   * stays on the shell fallback.
   */
  var GATE_ROUTES = [
    '/gate',
    '/gate/visitors/new',
    '/gate/pass',
    '/gate/inside',
    '/gate/deliveries',
    '/gate/staff',
    '/gate/staff/inside',
    '/gate/staff/checkin-code',
    '/gate/vehicles',
    '/gate/keys',
    '/gate/notices',
    '/gate/moves',
    '/gate/amenities',
    '/gate/issues',
    '/gate/parking/guests',
    '/gate/parking/violations',
    '/gate/patrol',
    '/gate/incident',
    '/gate/emergency',
    '/gate/logbook',
    '/gate/handover',
    '/gate/sync',
    '/gate/sync/failed',
    '/gate/settings',
    '/gate/emergency-contacts',
  ];

  /**
   * The console's texts in the other languages (`src/lib/i18n/gateMessages.ts` fetches them when a guard picks the
   * language; English is in the bundle): precached on the gate host and on every console start (`GATE_WARM`), served
   * network first with the cached copy offline, so a language switch at shift change works without internet.
   */
  var GATE_TEXTS = ['/gate-i18n/hi-IN.json', '/gate-i18n/mr-IN.json', '/gate-i18n/gu-IN.json'];

  function isGateText(pathname) {
    return GATE_TEXTS.indexOf(pathname) >= 0;
  }

  function gateRouteUrls(origin) {
    return GATE_ROUTES.concat(GATE_TEXTS).map(function (p) {
      return origin + p;
    });
  }

  /**
   * The built files a cached console page needs (`/_next/static/...` in its HTML: script and style tags and the
   * flight data), so the page also starts offline. Same origin only, no duplicates.
   */
  function gateAssetsIn(html, origin) {
    var out = [];
    var seen = {};
    var re = /\/_next\/static\/[^"'\s\\<>`,]+/g;
    var m;
    while ((m = re.exec(String(html || ''))) && out.length < GATE_WARM_MAX) {
      var href = origin + m[0];
      if (!seen[href]) {
        seen[href] = true;
        out.push(href);
      }
    }
    return out;
  }

  /**
   * Cache keys to try, in order, for an offline console navigation (query ignored by the caller): the address
   * itself, and on the gate host a short address (`/vehicles`) as its `/gate/...` page.
   */
  function gateCacheKeys(url, hostname) {
    var u = new URL(url);
    var keys = [u.origin + u.pathname];
    if (isGateHost(hostname) && u.pathname !== '/' && u.pathname.indexOf('/gate') !== 0)
      keys.push(u.origin + '/gate' + u.pathname);
    return keys;
  }

  /**
   * The files a console tab loaded before the worker controlled it (`GATE_WARM` message), to cache now so the next
   * offline start or reload opens the console: same-origin built chunks (`/_next/static/...`), the manifest and
   * icons, and console pages (without query). Anything else (API, other apps, other origins) is dropped.
   */
  function gateWarmList(urls, origin, hostname) {
    var out = [];
    var seen = {};
    (urls || []).forEach(function (raw) {
      if (out.length >= GATE_WARM_MAX || typeof raw !== 'string') return;
      var u;
      try {
        u = new URL(raw);
      } catch {
        return;
      }
      if (u.origin !== origin) return;
      var p = u.pathname;
      var href = null;
      if (p.indexOf('/_next/static/') === 0) href = u.href;
      else if (p === '/gate.webmanifest' || p.indexOf('/icons/') === 0) href = origin + p;
      else if (p.indexOf('/api/') !== 0 && p.indexOf('/_next/') !== 0 && isGatePage(p, hostname))
        href = origin + p;
      if (href && !seen[href]) {
        seen[href] = true;
        out.push(href);
      }
    });
    return out;
  }

  /** Files precached at install: the module 25 list everywhere, plus the console shell on the gate host. */
  function precacheFor(hostname) {
    if (!isGateHost(hostname)) return PRECACHE;
    return PRECACHE.concat(['/', '/gate.webmanifest', '/icons/icon-maskable-512.png']).concat(GATE_TEXTS);
  }

  /**
   * API calls of the console are never cached by the worker (BR-27-1; its data lives in encrypted IndexedDB): the
   * worker runs on the gate host, or the request comes from a `/gate` page (single sign-in address, localhost).
   */
  function isGateRequest(swHostname, referrer) {
    if (isGateHost(swHostname)) return true;
    if (!referrer) return false;
    try {
      var p = new URL(referrer).pathname;
      return p === '/gate' || p.indexOf('/gate/') === 0;
    } catch {
      return false;
    }
  }

  /** The message posted to the open console tabs when Background Sync fires, or null for another tag. */
  function syncMessageFor(tag) {
    return tag === GATE_SYNC_TAG ? { type: 'GATE_SYNC', tag: tag } : null;
  }

  var api = {
    VERSION: VERSION,
    GATE_SYNC_TAG: GATE_SYNC_TAG,
    isGateHost: isGateHost,
    isGatePage: isGatePage,
    gateShellUrl: gateShellUrl,
    gateShellUrls: gateShellUrls,
    gateWarmList: gateWarmList,
    GATE_ROUTES: GATE_ROUTES,
    GATE_TEXTS: GATE_TEXTS,
    isGateText: isGateText,
    gateRouteUrls: gateRouteUrls,
    gateAssetsIn: gateAssetsIn,
    gateCacheKeys: gateCacheKeys,
    precacheFor: precacheFor,
    isGateRequest: isGateRequest,
    syncMessageFor: syncMessageFor,
    ALLOW: ALLOW,
    PRECACHE: PRECACHE,
    APPS: APPS,
    apiPathOf: apiPathOf,
    isNeverCached: isNeverCached,
    cacheRuleFor: cacheRuleFor,
    cacheNameFor: cacheNameFor,
    isApiCache: isApiCache,
    shellCacheName: shellCacheName,
    staleShellCaches: staleShellCaches,
    responseCacheable: responseCacheable,
    staleness: staleness,
    isResidentPage: isResidentPage,
    pushTarget: pushTarget,
    visitorEntryId: visitorEntryId,
    actionsFor: actionsFor,
    actionRequest: actionRequest,
    badgeCount: badgeCount,
  };
  root.SWRules = api;
})(typeof self !== 'undefined' ? self : this);
