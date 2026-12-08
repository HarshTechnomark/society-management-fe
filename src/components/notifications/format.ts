import type { Tone } from '@/components/ui/Chip';
import type { NotificationApp, NotificationItem } from '@/types/notifications';
export { ago } from '@/components/approvals/format';

export const CATEGORY_LABEL: Record<string, string> = {
  BILLING: 'Billing',
  PAYMENTS: 'Payments',
  NOTICES: 'Notices',
  VISITORS: 'Visitors',
  HELPDESK: 'Helpdesk',
  APPROVALS: 'Approvals',
  COMMUNITY: 'Community',
  GOVERNANCE: 'Governance',
  ACCOUNT: 'Account',
  SYSTEM: 'System',
  EMERGENCY: 'Emergency',
  SECURITY: 'Security',
};
export const categoryLabel = (k: string) => CATEGORY_LABEL[k] ?? k;

export const toneOf = (t: NotificationItem['tone']): Tone => (t === 'info' ? 'info' : t);
export const TONE_DOT: Record<NotificationItem['tone'], string> = {
  info: 'bg-[#0a4a63]',
  ok: 'bg-[#14583a]',
  warn: 'bg-[#b27100]',
  bad: 'bg-bad',
};

/** `/amenities/bookings/<id>` (module 18 templates and approval cards): the booking opened on its list screen. */
const BOOKING_LINK = /^\/amenities\/bookings\/(\d+)\/?$/;
/** Parking links (module 19): `/parking/<area>[/<id>]` opens that tab of the admin Parking page. */
const PARKING_LINK = /^\/parking\/(allotments|vehicles|violations|waitlist)(\/|$)/;
/** Resident parking links: `/me/parking` and `/me/parking/draws/<PLO-…>`. */
const ME_PARKING_LINK = /^\/me\/parking(?:\/draws\/([A-Za-z0-9-]+))?\/?$/;
/** Resident daily help links (module 20): `/me/daily-help` and `/me/daily-help/<linkId>`. */
const ME_DAILY_HELP_LINK = /^\/me\/daily-help(?:\/(\d+))?\/?$/;
/**
 * Module 21 links without a page of their own: a bill, contract or work order opens its tab with the drawer
 * (`?open=<id>`); vendors, purchase orders and assets have detail pages under `/admin` already.
 */
const VENDORS_TAB_LINK = /^\/vendors\/(bills|contracts)\/(\d+)\/?$/;
const ASSETS_TAB_LINK = /^\/(?:assets\/)?(work-orders|meters)(?:\/(\d+))?\/?$/;
const ME_CONSUMPTION_LINK = /^\/me\/(?:utility-readings|consumption)\/?$/;
/** The module 21 template default links (bank, KYC, warranty, readings, QR sheet) name lists, not records. */
const VENDORS_LIST_LINKS: Record<string, string> = {
  '/vendors/list': '/admin/vendors',
  '/vendors/assets': '/admin/assets',
  '/vendors/meters': '/admin/assets?tab=meters',
};

/**
 * Module 22 links (`/meetings/<id>`, `/governance/polls/<id>`, `/elections/<id>/officer`, `/meetings/<id>/minutes`,
 * `/resolutions/<id>`, `/action-items/<id>`): admin pages live under `/admin/governance`; the register and action
 * items open their list with `?open=<id>`.
 */
const GOV_LINK =
  /^\/(?:governance\/)?(meetings|polls|elections|resolutions|action-items)(?:\/(\d+))?(?:\/(minutes|run|officer|results|nominations(?:\/\d+)?))?\/?$/;
/** Resident: `/me/meetings/<id>`, `/me/polls/<id>`, `/me/elections/<id>[/nominations/<candidateId>]`, home links. */
const ME_GOV_LINK =
  /^\/(?:me\/)?(meetings|polls|elections)(?:\/(\d+))?(?:\/nominations\/(\d+)(?:\/\w+)?|\/\w+)?\/?$/;
const ME_GOV_HOME = /^\/(?:me\/)?(?:governance(?:\/home)?|action-items(?:\/\d+)?|resolutions(?:\/\d+)?)\/?$/;

function governanceAdminLink(deepLink: string): string | null {
  const g = GOV_LINK.exec(deepLink);
  if (!g) return null;
  const [, area, id, sub] = g;
  if (area === 'resolutions' || area === 'action-items')
    return `/admin/governance/${area}${id ? `?open=${id}` : ''}`;
  if (!id) return `/admin/governance/${area}`;
  const base = `/admin/governance/${area}/${id}`;
  if (sub === 'minutes' || sub === 'run' || sub === 'officer') return `${base}/${sub}`;
  return base;
}
function governanceResidentLink(deepLink: string): string | null {
  if (ME_GOV_HOME.test(deepLink)) return '/resident/governance';
  const g = ME_GOV_LINK.exec(deepLink);
  if (!g) return null;
  const [, area, id, candidate] = g;
  if (!id) return `/resident/${area}`;
  return `/resident/${area}/${id}${candidate ? `?open=${candidate}` : ''}`;
}

/**
 * Module 23 links (BE README 3.7): the admin pages that open a drawer read `?open=<id>` (packs, certificate requests,
 * compliance occurrences) and the members register reads `?export=<id>`; the rest (`/documents/library?…`,
 * `/registers/members/<id>`, `/registers/share-certificates/<id>`, `/rules/violations/<id>`) are admin paths as sent.
 */
const DOCS_DRAWER_LINK =
  /^\/(?:documents\/(packs|certificates)|compliance\/(occurrences)|registers\/(exports))\/(\d+)\/?$/;
/** Resident: `/me/certificates[/<id>]`, `/me/membership`, `/me/rule-book`, `/me/violations[/<id>]`, `/me/society-documents`. */
const ME_DOCS_LINK =
  /^\/me\/(certificates|membership|rule-book|violations|society-documents)(?:\/(\d+))?\/?$/;

/** Module 24: `/reports/exports/<jobId>` (job ids are strings such as `rx_01JB3K9X7QH2`). */
const REPORTS_EXPORT_LINK = /^\/reports\/exports\/([A-Za-z0-9_-]+)\/?$/;
const REPORTS_SCHEDULES_LINK = /^\/reports(?:\/schedules(?:\/\d+)?\/?|\/?\?tab=scheduled)$/;

function documentsAdminLink(deepLink: string): string | null {
  const m = DOCS_DRAWER_LINK.exec(deepLink);
  if (!m) return null;
  const [, docArea, compliance, register, id] = m;
  if (docArea === 'packs') return `/admin/documents/packs?open=${id}`;
  if (docArea === 'certificates') return `/admin/certificates?open=${id}`;
  if (compliance) return `/admin/compliance?open=${id}`;
  return register ? `/admin/registers/members?export=${id}` : null;
}
function documentsResidentLink(deepLink: string): string | null {
  const m = ME_DOCS_LINK.exec(deepLink);
  if (!m) return null;
  const [, area, id] = m;
  return id && (area === 'certificates' || area === 'violations')
    ? `/resident/${area}/${id}`
    : `/resident/${area}`;
}

/**
 * Deep links are app-relative (`/notices/12`, `/surveys/3`, `/emergency/9`, `/settings/notifications`); the admin app
 * lives under `/admin` and the resident app under `/resident`. A notice or survey link opens the list with that item's
 * drawer (`?open=<id>`); an alert link opens the list.
 */
export const adminLink = (deepLink: string | null): string | null => {
  if (!deepLink) return null;
  if (/^https?:\/\//i.test(deepLink)) return null;
  const m = /^\/(notices|surveys|emergency)\/(\d+)\/?$/.exec(deepLink);
  if (m) return m[1] === 'emergency' ? '/admin/emergency' : `/admin/${m[1]}?open=${m[2]}`;
  const bk = BOOKING_LINK.exec(deepLink);
  if (bk) return `/admin/bookings?tab=list&booking=${bk[1]}`;
  const pk = PARKING_LINK.exec(deepLink);
  if (pk) return `/admin/parking?tab=${pk[1]}`;
  const vl = VENDORS_LIST_LINKS[deepLink.replace(/\/$/, '')];
  if (vl) return vl;
  const vt = VENDORS_TAB_LINK.exec(deepLink);
  if (vt) return `/admin/vendors?tab=${vt[1]}&open=${vt[2]}`;
  const at = ASSETS_TAB_LINK.exec(deepLink);
  if (at) return `/admin/assets?tab=${at[1]}${at[2] ? `&open=${at[2]}` : ''}`;
  const gv = governanceAdminLink(deepLink);
  if (gv) return gv;
  const dc = documentsAdminLink(deepLink);
  if (dc) return dc;
  // Module 24 spec 10: export ready / failed and scheduled delivery open "My exports" on the Reports hub;
  // `/reports/checks` and `/reports/<key>` fall through to `/admin/reports/…` as sent.
  const rx = REPORTS_EXPORT_LINK.exec(deepLink);
  if (rx) return `/admin/reports?export=${encodeURIComponent(rx[1])}`;
  // Schedule failed / auto-paused open the Scheduled tab of the hub.
  if (REPORTS_SCHEDULES_LINK.test(deepLink)) return '/admin/reports?tab=scheduled';
  // An export link without its job id (older notifications) opens "My exports" on the hub.
  if (/^\/reports\/exports\/?$/.test(deepLink)) return '/admin/reports';
  if (deepLink === '/today') return '/admin/today';
  return deepLink === '/admin' || deepLink.startsWith('/admin/')
    ? deepLink
    : `/admin${deepLink.startsWith('/') ? '' : '/'}${deepLink}`;
};

export function residentLink(deepLink: string | null): string | null {
  if (!deepLink) return null;
  if (/^https?:\/\//i.test(deepLink)) return null;
  if (deepLink.startsWith('/resident/')) return deepLink;
  const m = /^\/(notices|surveys)\/(\d+)/.exec(deepLink);
  if (m) return `/resident/${m[1]}/${m[2]}`;
  const bk = BOOKING_LINK.exec(deepLink);
  if (bk) return `/resident/bookings?booking=${bk[1]}`;
  const mp = ME_PARKING_LINK.exec(deepLink);
  if (mp) return mp[1] ? `/resident/parking/draws/${mp[1]}` : '/resident/parking';
  const dh = ME_DAILY_HELP_LINK.exec(deepLink);
  if (dh) return dh[1] ? `/resident/daily-help/${dh[1]}` : '/resident/daily-help';
  if (ME_CONSUMPTION_LINK.test(deepLink)) return '/resident/consumption';
  const gv = governanceResidentLink(deepLink);
  if (gv) return gv;
  const dc = documentsResidentLink(deepLink);
  if (dc) return dc;
  if (deepLink.startsWith('/emergency')) return '/resident/emergency-alert';
  if (deepLink === '/settings/notifications') return '/resident/notification-settings';
  return deepLink;
}

/** Where a tap on an inbox row goes in `app`; the platform console uses its own paths as sent. Never an outside address. */
export const linkFor = (app: NotificationApp, deepLink: string | null): string | null =>
  app === 'ADMIN'
    ? adminLink(deepLink)
    : app === 'RESIDENT'
      ? residentLink(deepLink)
      : /^\/[^/]/.test(deepLink ?? '')
        ? deepLink
        : null;

/** Home of the notification screens in each app. */
export const INBOX_PATH: Record<NotificationApp, string> = {
  ADMIN: '/admin/notifications',
  RESIDENT: '/resident/inbox',
  PLATFORM: '/platform/notifications',
};
export const SETTINGS_PATH: Record<NotificationApp, string | null> = {
  ADMIN: '/admin/settings/notifications',
  RESIDENT: '/resident/notification-settings',
  PLATFORM: null,
};

export const LOCALES = [
  { value: '', label: 'Same as my profile' },
  { value: 'en-IN', label: 'English' },
  { value: 'hi-IN', label: 'Hindi' },
  { value: 'mr-IN', label: 'Marathi' },
];
