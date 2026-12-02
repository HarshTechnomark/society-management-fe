'use client';
import { useEffect, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { parkingGuestService as svc } from '@/services/parking.violations';
import type { GuestSession } from '@/types/parking.violations';
import { GUEST_FEATURE, GUEST_STATUS_CHIP, clock, dayClock, guestError, timeLeft } from './format';

const S = PERMISSIONS.parking.slots;
const HISTORY_PAGE = 20;

/**
 * 11.1 admin **Guest parking** tab (FE-C). Self-contained: FE-A's `(admin)/parking` shell renders it as the
 * "Guest parking" tab. Parked now (time left, overstay in red, Check out), today's bookings, history.
 */
export function GuestParkingTab() {
  return (
    <Gate view={S.view} feature={GUEST_FEATURE.visitorParking} readable title="guest parking">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const today = todayIST();
  const summary = useLoad(() => svc.summary().catch(() => null), 'guest-summary');
  const active = useLoad(
    () => svc.list({ status: ['ACTIVE'], sortBy: 'guestEndsAt', sortOrder: 'asc', limit: 100 }),
    'guest-active',
  );
  const booked = useLoad(
    () => svc.list({ status: ['SCHEDULED'], from: today, to: today, sortOrder: 'asc', limit: 100 }),
    `guest-today-${today}`,
  );
  const [page, setPage] = useState(1);
  const history = useLoad(
    () => svc.list({ status: ['ENDED', 'CANCELLED'], sortOrder: 'desc', page, limit: HISTORY_PAGE }),
    `guest-history-${page}`,
  );
  const canEdit = usePermission(S.edit);
  const writable = useFeature(GUEST_FEATURE.visitorParking);
  const [busy, setBusy] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const toast = useToast();
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const checkOut = async (g: GuestSession) => {
    setBusy(g.id);
    try {
      const r = await svc.checkOut(g.id, g.version);
      toast.show(
        r.oneTimeChargePaise > 0
          ? `Checked out. Overstay fee ${inr(r.oneTimeChargePaise)} billed to ${r.hostUnitLabel ?? 'the flat'}.`
          : 'Checked out',
        'success',
      );
      active.reload();
      history.reload();
      summary.reload();
    } catch (e) {
      toast.show(guestError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  if (summary.data && summary.data.total === 0)
    return <EmptyState title="No guest slots." text="Mark slots with usage Guest in Slots." />;

  const pages = history.data?.pagination?.totalPages ?? 1;
  return (
    <div className="grid gap-4">
      {summary.data && (
        <div className="grid grid-cols-3 gap-2" aria-label="Guest slots">
          <Tile label="Guest slots" value={summary.data.total} />
          <Tile label="In use" value={summary.data.occupied} />
          <Tile label="Free" value={Math.max(0, summary.data.total - summary.data.occupied)} />
        </div>
      )}
      <Card title="Parked now">
        {active.loading ? (
          <div className="skeleton h-20 w-full" />
        ) : active.error ? (
          <ErrorState error={active.error} action={<Button onClick={active.reload}>Try again</Button>} />
        ) : !active.data?.items.length ? (
          <EmptyState title="No guests parked" />
        ) : (
          <ul aria-label="Parked now" className="grid gap-2">
            {active.data.items.map(g => {
              const left = timeLeft(g.guestEndsAt, now);
              return (
                <li
                  key={g.id}
                  className={cx(
                    'flex flex-wrap items-center gap-3 rounded-2xl p-3',
                    left.over ? 'bg-[#f6dcda]' : 'bg-white/60',
                  )}
                >
                  <p className="w-[72px] shrink-0 text-[17px] font-bold">{g.slotCode}</p>
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold">
                      {g.guestName ?? 'Guest'} · {g.guestRegNo ?? 'No plate'}
                    </p>
                    <p className="text-[13px] text-muted">
                      {g.hostUnitLabel ? `Flat ${g.hostUnitLabel}` : 'Society guest'} · in{' '}
                      {clock(g.guestCheckedInAt)}
                      {' · until '}
                      {clock(g.guestEndsAt)}
                    </p>
                  </div>
                  <span className={cx('text-[13px] font-semibold', left.over ? 'text-bad' : 'text-muted')}>
                    {left.text}
                  </span>
                  {canEdit && writable && (
                    <Button
                      size="sm"
                      loading={busy === g.id}
                      aria-label={`Check out ${g.slotCode}`}
                      onClick={() => void checkOut(g)}
                    >
                      Check out
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="Today’s bookings">
        {booked.loading ? (
          <div className="skeleton h-16 w-full" />
        ) : booked.error ? (
          <ErrorState error={booked.error} action={<Button onClick={booked.reload}>Try again</Button>} />
        ) : !booked.data?.items.length ? (
          <EmptyState title="No bookings today" />
        ) : (
          <ul aria-label="Today’s bookings" className="grid gap-2">
            {booked.data.items.map(g => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                <p className="w-[110px] shrink-0 text-[15px] font-bold tabular-nums">
                  {clock(g.guestStartsAt)}–{clock(g.guestEndsAt)}
                </p>
                <p className="min-w-0 flex-1 text-[14px]">
                  {g.guestName ?? 'Guest'} · {g.guestRegNo ?? 'plate not given'} · Flat{' '}
                  {g.hostUnitLabel ?? '-'}
                </p>
                <Chip tone="info">{`Slot ${g.slotCode}`}</Chip>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card title="History">
        {history.loading ? (
          <div className="skeleton h-16 w-full" />
        ) : history.error ? (
          <ErrorState error={history.error} action={<Button onClick={history.reload}>Try again</Button>} />
        ) : !history.data?.items.length ? (
          <EmptyState title="No guest parking yet" />
        ) : (
          <ul aria-label="Guest parking history" className="grid gap-2">
            {history.data.items.map(g => {
              const [label, tone] = GUEST_STATUS_CHIP[g.status];
              return (
                <li
                  key={g.id}
                  className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3 text-[14px]"
                >
                  <p className="w-[72px] shrink-0 font-bold">{g.slotCode}</p>
                  <p className="min-w-0 flex-1">
                    {g.guestName ?? 'Guest'} · {g.guestRegNo ?? '-'} ·{' '}
                    {g.hostUnitLabel ? `Flat ${g.hostUnitLabel}` : 'Society'} ·{' '}
                    {dayClock(g.guestCheckedInAt ?? g.guestStartsAt)}
                    {g.guestCheckedOutAt ? ` to ${clock(g.guestCheckedOutAt)}` : ''}
                  </p>
                  {g.oneTimeChargePaise > 0 && <Chip tone="warn">{`Fee ${inr(g.oneTimeChargePaise)}`}</Chip>}
                  <Chip tone={tone}>{label}</Chip>
                </li>
              );
            })}
          </ul>
        )}
        {pages > 1 && (
          <div className="mt-3 flex items-center justify-center gap-2 text-[13px]">
            <Button size="xs" variant="glass" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              Previous
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button size="xs" variant="glass" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="glass p-3 text-center">
      <p className="text-[22px] font-bold tabular-nums">{value}</p>
      <p className="text-[12.5px] text-muted">{label}</p>
    </div>
  );
}
