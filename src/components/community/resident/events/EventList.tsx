'use client';
/**
 * Events list (spec 26 section 11.3): filters Upcoming / My events / Past, category chips, cards with the cover photo
 * or the category colour, date and time, venue, "62 of 100 going", the fee chip and the caller's RSVP chip.
 * Loading skeleton, error with requestId and Retry, empty line per filter, "Show more" (page lists, D1).
 */
import Link from 'next/link';
import { useState } from 'react';
import { Empty, PageError, Skeleton } from '@/components/resident/states/States';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { useLoad } from '@/hooks/useLoad';
import { useT, type MessageKey } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { eventsService } from '@/services/community/events.service';
import { EVENT_CATEGORIES, type CommunityEvent, type EventCategory, type EventView } from '@/types/community';
import { formatDateTime } from '../../format';
import { StatusChip } from '../../shared/Chips';
import { CATEGORY_CHIP, CATEGORY_COVER, feeChip, goingText, rsvpLine, venueLabel } from './eventUtil';

const VIEWS: EventView[] = ['UPCOMING', 'MINE', 'PAST'];
const PAGE = 20;
/** The API caps `limit` at 100: "Show more" grows the first page up to it. */
const MAX_LIMIT = 100;

export function EventList() {
  const { t } = useT();
  const [view, setView] = useState<EventView>('UPCOMING');
  const [category, setCategory] = useState<EventCategory | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const { data, loading, error, reload } = useLoad(
    () => eventsService.list({ view, category: category ?? undefined, page: 1, limit }),
    `${view}|${category ?? ''}|${limit}`,
  );
  const choose = (v: EventView) => {
    setView(v);
    setLimit(PAGE);
  };
  const pickCategory = (c: EventCategory | null) => {
    setCategory(c);
    setLimit(PAGE);
  };

  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t('community.events.filters')} className="flex flex-wrap gap-1.5">
        {VIEWS.map(v => (
          <button
            key={v}
            type="button"
            aria-pressed={view === v}
            onClick={() => choose(v)}
            className={cx(
              'inline-flex min-h-[36px] items-center rounded-full px-3.5 text-[13.5px] font-semibold',
              view === v ? 'bg-navy text-[#FDF8EE]' : 'glass hover:bg-white/80',
            )}
          >
            {t(`community.events.view.${v}` as MessageKey)}
          </button>
        ))}
      </div>
      <div className="-mx-1 overflow-x-auto">
        <ul
          className="flex min-w-max gap-1.5 px-1"
          role="group"
          aria-label={t('community.events.categories')}
        >
          {[null, ...EVENT_CATEGORIES].map(c => (
            <li key={c ?? 'all'}>
              <button
                type="button"
                aria-pressed={category === c}
                onClick={() => pickCategory(category === c ? null : c)}
                className={cx(
                  'inline-flex min-h-[32px] items-center rounded-full px-3 text-[12.5px] font-semibold',
                  category === c ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 hover:bg-white/80',
                )}
              >
                {c ? t(`community.eventCategory.${c}` as MessageKey) : t('community.events.allCategories')}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {error ? (
        <PageError error={error} onRetry={reload} />
      ) : loading && !data ? (
        <Skeleton lines={4} card />
      ) : !data || data.items.length === 0 ? (
        <Empty title={t(`community.events.empty.${view}` as MessageKey)} />
      ) : (
        <>
          <ul className="grid gap-3 min-[900px]:grid-cols-2" data-testid="event-list">
            {data.items.map(e => (
              <li key={e.id}>
                <EventCard event={e} />
              </li>
            ))}
          </ul>
          {data.total > data.items.length && limit < MAX_LIMIT && (
            <Button
              variant="glass"
              size="sm"
              className="self-center"
              loading={loading}
              onClick={() => setLimit(l => Math.min(MAX_LIMIT, l + PAGE))}
            >
              {t('community.events.more')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

export function EventCard({ event: e }: { event: CommunityEvent }) {
  const { t } = useT();
  const fee = feeChip(e, t);
  return (
    <Link
      href={residentHref(`/community/events/${e.id}`)}
      data-testid={`event-card-${e.id}`}
      className="glass flex h-full gap-3 overflow-hidden p-3 hover:bg-white/80 focus-visible:outline-2"
    >
      {e.coverPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived file URL
        <img
          src={e.coverPhoto.url}
          alt=""
          className="h-[88px] w-[88px] shrink-0 rounded-xl object-cover"
          loading="lazy"
        />
      ) : (
        <span
          aria-hidden="true"
          className={cx(
            'flex h-[88px] w-[88px] shrink-0 items-center justify-center rounded-xl text-[28px] font-bold text-ink/70',
            CATEGORY_COVER[e.category],
          )}
        >
          {t(`community.eventCategory.${e.category}` as MessageKey).charAt(0)}
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-start justify-between gap-2">
          <span className="line-clamp-2 text-[15px] font-bold">{e.title}</span>
          {e.status !== 'PUBLISHED' && <StatusChip status={e.status} />}
        </span>
        <span className="text-[13px] font-semibold text-navy">{formatDateTime(e.startAt)}</span>
        <span className="truncate text-[12.5px] text-muted">{venueLabel(e.venue, t)}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <Chip tone={CATEGORY_CHIP[e.category]}>
            {t(`community.eventCategory.${e.category}` as MessageKey)}
          </Chip>
          {e.status === 'PUBLISHED' && <span className="text-muted">{goingText(e, t)}</span>}
          {fee && <Chip tone="gold">{fee}</Chip>}
          {e.myRsvp && e.myRsvp.status !== 'NOT_GOING' && (
            <span data-testid="my-rsvp-chip">
              <Chip tone={e.myRsvp.status === 'GOING' ? 'ok' : 'warn'}>
                {rsvpLine(e.myRsvp.status, e.myRsvp.headCount, e.myRsvp.waitlistPosition, t)}
              </Chip>
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}
