/**
 * Deep link router of the resident app (spec 11.14). Notification `deepLink` values (module 16 templates of modules
 * 09-25), WhatsApp links and QR stickers are app paths; this resolves them to a screen of the route map (11.1).
 * A path that is not in the table opens Home, never a 404 page. Absolute (`http(s)://`) and protocol-relative (`//`)
 * values are dropped (no open redirect). `?s=<societyId>&u=<unitId>` are returned separately for the switch rules of 11.12.
 */
import { communityResidentPath } from '@/components/community/links';
import { RESIDENT_PREFIX, legacyResidentPath, residentHref } from './routes';

export interface ResolvedLink {
  /** Full app path (`/resident/...`), Home (`/resident`) when the link is unknown. */
  href: string;
  /** `?s=`: the society the link belongs to (switch first when it is not the active one). */
  societyId: number | null;
  /** `?u=`: the flat the link belongs to (make it the active unit). */
  unitId: number | null;
  /** False when the link was not recognised and Home is opened instead. */
  known: boolean;
}

const ID = /^[1-9]\d{0,19}$/;
const intOrNull = (v: string | null): number | null => (v && ID.test(v) ? Number(v) : null);

/** First segments of the route map (11.1); a link starting with one of them is already an app path. */
const APP_ROOTS = [
  'pay',
  'visitors',
  'help',
  'community',
  'profile',
  'search',
  'inbox',
  'emergency',
  'q',
  'join',
];

type Rule = [RegExp, (m: RegExpExecArray, q: URLSearchParams) => string];
const n = '(\\d{1,20})';
/** Links in the shared or module form (`/notices/12`, `/me/polls/5`) → app path. Spec 11.14 plus module templates. */
const RULES: Rule[] = [
  // 11.14: `/approvals/{{id}}` is the admin path; residents see their request status
  [new RegExp(`^/approvals/${n}$`), m => `/help/requests/${m[1]}`],
  [
    /^\/approvals$/,
    (_m, q) => (ID.test(q.get('id') ?? '') ? `/help/requests/${q.get('id')}` : '/help/requests'),
  ],
  // module 16
  [new RegExp(`^/(notices|surveys)/${n}$`), m => `/community/${m[1]}/${m[2]}`],
  [/^\/notices$/, () => '/community/notices'],
  [/^\/settings\/notifications$/, () => '/profile/notifications'],
  [/^\/emergency$/, () => '/emergency/active'],
  // module 17
  [new RegExp(`^/visitors/${n}$`), m => `/visitors/approval/${m[1]}`],
  [/^\/deliveries$/, () => '/visitors/deliveries'],
  [new RegExp(`^/sos/${n}$`), m => `/help/sos/${m[1]}`],
  // module 18 (11.14 row `/community/bookings/{{id}}`; the page opens the booking on My bookings)
  [new RegExp(`^/amenities/bookings/${n}$`), m => `/community/bookings/${m[1]}`],
  [/^\/amenities\/bookings$/, () => '/community/bookings'],
  // module 19
  [/^\/me\/parking\/draws\/([A-Za-z0-9-]{1,40})$/, m => `/profile/parking/draws/${m[1]}`],
  [/^\/me\/parking$/, () => '/profile/parking'],
  // module 20
  [new RegExp(`^/me/daily-help/${n}$`), m => `/visitors/help/${m[1]}`],
  [/^\/me\/daily-help$/, () => '/visitors/help'],
  // module 21
  [/^\/me\/(?:utility-readings|consumption)$/, () => '/pay/water'],
  // module 22
  [
    /^\/(?:me\/)?(?:governance(?:\/home)?|action-items(?:\/\d+)?|resolutions(?:\/\d+)?)$/,
    () => '/community/governance',
  ],
  [
    new RegExp(`^/(?:me/)?elections/${n}/nominations/${n}(?:/\\w+)?$`),
    m => `/community/elections/${m[1]}?open=${m[2]}`,
  ],
  [new RegExp(`^/(?:me/)?(meetings|polls|elections)/${n}(?:/\\w+)?$`), m => `/community/${m[1]}/${m[2]}`],
  [/^\/(?:me\/)?(meetings|polls|elections)$/, m => `/community/${m[1]}`],
  // module 23 (`/me/documents` is the module 09 KYC vault)
  [new RegExp(`^/me/(certificates|violations)/${n}$`), m => `/community/${m[1]}/${m[2]}`],
  [/^\/me\/(certificates|violations)$/, m => `/community/${m[1]}`],
  [/^\/me\/membership$/, () => '/profile/membership'],
  [/^\/me\/rule-book$/, () => '/community/rules'],
  [/^\/me\/society-documents$/, () => '/community/documents'],
  [/^\/me\/documents$/, () => '/profile/documents'],
  // module 09 and 10
  [/^\/(?:me\/)?household\/join-requests$/, () => '/profile/home/join-requests'],
  [/^\/me\/move-requests$/, () => '/profile/requests/move'],
  [/^\/me\/renovation-permits$/, () => '/profile/requests/renovation'],
  [/^\/me\/ownership-transfers$/, () => '/profile/requests/transfer'],
  [/^\/home$/, () => '/profile/home'],
  [/^\/committee$/, () => '/community/committee'],
  [/^\/documents$/, () => '/community/documents'],
];

/** Query keys a rule consumed (`?id=`) or the router reads (`s`, `u`); they do not travel to the screen. */
const DROP = ['s', 'u'];

function withQuery(target: string, q: URLSearchParams, consumed: string[]): string {
  const rest = new URLSearchParams(q);
  for (const k of [...DROP, ...consumed]) rest.delete(k);
  const s = rest.toString();
  return s ? `${target}${target.includes('?') ? '&' : '?'}${s}` : target;
}

/** Resolves a deep link (spec 11.14). Never returns an outside address. */
export function resolveDeepLink(raw: string | null | undefined): ResolvedLink {
  const home: ResolvedLink = { href: RESIDENT_PREFIX, societyId: null, unitId: null, known: false };
  if (!raw) return home;
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || /^\/\\/.test(value)) return home;
  let u: URL;
  try {
    u = new URL(value, 'http://app.invalid');
  } catch {
    return home;
  }
  if (u.host !== 'app.invalid') return home;
  const q = u.searchParams;
  const societyId = intOrNull(q.get('s'));
  const unitId = intOrNull(q.get('u'));
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, '') : u.pathname;
  if (path === RESIDENT_PREFIX || path === '/')
    return { ...home, href: withQuery(RESIDENT_PREFIX, q, []), societyId, unitId, known: true };
  const at = (target: string, consumed: string[] = []): ResolvedLink => ({
    href: residentHref(withQuery(target, q, consumed)),
    societyId,
    unitId,
    known: true,
  });
  const legacy = (p: string) => legacyResidentPath(p, withQuery('', q, []));

  // Module 26 (spec 26 section 10): `/community/posts/5` → the feed post, `/community/listings/5` → marketplace, ...;
  // moderation links have no resident screen (unknown: the inbox item stays open).
  const inner0 = path.startsWith(RESIDENT_PREFIX + '/') ? path.slice(RESIDENT_PREFIX.length) : path;
  const community = communityResidentPath(inner0, q);
  if (community === undefined) return { ...home, societyId, unitId };
  if (community) return at(community, ['postId']);
  // An app path (`/resident/...`): old paths of modules 09-23 move to the route map, new ones stay.
  if (path.startsWith(RESIDENT_PREFIX + '/')) {
    const inner = path.slice(RESIDENT_PREFIX.length);
    const moved = legacy(inner);
    return moved ? { href: residentHref(moved), societyId, unitId, known: true } : at(inner);
  }
  // A module link (`/notices/12`, `/me/polls/5`, `/approvals/7`), then an old resident path without the prefix.
  for (const [re, to] of RULES) {
    const m = re.exec(path);
    if (m) return at(to(m, q), path === '/approvals' ? ['id'] : []);
  }
  const moved = legacy(path);
  if (moved) return { href: residentHref(moved), societyId, unitId, known: true };
  // A parking sticker number has slashes (`/q/PKS/2026-27/000045`): one encoded segment for `/q/[code]`.
  const sticker = /^\/q\/(PKS\/.+)$/i.exec(path);
  if (sticker && qrKind(sticker[1]) === 'PARKING') return at(`/q/${encodeURIComponent(sticker[1])}`);
  // Already a route of the map (`/pay/receipts/9`, `/visitors/approval/9`, `/q/AB12...`).
  const root = path.split('/')[1] ?? '';
  if (APP_ROOTS.includes(root)) return at(path);
  return { ...home, societyId, unitId };
}

/** Kinds of QR sticker codes `/q/[code]` accepts (spec 11.14). */
export type QrKind = 'BUILDING_ISSUE' | 'PARKING' | 'UNKNOWN';

/**
 * Building issue QR tokens are 12 letters and digits (module 15 `GET /me/building-issues/qr/:qrToken`). Parking
 * stickers carry the module 19 sticker number: the number series `PARKING_STICKER` gives `PKS/2026-27/000045`
 * (module 01 `nextNumber`: prefix / financial year / 6 digits). Accepted URL-encoded (`PKS%2F2026-27%2F000045`) and
 * with dashes for slashes (`PKS-2026-27-000045`, printed stickers whose QR cannot hold a slash). Pre-printed sticker
 * numbers of other formats (BR-19-36) cannot be told from other codes and show "not recognised".
 */
export function qrKind(raw: string): QrKind {
  let code = raw;
  try {
    code = decodeURIComponent(raw);
  } catch {
    /* not encoded */
  }
  if (/^PKS[/-]\d{4}-\d{2}[/-]\d{1,10}$/i.test(code)) return 'PARKING';
  if (/^[A-Za-z0-9]{12}$/.test(code)) return 'BUILDING_ISSUE';
  return 'UNKNOWN';
}
