'use client';
import { useMemo, useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Button } from '@/components/ui/Button';
import { cx } from '@/components/ui/cx';
import { useLoad } from '@/hooks/useLoad';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import type { CalendarBlackout, CalendarBooking, CalendarLane } from '@/types/amenities';
import { CAL_COLOUR, SOCIETY_EVENT_COLOUR, STATUS_LABEL, isPlanError, plainError } from './format';

/** Blackouts are striped grey (spec 11.3). */
export const STRIPES =
  'repeating-linear-gradient(135deg, rgba(20,35,44,0.16) 0 6px, rgba(20,35,44,0.05) 6px 12px)';

/** Monday of the week of `ymd`. */
export function mondayOf(ymd: string): string {
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return addDaysIST(ymd, -((dow + 6) % 7));
}

const dayStart = (ymd: string) => Date.parse(`${ymd}T00:00:00+05:30`);

/** "17:00" in India time. */
export function hhmm(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Kolkata',
  });
}

const dayHead = (ymd: string) =>
  new Date(`${ymd}T00:00:00+05:30`).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Kolkata',
  });

/** Bookings starting on `ymd` (India time) for one lane. */
export function bookingsOn(list: CalendarBooking[], amenityId: number, ymd: string) {
  return list
    .filter(b => b.amenityId === amenityId && todayIST(new Date(b.startAt)) === ymd)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** Blackouts of the lane (or society-wide) overlapping `ymd`. */
export function blackoutsOn(list: CalendarBlackout[], amenityId: number, ymd: string) {
  const s = dayStart(ymd);
  const e = s + 86_400_000;
  return list.filter(
    b =>
      (b.amenityId == null || b.amenityId === amenityId) &&
      Date.parse(b.startAt) < e &&
      Date.parse(b.endAt) > s,
  );
}

const LEGEND: { label: string; cls?: string; striped?: boolean }[] = [
  { label: 'Held', cls: CAL_COLOUR.HELD },
  { label: 'Pending approval', cls: CAL_COLOUR.PENDING_APPROVAL },
  { label: 'Confirmed', cls: CAL_COLOUR.CONFIRMED },
  { label: 'Checked in', cls: CAL_COLOUR.CHECKED_IN },
  { label: 'Society event', cls: SOCIETY_EVENT_COLOUR },
  { label: 'Blackout', striped: true },
];

/** Admin bookings calendar (spec 11.3): week view, one lane per amenity; one day on a phone. */
export function BookingCalendar({
  initialDate,
  canCreate,
  onOpen,
  onBook,
  reloadKey = 0,
}: {
  initialDate?: string;
  canCreate: boolean;
  onOpen: (bookingId: number) => void;
  onBook: (amenityId: number, date: string) => void;
  reloadKey?: number;
}) {
  const phone = useIsPhone();
  const [anchor, setAnchor] = useState(initialDate ?? todayIST());
  const monday = mondayOf(anchor);
  const days = useMemo(
    () => (phone ? [anchor] : Array.from({ length: 7 }, (_, i) => addDaysIST(monday, i))),
    [phone, anchor, monday],
  );
  const from = days[0];
  const to = days[days.length - 1];
  const step = phone ? 1 : 7;

  // The lanes come with the calendar (8.6): `amenities.bookings.view` is enough, so the Accountant, who cannot
  // list amenities (`amenities.amenities.view`), still sees it (spec 18 section 2.1).
  const cal = useLoad(() => amenitiesAdminService.calendar({ from, to }), `cal-${from}-${to}-${reloadKey}`);
  const error = cal.error;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="glass"
            aria-label={phone ? 'Previous day' : 'Previous week'}
            onClick={() => setAnchor(addDaysIST(anchor, -step))}
          >
            ‹
          </Button>
          <Button size="sm" variant="glass" onClick={() => setAnchor(todayIST())}>
            Today
          </Button>
          <Button
            size="sm"
            variant="glass"
            aria-label={phone ? 'Next day' : 'Next week'}
            onClick={() => setAnchor(addDaysIST(anchor, step))}
          >
            ›
          </Button>
          <span className="ml-2 text-[14px] font-semibold" data-testid="cal-range">
            {phone ? dayHead(from) : `${dayHead(from)} – ${dayHead(to)}`}
          </span>
        </div>
        <ul aria-label="Legend" className="flex flex-wrap gap-2 text-[12px]">
          {LEGEND.map(l => (
            <li key={l.label} className="flex items-center gap-1">
              <span
                aria-hidden="true"
                className={cx('inline-block h-3 w-3 rounded border', l.cls)}
                style={l.striped ? { backgroundImage: STRIPES } : undefined}
              />
              {l.label}
            </li>
          ))}
        </ul>
      </div>
      {error != null ? (
        isPlanError(error) ? (
          <PlanLocked title="Amenity bookings" />
        ) : (
          <ErrorState
            error={plainError(error)}
            action={
              <Button size="sm" onClick={cal.reload}>
                Try again
              </Button>
            }
          />
        )
      ) : cal.loading || !cal.data ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-16 w-full" data-testid="skeleton-row" />
          ))}
        </div>
      ) : cal.data.amenities.length === 0 ? (
        <p className="py-6 text-center text-[14px] text-muted">
          No active amenities. Add one to see bookings here.
        </p>
      ) : (
        <Grid
          lanes={cal.data.amenities}
          days={days}
          bookings={cal.data.bookings}
          blackouts={cal.data.blackouts}
          canCreate={canCreate}
          onOpen={onOpen}
          onBook={onBook}
        />
      )}
    </div>
  );
}

function Grid({
  lanes,
  days,
  bookings,
  blackouts,
  canCreate,
  onOpen,
  onBook,
}: {
  lanes: CalendarLane[];
  days: string[];
  bookings: CalendarBooking[];
  blackouts: CalendarBlackout[];
  canCreate: boolean;
  onOpen: (id: number) => void;
  onBook: (amenityId: number, date: string) => void;
}) {
  const today = todayIST();
  return (
    <div className="overflow-x-auto">
      <table className={cx('w-full table-fixed text-[13px]', days.length > 1 && 'min-w-[900px]')}>
        <caption className="sr-only">Bookings calendar</caption>
        <thead>
          <tr className="border-b border-[var(--line)] text-[12px] text-muted">
            <th scope="col" className="w-[140px] px-2 py-2 text-left font-semibold">
              Amenity
            </th>
            {days.map(d => (
              <th
                key={d}
                scope="col"
                className={cx('px-1 py-2 text-left font-semibold', d === today && 'text-navy')}
              >
                {dayHead(d)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lanes.map(a => (
            <tr
              key={a.id}
              className="border-b border-[var(--line)] align-top last:border-0"
              data-testid="cal-lane"
            >
              <th scope="row" className="px-2 py-2 text-left font-semibold">
                {a.name}
              </th>
              {days.map(d => {
                const bs = bookingsOn(bookings, a.id, d);
                const bos = blackoutsOn(blackouts, a.id, d);
                return (
                  <td key={d} className="px-1 py-1.5">
                    <div className="flex min-h-[56px] flex-col gap-1">
                      {bos.map(b => (
                        <div
                          key={`bo-${b.id}`}
                          data-testid="cal-blackout"
                          title={b.title}
                          className="rounded-lg border border-[#b9b3a6] px-1.5 py-1 text-[12px] text-ink-2"
                          style={{ backgroundImage: STRIPES }}
                        >
                          <span className="block truncate font-semibold">{b.title}</span>
                          <span className="block">
                            {hhmm(b.startAt)}–{hhmm(b.endAt)}
                          </span>
                        </div>
                      ))}
                      {bs.map(b => (
                        <button
                          key={b.id}
                          type="button"
                          data-testid="cal-booking"
                          onClick={() => onOpen(b.id)}
                          aria-label={`${b.bookingNo} ${b.bookedFor === 'SOCIETY' ? 'Society event' : (b.unitLabel ?? '')} ${STATUS_LABEL[b.status] ?? b.status}`}
                          className={cx(
                            'rounded-lg border px-1.5 py-1 text-left text-[12px]',
                            b.bookedFor === 'SOCIETY'
                              ? SOCIETY_EVENT_COLOUR
                              : (CAL_COLOUR[b.status] ?? 'border-[#b9b3a6] bg-white'),
                          )}
                        >
                          <span className="block font-semibold">
                            {hhmm(b.startAt)}–{hhmm(b.endAt)}
                          </span>
                          <span className="block truncate">
                            {b.bookedFor === 'SOCIETY' ? 'Society event' : (b.unitLabel ?? '-')}
                          </span>
                        </button>
                      ))}
                      {canCreate && a.status === 'ACTIVE' && d >= today && (
                        <button
                          type="button"
                          onClick={() => onBook(a.id, d)}
                          aria-label={`Book ${a.name} on ${dayHead(d)}`}
                          className="rounded-lg border border-dashed border-[var(--line)] py-1 text-[12px] text-muted hover:bg-white/60"
                        >
                          +
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
