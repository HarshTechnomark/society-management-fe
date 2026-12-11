'use client';
/** Shared pieces of the Visitors tab (spec 25 section 11.7): section links, time text, photos, passes and sharing. */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey } from '@/lib/i18n';
import { timeFormat } from '@/lib/i18n/time';
import { useAppConfig } from '@/lib/resident/appConfig';
import { residentHref } from '@/lib/resident/routes';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { AppFeature, AppFeatures } from '@/types/resident';
import type { MyPass, PassSecrets } from '@/types/residentVisitors';

type T = ReturnType<typeof useT>['t'];

interface Section {
  key: string;
  path: string;
  label: MessageKey;
  /** Shown when any of these features is on; empty = always. */
  features: AppFeature[];
}

/** The segmented control of the Visitors tab: Now, Passes, Deliveries, Daily help, History (11.7). */
export const VISITOR_SECTIONS: Section[] = [
  { key: 'now', path: '/visitors', label: 'visitors.nav.now', features: [] },
  { key: 'passes', path: '/visitors/passes', label: 'visitors.nav.passes', features: ['passes'] },
  {
    key: 'deliveries',
    path: '/visitors/deliveries',
    label: 'visitors.nav.deliveries',
    features: ['deliveries'],
  },
  { key: 'help', path: '/visitors/help', label: 'visitors.nav.help', features: ['domesticHelp'] },
  {
    key: 'history',
    path: '/visitors/history',
    label: 'visitors.nav.history',
    features: ['walkInApproval', 'passes'],
  },
];

export const visibleSections = (features: AppFeatures | null | undefined): Section[] =>
  VISITOR_SECTIONS.filter(s => s.features.length === 0 || s.features.some(f => features?.[f]));

/** The segmented control; the current section is marked with `aria-current`. */
export function VisitorsNav() {
  const { t } = useT();
  const { config } = useAppConfig();
  const path = usePathname() ?? '';
  const sections = visibleSections(config?.features);
  const current = (s: Section) => {
    const href = residentHref(s.path);
    return s.key === 'now'
      ? path === href || path.startsWith(residentHref('/visitors/approval'))
      : path === href || path.startsWith(`${href}/`);
  };
  return (
    <nav aria-label={t('visitors.nav.label')} className="mb-4 overflow-x-auto">
      <ul className="glass inline-flex gap-1 rounded-full p-1">
        {sections.map(s => (
          <li key={s.key}>
            <Link
              href={residentHref(s.path)}
              aria-current={current(s) ? 'page' : undefined}
              className={cx(
                'block whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold',
                current(s) ? 'bg-navy text-[#FDF8EE]' : 'text-ink-2 hover:bg-white/80',
              )}
            >
              {t(s.label)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** The society time zone of app-config (BR-25-14), else India. */
export function useSocietyZone(): string {
  const { config } = useAppConfig();
  return config?.society?.timezone || 'Asia/Kolkata';
}

/** "10:42 am" in the society time zone. */
export const timeText = (iso: string | null, locale: string, timeZone: string) =>
  iso
    ? timeFormat(locale, { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(new Date(iso))
    : '';

/** "30 Oct, 10:42 am" in the society time zone. */
export const dateTimeText = (iso: string | null, locale: string, timeZone: string) =>
  iso
    ? timeFormat(locale, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone,
      }).format(new Date(iso))
    : '';

/** "30 Oct 2026" from a `YYYY-MM-DD` date or an instant. */
export const dateText = (iso: string | null, locale: string, timeZone = 'Asia/Kolkata') =>
  iso
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: iso.length === 10 ? 'UTC' : timeZone,
      }).format(new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso))
    : '';

/** When a pass works: one-time window or recurring days and hours. */
export function validityText(
  p: Pick<
    MyPass,
    | 'passType'
    | 'validFrom'
    | 'validUntil'
    | 'startDate'
    | 'endDate'
    | 'daysOfWeek'
    | 'windowStart'
    | 'windowEnd'
  >,
  t: T,
  locale: string,
  zone: string,
): string {
  if (p.passType === 'RECURRING') {
    const days =
      p.daysOfWeek.length === 7
        ? t('visitors.days.every')
        : p.daysOfWeek.map(d => t(`visitors.day.${d}` as MessageKey)).join(', ');
    return t('visitors.pass.recurringText', {
      days,
      from: p.windowStart ?? '',
      to: p.windowEnd ?? '',
      until: dateText(p.endDate, locale),
    });
  }
  return t('visitors.pass.oneTimeText', {
    from: dateTimeText(p.validFrom, locale, zone),
    to: timeText(p.validUntil, locale, zone),
  });
}

/** Seconds left until `iso` (0 when passed), ticking every second. */
export function useSecondsLeft(iso: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  const until = iso ? Date.parse(iso) : NaN;
  const running = Number.isFinite(until) && until > now;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);
  return Number.isFinite(until) ? Math.max(0, Math.ceil((until - now) / 1000)) : null;
}

/** "m:ss" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** The visitor photo, fetched on demand (30 days, module 17) and never cached. */
export function VisitorPhoto({
  entryId,
  hasPhoto,
  name,
  size = 56,
}: {
  entryId: number;
  hasPhoto: boolean;
  name: string;
  size?: number;
}) {
  const { t } = useT();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!hasPhoto) return;
    let live = true;
    svc.photoUrl(entryId).then(
      u => live && setUrl(u),
      () => live && setUrl(null),
    );
    return () => {
      live = false;
    };
  }, [entryId, hasPhoto]);
  const initials = name
    .split(/\s+/)
    .map(w => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={t('visitors.photoOf', { name })}
      width={size}
      height={size}
      className="shrink-0 rounded-2xl object-cover"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-2xl bg-[#e8e1d3] text-[16px] font-bold text-ink-2"
      style={{ width: size, height: size }}
    >
      {initials || '?'}
    </span>
  );
}

/** Share a pass: Web Share API (link and code), else copy to the clipboard. Returns 'copied' when it copied. */
export async function sharePass(
  p: Pick<PassSecrets, 'visitorName' | 'code' | 'shareUrl'>,
  t: T,
  society: string,
): Promise<'shared' | 'copied' | 'none'> {
  const text = t('visitors.pass.shareText', { name: p.visitorName, code: p.code, society });
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share({ title: t('visitors.pass.shareTitle'), text, url: p.shareUrl || undefined });
      return 'shared';
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(p.shareUrl ? `${text}\n${p.shareUrl}` : text);
      return 'copied';
    }
  } catch {
    /* the person closed the share sheet */
  }
  return 'none';
}

/** The code and QR of a pass for the guest to show at the gate. */
export function PassCode({ code, qrToken, name }: { code: string; qrToken: string; name: string }) {
  const { t } = useT();
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      {qrToken && <QrCode value={qrToken} label={t('visitors.pass.qrFor', { name })} />}
      <p className="text-[12.5px] text-muted">{t('visitors.pass.code')}</p>
      <p className="font-mono text-[30px] font-bold tracking-[0.3em]" data-testid="pass-code">
        {code}
      </p>
    </div>
  );
}

/** Status chip tone of a pass. */
export const passTone = (s: string) =>
  s === 'ACTIVE' ? 'ok' : s === 'CANCELLED' ? 'bad' : ('neutral' as 'ok' | 'bad' | 'neutral');

/** Status chip tone of a visit. */
export const visitTone = (s: string): 'ok' | 'warn' | 'bad' | 'info' | 'neutral' =>
  s === 'WAITING'
    ? 'warn'
    : s === 'INSIDE' || s === 'APPROVED'
      ? 'ok'
      : s === 'DENIED'
        ? 'bad'
        : s === 'TIMED_OUT'
          ? 'neutral'
          : 'info';

/** The device time as `HH:MM`, rounded up to the next quarter hour. */
export function nextQuarter(now = new Date()): { date: string; time: string } {
  const d = new Date(now.getTime());
  d.setSeconds(0, 0);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

/** Feature flag helper: undefined while app-config loads. */
export function useFeatures(): AppFeatures | null {
  return useAppConfig().config?.features ?? null;
}
