/**
 * Module 26 display helpers: relative time ("5 min ago"), date and time in society time (IST, BR-26 dates are in
 * society time), money (paise → "₹250"), status and category chip tones. Text comes from `community.*` keys.
 */
import type { Tone } from '@/components/ui/Chip';
import { t, getLocale } from '@/lib/i18n';
import { timeFormat } from '@/lib/i18n/time';
import { inr } from '@/lib/money';
import type { PostCategory } from '@/types/community';

export const SOCIETY_TZ = 'Asia/Kolkata';
export const rupees = (paise: number | null | undefined): string => inr(paise);

/** Society time is IST (UTC+05:30, no daylight saving). */
const IST_MS = 330 * 60_000;

/** Today in society time as `YYYY-MM-DD`. */
export const societyToday = (now = Date.now()): string => new Date(now + IST_MS).toISOString().slice(0, 10);

/** ISO → "2026-12-20T19:00" in society time (the `datetime-local` input value). */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? '' : new Date(ms + IST_MS).toISOString().slice(0, 16);
}

/** "2026-12-20T19:00" in society time → ISO UTC; '' when empty or invalid. */
export function fromLocalInput(v: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return '';
  const ms = Date.parse(`${v}:00+05:30`);
  return Number.isNaN(ms) ? '' : new Date(ms).toISOString();
}

/** "8 Nov, 7:00 pm" (same year) or "8 Nov 2027, 7:00 pm", in society time. */
export function formatDateTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const sameYear = d.getUTCFullYear() === new Date(now).getUTCFullYear();
  return timeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    timeZone: SOCIETY_TZ,
  }).format(d);
}

/** "8 Nov 2026" for a `YYYY-MM-DD` date or a timestamp, in society time. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return timeFormat(getLocale(), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: SOCIETY_TZ,
  }).format(d);
}

/** "just now", "5 min ago", "3 h ago", "2 days ago", then the date (after 7 days). Future times: the date. */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return '';
  const s = Math.floor((now - at) / 1000);
  if (s < 0) return formatDateTime(iso, now);
  if (s < 60) return t('community.time.now');
  const m = Math.floor(s / 60);
  if (m < 60) return t('community.time.minutes', { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t('community.time.hours', { count: h });
  const d = Math.floor(h / 24);
  if (d <= 7) return t('community.time.days', { count: d });
  return formatDate(iso);
}

/** Whole days from now until `iso` (0 when past); null without a date. */
export function daysLeft(iso: string | null | undefined, now = Date.now()): number | null {
  if (!iso) return null;
  const at = new Date(iso).getTime();
  return Number.isNaN(at) ? null : Math.max(0, Math.ceil((at - now) / 86_400_000));
}

/** Safety alert red, celebration gold, recommendation blue, general neutral (spec 11.1). */
export const CATEGORY_TONE: Record<PostCategory, Tone> = {
  GENERAL: 'neutral',
  RECOMMENDATION: 'info',
  SAFETY_ALERT: 'bad',
  CELEBRATION: 'gold',
};

/** Tone of any module 26 status (posts, listings, events, RSVPs, groups, items, sanctions). */
export function statusTone(status: string): Tone {
  switch (status) {
    case 'PUBLISHED':
    case 'ACTIVE':
    case 'GOING':
    case 'RETURNED':
    case 'OPEN':
      return 'ok';
    case 'PENDING_REVIEW':
    case 'PENDING':
    case 'WAITLISTED':
    case 'MAYBE':
    case 'CLAIM_PENDING':
    case 'CLAIM_ACCEPTED':
    case 'DRAFT':
      return 'warn';
    case 'HIDDEN':
    case 'REMOVED':
    case 'REJECTED':
    case 'CANCELLED':
    case 'POSTING_BAN':
      return 'bad';
    case 'SOLD':
    case 'COMPLETED':
      return 'info';
    default:
      return 'neutral';
  }
}
