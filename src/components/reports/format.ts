/**
 * Module 24 display helpers: money from paise (BR-24-2), percent strings (BR-24-4), dates and timestamps in the
 * society time zone (BR-24-5, BR-24-9), freshness label, cell text by column type (spec 5.3), drill links, preset,
 * status and chip labels, Today layout order, schedule wording, and the section 12 error texts.
 */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import type {
  CheckStatus,
  ColumnType,
  DatePreset,
  Drill,
  ExportFormat,
  ExportStatus,
  Freshness,
  KpiUnit,
  PackSection,
  ReportGroup,
  RiskBand,
  Schedule,
  ScheduleStatus,
  TileKey,
  TodayLayout,
  TodayTile,
} from '@/types/reports';
import { REPORTS_ROUTES } from './keys';

export * from './keys';

export const DEFAULT_TZ = 'Asia/Kolkata';

// ---------------------------------------------------------------- money and numbers

/** `₹1,23,456.50`: rupees with two decimals and Indian grouping, from integer paise, no float maths (BR-24-2). */
export function money(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '-';
  const neg = paise < 0;
  const abs = Math.abs(Math.trunc(paise));
  const rupees = Math.floor(abs / 100);
  const p = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}₹${rupees.toLocaleString('en-IN')}.${p}`;
}

/** Tiles: `₹12.4 L`, `₹1.2 Cr`, `₹85.5 K`, below a thousand rupees in full (`₹950`). */
export function compactMoney(paise: number | null | undefined): string {
  if (paise === null || paise === undefined || !Number.isFinite(paise)) return '-';
  const neg = paise < 0;
  const r = Math.abs(paise) / 100;
  const one = (n: number) => (Math.round(n * 10) / 10).toLocaleString('en-IN', { maximumFractionDigits: 1 });
  const s =
    r >= 1e7
      ? `₹${one(r / 1e7)} Cr`
      : r >= 1e5
        ? `₹${one(r / 1e5)} L`
        : r >= 1e3
          ? `₹${one(r / 1e3)} K`
          : `₹${Math.round(r).toLocaleString('en-IN')}`;
  return neg ? `-${s}` : s;
}

/** `84.5%`; null (nothing to divide by) is a dash. */
export const percent = (v: string | number | null | undefined): string =>
  v === null || v === undefined || v === '' ? '-' : `${v}%`;

export const count = (v: number | null | undefined): string =>
  v === null || v === undefined ? '-' : v.toLocaleString('en-IN');

/** Minutes as `2 h 10 m`, `45 m`, `3 d 4 h` (DURATION columns). */
export function duration(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || !Number.isFinite(minutes)) return '-';
  const m = Math.max(0, Math.round(minutes));
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  if (d) return h ? `${d} d ${h} h` : `${d} d`;
  if (h) return mm ? `${h} h ${mm} m` : `${h} h`;
  return `${mm} m`;
}

/** A value of `unit` as text: paise in full or compact, counts grouped, percent strings with `%`, basis points as %. */
export function unitValue(v: number | string | null | undefined, unit: KpiUnit, compact = false): string {
  if (v === null || v === undefined || v === '') return '-';
  if (unit === 'PERCENT') return percent(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (unit === 'PAISE') return compact ? compactMoney(n) : money(n);
  if (unit === 'BASIS_POINTS') return percent((n / 100).toFixed(1));
  return count(n);
}

// ---------------------------------------------------------------- dates in the society time zone

/** `30 Oct 2026` from a business date `YYYY-MM-DD` (no zone shift) or an ISO timestamp (in `tz`). */
export function dateText(iso: string | null | undefined, tz = DEFAULT_TZ): string {
  if (!iso) return '-';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(dateOnly ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: dateOnly ? 'UTC' : tz,
  });
}

/** `10:05` in the society time zone. */
export function timeText(iso: string | null | undefined, tz = DEFAULT_TZ): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz });
}

/** `30 Oct 2026 10:05` in the society time zone. */
export const dateTimeText = (iso: string | null | undefined, tz = DEFAULT_TZ): string =>
  iso ? `${dateText(iso, tz)} ${timeText(iso, tz)}` : '-';

/** "Data as of 30 Oct 2026 10:05 (Asia/Kolkata)" (spec 11.3, BR-24-9). */
export const dataAsOf = (generatedAt: string | null | undefined, tz = DEFAULT_TZ): string =>
  generatedAt ? `Data as of ${dateTimeText(generatedAt, tz)} (${tz})` : '';

/** Freshness label: "Live", or "Cached 10:04" / "Updated 10:04" with the replica lag when there is one. */
export function freshnessLabel(f: Freshness | null | undefined, tz = DEFAULT_TZ): string {
  if (!f || f.mode === 'LIVE') return 'Live';
  const at = f.cachedAt ? ` ${timeText(f.cachedAt, tz)}` : '';
  const lag = f.lagSeconds ? ` (about ${Math.max(1, Math.round(f.lagSeconds / 60))} min behind)` : '';
  return `Cached${at}${lag}`;
}

/** Balance card pill: "Live" with a live feed, "Updated 10:04" while polling (spec 11.1). */
export const balancePill = (live: boolean, at: string | null | undefined, tz = DEFAULT_TZ): string =>
  live ? 'Live' : at ? `Updated ${timeText(at, tz)}` : 'Updated';

// ---------------------------------------------------------------- report cells

/** Cell text by column type (spec 5.3 column types). Masked phones and emails arrive masked from the API. */
export function cellText(value: unknown, type: ColumnType | string, tz = DEFAULT_TZ): string {
  if (value === null || value === undefined || value === '') return '-';
  switch (type) {
    case 'MONEY':
      return money(Number(value));
    case 'INT':
      return count(Number(value));
    case 'PCT':
      return percent(String(value));
    case 'DATE':
      return dateText(String(value).slice(0, 10), tz);
    case 'DATETIME':
      return dateTimeText(String(value), tz);
    case 'DURATION':
      return duration(Number(value));
    case 'ENUM':
      return enumLabel(String(value));
    case 'MONTH':
      return monthLabel(value);
    default:
      // Month keys in text columns (`2026-04`, money in vs out, collection by month) read as "Apr 2026".
      return monthLabel(value);
  }
}

/** Numbers line up on the right. */
export const isNumericColumn = (type: ColumnType | string) =>
  type === 'MONEY' || type === 'INT' || type === 'PCT' || type === 'DURATION';

/** Enum values whose words alone read badly. */
const ENUM_LABEL: Record<string, string> = {
  ALL: 'All',
  ENACH: 'eNACH',
  UPI_AUTOPAY: 'UPI autopay',
  UPI_TO_BANK: 'UPI to bank',
  OK: 'OK',
  // Group by / view values the API sends in camel or lower case.
  chargeHead: 'Charge head',
  ledgerAccount: 'Ledger account',
};
/** Words kept in capitals inside an enum value. */
const ACRONYMS = new Set([
  'UPI',
  'NEFT',
  'IMPS',
  'RTGS',
  'NACH',
  'GST',
  'TDS',
  'KYC',
  'SLA',
  'SOS',
  'QR',
  'OTP',
  'PDF',
  'CSV',
  'AMC',
  'EV',
  'ID',
  'FY',
  'CSAT',
]);

/**
 * `DUE_SOON` → "Due soon", `LOW` → "Low", `CAB` → "Cab", `ALL` → "All", `UPI` / `NEFT` stay, `UPI_AUTOPAY` →
 * "UPI autopay", `ENACH` → "eNACH", `chargeHead` → "Charge head", `month` → "Month". Anything else as sent.
 */
export function enumLabel(v: string): string {
  if (ENUM_LABEL[v]) return ENUM_LABEL[v];
  let words: string[];
  if (/^[A-Z][A-Z0-9_]*$/.test(v) && /[A-Z]{2}|_/.test(v))
    words = v
      .split('_')
      .filter(Boolean)
      .map(w => (ACRONYMS.has(w) ? w : w.toLowerCase()));
  else if (/^[a-z]+(?:[A-Z][a-z0-9]*)*$/.test(v))
    words = v
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .split(' ')
      .map(w => (ACRONYMS.has(w.toUpperCase()) ? w.toUpperCase() : w.toLowerCase()));
  else return v;
  const w = words.join(' ');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** `2026-04` → "Apr 2026"; anything else as sent (a dash for nothing). */
export const monthLabel = (v: unknown) => {
  const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(v ?? ''));
  return m
    ? `${MONTHS[Number(m[2]) - 1]} ${m[1]}`
    : v === null || v === undefined || v === ''
      ? '-'
      : String(v);
};

/** "1 row", "3 rows". */
export const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------- drill links (F08)

/** App-relative routes the API sends (spec 8.1) → admin app paths. */
const ROUTE_MAP: Record<string, string> = {
  '/money': '/admin/accounts',
  '/issues': '/admin/issues',
  '/approvals': '/admin/approvals',
  '/gate': '/admin/visitors',
  '/compliance': '/admin/compliance',
};

/** Report params as a query string (`preset=TODAY&unitId=101`); arrays as comma lists, empty values dropped. */
export function paramsQuery(params: Record<string, unknown>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '') continue;
    q.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return q.toString();
}

/** Where a drill opens: the report viewer with its params, or the admin route. Never an outside address. */
export function drillHref(drill: Drill | null | undefined): string | null {
  if (!drill) return null;
  if (drill.type === 'REPORT') {
    const q = paramsQuery(drill.params);
    return `${REPORTS_ROUTES.report(drill.reportKey)}${q ? `?${q}` : ''}`;
  }
  const route = drill.route;
  if (!route.startsWith('/') || route.startsWith('//')) return null;
  if (route === '/admin' || route.startsWith('/admin/')) return route;
  const [path, query] = route.split('?');
  const mapped = ROUTE_MAP[path] ?? `/admin${path}`;
  return query ? `${mapped}?${query}` : mapped;
}

// ---------------------------------------------------------------- Today layout (spec 8.1 rules, 11.1)

/** Tile order per layout; the tiles list itself is the same for every layout. */
export const TILE_ORDER: Record<TodayLayout, TileKey[]> = {
  TREASURER: [
    'collection.today',
    'collection.month',
    'dues.outstanding',
    'approvals.pending',
    'issues.open',
    'visitors.today',
    'staff.present',
    'compliance.expiring',
  ],
  CHAIRMAN: [
    'approvals.pending',
    'issues.open',
    'collection.month',
    'dues.outstanding',
    'collection.today',
    'compliance.expiring',
    'visitors.today',
    'staff.present',
  ],
  SECURITY: [
    'visitors.today',
    'staff.present',
    'issues.open',
    'approvals.pending',
    'compliance.expiring',
    'collection.today',
    'collection.month',
    'dues.outstanding',
  ],
  ADMIN: [
    'collection.today',
    'collection.month',
    'dues.outstanding',
    'issues.open',
    'approvals.pending',
    'visitors.today',
    'staff.present',
    'compliance.expiring',
  ],
};

/** Tiles in the layout's order; unknown keys keep their API order at the end. */
export function orderTiles(tiles: TodayTile[], layout: TodayLayout): TodayTile[] {
  const order = TILE_ORDER[layout] ?? TILE_ORDER.ADMIN;
  const rank = (k: string) => {
    const i = order.indexOf(k as TileKey);
    return i < 0 ? order.length : i;
  };
  return tiles
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t.key) - rank(b.t.key) || a.i - b.i)
    .map(x => x.t);
}

/** Today cards (owned by other modules) in the order of each layout (spec 11.1). */
export const TODAY_CARDS = [
  'decisions',
  'issues',
  'collections',
  'livePayments',
  'gate',
  'community',
] as const;
export type TodayCard = (typeof TODAY_CARDS)[number];
export const CARD_ORDER: Record<TodayLayout, TodayCard[]> = {
  TREASURER: ['livePayments', 'collections', 'decisions', 'issues', 'gate', 'community'],
  CHAIRMAN: ['decisions', 'issues', 'community', 'collections', 'livePayments', 'gate'],
  SECURITY: ['gate', 'issues', 'decisions', 'collections', 'livePayments', 'community'],
  ADMIN: ['decisions', 'issues', 'community', 'collections', 'livePayments', 'gate'],
};

/** Polling every 60 s while no realtime client exists (spec 6.4 F03, 11.1). */
export const TODAY_POLL_MS = 60_000;
export const EXPORT_POLL_MS = 1_500;
/** Filters rerun after 400 ms (spec 11.3). */
export const FILTER_DEBOUNCE_MS = 400;
export const PAGE_SIZE = 20;

// ---------------------------------------------------------------- labels

export const GROUP_LABEL: Record<ReportGroup | 'ops', string> = {
  finance: 'Finance',
  operations: 'Operations',
  ops: 'Operations',
  security: 'Security',
  advanced: 'Advanced',
};

export const PRESET_LABEL: Record<DatePreset, string> = {
  TODAY: 'Today',
  YESTERDAY: 'Yesterday',
  THIS_WEEK: 'This week',
  LAST_7_DAYS: 'Last 7 days',
  LAST_30_DAYS: 'Last 30 days',
  THIS_MONTH: 'This month',
  LAST_MONTH: 'Last month',
  THIS_QUARTER: 'This quarter',
  LAST_QUARTER: 'Last quarter',
  THIS_FY: 'This financial year',
  LAST_FY: 'Last financial year',
  CUSTOM: 'Custom',
  LAST_MONTH_END: 'End of last month',
  LAST_FY_END: 'End of last financial year',
};

export const FORMAT_LABEL: Record<ExportFormat, string> = { CSV: 'CSV', XLSX: 'Excel', PDF: 'PDF' };

export const PACK_SECTION_LABEL: Record<PackSection, string> = {
  balance: 'Society balance',
  collection: 'Collection',
  ageing: 'Ageing',
  defaulters_top10: 'Top 10 defaulters',
  expense_by_head: 'Expense by head',
  helpdesk: 'Helpdesk',
  visitors: 'Visitors',
  compliance: 'Compliance',
};

export const EXPORT_STATUS_CHIP: Record<ExportStatus, [string, Tone]> = {
  QUEUED: ['Queued', 'neutral'],
  RUNNING: ['Preparing', 'info'],
  DONE: ['Ready', 'ok'],
  FAILED: ['Failed', 'bad'],
  CANCELLED: ['Cancelled', 'neutral'],
  EXPIRED: ['Expired', 'neutral'],
};
export const isExportRunning = (s: ExportStatus | null | undefined) => s === 'QUEUED' || s === 'RUNNING';

export const SCHEDULE_STATUS_CHIP: Record<ScheduleStatus, [string, Tone]> = {
  ACTIVE: ['Active', 'ok'],
  PAUSED: ['Paused', 'neutral'],
  AUTO_PAUSED: ['Auto-paused', 'warn'],
};

export const RUN_STATUS_CHIP: Record<string, [string, Tone]> = {
  SUCCESS: ['Success', 'ok'],
  PARTIAL: ['Partial', 'warn'],
  FAILED: ['Failed', 'bad'],
  SKIPPED: ['Skipped', 'neutral'],
};

export const CHECK_STATUS_CHIP: Record<CheckStatus, [string, Tone]> = {
  PASS: ['Pass', 'ok'],
  FAIL: ['Fail', 'bad'],
  SKIPPED: ['Skipped', 'neutral'],
  ERROR: ['Error', 'warn'],
};

export const RISK_BAND_CHIP: Record<RiskBand, [string, Tone]> = {
  HIGH: ['High', 'bad'],
  MEDIUM: ['Medium', 'warn'],
  LOW: ['Low', 'ok'],
};
/** BR-24-45 bands: HIGH 70-100, MEDIUM 40-69, LOW 0-39. */
export const riskBandOf = (score: number): RiskBand =>
  score >= 70 ? 'HIGH' : score >= 40 ? 'MEDIUM' : 'LOW';

/** Why a schedule paused itself (job-only codes of spec 12). */
export const PAUSE_REASON_TEXT: Record<string, string> = {
  NO_RECIPIENTS: 'No recipient can receive this report any more.',
  OWNER_LOST: 'The person who made this schedule lost access.',
  PLAN_LOST: 'The plan no longer includes this report.',
  SOCIETY_SUSPENDED: 'The society is suspended.',
};
export const pauseReasonText = (r: string | null | undefined) =>
  r ? (PAUSE_REASON_TEXT[r] ?? enumLabel(r)) : '';

/**
 * Which module owns each side of a reconciliation check, and the report to open on a FAIL (spec 5.9 table, 11.5).
 * `[left, right, reportKey | null]`.
 */
export const CHECK_SIDES: Record<string, [string, string, string | null]> = {
  R1: ['Module 13 balance', 'Module 13 money ledgers', 'finance.trial_balance'],
  R2: ['Module 11 unit ledgers', 'Module 13 receivable', 'finance.ageing_by_unit'],
  R3: ['Module 11 open invoices', 'Module 13 receivable', 'finance.ageing_by_unit'],
  R4: ['Module 12 payments', 'Module 13 receipt ledgers', 'finance.payments_register'],
  R5: ['Module 13 cash book', 'Module 13 balance', 'finance.income_vs_expense'],
  R6: ['Ageing report', 'Module 11 billing summary', 'finance.ageing_by_unit'],
  R7: ['Expense by head', 'Module 13 cash book', 'finance.expense_by_head'],
  R8: ['Fund statements', 'Module 13 fund balances', 'finance.fund_statement'],
  R9: ['Today tiles', 'Reports', 'finance.collection_summary'],
};

const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const ordinal = (n: number) => {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${s}`;
};
/** "Every Monday 09:00", "Every day 07:30", "Every month on the 1st 09:00" (spec 11.4). */
export function scheduleWhen(
  s: Pick<Schedule, 'frequency' | 'dayOfWeek' | 'dayOfMonth' | 'timeOfDay'>,
): string {
  if (s.frequency === 'DAILY') return `Every day ${s.timeOfDay}`;
  if (s.frequency === 'WEEKLY') return `Every ${WEEKDAY[(s.dayOfWeek ?? 1) - 1] ?? 'week'} ${s.timeOfDay}`;
  return `Every month on the ${ordinal(s.dayOfMonth ?? 1)} ${s.timeOfDay}`;
}

/** Tile drill-down: a link for OK tiles with a target; error tiles are not links. */
export const tileHref = (t: TodayTile) => (t.state === 'OK' ? drillHref(t.drill) : null);

// ---------------------------------------------------------------- errors (spec 12 + standard codes)

export const REPORTS_ERROR_TEXT: Record<string, string> = {
  REPORT_NOT_FOUND: 'This report does not exist.',
  KPI_NOT_FOUND: 'This figure is not available to you.',
  EXPORT_EXPIRED: 'This file has expired. Export the report again.',
  EXPORT_NOT_READY: 'The file is still being prepared.',
  SAVED_REPORT_NAME_TAKEN: 'You already have a saved report with this name.',
  REPORT_NOT_RUNNABLE: 'This report is a PDF only. Use Generate PDF.',
  REPORT_RANGE_TOO_LARGE: 'The date range is too long for this report. Pick a shorter range.',
  REPORT_FORMAT_NOT_SUPPORTED: 'This report cannot be exported in that format.',
  EXPORT_TOO_LARGE: 'Too many rows for this format. Narrow the filters or pick another format.',
  SAVED_REPORT_LIMIT_REACHED:
    'You have reached the limit of saved reports (25 private per person, 100 per society). Delete one first.',
  SHARE_ROLE_INVALID: 'One of the roles does not exist in this society.',
  SCHEDULE_INVALID: 'This combination of date range, day, time and format is not allowed for a schedule.',
  SCHEDULE_RECIPIENTS_INVALID:
    'Check the recipients: each role must exist and each person must be an active member (at most 20, no repeats).',
  REPORT_TIMEOUT: 'This is taking too long. Narrow the date range.',
  VALIDATION_FAILED: 'Check the highlighted fields.',
  REAUTH_REQUIRED: 'Sign in again to export phone numbers.',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  USAGE_LIMIT_EXCEEDED: 'You have used all the schedules in your plan.',
  PERMISSION_DENIED: 'You do not have access to this.',
  NOT_FOUND: 'This could not be found. It may have been removed.',
  STALE_VERSION: 'Someone else changed this. Reload and try again.',
  INVALID_STATE: 'This cannot be done in the current state.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent with different details. Try again.',
  DUPLICATE: 'A schedule with this name already exists.',
  RATE_LIMITED: 'Too many requests. Wait a little and try again.',
  SOCIETY_SUSPENDED:
    'The society is suspended. Changes are paused, but you can still run and export reports.',
  SOCIETY_CLOSED: 'The society is closed.',
  INTERNAL_ERROR: 'Something went wrong. Try again.',
  // Job-only codes (export and schedule results).
  NO_RECIPIENTS: PAUSE_REASON_TEXT.NO_RECIPIENTS,
  OWNER_LOST: PAUSE_REASON_TEXT.OWNER_LOST,
  PLAN_LOST: PAUSE_REASON_TEXT.PLAN_LOST,
};

/** "Could not load" text of a tile in `state: ERROR` (spec 11.1). */
export const tileErrorText = (code: string | null) =>
  code === 'REPORT_TIMEOUT' ? 'Could not load in time' : 'Could not load';

/** `minAmountPaise` → "Min amount". */
export function fieldLabel(field: string): string {
  const last =
    field
      .split(/[.[\]]+/)
      .filter(Boolean)
      .at(-1) ?? field;
  const w = last
    .replace(/(Paise|Ids?)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}
const sentence = (m: string) => (/[.!?]$/.test(m) ? m : `${m}.`);

/** The text to show for an error: field messages for 400, the section 12 text for known codes, else the server's. */
export function reportsError(e: unknown): string {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : REPORTS_ERROR_TEXT.INTERNAL_ERROR;
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors
      .map(x => sentence(x.field ? `${fieldLabel(x.field)}: ${x.message}` : x.message))
      .join(' ');
  if (e.code === 'EXPORT_TOO_LARGE') {
    // 8.5: errors[] lists the formats that would fit.
    const fits = (e.errors ?? [])
      .map(x => String(x.format ?? x.field ?? '').toUpperCase())
      .filter((f): f is ExportFormat => f === 'CSV' || f === 'XLSX' || f === 'PDF');
    if (fits.length)
      return `${REPORTS_ERROR_TEXT.EXPORT_TOO_LARGE} ${fits.map(f => FORMAT_LABEL[f]).join(' or ')} would fit.`;
  }
  return REPORTS_ERROR_TEXT[e.code] ?? e.message ?? REPORTS_ERROR_TEXT.INTERNAL_ERROR;
}

/** Same error with the friendly text, keeping `requestId` for `ErrorState`. */
export const plainReportsError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, reportsError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isPermissionError = (e: unknown) => e instanceof ApiError && e.status === 403;
export const isTimeout = (e: unknown) => e instanceof ApiError && e.code === 'REPORT_TIMEOUT';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
export const isReauth = (e: unknown) => e instanceof ApiError && e.code === 'REAUTH_REQUIRED';
export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;
/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}
