'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { inr } from '@/lib/money';
import { gateGuestParkingService as svc } from '@/services/parking.violations';
import type { GuestBoard, InsideEntry, VehicleClass } from '@/types/parking.violations';
import { GUEST_FEATURE, GUEST_LIMITS, clock, gateCheckInError, guestError, timeLeft } from './format';

const G = PERMISSIONS.gate.visitors;
const REFRESH_MS = 60_000;
type Banner = { tone: 'ok' | 'bad'; title: string; text?: string };
const BANNER = { ok: 'bg-[#dcefe5] text-[#14583a]', bad: 'bg-[#f6dcda] text-[#8a1d17]' };
const CLASS_LABEL: Record<VehicleClass, string> = { FOUR_WHEELER: 'Car', TWO_WHEELER: 'Two-wheeler' };

/**
 * 11.3 guard **Guest parking**: free guest slots, check-in from a visitor entry inside the gate (plate, guest name,
 * host flat, hours), active sessions with a countdown and overstay highlight, Check out. Never shows phones.
 */
export function GateGuestParkingScreen() {
  return (
    <Gate view={G.view} feature={GUEST_FEATURE.visitorParking} title="guest parking">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const canCheckIn = usePermission(G.create);
  const canCheckOut = usePermission(G.edit);
  const [cls, setCls] = useState<VehicleClass | ''>('');
  const board = useLoad(() => svc.board(cls || undefined), `guest-board-${cls}`);
  const [fresh, setFresh] = useState<GuestBoard | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [banner, setBanner] = useState<Banner | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkingIn, setCheckingIn] = useState(false);

  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      svc
        .board(cls || undefined, true)
        .then(setFresh)
        .catch(() => {});
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [cls]);
  const data = fresh ?? board.data;
  const refresh = () => {
    setFresh(null);
    board.reload();
  };

  const checkOut = async (id: number, slotCode: string) => {
    setBusy(`out-${id}`);
    setBanner(null);
    try {
      const r = await svc.checkOut(id);
      setBanner({
        tone: 'ok',
        title: `${slotCode} is free`,
        text:
          r.oneTimeChargePaise > 0
            ? `Overstay fee ${inr(r.oneTimeChargePaise)} billed to flat ${r.hostUnitLabel ?? ''}.`.trim()
            : undefined,
      });
      refresh();
    } catch (e) {
      setBanner({ tone: 'bad', title: guestError(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page>
      <PageHead
        title="Guest parking"
        sub="Park visitors in guest slots and check them out when they leave."
        actions={
          <Button variant="glass" size="sm" onClick={refresh}>
            Refresh
          </Button>
        }
      />
      {banner && (
        <div
          role={banner.tone === 'ok' ? 'status' : 'alert'}
          className={cx('mb-4 rounded-2xl px-4 py-4 text-center', BANNER[banner.tone])}
        >
          <p className="text-[20px] font-bold">{banner.title}</p>
          {banner.text && <p className="mt-1 text-[15px]">{banner.text}</p>}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Vehicle class" className="flex gap-1 rounded-full bg-white/50 p-1">
          {(['', 'FOUR_WHEELER', 'TWO_WHEELER'] as const).map(c => (
            <button
              key={c || 'all'}
              role="tab"
              aria-selected={cls === c}
              className={cx(
                'rounded-full px-3 py-1.5 text-[13px] font-semibold',
                cls === c ? 'bg-navy text-white' : 'text-ink',
              )}
              onClick={() => {
                setFresh(null);
                setCls(c);
              }}
            >
              {c ? CLASS_LABEL[c] + 's' : 'All'}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {canCheckIn && !checkingIn && (
          <Button className="h-12 text-[16px]" onClick={() => setCheckingIn(true)}>
            Park a guest
          </Button>
        )}
      </div>
      {checkingIn && data && (
        <CheckInCard
          board={data}
          onCancel={() => setCheckingIn(false)}
          onDone={b => {
            setBanner(b);
            if (b.tone === 'ok') {
              setCheckingIn(false);
              refresh();
            }
          }}
        />
      )}
      {board.loading && !data ? (
        <div className="skeleton h-40 w-full" />
      ) : board.error && !data ? (
        <ErrorState error={board.error} action={<Button onClick={refresh}>Try again</Button>} />
      ) : data ? (
        <>
          <Card title={`Free guest slots (${data.free.length})`} className="mb-4">
            {data.free.length === 0 ? (
              <EmptyState title="No guest slot is free" />
            ) : (
              <ul aria-label="Free guest slots" className="flex flex-wrap gap-2">
                {data.free.map(s => (
                  <li
                    key={s.id}
                    className="rounded-xl bg-[#dcefe5] px-3 py-2 text-[15px] font-bold text-[#14583a]"
                  >
                    {s.slotCode}
                    <span className="ml-1 text-[12px] font-normal">
                      {CLASS_LABEL[s.vehicleClass]}
                      {s.location ? ` · ${s.location}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Parked guests" className="mb-4">
            {data.active.length === 0 ? (
              <EmptyState title="No guests parked" />
            ) : (
              <ul aria-label="Parked guests" className="grid gap-2">
                {data.active.map(a => {
                  const left = timeLeft(a.guestEndsAt, now);
                  const over = a.overstay || left.over;
                  return (
                    <li
                      key={a.id}
                      className={cx(
                        'flex flex-wrap items-center gap-3 rounded-2xl p-3',
                        over ? 'bg-[#f6dcda]' : 'bg-white/60',
                      )}
                    >
                      <p className="w-[72px] shrink-0 text-[18px] font-bold">{a.slotCode}</p>
                      <div className="min-w-0 flex-1">
                        <p className="text-[16px] font-bold">{a.guestRegNo ?? 'No plate'}</p>
                        <p className="text-[13.5px] text-muted">
                          {a.guestName ?? 'Guest'} ·{' '}
                          {a.hostUnitLabel ? `Flat ${a.hostUnitLabel}` : 'Society guest'}
                        </p>
                      </div>
                      <span className={cx('text-[14px] font-bold', over ? 'text-bad' : 'text-muted')}>
                        {a.overstay && !left.over ? 'Overstay' : left.text}
                      </span>
                      {canCheckOut && (
                        <Button
                          size="sm"
                          loading={busy === `out-${a.id}`}
                          aria-label={`Check out ${a.slotCode}`}
                          onClick={() => void checkOut(a.id, a.slotCode)}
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
          <Card title="Booked for today">
            {data.bookingsToday.length === 0 ? (
              <EmptyState title="No bookings today" />
            ) : (
              <ul aria-label="Booked for today" className="grid gap-2">
                {data.bookingsToday.map(b => (
                  <li key={b.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                    <p className="w-[110px] shrink-0 text-[15px] font-bold tabular-nums">
                      {clock(b.guestStartsAt)}–{clock(b.guestEndsAt)}
                    </p>
                    <p className="min-w-0 flex-1 text-[14px]">
                      {b.slotCode} · {b.guestName ?? 'Guest'} · {b.guestRegNo ?? 'plate not given'} · Flat{' '}
                      {b.hostUnitLabel ?? '-'}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      ) : null}
    </Page>
  );
}

/** Check-in from a module 17 visitor entry inside the gate; a matching booking of today can be used. */
function CheckInCard({
  board,
  onCancel,
  onDone,
}: {
  board: GuestBoard;
  onCancel: () => void;
  onDone: (b: Banner) => void;
}) {
  const [q, setQ] = useState('');
  const inside = useLoad(() => svc.inside(q), `inside-${q.trim().length >= 2 ? q.trim() : ''}`);
  const [entry, setEntry] = useState<InsideEntry | null>(null);
  const [plate, setPlate] = useState('');
  const [name, setName] = useState('');
  const [hours, setHours] = useState('');
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('FOUR_WHEELER');
  const [slotId, setSlotId] = useState('');
  const [bookingId, setBookingId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const pickEntry = (e: InsideEntry) => {
    setEntry(e);
    setPlate((e.vehicleNumber ?? '').toUpperCase());
    setName(e.visitorName);
  };
  const free = board.free.filter(s => s.vehicleClass === vehicleClass);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!entry) return;
    const e: Record<string, string> = {};
    const p = plate.trim();
    if (p.length < GUEST_LIMITS.regNoMin || p.length > GUEST_LIMITS.regNoMax)
      e.plate = 'Enter the vehicle number.';
    const n = name.trim();
    if (n.length < GUEST_LIMITS.nameMin || n.length > GUEST_LIMITS.nameMax)
      e.name = 'Enter the guest’s name.';
    const h = Number(hours);
    if (hours && (!Number.isInteger(h) || h < 1)) e.hours = 'Enter whole hours.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const r = await svc.checkIn({
        visitorEntryId: entry.id,
        hostUnitId: entry.unitId,
        regNo: p,
        guestName: n,
        vehicleClass,
        ...(hours ? { hours: h } : {}),
        ...(bookingId ? { allotmentId: bookingId } : slotId ? { slotId: Number(slotId) } : {}),
      });
      onDone({
        tone: 'ok',
        title: `Park in ${r.slotCode}`,
        text: `${r.guestRegNo ?? p} · until ${clock(r.guestEndsAt)}`,
      });
    } catch (err) {
      onDone({ tone: 'bad', title: gateCheckInError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Park a guest" className="mb-4">
      {!entry ? (
        <>
          <Input
            label="Find the visitor inside"
            hint="Name or the last 4 digits of the mobile."
            value={q}
            onChange={e => setQ(e.target.value)}
          />
          {inside.loading ? (
            <div className="skeleton h-16 w-full" />
          ) : inside.error ? (
            <ErrorState error={inside.error} action={<Button onClick={inside.reload}>Try again</Button>} />
          ) : !inside.data?.length ? (
            <EmptyState title="No visitor inside" text="Record the visitor’s entry first." />
          ) : (
            <ul aria-label="Visitors inside" className="grid gap-2">
              {inside.data.map(v => (
                <li key={v.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-2xl bg-white/60 p-3 text-left hover:bg-white/80"
                    onClick={() => pickEntry(v)}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold">{v.visitorName}</span>
                      <span className="block text-[13px] text-muted">
                        {v.unitLabel ? `Flat ${v.unitLabel}` : 'Society'} ·{' '}
                        {v.vehicleNumber ?? 'no vehicle noted'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 flex justify-end">
            <Button variant="glass" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </>
      ) : (
        <form onSubmit={submit} aria-label="Guest check-in" noValidate>
          <p className="mb-3 text-[14px]">
            <b>{entry.visitorName}</b> · {entry.unitLabel ? `Flat ${entry.unitLabel}` : 'Society guest'}{' '}
            <Button size="xs" variant="ghost" onClick={() => setEntry(null)}>
              Change
            </Button>
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              label="Vehicle number"
              required
              value={plate}
              maxLength={GUEST_LIMITS.regNoMax}
              autoCapitalize="characters"
              error={errors.plate}
              onChange={e => setPlate(e.target.value.toUpperCase())}
            />
            <Input
              label="Guest name"
              required
              value={name}
              maxLength={GUEST_LIMITS.nameMax}
              error={errors.name}
              onChange={e => setName(e.target.value)}
            />
            <Select
              label="Vehicle"
              value={vehicleClass}
              onChange={e => {
                setVehicleClass(e.target.value as VehicleClass);
                setSlotId('');
              }}
              options={[
                { value: 'FOUR_WHEELER', label: 'Car' },
                { value: 'TWO_WHEELER', label: 'Two-wheeler' },
              ]}
            />
            <Input
              label="Hours (optional)"
              hint="Empty uses the society’s longest stay."
              inputMode="numeric"
              value={hours}
              error={errors.hours}
              onChange={e => setHours(e.target.value.replace(/\D/g, ''))}
            />
          </div>
          {board.bookingsToday.length > 0 && (
            <Select
              label="Booked by a flat (optional)"
              value={bookingId ? String(bookingId) : ''}
              onChange={e => setBookingId(e.target.value ? Number(e.target.value) : null)}
              options={[
                { value: '', label: 'No booking' },
                ...board.bookingsToday.map(b => ({
                  value: String(b.id),
                  label: `${b.slotCode} · ${b.guestName ?? 'Guest'} · Flat ${b.hostUnitLabel ?? '-'} · ${clock(b.guestStartsAt)}`,
                })),
              ]}
            />
          )}
          {!bookingId && (
            <Select
              label="Slot"
              value={slotId}
              onChange={e => setSlotId(e.target.value)}
              options={[
                { value: '', label: free.length ? 'First free slot' : 'No free slot of this kind' },
                ...free.map(s => ({ value: String(s.id), label: s.slotCode })),
              ]}
            />
          )}
          <div className="flex justify-end gap-2">
            <Button variant="glass" onClick={onCancel} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" loading={busy}>
              Check in
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
