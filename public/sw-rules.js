/*
 * Pure rules of the one service worker (`sw.js`): which requests are cached and for how long, cache names, the
 * notification click target and the visitor Allow / Deny actions. Loaded by `sw.js` with `importScripts` and by the
 * vitest suite (`src/lib/resident/pwa/swRules.test.ts`), so the rules are tested as plain functions.
 *
 * Spec 25 section 11.2 (cache allow-list), BR-25-28 (GET only, keyed by user and society, never `no-store`), 11.14
 * (deep links), section 10 (push actions). No `fetch`, `caches` or `clients` in this file.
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

  var api = {
    VERSION: VERSION,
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
