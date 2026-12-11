import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isResidentPayPath, legacyResidentHref, legacyResidentPath, residentHref } from './routes';

const APP = join(process.cwd(), 'src/app/(resident)/resident');

/** True when `path` (inside the group, no query) is served by a page file (dynamic segments match `[x]`). */
function served(path: string): boolean {
  const segs = path.split('?')[0].split('/').filter(Boolean);
  const walk = (dir: string, i: number): boolean => {
    if (i === segs.length) return existsSync(join(dir, 'page.tsx'));
    if (existsSync(join(dir, segs[i])) && walk(join(dir, segs[i]), i + 1)) return true;
    return readdirSync(dir)
      .filter(d => /^\[[^\]]+\]$/.test(d) && statSync(join(dir, d)).isDirectory())
      .some(d => walk(join(dir, d), i + 1));
  };
  return walk(APP, 0);
}

/** Spec 25 section 11.1, full route map (ids filled in). `/login*`, `/invite` and `/pay/[code]` are other groups. */
const SPEC_ROUTES = [
  '/',
  '/join',
  '/search',
  '/inbox',
  '/emergency/9',
  ...[
    '',
    '/checkout',
    '/status/5',
    '/invoices',
    '/invoices/5',
    '/receipts',
    '/receipts/5',
    '/statement',
    '/advance',
  ]
    .concat(['/autopay', '/autopay/new', '/offline', '/collections', '/collections/5', '/deposits', '/water'])
    .map(p => `/pay${p}`),
  ...[
    '',
    '/approval/5',
    '/passes',
    '/passes/new',
    '/passes/5',
    '/deliveries',
    '/help',
    '/help/new',
    '/help/5',
  ]
    .concat(['/parking', '/history'])
    .map(p => `/visitors${p}`),
  ...['', '/new', '/tickets/5', '/issues', '/issues/new', '/issues/5', '/sos', '/sos/5', '/emergency-profile']
    .concat(['/requests', '/requests/5', '/transparency'])
    .map(p => `/help${p}`),
  ...['', '/notices', '/notices/5', '/surveys/5', '/events', '/feed', '/marketplace', '/groups', '/polls']
    .concat([
      '/polls/5',
      '/elections/5',
      '/meetings/5',
      '/amenities',
      '/amenities/5',
      '/bookings',
      '/bookings/5',
    ])
    .concat([
      '/documents',
      '/certificates',
      '/rules',
      '/directory',
      '/committee',
      '/finances',
      '/finances/funds/5',
    ])
    .map(p => `/community${p}`),
  ...['', '/details', '/home', '/home/members/5', '/home/join-requests', '/tenancy', '/vehicles', '/parking']
    .concat([
      '/pets',
      '/requests',
      '/requests/move',
      '/requests/renovation',
      '/requests/transfer',
      '/documents',
    ])
    .concat(['/notifications', '/security', '/privacy', '/language', '/appearance', '/install', '/about'])
    .map(p => `/profile${p}`),
  '/q/AB12CD34EF56',
];

/** Every resident page of modules 09-23 before module 25 → its new path. */
const OLD_TO_NEW: [string, string][] = [
  ['/home', '/profile/home'],
  ['/emergency', '/help/emergency-profile'],
  ['/emergency-alert', '/emergency/active'],
  ['/emergency-alert?id=41', '/emergency/41'],
  ['/bills', '/pay/invoices'],
  ['/bills/5123', '/pay/invoices/5123'],
  ['/bills/statement/312', '/pay/statement?unitId=312'],
  ['/deposits', '/pay/deposits'],
  ['/consumption', '/pay/water'],
  ['/daily-help', '/visitors/help'],
  ['/daily-help/add', '/visitors/help/new'],
  ['/daily-help/9101', '/visitors/help/9101'],
  ['/parking/guests', '/visitors/parking'],
  ['/help/88', '/help/tickets/88'],
  ['/help/issue', '/help/issues/new'],
  ['/help/qr/AB12CD34EF56', '/q/AB12CD34EF56'],
  ['/approvals', '/help/requests'],
  ['/approvals?id=7', '/help/requests/7'],
  ['/notices', '/community/notices'],
  ['/notices/12', '/community/notices/12'],
  ['/surveys/3', '/community/surveys/3'],
  ['/amenities', '/community/amenities'],
  ['/amenities/4?unitId=51', '/community/amenities/4?unitId=51'],
  ['/bookings', '/community/bookings'],
  ['/bookings?booking=9001', '/community/bookings?booking=9001'],
  ['/committee', '/community/committee'],
  ['/directory', '/community/directory'],
  ['/finances', '/community/finances'],
  ['/finances/funds/3', '/community/finances/funds/3'],
  ['/governance', '/community/governance'],
  ['/meetings', '/community/meetings'],
  ['/meetings/41', '/community/meetings/41'],
  ['/meetings/41/check-in?token=abc', '/community/meetings/41/check-in?token=abc'],
  ['/polls', '/community/polls'],
  ['/polls/55', '/community/polls/55'],
  ['/elections', '/community/elections'],
  ['/elections/12?open=301', '/community/elections/12?open=301'],
  ['/certificates', '/community/certificates'],
  ['/certificates/new', '/community/certificates/new'],
  ['/certificates/530', '/community/certificates/530'],
  ['/society-documents', '/community/documents'],
  ['/rule-book', '/community/rules'],
  ['/violations', '/community/violations'],
  ['/violations/901', '/community/violations/901'],
  ['/confirm', '/profile/home/join-requests'],
  ['/household/17/permissions', '/profile/home/permissions/17'],
  ['/tenant', '/profile/tenancy'],
  ['/parking', '/profile/parking'],
  ['/parking/against', '/profile/parking/against'],
  ['/parking/report', '/profile/parking/report'],
  ['/parking/waitlist', '/profile/parking/waitlist'],
  ['/parking/draws/PLO-2026-27-000001', '/profile/parking/draws/PLO-2026-27-000001'],
  ['/parking/vehicles/new?unitId=51', '/profile/vehicles/new?unitId=51'],
  ['/parking/draws/PLO-2026-27-000001?x=1', '/profile/parking/draws/PLO-2026-27-000001?x=1'],
  ['/pets', '/profile/pets'],
  ['/requests', '/profile/requests'],
  ['/documents', '/profile/documents'],
  ['/membership', '/profile/membership'],
  ['/privacy', '/profile/privacy'],
  ['/notification-settings', '/profile/notifications'],
];

/** Old paths that did not move (same address in the route map). */
const UNCHANGED = [
  '/',
  '/pay',
  '/pay/advance',
  '/pay/autopay',
  '/pay/receipts',
  '/pay/collections',
  '/pay/collections/5',
].concat(['/pay/status/5', '/help', '/help/new', '/help/issues', '/help/transparency', '/inbox', '/join']);

describe('module 25 route map (spec 11.1)', () => {
  it.each(SPEC_ROUTES)('has a page for %s', path => {
    expect(served(path), path).toBe(true);
  });

  it('keeps no page at an old address (the proxy redirects them)', () => {
    for (const [old] of OLD_TO_NEW) {
      const path = old.split('?')[0];
      // `/emergency/<id>`, `/help/<id>` and `/parking/...` share a first segment with a new route
      if (['/emergency', '/help/88', '/help/issue'].includes(path)) continue;
      expect(served(path), path).toBe(false);
    }
  });
});

describe('legacy redirects', () => {
  it.each(OLD_TO_NEW)('%s → %s, and the target is served', (old, next) => {
    const [path, query = ''] = old.split('?');
    expect(legacyResidentPath(path, query)).toBe(next);
    expect(served(next)).toBe(true);
  });

  it('leaves new and unchanged paths alone', () => {
    for (const p of UNCHANGED) expect(legacyResidentPath(p), p).toBeNull();
    for (const p of SPEC_ROUTES) expect(legacyResidentPath(p), p).toBeNull();
  });

  it('maps full app paths and tolerates a trailing slash', () => {
    expect(legacyResidentHref('/resident/bills/5?x=1')).toBe('/resident/pay/invoices/5?x=1');
    expect(legacyResidentHref('/resident/pay')).toBeNull();
    expect(legacyResidentHref('/admin/bills')).toBeNull();
    expect(legacyResidentPath('/notices/')).toBe('/community/notices');
  });

  it('builds app links', () => {
    expect(residentHref('/')).toBe('/resident');
    expect(residentHref('/pay')).toBe('/resident/pay');
    expect(residentHref('pay')).toBe('/resident/pay');
  });

  it('tells the Pay tab from a public pay link', () => {
    expect(isResidentPayPath('/pay')).toBe(true);
    expect(isResidentPayPath('/pay/status/5')).toBe(true);
    expect(isResidentPayPath('/pay/water')).toBe(true);
    expect(isResidentPayPath('/pay/AB12CD34EF')).toBe(false);
    expect(isResidentPayPath('/payx')).toBe(false);
  });
});

describe('parking links (module 25 browser test, bug 5)', () => {
  it('maps only the resident parking screens; admin paths are not old resident paths', () => {
    expect(legacyResidentPath('/parking/violations/1')).toBeNull();
    expect(legacyResidentPath('/parking/slots')).toBeNull();
    expect(legacyResidentPath('/parking/draws/a/b')).toBeNull();
    expect(legacyResidentPath('/parking/waitlist')).toBe('/profile/parking/waitlist');
  });
});
