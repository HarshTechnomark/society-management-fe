'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useUnreadCount } from '@/components/notifications/useUnreadCount';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { useMe } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { setBadge } from '@/lib/resident/pwa/swClient';
import { useActiveUnit } from '@/lib/resident/units';
import type { AppConfig } from '@/types/resident';
import { Icon } from './icons';
import { SosHoldButton } from './SosHoldButton';
import { SwitcherSheet } from './SwitcherSheet';

/** True once the page has scrolled past `y` (the header collapses to a compact bar, spec 11.1). */
function useScrolled(y = 24): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(window.scrollY > y);
    read();
    window.addEventListener('scroll', read, { passive: true });
    return () => window.removeEventListener('scroll', read);
  }, [y]);
  return on;
}

/** The SOS screen of the Help tab (part c); `?hold=1` means the 2-second hold already happened in the header. */
export const SOS_PATH = residentHref('/help/sos');

/**
 * The persistent header (spec 25 sections 11.1 and 11.3): society logo and name with the flat chip (a switcher when there
 * is more than one flat or society), role chip, search, bell with unread count, red SOS (hold 2 seconds).
 */
export function ResidentHeader({ config, sos }: { config: AppConfig | null; sos: boolean }) {
  const { t } = useT();
  const { me } = useMe(false);
  const router = useRouter();
  const compact = useScrolled();
  const [open, setOpen] = useState(false);
  const { units, activeUnit } = useActiveUnit();
  const society = config?.society ?? null;
  const { count } = useUnreadCount(!!me?.activeSocietyId && !!society);
  // app badge (spec 11.2): unread notifications plus visitors waiting at the gate for any of my flats
  const pendingVisitors = (units ?? []).reduce((n, u) => n + (u.pendingVisitors || 0), 0);
  useEffect(() => setBadge(count + pendingVisitors), [count, pendingVisitors]);

  const flats = units ?? [];
  const otherSocieties = (me?.memberships ?? []).filter(
    m => m.societyId !== me?.activeSocietyId && m.status.toUpperCase() === 'ACTIVE',
  ).length;
  const attention = (config?.attention ?? []).some(a => a.unread > 0 || a.pendingVisitors > 0);
  const switchable = flats.length > 1 || otherSocieties > 0;
  const unitLabel = activeUnit?.label ?? (config?.units.length === 1 ? config.units[0].label : null);
  const relation = activeUnit?.relation ?? null;

  const chip = (
    <>
      <span className="truncate">{society?.name ?? t('shell.appName')}</span>
      {society && (
        <>
          {/* margins, not spaces: a flex item drops its leading and trailing spaces ("CHS·A-101") */}
          <span aria-hidden="true" className="mx-1" data-testid="header-dot">
            ·
          </span>
          <span className="shrink-0">{unitLabel ?? t('shell.flat.none')}</span>
        </>
      )}
    </>
  );

  return (
    <header
      data-compact={compact ? 'true' : undefined}
      className={cx(
        'sticky top-0 z-30 border-b border-[var(--line)] bg-[rgba(251,247,240,0.92)] backdrop-blur-md transition-[padding] motion-reduce:transition-none',
        compact ? 'py-1.5' : 'py-2.5',
      )}
    >
      <div data-header-row="" className="mx-auto flex max-w-[960px] items-center gap-2 px-3">
        {society?.logoUrl && !compact && (
          // the society's own PUBLIC logo (BR-25-34); a plain img keeps the CDN URL out of the image optimiser
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={society.logoUrl}
            alt=""
            data-header-logo=""
            className="h-9 w-9 shrink-0 rounded-full object-cover"
          />
        )}
        <div data-header-title="" className="flex min-w-0 flex-1 items-center gap-2">
          {switchable ? (
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`${t('shell.flat.choose')}: ${society?.name ?? ''} ${unitLabel ?? ''}`.trim()}
              onClick={() => setOpen(true)}
              className={cx(
                'relative flex min-h-[44px] min-w-0 items-center gap-1 rounded-full bg-white/60 px-3 font-bold hover:bg-white/90',
                compact ? 'text-[0.875rem]' : 'text-[0.97rem]',
              )}
            >
              {chip}
              <Icon name="chevron" size={16} />
              {attention && (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-bad"
                />
              )}
            </button>
          ) : (
            <p
              className={cx(
                'flex min-w-0 items-center font-bold',
                compact ? 'text-[0.875rem]' : 'text-[0.97rem]',
              )}
            >
              {chip}
            </p>
          )}
          {relation === 'FAMILY' && <Chip tone="warn">{t('shell.role.limited')}</Chip>}
          {relation === 'TENANT' && <Chip>{t('shell.role.tenant')}</Chip>}
        </div>
        {society && (
          <Link
            href={residentHref('/search')}
            aria-label={t('shell.search')}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/60 hover:bg-white/90"
          >
            <Icon name="search" size={19} />
          </Link>
        )}
        {society && (
          <Link
            href={residentHref('/inbox')}
            aria-label={count > 0 ? t('shell.bell.unread', { count }) : t('shell.bell')}
            className="relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/60 hover:bg-white/90"
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z" />
              <path d="M10 20a2 2 0 0 0 4 0" />
            </svg>
            {count > 0 && (
              <span
                aria-hidden="true"
                data-testid="bell-badge"
                className="absolute -right-1 -top-1 min-w-[18px] rounded-full bg-bad px-1 text-center text-[0.6875rem] font-bold text-white"
              >
                {count > 99 ? '99+' : count}
              </span>
            )}
          </Link>
        )}
        {sos && (
          <SosHoldButton
            size={compact ? 40 : 44}
            label={t('shell.sos.label')}
            holdingLabel={t('shell.sos.holding')}
            onHeld={() => router.push(`${SOS_PATH}?hold=1`)}
            onActivate={() => router.push(SOS_PATH)}
          />
        )}
      </div>
      {switchable && <SwitcherSheet open={open} onClose={() => setOpen(false)} />}
    </header>
  );
}
