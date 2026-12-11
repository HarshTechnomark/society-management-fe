'use client';
/**
 * Top-of-Home blocks (spec 25 section 11.5): visitor approval banner with Allow / Deny in place (BR-25-20 optimistic,
 * 11.16 targets and spacing), emergency and active SOS bars, inbox link, quick actions row and the simple mode buttons
 * (BR-25-23).
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button, buttonClasses } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { ApiError } from '@/lib/apiClient';
import { useT, type MessageKey } from '@/lib/i18n';
import { requestPushPrompt } from '@/lib/resident/pwa/push';
import { residentHref } from '@/lib/resident/routes';
import { residentVisitorsService } from '@/services/residentVisitors.service';
import type { HeaderCard, QuickActionKey, VisitorsCard } from '@/types/resident';
import { NeedsInternet } from '../states/States';
import { errorText } from '../states/errorKey';
import { countdown, QUICK_ACTIONS } from './model';

// ---------------------------------------------------------------- visitor approval

type Pending = VisitorsCard['pending'][number];

function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

/**
 * One full-width card per visitor waiting at the gate. The decision is optimistic: the card leaves at once and comes
 * back with the error when the server refuses (except "already decided" / "expired", which refresh the card).
 */
export function ApprovalBanner({
  pending,
  canDecide,
  online,
  drop,
  refresh,
}: {
  pending: Pending[];
  canDecide: boolean;
  online: boolean;
  drop: (entryId: number) => () => void;
  refresh: () => void;
}) {
  const { t } = useT();
  const { show } = useToast();
  const now = useNow();
  const [busy, setBusy] = useState<number | null>(null);
  if (!pending.length) return null;

  const decide = async (p: Pending, d: 'approve' | 'deny') => {
    if (busy) return;
    setBusy(p.entryId);
    const restore = drop(p.entryId);
    try {
      await (d === 'approve'
        ? residentVisitorsService.approve(p.entryId)
        : residentVisitorsService.deny(p.entryId));
      if (d === 'approve') void requestPushPrompt('VISITOR_APPROVAL');
      show(
        t(d === 'approve' ? 'home.visitors.allowed' : 'home.visitors.denied', { name: p.name }),
        'success',
      );
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VISITOR_ALREADY_DECIDED') {
        show(t('home.visitors.alreadyDecided'), 'warning');
        refresh();
      } else if (e instanceof ApiError && e.code === 'APPROVAL_TIMED_OUT') {
        show(t('home.visitors.expired'), 'warning');
        refresh();
      } else {
        restore();
        show(errorText(e), 'error');
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* 11.16: approval requests are announced assertively */}
      <p className="sr-only" aria-live="assertive">
        {t('home.visitors.atGate', { name: pending[0].name })}
      </p>
      {pending.map(p => {
        const left = countdown(p.expiresAt, now);
        return (
          <section
            key={p.entryId}
            data-testid="approval-banner"
            aria-label={t('home.visitors.atGate', { name: p.name })}
            className="glass border-l-4 border-l-[#c9a961] p-4"
          >
            <Link href={residentHref(`/visitors/approval/${p.entryId}`)} className="flex items-center gap-3">
              <span
                aria-hidden
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-navy text-[18px] font-bold text-[#FDF8EE]"
              >
                {p.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold uppercase tracking-wide text-gold-ink">
                  {t('home.visitors.waiting')}
                </span>
                <span className="block text-[17px] font-bold">{p.name}</span>
                <span className="block text-[13.5px] text-muted">
                  {[p.purpose, p.gateName].filter(Boolean).join(' · ')}
                </span>
              </span>
              <span className="shrink-0 text-[13px] font-semibold tabular-nums text-muted">
                {left ? t('home.visitors.expiresIn', { time: left }) : t('home.visitors.expiredShort')}
              </span>
            </Link>
            {canDecide && (
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  disabled={!online || busy !== null}
                  loading={busy === p.entryId}
                  onClick={() => void decide(p, 'approve')}
                  aria-label={t('home.visitors.allowName', { name: p.name })}
                >
                  ✓ {t('home.visitors.allow')}
                </Button>
                <Button
                  variant="danger-soft"
                  disabled={!online || busy !== null}
                  onClick={() => void decide(p, 'deny')}
                  aria-label={t('home.visitors.denyName', { name: p.name })}
                >
                  ✕ {t('home.visitors.deny')}
                </Button>
                {!online && <NeedsInternet />}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- emergency, SOS, inbox

export function EmergencyBar({ header }: { header: HeaderCard }) {
  const { t } = useT();
  return (
    <>
      {header.activeEmergency && (
        <Link
          role="alert"
          href={residentHref(`/emergency/${header.activeEmergency.id}`)}
          className="flex min-h-[52px] items-center gap-3 rounded-2xl bg-bad px-4 py-3 text-white"
          data-testid="emergency-bar"
        >
          <span aria-hidden className="text-[20px]">
            ⚠
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">{header.activeEmergency.title}</span>
            <span className="block text-[13px] opacity-90">{t('home.emergency.open')}</span>
          </span>
        </Link>
      )}
      {header.activeSos && (
        <Link
          href={residentHref(`/help/sos/${header.activeSos.id}`)}
          className="flex min-h-[48px] items-center gap-3 rounded-2xl bg-[#f6dcda] px-4 py-2.5 text-[#8a1d17]"
          data-testid="sos-bar"
        >
          <span className="text-[14.5px] font-bold">{t('home.sos.active')}</span>
          <span className="ml-auto text-[13px] font-semibold underline">{t('home.sos.open')}</span>
        </Link>
      )}
    </>
  );
}

export function InboxLink({ unread }: { unread: number }) {
  const { t } = useT();
  return (
    <Link
      href={residentHref('/inbox')}
      className={cx(buttonClasses('glass', 'sm'), 'min-h-[44px]')}
      aria-label={t('home.inbox', { count: unread })}
    >
      {t('home.inboxShort')}
      {unread > 0 && (
        <span aria-hidden className="rounded-full bg-bad px-1.5 text-[11.5px] font-bold text-white">
          {unread}
        </span>
      )}
    </Link>
  );
}

// ---------------------------------------------------------------- quick actions

export function QuickActions({ keys }: { keys: QuickActionKey[] }) {
  const { t } = useT();
  const known = keys.filter(k => QUICK_ACTIONS[k]);
  if (!known.length) return null;
  return (
    <nav aria-label={t('home.quick.title')}>
      <ul className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1 min-[1001px]:flex-wrap">
        {known.map(k => (
          <li key={k} className="w-[76px] shrink-0">
            <Link
              href={residentHref(QUICK_ACTIONS[k].path)}
              className="flex flex-col items-center gap-1.5 text-center"
            >
              <span
                aria-hidden
                className="glass grid h-14 w-14 place-items-center rounded-full text-[20px] font-bold text-navy"
              >
                {QUICK_ACTIONS[k].icon}
              </span>
              <span className="text-[12px] font-semibold leading-tight">
                {t(`home.quick.${k}` as MessageKey)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ---------------------------------------------------------------- simple mode (BR-25-23)

export function SimpleButtons({
  visitors,
  complaint,
  sos,
}: {
  visitors: boolean;
  complaint: boolean;
  sos: boolean;
}) {
  const { t } = useT();
  const big =
    'flex min-h-[88px] items-center justify-center rounded-3xl px-6 text-[24px] font-bold shadow-sm focus-visible:outline-4';
  return (
    <nav aria-label={t('home.simple.label')} className="flex flex-col gap-4">
      {visitors && (
        <Link href={residentHref('/visitors')} className={cx(big, 'bg-navy text-[#FDF8EE]')}>
          {t('home.simple.visitors')}
        </Link>
      )}
      {complaint && (
        <Link href={residentHref('/help/new')} className={cx(big, 'bg-[#c9a961] text-[#2b2210]')}>
          {t('home.simple.complaint')}
        </Link>
      )}
      {sos && (
        <Link href={residentHref('/help/sos')} className={cx(big, 'bg-bad text-white')}>
          {t('home.simple.sos')}
        </Link>
      )}
    </nav>
  );
}
