'use client';
/**
 * The cards of the Home tab (spec 25 section 11.5). Each gets the OK / EMPTY body of its `GET /me/home` card; the
 * HIDDEN / ERROR handling is in `HomeCardView` (HomeScreen). Money is shown from paise with Indian grouping and never
 * put inside a message (BR-25-14); links use the spec route map (`residentHref`).
 */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Chip, type Tone } from '@/components/ui/Chip';
import { buttonClasses } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey } from '@/lib/i18n';
import { inr } from '@/lib/money';
import { residentHref } from '@/lib/resident/routes';
import type {
  ActionsCard,
  CommitteeCard,
  DailyHelpCard,
  DuesCard,
  IssuesCard,
  NoticesCard,
  SnapshotCard,
  UpcomingCard,
  VisitorsCard,
} from '@/types/resident';
import { NeedsInternet } from '../states/States';
import { dayMonth, dayTime, timeOf } from './model';

const linkCls =
  'inline-flex min-h-[44px] items-center text-[14px] font-semibold text-navy underline-offset-2 hover:underline';

/** A Home card: glass panel, title row with an optional "See all" style link. */
export function CardFrame({
  id,
  title,
  action,
  tone,
  children,
}: {
  id: string;
  title: string;
  action?: ReactNode;
  tone?: 'ok';
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={`home-${id}-title`}
      data-card={id}
      className={cx('glass p-4 min-[1001px]:p-5', tone === 'ok' && 'border-l-4 border-l-[#1f7a4d]')}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id={`home-${id}-title`} className="text-[16px] font-bold tracking-tight">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const Muted = ({ children }: { children: ReactNode }) => <p className="text-[14px] text-muted">{children}</p>;

// ---------------------------------------------------------------- dues

export function DuesView({ card, online, empty }: { card: DuesCard; online: boolean; empty: boolean }) {
  const { t, locale } = useT();
  const due = card.outstandingPaise > 0 && !empty;
  const optional = card.optionalCollections;
  const advance =
    card.advanceBalancePaise > 0 ? (
      <p className="text-[13.5px] font-semibold text-ok">
        {t('home.dues.advance')} <span className="tabular-nums">{inr(card.advanceBalancePaise)}</span>
      </p>
    ) : null;

  if (!due)
    return (
      <CardFrame id="dues" title={t('home.dues.title')} tone="ok">
        <p className="text-[18px] font-bold text-ok">{t('home.dues.allPaid')}</p>
        {advance}
        <OptionalRows rows={optional} />
        <Link href={residentHref('/pay/receipts')} className={linkCls}>
          {t('home.dues.receipts')}
        </Link>
      </CardFrame>
    );

  const overdue = card.overduePaise > 0;
  let pay: ReactNode = null;
  if (card.payEnabled) {
    if (!online)
      pay = (
        <span className="flex flex-col items-start gap-1">
          <button type="button" disabled className={buttonClasses('primary', 'md')}>
            {t('home.dues.payNow')}
          </button>
          <NeedsInternet />
        </span>
      );
    else if (!card.gatewayReady)
      pay = (
        <span className="flex flex-col items-start gap-1">
          <button type="button" disabled className={buttonClasses('primary', 'md')}>
            {t('home.dues.payNow')}
          </button>
          <span className="text-[13px] text-muted">{t('home.dues.gatewayOff')}</span>
          <Link href={residentHref('/pay/offline')} className={linkCls}>
            {t('home.dues.payOffline')}
          </Link>
        </span>
      );
    else
      pay = (
        <Link href={residentHref('/pay')} className={buttonClasses('primary', 'md')}>
          {t('home.dues.payNow')}
        </Link>
      );
  }

  return (
    <CardFrame
      id="dues"
      title={t('home.dues.title')}
      action={
        <Link href={residentHref('/pay/invoices')} className={linkCls}>
          {t('home.dues.viewAll')}
        </Link>
      }
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {card.nextDueDate && (
            <p className="text-[13.5px] font-semibold text-muted">
              {t('home.dues.dueOn', { date: dayMonth(card.nextDueDate, locale) })}
            </p>
          )}
          <p
            className="text-[30px] font-bold leading-tight tracking-tight tabular-nums"
            data-testid="dues-amount"
          >
            {inr(card.outstandingPaise)}
          </p>
          <p className="text-[13.5px] text-muted">
            {t('home.dues.invoices', { count: card.openInvoiceCount })}
          </p>
        </div>
        {overdue && (
          <Chip tone="bad">
            {t('home.dues.overdue')} · <span className="ml-1 tabular-nums">{inr(card.overduePaise)}</span>
          </Chip>
        )}
      </div>
      {card.rebateNote && <p className="mt-2 text-[13.5px] text-gold-ink">{card.rebateNote}</p>}
      {advance}
      <OptionalRows rows={optional} />
      {pay && <div className="mt-3">{pay}</div>}
    </CardFrame>
  );
}

function OptionalRows({ rows }: { rows: DuesCard['optionalCollections'] }) {
  const { t } = useT();
  if (!rows.length) return null;
  return (
    <ul className="mt-3 flex flex-col gap-1.5 border-t border-black/5 pt-2">
      {rows.map(c => (
        <li key={c.id} className="flex items-center justify-between gap-3">
          <span className="min-w-0 text-[14px]">
            <span className="font-semibold">{c.title}</span>
            <span className="text-muted">
              {' · '}
              {c.suggestedPaise ? t('home.dues.optionalSuggested') : t('home.dues.optional')}
              {c.suggestedPaise ? <span className="ml-1 tabular-nums">{inr(c.suggestedPaise)}</span> : null}
            </span>
          </span>
          <Link
            href={residentHref(`/pay/collections/${c.id}`)}
            className={buttonClasses('gold', 'sm')}
            aria-label={t('home.dues.giveTo', { title: c.title })}
          >
            {t('home.dues.give')}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** BR-25-4 / 11.11: a family member without "See dues" gets this line instead of the card. */
export function DuesManagedByPrimary() {
  const { t } = useT();
  return (
    <CardFrame id="dues" title={t('home.dues.title')}>
      <Muted>{t('home.dues.managedByPrimary')}</Muted>
    </CardFrame>
  );
}

// ---------------------------------------------------------------- snapshot

export function SnapshotView({ card, tz }: { card: SnapshotCard; tz?: string }) {
  const { t, locale } = useT();
  const b = card.balance;
  const nothing = !b && !card.collections.length && card.buildingIssuesOpen === null;
  return (
    <CardFrame id="snapshot" title={t('home.snapshot.title')}>
      {nothing && <Muted>{t('home.snapshot.empty')}</Muted>}
      {b && (
        <Link
          href={residentHref('/community/finances')}
          className="block rounded-2xl p-1 hover:bg-black/[0.03]"
          aria-label={t('home.snapshot.balanceLink')}
        >
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[14px] font-semibold">{t('home.snapshot.balance')}</span>
            <span className="text-[22px] font-bold tabular-nums">{inr(b.totalPaise)}</span>
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-2 text-[12.5px] text-muted">
            <Chip tone="ok">{t('home.snapshot.live')}</Chip>
            {b.changedAt && t('home.snapshot.updated', { time: timeOf(b.changedAt, locale, tz) })}
          </span>
          <span className="mt-2 flex flex-wrap gap-1.5">
            <Chip tone="neutral">
              {t('home.snapshot.inBank')} <span className="ml-1 tabular-nums">{inr(b.inBankPaise)}</span>
            </Chip>
            <Chip tone="neutral">
              {t('home.snapshot.clearing')} <span className="ml-1 tabular-nums">{inr(b.clearingPaise)}</span>
            </Chip>
            <Chip tone="neutral">
              {t('home.snapshot.cash')} <span className="ml-1 tabular-nums">{inr(b.cashPaise)}</span>
            </Chip>
          </span>
        </Link>
      )}
      {card.collections.length > 0 && (
        <ul className="mt-3 flex flex-col gap-3">
          {card.collections.map(c => {
            const pct = Math.max(0, Math.min(100, c.pct ?? 0));
            return (
              <li key={c.id}>
                <Link
                  href={residentHref(`/pay/collections/${c.id}`)}
                  className="block rounded-2xl p-1 hover:bg-black/[0.03]"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold">{c.title}</span>
                    {c.myStatus && c.myStatus !== 'NONE' && (
                      <Chip tone={c.myStatus === 'PAID' ? 'ok' : 'warn'}>
                        {t('home.snapshot.myStatus', { status: c.myStatus })}
                      </Chip>
                    )}
                  </span>
                  <span
                    role="progressbar"
                    aria-valuenow={pct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={c.title}
                    className="mt-1.5 block h-2 overflow-hidden rounded-full bg-black/10"
                  >
                    <span className="block h-full rounded-full bg-[#c9a961]" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-1 block text-[12.5px] text-muted">
                    <span className="tabular-nums">{inr(c.collectedPaise)}</span>{' '}
                    {t('home.snapshot.raised', { pct, count: c.contributorFlats })}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {card.buildingIssuesOpen !== null && (
        <Link href={residentHref('/help/issues')} className={linkCls}>
          {t('home.snapshot.buildingIssues', { count: card.buildingIssuesOpen })}
        </Link>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- visitors today

const VISIT_TONE: Record<string, Tone> = {
  INSIDE: 'ok',
  APPROVED: 'info',
  WAITING: 'warn',
  DENIED: 'bad',
  TIMED_OUT: 'bad',
};

export function VisitorsView({ card, canInvite }: { card: VisitorsCard; canInvite: boolean }) {
  const { t } = useT();
  const empty = !card.today.length && !card.parcelsAtGate;
  return (
    <CardFrame
      id="visitors"
      title={t('home.visitors.title')}
      action={
        <Link href={residentHref('/visitors')} className={linkCls}>
          {t('home.seeAll')}
        </Link>
      }
    >
      {empty ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Muted>{t('home.visitors.empty')}</Muted>
          {canInvite && (
            <Link href={residentHref('/visitors/passes/new')} className={buttonClasses('glass', 'sm')}>
              {t('home.visitors.invite')}
            </Link>
          )}
        </div>
      ) : (
        <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {card.today.map(v => (
            <li key={v.entryId} className="shrink-0">
              <Link
                href={residentHref('/visitors/history')}
                className="flex min-h-[44px] items-center gap-2 rounded-full bg-white/70 px-3 text-[13.5px]"
              >
                <span className="font-semibold">{v.name}</span>
                <Chip tone={VISIT_TONE[v.status] ?? 'neutral'}>
                  {t('home.visitors.status', { status: v.status })}
                </Chip>
              </Link>
            </li>
          ))}
          {card.parcelsAtGate > 0 && (
            <li className="shrink-0">
              <Link
                href={residentHref('/visitors/deliveries')}
                className="flex min-h-[44px] items-center rounded-full bg-[#f6e6c9] px-3 text-[13.5px] font-semibold text-[#6f4200]"
              >
                {t('home.visitors.parcels', { count: card.parcelsAtGate })}
              </Link>
            </li>
          )}
        </ul>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- notices

export function NoticesView({ card, tz }: { card: NoticesCard; tz?: string }) {
  const { t, locale } = useT();
  return (
    <CardFrame
      id="notices"
      title={t('home.notices.title')}
      action={
        <Link href={residentHref('/community/notices')} className={linkCls}>
          {t('home.seeAll')}
        </Link>
      }
    >
      {!card.items.length ? (
        <Muted>{t('home.notices.empty')}</Muted>
      ) : (
        <ul className="flex flex-col divide-y divide-black/5">
          {card.items.map(n => (
            <li key={n.id}>
              <Link
                href={residentHref(`/community/notices/${n.id}`)}
                className="flex min-h-[44px] flex-col justify-center py-2"
              >
                <span className={cx('text-[14.5px]', n.isRead ? 'font-medium' : 'font-bold')}>
                  {!n.isRead && <span className="sr-only">{t('home.notices.unread')}: </span>}
                  {n.title}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
                  {n.publishedAt && dayMonth(n.publishedAt, locale, tz)}
                  {n.isImportant && <Chip tone="bad">{t('home.notices.important')}</Chip>}
                  {n.ackRequired && <Chip tone="warn">{t('home.notices.ack')}</Chip>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- issues

export function IssuesView({ card, tz }: { card: IssuesCard; tz?: string }) {
  const { t, locale } = useT();
  return (
    <CardFrame
      id="issues"
      title={t('home.issues.title')}
      action={
        <Link href={residentHref('/help/issues')} className={linkCls}>
          {t('home.seeAll')}
        </Link>
      }
    >
      {!card.building.length ? (
        <Muted>{t('home.issues.empty')}</Muted>
      ) : (
        <ul className="flex flex-col divide-y divide-black/5">
          {card.building.map(i => (
            <li key={i.ticketId}>
              <Link
                href={residentHref(`/help/issues/${i.ticketId}`)}
                className="flex min-h-[44px] flex-col justify-center py-2"
              >
                <span className="text-[14.5px] font-semibold">{i.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
                  <Chip tone={i.status === 'RESOLVED' || i.status === 'CLOSED' ? 'ok' : 'info'}>
                    {t('home.issues.status', { status: i.status })}
                  </Chip>
                  {(i.priority === 'URGENT' || i.priority === 'HIGH') && (
                    <Chip tone="bad">{t('home.issues.priority', { priority: i.priority })}</Chip>
                  )}
                  {i.reportedAt && dayMonth(i.reportedAt, locale, tz)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link href={residentHref('/help')} className={linkCls}>
        {t('home.issues.myOpen', { count: card.myOpenTickets })}
      </Link>
    </CardFrame>
  );
}

// ---------------------------------------------------------------- actions needed

export function ActionsView({ card }: { card: ActionsCard }) {
  const { t } = useT();
  const rows: [number, MessageKey, string][] = [
    [card.openPolls, 'home.actions.polls', '/community/polls'],
    [card.openSurveys, 'home.actions.surveys', '/community/notices'],
    [card.ackRequiredNotices, 'home.actions.ack', '/community/notices'],
    [card.myRequestsWaiting, 'home.actions.requests', '/help/requests'],
  ];
  const shown = rows.filter(r => r[0] > 0);
  return (
    <CardFrame id="actions" title={t('home.actions.title')}>
      {!shown.length ? (
        <Muted>{t('home.actions.empty')}</Muted>
      ) : (
        <ul className="flex flex-col">
          {shown.map(([count, key, path]) => (
            <li key={key}>
              <Link href={residentHref(path)} className={linkCls}>
                {t(key, { count })}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- upcoming

const upcomingPath = (type: string, id: number) =>
  type === 'BOOKING'
    ? `/community/bookings/${id}`
    : type === 'MEETING'
      ? `/community/meetings/${id}`
      : type === 'EVENT'
        ? `/community/events/${id}`
        : '/community/events';

export function UpcomingView({ card, tz }: { card: UpcomingCard; tz?: string }) {
  const { t, locale } = useT();
  return (
    <CardFrame id="upcoming" title={t('home.upcoming.title')}>
      {!card.items.length ? (
        <Muted>{t('home.upcoming.empty')}</Muted>
      ) : (
        <ul className="flex flex-col divide-y divide-black/5">
          {card.items.map(u => (
            <li key={`${u.type}-${u.id}`}>
              <Link
                href={residentHref(upcomingPath(u.type, u.id))}
                className="flex min-h-[44px] items-center gap-3 py-2"
              >
                <Chip tone="gold">{dayMonth(u.startsAt, locale, tz)}</Chip>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-semibold">{u.title}</span>
                  <span className="block text-[12.5px] text-muted">
                    {t('home.upcoming.type', { type: u.type })} · {dayTime(u.startsAt, locale, tz)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- daily help

export function DailyHelpView({ card }: { card: DailyHelpCard }) {
  const { t } = useT();
  return (
    <CardFrame
      id="dailyHelp"
      title={t('home.dailyHelp.title')}
      action={
        <Link href={residentHref('/visitors/help')} className={linkCls}>
          {t('home.seeAll')}
        </Link>
      }
    >
      {!card.items.length ? (
        <Muted>{t('home.dailyHelp.empty')}</Muted>
      ) : (
        <ul className="flex flex-col divide-y divide-black/5">
          {card.items.map(h => (
            <li key={h.linkId}>
              <Link
                href={residentHref(`/visitors/help/${h.linkId}`)}
                className="flex min-h-[44px] items-center justify-between gap-2 py-2"
              >
                <span className="text-[14.5px] font-semibold">
                  {h.name}
                  {h.helpType && <span className="font-normal text-muted"> · {h.helpType}</span>}
                </span>
                <Chip tone={h.todayState === 'INSIDE' ? 'ok' : 'neutral'}>
                  {t('home.dailyHelp.state', { state: h.todayState ?? 'NOT_YET' })}
                </Chip>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </CardFrame>
  );
}

// ---------------------------------------------------------------- committee (F19)

export function CommitteeView({ card }: { card: CommitteeCard }) {
  const { t } = useT();
  return (
    <CardFrame id="committee" title={t('home.committee.title')}>
      <p className="text-[14.5px] font-semibold">
        {t('home.committee.pending', { count: card.pendingApprovals })}
      </p>
      {card.adminAppUrl && /^https?:\/\//.test(card.adminAppUrl) && (
        <a href={card.adminAppUrl} className={cx(buttonClasses('glass', 'sm'), 'mt-2')}>
          {t('home.committee.open')}
        </a>
      )}
    </CardFrame>
  );
}
