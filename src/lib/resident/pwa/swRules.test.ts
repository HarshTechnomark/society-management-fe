/**
 * The pure rules of the service worker (`public/sw-rules.js`), loaded exactly as the worker loads them: spec 25
 * section 11.2 allow-list and "never cached", BR-25-28 cache keys, 11.14 push click target, section 10 actions.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

interface Rules {
  VERSION: string;
  PRECACHE: string[];
  apiPathOf(url: string): string | null;
  cacheRuleFor(method: string, url: string): { ttl: number; key: string } | null;
  cacheNameFor(scope: { userId?: number; societyId?: number } | null): string | null;
  isApiCache(name: string): boolean;
  shellCacheName(): string;
  staleShellCaches(names: string[]): string[];
  responseCacheable(status: number, cacheControl: string | null): boolean;
  staleness(storedAt: number, ttl: number, now: number): 'fresh' | 'stale';
  isResidentPage(pathname: string, hostname: string): boolean;
  pushTarget(app: string, url: string | null): string;
  visitorEntryId(url: string | null): number | null;
  actionsFor(data: { tag?: string; url?: string | null }): { action: string; title: string }[];
  actionRequest(
    action: string,
    url: string | null,
    apiBase: string | null,
  ): { url: string; openOnFail: string } | null;
  badgeCount(unread: number, pending: number): number;
}

function loadSwRules(): Rules {
  const code = readFileSync(join(process.cwd(), 'public/sw-rules.js'), 'utf8');
  const self: { SWRules?: Rules } = {};
  new Function('self', code)(self);
  return self.SWRules!;
}

const R = loadSwRules();
const API = 'https://my.societyapp.in/api/v1';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe('service worker cache allow-list (spec 11.2, BR-25-28)', () => {
  it.each([
    ['/me/app-config', DAY],
    ['/me/home?unitId=51', DAY],
    ['/me/units', DAY],
    ['/me/payables?unitId=51', DAY],
    ['/me/dues', DAY],
    ['/me/invoices', 7 * DAY],
    ['/me/invoices/88', 7 * DAY],
    ['/me/payments', 7 * DAY],
    ['/me/notices', 7 * DAY],
    ['/me/notices/311', 7 * DAY],
    ['/me/visitors', DAY],
    ['/me/visitor-passes', DAY],
    ['/me/tickets', DAY],
    ['/me/building-issues', DAY],
    ['/me/household', 7 * DAY],
    ['/me/parking', 7 * DAY],
    ['/me/pets', 7 * DAY],
    ['/me/amenities', DAY],
    ['/me/bookings/4', DAY],
    ['/me/committee', 7 * DAY],
    ['/me/rule-book', 7 * DAY],
    ['/me/society-documents', 7 * DAY],
    ['/me/emergency-profile', 30 * DAY],
    ['/notifications', DAY],
  ])('caches GET %s for its TTL', (path, ttl) => {
    expect(R.cacheRuleFor('GET', `${API}${path}`)?.ttl).toBe(ttl);
  });

  it.each([
    '/auth/me',
    '/auth/refresh',
    '/me/security/sessions',
    '/me/data-export',
    '/me/data-export/download-url',
    '/me/documents',
    '/me/documents/4',
    '/me/visitors/9/photo-url',
    '/me/tickets/5/files/3/download-url',
    '/me/payments/orders/77',
    '/me/visitor-passes/12',
    '/me/search?q=water',
    '/notices/12',
    '/me/preferences',
  ])('never caches %s', path => {
    expect(R.cacheRuleFor('GET', `${API}${path}`)).toBeNull();
  });

  it('caches GET only and only `/api/v1` calls', () => {
    expect(R.cacheRuleFor('POST', `${API}/me/tickets`)).toBeNull();
    expect(R.cacheRuleFor('PATCH', `${API}/me/app-config`)).toBeNull();
    expect(R.cacheRuleFor('GET', 'https://my.societyapp.in/me/home')).toBeNull();
    expect(R.apiPathOf(`${API}/me/home?unitId=5`)).toBe('/me/home');
    expect(R.apiPathOf('not a url')).toBeNull();
  });

  it('keys the cache by user and society and stores nothing without a user', () => {
    expect(R.cacheNameFor({ userId: 101, societyId: 2 })).toBe('api-v1:101:2');
    expect(R.cacheNameFor({ userId: 101 })).toBe('api-v1:101:0');
    expect(R.cacheNameFor(null)).toBeNull();
    expect(R.cacheNameFor({ societyId: 2 })).toBeNull();
    expect(R.isApiCache('api-v1:101:2')).toBe(true);
    expect(R.isApiCache('push-meta')).toBe(false);
  });

  it('never stores no-store or non-200 answers', () => {
    expect(R.responseCacheable(200, 'private, max-age=60')).toBe(true);
    expect(R.responseCacheable(200, null)).toBe(true);
    expect(R.responseCacheable(200, 'no-store')).toBe(false);
    expect(R.responseCacheable(304, null)).toBe(false);
    expect(R.responseCacheable(404, null)).toBe(false);
  });

  it('marks data older than the TTL as stale', () => {
    expect(R.staleness(1000, DAY, 1000 + DAY)).toBe('fresh');
    expect(R.staleness(1000, DAY, 1001 + DAY)).toBe('stale');
    expect(R.staleness(0, DAY, 5)).toBe('stale');
  });

  it('drops shell caches of older versions only', () => {
    const current = R.shellCacheName();
    expect(current).toBe(`shell-${R.VERSION}`);
    expect(R.staleShellCaches(['shell-2026.1.0', current, 'api-v1:1:2', 'push-meta'])).toEqual([
      'shell-2026.1.0',
    ]);
    expect(R.PRECACHE).toContain('/offline.html');
  });
});

describe('push click target and actions (spec 11.14, section 10)', () => {
  it('opens the resident deep link router with the raw link', () => {
    expect(R.pushTarget('resident', '/visitors/9021?s=2&u=77')).toBe(
      '/resident?dl=%2Fvisitors%2F9021%3Fs%3D2%26u%3D77',
    );
    expect(R.pushTarget('resident', '/notices/12')).toBe('/resident?dl=%2Fnotices%2F12');
  });

  it('keeps the module 16 rules of the other apps', () => {
    expect(R.pushTarget('admin', '/notices/12')).toBe('/admin/notices');
    expect(R.pushTarget('admin', '/admin/today')).toBe('/admin/today');
    expect(R.pushTarget('admin', '/helpdesk/5')).toBe('/admin/helpdesk/5');
    expect(R.pushTarget('platform', '/x')).toBe('/platform/notifications');
  });

  it('never opens an outside address', () => {
    for (const bad of ['https://evil.in', '//evil.in', '/\\evil.in', '', null])
      expect(R.pushTarget('resident', bad)).toBe('/resident');
  });

  it('adds Allow and Deny to visitor approval pushes only', () => {
    expect(
      R.actionsFor({ tag: 'gate.visitor_approval_request', url: '/visitors/9021' }).map(a => a.action),
    ).toEqual(['allow', 'deny']);
    expect(R.actionsFor({ tag: 'gate.visitor_entered', url: '/visitors/9021' })).toEqual([]);
    expect(R.actionsFor({ tag: 'gate.visitor_approval_request', url: '/deliveries' })).toEqual([]);
  });

  it('builds the approve / deny call and the page to open when it fails', () => {
    expect(R.actionRequest('allow', '/visitors/9021?s=1', `${API}/`)).toMatchObject({
      url: `${API}/me/visitors/9021/approve`,
      openOnFail: '/visitors/approval/9021',
    });
    expect(R.actionRequest('deny', '/visitors/approval/9021', API)?.url).toBe(`${API}/me/visitors/9021/deny`);
    expect(R.actionRequest('allow', '/visitors/9021', null)).toBeNull();
    expect(R.actionRequest('open', '/visitors/9021', API)).toBeNull();
  });

  it('recognises resident pages on every host', () => {
    expect(R.isResidentPage('/resident/pay', 'localhost')).toBe(true);
    expect(R.isResidentPage('/pay', 'my.societyapp.in')).toBe(true);
    expect(R.isResidentPage('/admin/today', 'my.societyapp.in')).toBe(false);
    expect(R.isResidentPage('/admin/today', 'admin.societyapp.in')).toBe(false);
    expect(R.isResidentPage('/pay', 'admin.societyapp.in')).toBe(false);
  });

  it('counts the badge as unread plus waiting visitors', () => {
    expect(R.badgeCount(3, 2)).toBe(5);
    expect(R.badgeCount(0, 0)).toBe(0);
    expect(R.badgeCount(5000, 1)).toBe(999);
  });
});
