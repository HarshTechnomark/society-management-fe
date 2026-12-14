'use client';
/**
 * Event detail (spec 26 section 11.3): header (cover, category, status, title, time, organiser), state banners
 * (draft with the committee's note, waiting for approval, cancelled with the reason, ended), description, venue
 * (location / linked amenity booking / free text), audience note, spots left, RSVP deadline, the fee card (per head
 * note, or the module 12 collection with progress and Pay), the RSVP panel, "Who's going" (BR-26-41), Manage for the
 * organiser and the gallery after the event. Refreshes every 30 s while open (no socket client yet) and tells a
 * waitlisted person when they were promoted (BR-26-32).
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { PageError, Skeleton } from '@/components/resident/states/States';
import { Alert } from '@/components/ui/Alert';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { eventsService } from '@/services/community/events.service';
import type { CommunityEvent } from '@/types/community';
import { formatDate, formatDateTime, rupees } from '../../format';
import { useCommunityAccess, useCommunityConfig, useCommunityPolling } from '../../hooks';
import { COMMUNITY_FEATURE, COMMUNITY_PERMS } from '../../keys';
import { AuthorChip, StatusChip } from '../../shared/Chips';
import { CATEGORY_CHIP, CATEGORY_COVER, goingText, rsvpClosesAt, spotsText, venueLabel } from './eventUtil';
import { EventGallery } from './Gallery';
import { ManagePanel, useEventRights } from './Manage';
import { RsvpPanel } from './RsvpPanel';

interface State {
  event: CommunityEvent | null;
  error: unknown;
}

export function EventDetail({ eventId }: { eventId: number }) {
  const { t } = useT();
  const { config, reload: reloadConfig } = useCommunityConfig();
  const { can, inPlan } = useCommunityAccess();
  const [s, setS] = useState<State>({ event: null, error: null });
  const [promoted, setPromoted] = useState(false);
  const last = useRef<CommunityEvent | null>(null);

  const [tick, setTick] = useState(0);
  const apply = useCallback((ev: CommunityEvent) => {
    const before = last.current;
    if (before?.id === ev.id && before.myRsvp?.status === 'WAITLISTED' && ev.myRsvp?.status === 'GOING')
      setPromoted(true);
    last.current = ev;
    setS({ event: ev, error: null });
  }, []);
  useEffect(() => {
    let live = true;
    last.current = null;
    eventsService.get(eventId).then(
      ev => live && apply(ev),
      error => live && setS({ event: null, error }),
    );
    return () => {
      live = false;
    };
  }, [eventId, tick, apply]);
  /** Quiet refresh (poll, after an RSVP or a Manage action); a failure keeps what is on screen. */
  const refresh = useCallback(() => {
    eventsService.getQuiet(eventId).then(apply, () => {});
  }, [eventId, apply]);
  useCommunityPolling(refresh, !!s.event);

  const e = s.event;
  const rights = useEventRights(e);
  const retry = () => {
    setS({ event: null, error: null });
    setTick(n => n + 1);
  };
  if (s.error) return <PageError error={s.error} onRetry={retry} />;
  if (!e) return <Skeleton lines={6} card />;

  const reload = refresh;
  const galleryShown =
    e.status === 'COMPLETED' && config?.photoGalleryEnabled !== false && inPlan(COMMUNITY_FEATURE.gallery);
  const canAddPhotos =
    e.galleryOpen &&
    !!config?.canWrite &&
    (e.myRsvp?.status === 'GOING' || rights.organiser || can(COMMUNITY_PERMS.eventsView));

  return (
    <div className="grid gap-4 min-[900px]:grid-cols-[minmax(0,1fr)_360px]" data-testid="event-detail">
      <div className="flex min-w-0 flex-col gap-4">
        <article className="glass flex flex-col gap-3 overflow-hidden p-0">
          {e.coverPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived file URL
            <img src={e.coverPhoto.url} alt="" className="max-h-[280px] w-full object-cover" />
          ) : (
            <div aria-hidden="true" className={cx('h-[72px] w-full', CATEGORY_COVER[e.category])} />
          )}
          <div className="flex flex-col gap-2 px-5 pb-5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Chip tone={CATEGORY_CHIP[e.category]}>
                {t(`community.eventCategory.${e.category}` as MessageKey)}
              </Chip>
              {e.status !== 'PUBLISHED' && <StatusChip status={e.status} />}
            </div>
            <h2 className="text-[22px] font-bold tracking-tight">{e.title}</h2>
            <p className="text-[14.5px] font-semibold text-navy">
              {t('community.events.when', { start: formatDateTime(e.startAt), end: formatDateTime(e.endAt) })}
            </p>
            <div className="flex items-center gap-2 text-[13px] text-muted">
              <span>{t('community.events.organiser')}</span>
              <AuthorChip author={e.organiser} />
            </div>
          </div>
        </article>

        <StateBanner event={e} organiser={rights.organiser} />
        {promoted && (
          <Alert tone="ok">
            <span data-testid="rsvp-promoted">{t('community.rsvp.promoted')}</span>
          </Alert>
        )}

        {e.description && (
          <section className="glass p-5">
            <p className="text-[15px] whitespace-pre-line">{e.description}</p>
          </section>
        )}

        <section className="glass p-5" aria-label={t('community.events.details')}>
          <dl className="grid gap-3 text-[14px] min-[600px]:grid-cols-[140px_1fr]">
            <dt className="font-semibold text-muted">{t('community.events.where')}</dt>
            <dd data-testid="event-venue">
              {venueLabel(e.venue, t)}
              {e.venue.type === 'BOOKING' && e.venue.bookingId != null && rights.organiser && (
                <>
                  {' · '}
                  <Link
                    href={residentHref(`/community/bookings/${e.venue.bookingId}`)}
                    className="font-semibold underline"
                  >
                    {t('community.events.venue.openBooking')}
                  </Link>
                </>
              )}
            </dd>
            <dt className="font-semibold text-muted">{t('community.events.who')}</dt>
            <dd data-testid="event-audience">
              {e.audience === 'GROUP' && e.groupId != null ? (
                <Link href={residentHref(`/community/groups/${e.groupId}`)} className="underline">
                  {t('community.events.audience.GROUP')}
                </Link>
              ) : (
                t(`community.events.audience.${e.audience}` as MessageKey)
              )}
            </dd>
            <dt className="font-semibold text-muted">{t('community.events.spots')}</dt>
            <dd data-testid="event-spots">
              {spotsText(e, t)} · {goingText(e, t)}
            </dd>
            {e.status === 'PUBLISHED' && (
              <>
                <dt className="font-semibold text-muted">{t('community.events.rsvpBy')}</dt>
                <dd>{formatDateTime(rsvpClosesAt(e))}</dd>
              </>
            )}
          </dl>
          {e.rsvpSummary && (
            <p className="mt-3 text-[13px] text-muted" data-testid="rsvp-summary">
              {t('community.events.summary', {
                heads: e.rsvpSummary.goingHeads,
                rsvps: e.rsvpSummary.goingRsvps,
                maybe: e.rsvpSummary.maybe,
                waitlisted: e.rsvpSummary.waitlistedRsvps,
              })}
            </p>
          )}
        </section>

        {galleryShown && (
          <EventGallery event={e} canAdd={canAddPhotos} onConfigStale={() => void reloadConfig()} />
        )}
      </div>

      <aside className="flex min-w-0 flex-col gap-4">
        <FeeCard event={e} />
        {e.status === 'PUBLISHED' && (
          <RsvpPanel
            key={`${e.id}-${e.myRsvp?.status ?? 'none'}-${e.myRsvp?.guestCount ?? 0}`}
            event={e}
            config={config}
            onSaved={reload}
            onConfigStale={() => void reloadConfig()}
          />
        )}
        <ManagePanel
          event={e}
          config={config}
          onChanged={next => {
            if (next) {
              last.current = next;
              setS({ event: next, error: null });
            } else reload();
          }}
          onConfigStale={() => void reloadConfig()}
        />
        {e.attendees && (
          <section className="glass p-4" aria-labelledby="whos-going" data-testid="event-attendees">
            <h2 id="whos-going" className="mb-2 text-[16px] font-bold">
              {t('community.events.whosGoing', { n: e.attendees.length })}
            </h2>
            {e.attendees.length === 0 ? (
              <p className="text-[13px] text-muted">{t('community.events.nobodyYet')}</p>
            ) : (
              <ul className="flex flex-col gap-1 text-[13.5px]">
                {e.attendees.map((a, i) => (
                  <li key={i}>{[a.displayName, a.unitLabel].filter(Boolean).join(', ')}</li>
                ))}
              </ul>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}

function StateBanner({ event: e, organiser }: { event: CommunityEvent; organiser: boolean }) {
  const { t } = useT();
  const venueProblem =
    organiser &&
    e.status === 'PUBLISHED' &&
    e.venue.type === 'BOOKING' &&
    !!e.venue.bookingStatus &&
    e.venue.bookingStatus !== 'CONFIRMED';
  return (
    <>
      {e.status === 'CANCELLED' && (
        <Alert tone="bad">
          <span data-testid="event-cancelled">
            {t('community.events.state.cancelled')}
            {e.cancelReason ? ` ${t('community.events.state.reason', { reason: e.cancelReason })}` : ''}
            {e.myRsvp?.feePaise ? ` ${t('community.events.state.feeReversed')}` : ''}
          </span>
        </Alert>
      )}
      {e.status === 'PENDING_REVIEW' && <Alert tone="warn">{t('community.events.state.pending')}</Alert>}
      {e.status === 'DRAFT' && (
        <Alert tone="info">
          <span data-testid="event-draft">
            {t('community.events.state.draft')}
            {e.reviewNote ? ` ${t('community.events.state.returned', { note: e.reviewNote })}` : ''}
          </span>
        </Alert>
      )}
      {e.status === 'COMPLETED' && <Alert tone="info">{t('community.events.state.completed')}</Alert>}
      {venueProblem && (
        <Alert tone="warn">
          {t('community.events.state.venueProblem', { status: e.venue.bookingStatus ?? '' })}
        </Alert>
      )}
    </>
  );
}

/** Per-head note, or the module 12 collection with progress and the Pay button (BR-26-34). */
function FeeCard({ event: e }: { event: CommunityEvent }) {
  const { t } = useT();
  if (e.fee.mode === 'PER_HEAD' && e.fee.perHeadPaise != null)
    return (
      <section className="glass flex flex-col gap-1 p-4" data-testid="fee-card">
        <h2 className="text-[16px] font-bold">
          {t('community.events.fee.perHead', { amount: rupees(e.fee.perHeadPaise) })}
        </h2>
        <p className="text-[13px] text-muted">
          {e.fee.dueDate
            ? t('community.events.fee.perHeadNoteDue', { date: formatDate(e.fee.dueDate) })
            : t('community.events.fee.perHeadNote')}
        </p>
      </section>
    );
  if (e.fee.mode !== 'COLLECTION') return null;
  const c = e.fee.collection;
  const pct = c?.targetPaise ? Math.min(100, Math.round((c.collectedPaise / c.targetPaise) * 100)) : null;
  return (
    <section className="glass flex flex-col gap-2 p-4" data-testid="fee-card">
      <h2 className="text-[16px] font-bold">{c?.title ?? t('community.events.fee.collection')}</h2>
      <p className="text-[13px] text-muted">{t('community.events.fee.collectionNote')}</p>
      {c && (
        <>
          <p className="text-[13.5px]">
            {c.targetPaise
              ? t('community.events.fee.raisedOf', {
                  raised: rupees(c.collectedPaise),
                  target: rupees(c.targetPaise),
                })
              : t('community.events.fee.raised', { raised: rupees(c.collectedPaise) })}
          </p>
          {pct != null && (
            <div
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={t('community.events.fee.progress')}
              className="h-2 w-full overflow-hidden rounded-full bg-[rgba(20,35,44,0.1)]"
            >
              <div className="h-full bg-[#c9a961]" style={{ width: `${pct}%` }} />
            </div>
          )}
          <Link href={residentHref(`/pay/collections/${c.id}`)} className={buttonClasses('gold', 'sm')}>
            {t('community.events.fee.pay')}
          </Link>
        </>
      )}
    </section>
  );
}
