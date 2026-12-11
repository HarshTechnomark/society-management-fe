/**
 * Home tab helpers (spec 25 section 11.5): greeting by time of day, quick action targets, the desktop column of each
 * card and date formatting in the society time zone (BR-25-14). Pure functions, unit tested in `model.test.ts`.
 */
import type { MessageKey } from '@/lib/i18n';
import type { AppFeature, AppFeatures, HomeCardKey, QuickActionKey } from '@/types/resident';
import { formatWithDayPeriod } from '@/lib/i18n/time';

export type GreetingPart = 'morning' | 'afternoon' | 'evening';

/** 05:00-11:59 morning, 12:00-16:59 afternoon, otherwise evening (the device's local time). */
export function greetingPart(hour: number): GreetingPart {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

export const greetingKey = (part: GreetingPart, named: boolean): MessageKey =>
  named ? (`home.greeting.${part}` as MessageKey) : (`home.greeting.${part}Plain` as MessageKey);

/** Default `cardOrder` of 8.1 (used when the layout card is missing). */
export const DEFAULT_CARD_ORDER: HomeCardKey[] = [
  'header',
  'dues',
  'visitors',
  'snapshot',
  'issues',
  'notices',
  'actions',
  'upcoming',
  'dailyHelp',
  'tips',
  'committee',
];

/** Default quick actions of 8.1 (402 fallback only; the server resolves them otherwise). */
export const DEFAULT_QUICK_ACTIONS: QuickActionKey[] = [
  'PAY',
  'INVITE_GUEST',
  'RAISE_COMPLAINT',
  'REPORT_BUILDING_ISSUE',
  'BOOK_AMENITY',
  'NOTICES',
  'DAILY_HELP',
  'GATE_PASS',
];

/** 11.5 desktop: the right column; every other card stays in the left one. */
const RIGHT: HomeCardKey[] = ['notices', 'issues', 'upcoming', 'actions', 'tips', 'committee'];
export const desktopColumn = (k: HomeCardKey): 'left' | 'right' => (RIGHT.includes(k) ? 'right' : 'left');

interface QuickAction {
  /** Spec route map path (11.1). */
  path: string;
  /** Any one of these app-config features (BE README 2.1). */
  features: AppFeature[];
  icon: string;
}

export const QUICK_ACTIONS: Record<QuickActionKey, QuickAction> = {
  PAY: { path: '/pay', features: ['payments', 'dues'], icon: '₹' },
  INVITE_GUEST: { path: '/visitors/passes/new', features: ['passes'], icon: '+' },
  RAISE_COMPLAINT: { path: '/help/new', features: ['helpdesk'], icon: '!' },
  REPORT_BUILDING_ISSUE: { path: '/help/issues/new', features: ['buildingIssues'], icon: '⚑' },
  BOOK_AMENITY: { path: '/community/amenities', features: ['amenities'], icon: '◷' },
  NOTICES: { path: '/community/notices', features: ['notices'], icon: '✉' },
  DAILY_HELP: { path: '/visitors/help', features: ['domesticHelp'], icon: '☺' },
  GATE_PASS: { path: '/visitors/passes', features: ['passes'], icon: '▣' },
  RECEIPTS: { path: '/pay/receipts', features: ['receipts'], icon: '✓' },
  STATEMENT: { path: '/pay/statement', features: ['statement'], icon: '≡' },
  POLLS: { path: '/community/polls', features: ['polls'], icon: '☑' },
  DOCUMENTS: { path: '/community/documents', features: ['documents'], icon: '❏' },
  PARKING: { path: '/profile/parking', features: ['vehicles'], icon: 'P' },
  HOUSEHOLD: { path: '/profile/home', features: ['household'], icon: '⌂' },
  COMMITTEE: { path: '/community/committee', features: ['committee'], icon: '★' },
  SOCIETY_FINANCES: { path: '/community/finances', features: ['finances'], icon: '◔' },
};

/** Quick actions the caller may use by app-config features (402 fallback; BE filters the layout card itself). */
export const allowedQuickActions = (keys: QuickActionKey[], features: AppFeatures): QuickActionKey[] =>
  keys.filter(k => QUICK_ACTIONS[k]?.features.some(f => features[f]));

/** Card keys in display order: layout order, minus hidden cards, header and layout (drawn apart). */
export function orderedCards(order: HomeCardKey[] | undefined, hidden: HomeCardKey[] = []): HomeCardKey[] {
  const base = order?.length ? order : DEFAULT_CARD_ORDER;
  return base.filter(k => k !== 'header' && k !== 'layout' && !hidden.includes(k));
}

const dateFmt = new Map<string, Intl.DateTimeFormat>();
function fmt(locale: string, tz: string | undefined, o: Intl.DateTimeFormatOptions) {
  const key = `${locale}|${tz}|${JSON.stringify(o)}`;
  let f = dateFmt.get(key);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, { ...o, timeZone: tz, numberingSystem: 'latn' });
    } catch {
      f = new Intl.DateTimeFormat(locale, { ...o, numberingSystem: 'latn' });
    }
    dateFmt.set(key, f);
  }
  return f;
}
const parse = (iso: string) => new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);

/** "10 Nov" for a `YYYY-MM-DD` date (no shift: plain dates are calendar dates) or an ISO time in `tz`. */
export function dayMonth(iso: string | null, locale: string, tz?: string): string {
  if (!iso) return '';
  const d = parse(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return fmt(locale, iso.length === 10 ? 'UTC' : tz, { day: 'numeric', month: 'short' }).format(d);
}

/** "9:14 am" in `tz` (12-hour, BR-25-14). */
export function timeOf(iso: string | null, locale: string, tz?: string): string {
  if (!iso) return '';
  const d = parse(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return formatWithDayPeriod(fmt(locale, tz, { hour: 'numeric', minute: '2-digit', hour12: true }), d);
}

/** "Sat 1 Nov, 6:00 pm" in `tz`. */
export function dayTime(iso: string | null, locale: string, tz?: string): string {
  if (!iso) return '';
  const d = parse(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return formatWithDayPeriod(
    fmt(locale, tz, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }),
    d,
  );
}

/** "m:ss" until `iso`, or null once past. */
export function countdown(iso: string | null, now: number): string | null {
  if (!iso) return null;
  const left = Math.floor((new Date(iso).getTime() - now) / 1000);
  if (!Number.isFinite(left) || left <= 0) return null;
  return `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
}
