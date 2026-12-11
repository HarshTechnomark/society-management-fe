/**
 * Module 25 route map (spec 11.1) and the redirects from the resident paths of modules 09-23 to it. Every old path keeps
 * working: notifications, e-mails, QR codes (meeting check-in) and bookmarks still carry them. The proxy answers an old
 * path with a 308 to the new one (query string kept); `residentLink` (inbox) maps to the new path directly.
 *
 * Paths here are inside the resident group, without the `/resident` prefix (`/bills/5`, not `/resident/bills/5`).
 */

/** The prefix of the resident route group (`src/app/(resident)/resident`). */
export const RESIDENT_PREFIX = '/resident';

/** A path inside the resident app (`/pay/invoices/5`) as a link (`/resident/pay/invoices/5`). */
export const residentHref = (path: string): string =>
  path === '/' || path === ''
    ? RESIDENT_PREFIX
    : `${RESIDENT_PREFIX}${path.startsWith('/') ? '' : '/'}${path}`;

type Rule = [RegExp, (m: RegExpExecArray, q: URLSearchParams) => string];

const id = '(\\d{1,20})';
/** Old path (whole path, anchored) → new path. Order matters only where patterns overlap. */
const LEGACY_RULES: Rule[] = [
  // Home tab
  [/^\/home$/, () => '/profile/home'],
  [/^\/emergency$/, () => '/help/emergency-profile'],
  [
    /^\/emergency-alert$/,
    (_m, q) => `/emergency/${/^\d{1,20}$/.test(q.get('id') ?? '') ? q.get('id') : 'active'}`,
  ],
  // Pay tab
  [/^\/bills$/, () => '/pay/invoices'],
  [new RegExp(`^/bills/${id}$`), m => `/pay/invoices/${m[1]}`],
  [new RegExp(`^/bills/statement/${id}$`), m => `/pay/statement?unitId=${m[1]}`],
  [/^\/deposits$/, () => '/pay/deposits'],
  [/^\/consumption$/, () => '/pay/water'],
  // Visitors tab
  [/^\/daily-help$/, () => '/visitors/help'],
  [/^\/daily-help\/add$/, () => '/visitors/help/new'],
  [new RegExp(`^/daily-help/${id}$`), m => `/visitors/help/${m[1]}`],
  [/^\/parking\/guests$/, () => '/visitors/parking'],
  // Help tab
  [new RegExp(`^/help/${id}$`), m => `/help/tickets/${m[1]}`],
  [/^\/help\/issue$/, () => '/help/issues/new'],
  [/^\/help\/qr\/([A-Za-z0-9_-]{1,64})$/, m => `/q/${m[1]}`],
  [
    /^\/approvals$/,
    (_m, q) => (/^\d{1,20}$/.test(q.get('id') ?? '') ? `/help/requests/${q.get('id')}` : '/help/requests'),
  ],
  // Community tab
  [
    /^\/(notices|amenities|committee|directory|finances|governance|meetings|polls|elections|certificates|surveys|violations)((?:\/[A-Za-z0-9_-]+)*)$/,
    m => `/community/${m[1]}${m[2]}`,
  ],
  [/^\/bookings$/, () => '/community/bookings'],
  [/^\/society-documents$/, () => '/community/documents'],
  [/^\/rule-book$/, () => '/community/rules'],
  // Profile tab
  [/^\/confirm$/, () => '/profile/home/join-requests'],
  [new RegExp(`^/household/${id}/permissions$`), m => `/profile/home/permissions/${m[1]}`],
  [/^\/tenant$/, () => '/profile/tenancy'],
  [/^\/parking\/vehicles\/new$/, () => '/profile/vehicles/new'],
  // only the parking screens a resident has (an admin link such as `/parking/violations/1` is not one of them)
  [
    /^\/parking(|\/waitlist|\/against|\/report|\/draws\/[A-Za-z0-9_-]{1,40})$/,
    m => `/profile/parking${m[1]}`,
  ],
  [/^\/(pets|requests|documents|membership|privacy)$/, m => `/profile/${m[1]}`],
  [/^\/notification-settings$/, () => '/profile/notifications'],
];

/** Query keys that a legacy rule turned into a path segment; they are dropped from the redirect. */
const CONSUMED_QUERY: Record<string, string[]> = { '/emergency-alert': ['id'], '/approvals': ['id'] };

/**
 * The new path for an old resident path, or null when `path` is not an old path. `path` is inside the group
 * (`/bills/5`); `search` is the query string with or without `?`. The result keeps the query (minus consumed keys).
 */
export function legacyResidentPath(path: string, search = ''): string | null {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  for (const [re, to] of LEGACY_RULES) {
    const m = re.exec(clean);
    if (!m) continue;
    const target = to(m, q);
    for (const k of CONSUMED_QUERY[clean] ?? []) q.delete(k);
    const rest = q.toString();
    if (!rest) return target;
    return `${target}${target.includes('?') ? '&' : '?'}${rest}`;
  }
  return null;
}

/** Same for a full app path (`/resident/bills/5?x=1`); returns the full new path or null. */
export function legacyResidentHref(href: string): string | null {
  if (!href.startsWith(RESIDENT_PREFIX + '/')) return null;
  const u = new URL(href, 'http://x');
  const next = legacyResidentPath(u.pathname.slice(RESIDENT_PREFIX.length), u.search);
  return next ? residentHref(next) : null;
}

/**
 * Sub-routes of the Pay tab (spec 11.1). On the resident host `/pay/<one of these>` is the app; any other
 * `/pay/<code>` is the public pay-by-link page of module 12.
 */
export const RESIDENT_PAY_ROUTES = [
  'checkout',
  'status',
  'invoices',
  'receipts',
  'statement',
  'advance',
  'autopay',
  'offline',
  'collections',
  'deposits',
  'water',
] as const;

/** True when `path` (host-relative, `/pay/...`) is a resident Pay tab screen and not a public pay link. */
export function isResidentPayPath(path: string): boolean {
  if (path === '/pay' || path === '/pay/') return true;
  const seg = /^\/pay\/([^/]+)/.exec(path)?.[1];
  return !!seg && (RESIDENT_PAY_ROUTES as readonly string[]).includes(seg);
}
