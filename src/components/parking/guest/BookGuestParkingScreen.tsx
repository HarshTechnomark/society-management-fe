'use client';
import { useState, type FormEvent } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { meGuestParkingService as svc } from '@/services/parking.violations';
import type { GuestSession, VehicleClass } from '@/types/parking.violations';
import { useMyFlats } from '../violations/residentShared';
import {
  GUEST_FEATURE,
  GUEST_LIMITS,
  GUEST_STATUS_CHIP,
  clock,
  dayClock,
  guestError,
  istInstant,
} from './format';

const V = PERMISSIONS.resident.visitors;

/**
 * 11.2 resident **Book guest parking** (Standard `parking.guest_parking_pre_booking`): guest name, plate (optional),
 * date and time window; the slot is chosen by the society and shown after booking; Cancel while booked.
 */
export function BookGuestParkingScreen() {
  return (
    <Gate view={V.view} feature={GUEST_FEATURE.preBooking} readable title="guest parking">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const canBook = usePermission(V.create);
  const writable = useFeature(GUEST_FEATURE.preBooking);
  const { flats, loading: flatsLoading } = useMyFlats();
  const list = useLoad(() => svc.list({ sortOrder: 'asc', limit: 50 }), 'me-guest-bookings');
  const [booked, setBooked] = useState<GuestSession | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();

  const cancel = async (g: GuestSession) => {
    setBusy(g.id);
    try {
      await svc.cancel(g.id, g.version);
      toast.show('Booking cancelled', 'success');
      if (booked?.id === g.id) setBooked(null);
      list.reload();
    } catch (e) {
      toast.show(guestError(e), 'error');
    } finally {
      setBusy(null);
    }
  };

  const rows = list.data?.items ?? [];
  return (
    <Page>
      <PageHead
        title="Book guest parking"
        sub="Reserve a guest slot for a visitor. The gate sees the booking."
      />
      {booked && (
        <Alert tone="ok" className="mb-4">
          {`Slot ${booked.slotCode} booked for ${booked.guestName ?? 'your guest'}, ${dayClock(booked.guestStartsAt)} to ${clock(booked.guestEndsAt)}.`}
        </Alert>
      )}
      {canBook && writable && (
        <Card className="mb-4">
          {flatsLoading && !flats.length ? (
            <div className="skeleton h-40 w-full" />
          ) : !flats.length ? (
            <EmptyState title="No flat linked" text="Guest parking is booked for one of your flats." />
          ) : (
            <BookingForm
              flats={flats}
              onBooked={g => {
                setBooked(g);
                list.reload();
              }}
            />
          )}
        </Card>
      )}
      <Card title="My guest bookings">
        {list.loading ? (
          <div className="skeleton h-24 w-full" />
        ) : list.error ? (
          <ErrorState error={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : rows.length === 0 ? (
          <EmptyState title="No guest bookings" text="Upcoming guest parking shows here." />
        ) : (
          <ul aria-label="My guest bookings" className="grid gap-2">
            {rows.map(g => {
              const [label, tone] = GUEST_STATUS_CHIP[g.status];
              return (
                <li key={g.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold">
                      {g.guestName ?? 'Guest'} · Slot {g.slotCode}
                    </p>
                    <p className="text-[13px] text-muted">
                      {dayClock(g.guestStartsAt)} to {clock(g.guestEndsAt)}
                      {g.guestRegNo ? ` · ${g.guestRegNo}` : ''}
                      {g.hostUnitLabel ? ` · Flat ${g.hostUnitLabel}` : ''}
                    </p>
                  </div>
                  <Chip tone={tone}>{label}</Chip>
                  {canBook && g.status === 'SCHEDULED' && (
                    <Button
                      size="sm"
                      variant="danger-soft"
                      loading={busy === g.id}
                      aria-label={`Cancel booking ${g.slotCode}`}
                      onClick={() => void cancel(g)}
                    >
                      Cancel
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}

function BookingForm({
  flats,
  onBooked,
}: {
  flats: { unitId: number; unitLabel: string }[];
  onBooked: (g: GuestSession) => void;
}) {
  const [unitId, setUnitId] = useState(String(flats[0]!.unitId));
  const [name, setName] = useState('');
  const [plate, setPlate] = useState('');
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('FOUR_WHEELER');
  const [date, setDate] = useState(todayIST());
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const e: Record<string, string> = {};
    const n = name.trim();
    if (n.length < GUEST_LIMITS.nameMin || n.length > GUEST_LIMITS.nameMax)
      e.name = 'Enter the guest’s name (2 to 80).';
    const p = plate.trim();
    if (p && (p.length < GUEST_LIMITS.regNoMin || p.length > GUEST_LIMITS.regNoMax))
      e.plate = 'Use 4 to 16 letters and digits.';
    const startsAt = istInstant(date, start);
    // an end earlier than the start is the next morning
    const endDate = end && start && end <= start ? addDaysIST(date, 1) : date;
    const endsAt = istInstant(endDate, end);
    if (!startsAt) e.start = 'Choose the date and the arrival time.';
    if (!endsAt) e.end = 'Choose when the guest leaves.';
    else if (startsAt && Date.parse(startsAt) < Date.now() + 15 * 60_000)
      e.start = 'Book at least 15 minutes ahead.';
    setErrors(e);
    if (Object.keys(e).length || !startsAt || !endsAt) return;
    setBusy(true);
    try {
      const g = await svc.book({
        unitId: Number(unitId),
        guestName: n,
        ...(p ? { regNo: p } : {}),
        vehicleClass,
        startsAt,
        endsAt,
      });
      setName('');
      setPlate('');
      setStart('');
      setEnd('');
      onBooked(g);
    } catch (err) {
      setErrors({ form: guestError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label="Book guest parking" noValidate>
      {flats.length > 1 && (
        <Select
          label="Your flat"
          value={unitId}
          onChange={e => setUnitId(e.target.value)}
          options={flats.map(f => ({ value: String(f.unitId), label: f.unitLabel }))}
        />
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <Input
          label="Guest name"
          required
          value={name}
          maxLength={GUEST_LIMITS.nameMax}
          error={errors.name}
          onChange={e => setName(e.target.value)}
        />
        <Input
          label="Vehicle number (optional)"
          value={plate}
          maxLength={GUEST_LIMITS.regNoMax}
          autoCapitalize="characters"
          placeholder="MH 12 AB 1234"
          error={errors.plate}
          onChange={e => setPlate(e.target.value.toUpperCase())}
        />
        <Select
          label="Vehicle"
          value={vehicleClass}
          onChange={e => setVehicleClass(e.target.value as VehicleClass)}
          options={[
            { value: 'FOUR_WHEELER', label: 'Car' },
            { value: 'TWO_WHEELER', label: 'Two-wheeler' },
          ]}
        />
        <Input
          label="Date"
          type="date"
          required
          value={date}
          min={todayIST()}
          onChange={e => setDate(e.target.value)}
        />
        <Input
          label="Arrives at"
          type="time"
          required
          value={start}
          error={errors.start}
          onChange={e => setStart(e.target.value)}
        />
        <Input
          label="Leaves by"
          type="time"
          required
          value={end}
          error={errors.end}
          onChange={e => setEnd(e.target.value)}
        />
      </div>
      {errors.form && (
        <p role="alert" className="mb-3 text-[13px] text-bad">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end">
        <Button type="submit" loading={busy}>
          Book
        </Button>
      </div>
    </form>
  );
}
