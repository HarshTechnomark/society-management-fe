'use client';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { amenitiesResidentService as svc } from '@/services/amenitiesResident.service';
import type { Availability, AvailabilitySlot, MyAmenity, QuoteInput } from '@/types/amenities';
import { DurationTimeline } from './DurationTimeline';
import { ReviewSheet } from './ReviewSheet';
import {
  SLOT_TEXT,
  TYPE_LABEL,
  bookable,
  clockIST,
  dayText,
  notEligibleText,
  plainAmenityError,
  rateText,
  taken,
} from './format';
import {
  DEFAULT_MAX_NIGHTS,
  freeLengths,
  freeStarts,
  lengthText,
  nightsFrom,
  pickerRules,
  toHHMM,
  toMin,
  type PickerRules,
} from './slots';
import { useMyUnits } from './useMyUnits';

const STRIP_DAYS = 14;
const NIGHT_DAYS = 31;
const REFRESH_MS = 30_000;

/** Spec 11.5 amenity detail and slot picker: date strip, slot grid / free-duration times / nights, headcount, guests. */
export function AmenityDetailScreen({ id, unitId: wantUnit }: { id: number; unitId?: number }) {
  return (
    <Gate view={PERMISSIONS.resident.amenities.view} title="Amenities">
      <Inner id={id} wantUnit={wantUnit} />
    </Gate>
  );
}

const SLOT_TONE: Record<string, string> = {
  AVAILABLE: 'bg-[#dcefe5] text-[#14583a] hover:bg-[#c9e6d6]',
  FEW_LEFT: 'bg-[#f6e6c9] text-[#6f4200] hover:bg-[#f0dbb4]',
  FULL: 'bg-[rgba(20,35,44,0.08)] text-muted',
  BOOKED: 'bg-[rgba(20,35,44,0.08)] text-muted',
  SOCIETY_EVENT: 'bg-[rgba(201,169,97,0.3)] text-gold-ink',
};

function slotSub(s: AvailabilitySlot): string {
  if (s.mine) return 'Your booking';
  if (s.state === 'FEW_LEFT' && s.remaining !== null) return `${s.remaining} left`;
  if ((s.state === 'BLACKOUT' || s.state === 'CLOSED') && s.title) return `Closed: ${s.title}`;
  if (s.state === 'BOOKED' && s.unitLabel) return `Booked · ${s.unitLabel}`;
  return SLOT_TEXT[s.state] ?? s.state;
}

type Pick =
  | { kind: 'SLOT'; slot: AvailabilitySlot }
  | { kind: 'FREE'; start: string; minutes: number }
  | { kind: 'NIGHTS'; date: string; nights: number };

function Inner({ id, wantUnit }: { id: number; wantUnit?: number }) {
  const { units } = useMyUnits();
  const unitId =
    (wantUnit && units.some(u => u.unitId === wantUnit) ? wantUnit : units[0]?.unitId) ?? wantUnit;
  const list = useLoad(() => svc.amenities(unitId), `my-amenities-${unitId ?? 0}`);
  const amenity = list.data?.find(a => a.id === id) ?? null;
  if (list.loading)
    return (
      <Page>
        <div className="skeleton h-60 w-full" />
      </Page>
    );
  if (list.error || !amenity)
    return (
      <Page>
        <ErrorState
          error={list.error ? plainAmenityError(list.error) : undefined}
          title={list.error ? 'Something went wrong' : 'This amenity is not available'}
          action={
            <Link href="/resident/amenities" className={buttonClasses('glass', 'sm')}>
              All amenities
            </Link>
          }
        />
      </Page>
    );
  return <Picker amenity={amenity} unitId={unitId ?? null} />;
}

function Picker({ amenity: a, unitId }: { amenity: MyAmenity; unitId: number | null }) {
  const canBook = usePermission(PERMISSIONS.resident.amenities.create);
  const waitlistPlan = useFeature('amenities.waitlist_with_auto_promotion');
  const today = todayIST();
  const nightly = a.slotModel === 'NIGHTLY';
  const [date, setDate] = useState(today);
  const [pick, setPick] = useState<Pick | null>(null);
  const [headcount, setHeadcount] = useState(1);
  const [guests, setGuests] = useState(false);
  const [review, setReview] = useState<{ input: QuoteInput; waitlist: boolean } | null>(null);
  // the booking window from the list item; the availability response may tighten the rules below
  const listRules = pickerRules(a);
  const from = nightly ? today : date;
  const days = nightly ? Math.min(NIGHT_DAYS, listRules.maxAdvanceDays + 1) : 1;
  const key = `${a.id}|${from}|${days}|${unitId ?? 0}`;
  const avail = useLoad(() => svc.availability(a.id, { from, days, unitId: unitId ?? undefined }), key);
  // quiet refresh every 30 seconds so a slot taken by someone else shows without reloading (spec: live updates)
  const [fresh, setFresh] = useState<{ key: string; data: Availability } | null>(null);
  useEffect(() => {
    const t = setInterval(() => {
      svc
        .availability(a.id, { from, days, unitId: unitId ?? undefined }, true)
        .then(data => setFresh({ key, data }))
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [a.id, from, days, unitId, key]);
  const data = fresh?.key === key ? fresh.data : avail.data;
  const day = data?.days?.find(d => d.date === date) ?? data?.days?.[0] ?? null;
  const rules = useMemo(() => pickerRules(a, data), [a, data]);
  const maxHead = rules.maxHeadcount;
  const stripDays = Math.min(STRIP_DAYS, rules.maxAdvanceDays + 1);
  // earliest start the minimum notice allows, as a local date and minutes of that day
  const now = new Date();
  const earliest = new Date(now.getTime() + rules.minNoticeMinutes * 60_000);
  const earliestDate = todayIST(earliest);
  // a start exactly `minNoticeMinutes` ahead is allowed; with no notice a start at the current minute has passed
  const earliestSec = toMin(clockIST(earliest.toISOString())) * 60 + earliest.getUTCSeconds();
  const earliestMin =
    rules.minNoticeMinutes > 0 ? Math.ceil(earliestSec / 60) - 1 : Math.floor(earliestSec / 60);
  const guestAllowed = a.guestRatePaise !== null;

  const choose = (p: Pick | null) => setPick(p);
  const changeDate = (d: string) => {
    setDate(d);
    setPick(null);
  };

  const inputFor = (p: Pick): QuoteInput => {
    const base = {
      amenityId: a.id,
      ...(unitId ? { unitId } : {}),
      headcount: headcountShown,
      ...(guestAllowed && guests ? { isForGuests: true } : {}),
    };
    if (p.kind === 'SLOT') return { ...base, date, startTime: p.slot.start, endTime: p.slot.end };
    if (p.kind === 'FREE')
      return { ...base, date, startTime: p.start, endTime: toHHMM(toMin(p.start) + p.minutes) };
    return { ...base, date: p.date, nights: p.nights };
  };
  const pickTaken = pick?.kind === 'SLOT' && taken(pick.slot.state);
  // starts at or before this minute of `date` are too soon (the clock plus the minimum notice)
  const nowMin = date < earliestDate ? 1440 : date === earliestDate ? earliestMin : null;
  const headcountShown = Math.min(headcount, maxHead);

  return (
    <Page>
      <PageHead
        title={a.name}
        sub={`${TYPE_LABEL[a.amenityType] ?? a.amenityType}${a.location?.pathLabel ? ` · ${a.location.pathLabel}` : ''}`}
        actions={
          <Link href="/resident/amenities" className={buttonClasses('glass', 'sm')}>
            All amenities
          </Link>
        }
      />
      {a.coverPhotoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={a.coverPhotoUrl}
          alt={`Photo of ${a.name}`}
          className="mb-3 max-h-56 w-full rounded-2xl object-cover"
        />
      )}
      <div className="mb-3 flex flex-wrap gap-1.5">
        <Chip tone="neutral">{rateText(a)}</Chip>
        {a.requiresApproval && <Chip tone="info">Needs approval</Chip>}
        {a.depositPaise > 0 && <Chip tone="gold">Deposit {inr(a.depositPaise)}</Chip>}
        {a.bookingMode === 'SHARED' && <Chip>Up to {a.capacity} people at a time</Chip>}
      </div>
      {a.description && <p className="mb-3 text-[14px] text-muted">{a.description}</p>}
      {!a.eligible && (
        <EmptyState
          title="You cannot book this amenity"
          text={a.notEligibleText ?? notEligibleText(a.notEligibleReason)}
        />
      )}
      {a.eligible && (
        <Card>
          {!nightly && (
            <div role="group" aria-label="Date" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1">
              {Array.from({ length: stripDays }, (_, i) => addDaysIST(today, i)).map(d => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === date}
                  onClick={() => changeDate(d)}
                  className={cx(
                    'shrink-0 rounded-2xl px-3 py-2 text-center text-[13px] font-semibold',
                    d === date ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 hover:bg-white/90',
                  )}
                >
                  {dayText(d)}
                </button>
              ))}
            </div>
          )}
          {avail.loading && !data ? (
            <div className="skeleton h-32 w-full" />
          ) : avail.error && !data ? (
            <ErrorState
              error={plainAmenityError(avail.error)}
              action={<Button onClick={avail.reload}>Try again</Button>}
            />
          ) : nightly ? (
            <NightsPicker
              data={data}
              pick={pick}
              choose={choose}
              rules={rules}
              tooSoon={d =>
                d < earliestDate ||
                (d === earliestDate && !!rules.checkInTime && toMin(rules.checkInTime) <= earliestMin)
              }
            />
          ) : !day || day.closed ? (
            <EmptyState
              title="Closed on this day"
              text={day?.blackouts[0]?.title ? `Closed: ${day.blackouts[0].title}` : 'Pick another date.'}
            />
          ) : a.slotModel === 'FREE_DURATION' ? (
            <FreePicker day={day} nowMin={nowMin} pick={pick} choose={choose} rules={rules} />
          ) : (
            <ul aria-label="Slots" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {(day.slots ?? []).map(s => {
                const selectable =
                  bookable(s.state) || (taken(s.state) && waitlistPlan && a.waitlistEnabled && !s.mine);
                const on = pick?.kind === 'SLOT' && pick.slot.start === s.start;
                return (
                  <li key={`${s.start}-${s.end}`}>
                    <button
                      type="button"
                      disabled={!selectable || !canBook}
                      aria-pressed={on}
                      onClick={() => choose({ kind: 'SLOT', slot: s })}
                      className={cx(
                        'w-full rounded-2xl px-3 py-2.5 text-left disabled:cursor-not-allowed',
                        SLOT_TONE[s.state] ?? 'bg-[rgba(20,35,44,0.05)] text-muted',
                        on && 'ring-2 ring-navy',
                      )}
                    >
                      <span className="block text-[14.5px] font-bold tabular-nums">
                        {s.label ?? `${s.start}–${s.end}`}
                      </span>
                      <span className="block text-[12.5px]">{slotSub(s)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {canBook && (
            <div className="mt-4 grid gap-3 border-t border-[var(--line)] pt-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[14px] font-semibold" id="hc-label">
                  People
                </span>
                <div className="flex items-center gap-2" role="group" aria-labelledby="hc-label">
                  <Button
                    size="sm"
                    variant="glass"
                    aria-label="Fewer people"
                    disabled={headcountShown <= 1}
                    onClick={() => setHeadcount(h => Math.max(1, Math.min(maxHead, h) - 1))}
                  >
                    −
                  </Button>
                  <span className="w-8 text-center text-[16px] font-bold tabular-nums" aria-live="polite">
                    {headcountShown}
                  </span>
                  <Button
                    size="sm"
                    variant="glass"
                    aria-label="More people"
                    disabled={headcountShown >= maxHead}
                    onClick={() => setHeadcount(h => Math.min(maxHead, h + 1))}
                  >
                    +
                  </Button>
                </div>
              </div>
              {guestAllowed && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[14px]">
                    For guests{a.guestRatePaise ? ` (guest rate ${inr(a.guestRatePaise)})` : ''}
                  </span>
                  <Switch checked={guests} onChange={setGuests} label="For guests" />
                </div>
              )}
              <Button
                block
                disabled={!pick}
                onClick={() => pick && setReview({ input: inputFor(pick), waitlist: !!pickTaken })}
              >
                {pickTaken ? 'Join waitlist' : 'Review booking'}
              </Button>
            </div>
          )}
        </Card>
      )}
      {review && (
        <ReviewSheet
          amenity={a}
          input={review.input}
          joinWaitlist={review.waitlist}
          onClose={() => setReview(null)}
          onBooked={() => {
            setPick(null);
            avail.reload();
          }}
        />
      )}
    </Page>
  );
}

function FreePicker({
  day,
  nowMin,
  pick,
  choose,
  rules,
}: {
  day: NonNullable<Availability['days']>[number];
  nowMin: number | null;
  pick: Pick | null;
  choose: (p: Pick | null) => void;
  rules: PickerRules;
}) {
  const starts = freeStarts(day, nowMin, rules);
  const start = pick?.kind === 'FREE' ? pick.start : '';
  const lengths = start ? freeLengths(day, start, rules) : [];
  return (
    <div className="grid gap-3">
      <p className="text-[13.5px] text-muted">
        Open {(day.open ?? []).map(o => `${o.start}–${o.end}`).join(', ') || 'no hours'}
      </p>
      {(day.busy ?? []).length > 0 && (
        <ul aria-label="Busy times" className="flex flex-wrap gap-1.5">
          {(day.busy ?? []).map(b => (
            <li key={`${b.startAt}-${b.endAt}`}>
              <Chip tone={b.kind === 'BLACKOUT' ? 'bad' : b.kind === 'SOCIETY_EVENT' ? 'gold' : 'neutral'}>
                {clockIST(b.startAt)}–{clockIST(b.endAt)}{' '}
                {b.kind === 'BLACKOUT'
                  ? `Closed${b.title ? `: ${b.title}` : ''}`
                  : b.kind === 'SOCIETY_EVENT'
                    ? 'Society event'
                    : `Booked${b.unitLabel ? ` · ${b.unitLabel}` : ''}`}
              </Chip>
            </li>
          ))}
        </ul>
      )}
      {starts.length === 0 ? (
        <EmptyState title="No free time left" text="Pick another date." />
      ) : (
        <>
          <DurationTimeline
            day={day}
            nowMin={nowMin}
            value={pick?.kind === 'FREE' ? { start: pick.start, minutes: pick.minutes } : null}
            onChange={r => choose(r ? { kind: 'FREE', ...r } : null)}
            rules={rules}
          />
          <div className="grid grid-cols-2 gap-2">
            <Select
              label="Start"
              value={start}
              onChange={e => {
                const s = e.target.value;
                const ls = s ? freeLengths(day, s, rules) : [];
                choose(ls.length ? { kind: 'FREE', start: s, minutes: ls.includes(60) ? 60 : ls[0] } : null);
              }}
              options={[{ value: '', label: 'Choose' }, ...starts.map(s => ({ value: s, label: s }))]}
            />
            <Select
              label="For"
              value={pick?.kind === 'FREE' ? String(pick.minutes) : ''}
              disabled={!start}
              onChange={e => choose({ kind: 'FREE', start, minutes: Number(e.target.value) })}
              options={lengths.map(m => ({ value: String(m), label: lengthText(m) }))}
            />
          </div>
        </>
      )}
    </div>
  );
}

function NightsPicker({
  data,
  pick,
  choose,
  rules,
  tooSoon,
}: {
  data: Availability | null;
  pick: Pick | null;
  choose: (p: Pick | null) => void;
  rules: PickerRules;
  tooSoon: (date: string) => boolean;
}) {
  const nights = data?.nights ?? [];
  const sel = pick?.kind === 'NIGHTS' ? pick : null;
  const most = sel ? nightsFrom(nights, sel.date, rules.maxNights) : 0;
  const counts = Array.from(
    { length: Math.max(0, most - rules.minNights + 1) },
    (_, i) => rules.minNights + i,
  );
  const times = [
    rules.checkInTime && `Check-in ${rules.checkInTime}`,
    rules.checkOutTime && `check-out ${rules.checkOutTime}`,
  ].filter(Boolean);
  const stay =
    rules.minNights > 1 || rules.maxNights < DEFAULT_MAX_NIGHTS
      ? rules.minNights === rules.maxNights
        ? `${rules.minNights} night${rules.minNights > 1 ? 's' : ''} only`
        : `${rules.minNights} to ${rules.maxNights} nights`
      : '';
  return (
    <div className="grid gap-3">
      {(times.length > 0 || stay) && (
        <p className="text-[13.5px] text-muted">{[times.join(', '), stay].filter(Boolean).join(' · ')}</p>
      )}
      <ul aria-label="Check-in date" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {nights.map(n => {
          // a check-in date needs room for the shortest stay and enough notice
          const ok =
            bookable(n.state) &&
            !tooSoon(n.date) &&
            nightsFrom(nights, n.date, rules.maxNights) >= rules.minNights;
          const on = sel?.date === n.date;
          return (
            <li key={n.date}>
              <button
                type="button"
                disabled={!ok}
                aria-pressed={on}
                onClick={() => choose({ kind: 'NIGHTS', date: n.date, nights: rules.minNights })}
                className={cx(
                  'w-full rounded-2xl px-2 py-2 text-center text-[13px] disabled:cursor-not-allowed',
                  SLOT_TONE[n.state] ?? 'bg-[rgba(20,35,44,0.05)] text-muted',
                  on && 'ring-2 ring-navy',
                )}
              >
                <span className="block font-bold">{dayText(n.date)}</span>
                <span className="block text-[12px]">
                  {n.title && (n.state === 'BLACKOUT' || n.state === 'CLOSED')
                    ? `Closed: ${n.title}`
                    : SLOT_TEXT[n.state]}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {sel && (
        <Select
          label="Nights"
          value={String(sel.nights)}
          onChange={e => choose({ ...sel, nights: Number(e.target.value) })}
          options={counts.map(c => ({ value: String(c), label: `${c} night${c > 1 ? 's' : ''}` }))}
        />
      )}
    </div>
  );
}
