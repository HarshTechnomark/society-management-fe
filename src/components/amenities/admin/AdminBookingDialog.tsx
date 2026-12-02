'use client';
import { useState } from 'react';
import { FlatPicker, Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { inr } from '@/lib/money';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import type { BookedFor, BookingInput, Quote, SlotModel } from '@/types/amenities';
import { amenityError, fieldErrorsOf, pctText } from './format';

export interface AdminBookingForm {
  amenityId: string;
  bookedFor: BookedFor;
  unitId: number | null;
  date: string;
  startTime: string;
  endTime: string;
  nights: string;
  headcount: string;
  isForGuests: boolean;
  purpose: string;
  overrideRules: boolean;
  overrideReason: string;
}

export const emptyAdminBooking = (amenityId = '', date = ''): AdminBookingForm => ({
  amenityId,
  bookedFor: 'UNIT',
  unitId: null,
  date,
  startTime: '',
  endTime: '',
  nights: '1',
  headcount: '1',
  isForGuests: false,
  purpose: '',
  overrideRules: false,
  overrideReason: '',
});

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** 8.8 / 8.9 checks before the call. */
export function adminBookingErrors(f: AdminBookingForm, slotModel: SlotModel | null): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.amenityId) e.amenityId = 'Choose an amenity.';
  if (f.bookedFor === 'UNIT' && !f.unitId) e.unitId = 'Choose a flat.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.date)) e.date = 'Choose a date.';
  if (slotModel === 'NIGHTLY') {
    const n = Number(f.nights);
    if (!Number.isInteger(n) || n < 1 || n > 30) e.nights = 'Nights: 1 to 30.';
  } else {
    if (!HM.test(f.startTime)) e.startTime = 'Enter a start time like 17:00.';
    if (!HM.test(f.endTime) && f.endTime !== '24:00') e.endTime = 'Enter an end time like 21:00.';
  }
  const h = Number(f.headcount);
  if (!Number.isInteger(h) || h < 1 || h > 2000) e.headcount = 'People: 1 to 2000.';
  const p = f.purpose.trim();
  if (p && (p.length < 3 || p.length > 200)) e.purpose = 'Purpose: 3 to 200 characters.';
  if (f.bookedFor === 'UNIT' && f.overrideRules) {
    const r = f.overrideReason.trim();
    if (r.length < 5 || r.length > 300) e.overrideReason = 'Reason: 5 to 300 characters.';
  }
  return e;
}

/** The 8.9 body: a society event carries no flat, guest rate or override. */
export function adminBookingBody(f: AdminBookingForm, slotModel: SlotModel | null): BookingInput {
  const unit = f.bookedFor === 'UNIT';
  return {
    amenityId: Number(f.amenityId),
    bookedFor: f.bookedFor,
    ...(unit && f.unitId ? { unitId: f.unitId } : {}),
    date: f.date,
    ...(slotModel === 'NIGHTLY'
      ? { nights: Number(f.nights) }
      : { startTime: f.startTime, endTime: f.endTime }),
    headcount: Number(f.headcount),
    ...(unit && f.isForGuests ? { isForGuests: true } : {}),
    ...(f.purpose.trim() ? { purpose: f.purpose.trim() } : {}),
    ...(unit && f.overrideRules ? { overrideRules: true, overrideReason: f.overrideReason.trim() } : {}),
  };
}

/** Admin booking for a flat or a society event (spec 11.3, 8.8 quote and 8.9 create). */
export function AdminBookingDialog({
  initialAmenityId,
  initialDate,
  onClose,
  onDone,
}: {
  initialAmenityId?: number;
  initialDate?: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const canOverride = usePermission(PERMISSIONS.amenities.bookings.approve);
  const eventsOn = useFeature('amenities.society_event_bookings');
  const [f, setF] = useState<AdminBookingForm>(
    emptyAdminBooking(initialAmenityId ? String(initialAmenityId) : '', initialDate ?? ''),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<'quote' | 'book' | null>(null);
  const set = (p: Partial<AdminBookingForm>) => {
    setF(prev => ({ ...prev, ...p }));
    setQuote(null);
  };

  const amenities = useLoad(
    () => amenitiesAdminService.list({ status: 'ACTIVE', limit: 100 }).then(r => r.items),
    'book-amenities',
  );
  const amenity = useLoad(
    () => (f.amenityId ? amenitiesAdminService.get(Number(f.amenityId)) : Promise.resolve(null)),
    `book-amenity-${f.amenityId}`,
  );
  const slotModel = amenity.data?.slotModel ?? null;
  const guestsAllowed = amenity.data?.rules?.guestBookingAllowed ?? false;

  const check = (): BookingInput | null => {
    const e = adminBookingErrors(f, slotModel);
    setErrors(e);
    setProblem(null);
    return Object.keys(e).length ? null : adminBookingBody(f, slotModel);
  };

  const getQuote = async () => {
    const body = check();
    if (!body) return;
    setBusy('quote');
    try {
      setQuote(await amenitiesAdminService.quote(body));
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setProblem(amenityError(e));
    } finally {
      setBusy(null);
    }
  };

  const book = async () => {
    const body = check();
    if (!body) return;
    setBusy('book');
    try {
      const r = await amenitiesAdminService.createBooking(body);
      toast.show(r.message ?? `Booking ${r.booking.bookingNo} created`);
      onDone();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setProblem(amenityError(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="New booking"
      wide
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="glass" loading={busy === 'quote'} onClick={() => void getQuote()}>
            Check price
          </Button>
          <Button loading={busy === 'book'} onClick={() => void book()}>
            Book
          </Button>
        </>
      }
    >
      {problem && (
        <div className="mb-3">
          <Alert tone="bad">{problem}</Alert>
        </div>
      )}
      <Select
        label="Amenity"
        value={f.amenityId}
        error={errors.amenityId}
        onChange={e => set({ amenityId: e.target.value })}
        options={[
          { value: '', label: 'Choose an amenity' },
          ...(amenities.data ?? []).map(a => ({ value: String(a.id), label: a.name })),
        ]}
      />
      {eventsOn && (
        <Segments
          label="Book for"
          options={[
            { key: 'UNIT' as const, label: 'Flat' },
            { key: 'SOCIETY' as const, label: 'Society event' },
          ]}
          value={f.bookedFor}
          onChange={k => set({ bookedFor: k })}
        />
      )}
      {f.bookedFor === 'UNIT' && (
        <FlatPicker value={f.unitId} onChange={id => set({ unitId: id })} error={errors.unitId} />
      )}
      <Input
        label="Date"
        type="date"
        value={f.date}
        onChange={e => set({ date: e.target.value })}
        error={errors.date}
      />
      {slotModel === 'NIGHTLY' ? (
        <Input
          label="Nights"
          inputMode="numeric"
          value={f.nights}
          onChange={e => set({ nights: e.target.value })}
          error={errors.nights}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="Start time"
            placeholder="17:00"
            value={f.startTime}
            onChange={e => set({ startTime: e.target.value })}
            error={errors.startTime}
          />
          <Input
            label="End time"
            placeholder="21:00"
            value={f.endTime}
            onChange={e => set({ endTime: e.target.value })}
            error={errors.endTime}
          />
        </div>
      )}
      <Input
        label="People"
        inputMode="numeric"
        value={f.headcount}
        onChange={e => set({ headcount: e.target.value })}
        error={errors.headcount}
      />
      <Input
        label="Purpose"
        value={f.purpose}
        onChange={e => set({ purpose: e.target.value })}
        error={errors.purpose}
        hint={amenity.data?.rules?.requiresApproval ? 'Needed: this amenity needs approval.' : undefined}
      />
      {f.bookedFor === 'UNIT' && guestsAllowed && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="text-[14px] font-semibold">For guests (guest rate)</span>
          <Switch label="For guests" checked={f.isForGuests} onChange={v => set({ isForGuests: v })} />
        </div>
      )}
      {f.bookedFor === 'UNIT' && canOverride && (
        <>
          <div className="mb-4 flex items-center justify-between gap-3">
            <span className="text-[14px] font-semibold">Override booking rules</span>
            <Switch
              label="Override booking rules"
              checked={f.overrideRules}
              onChange={v => set({ overrideRules: v })}
            />
          </div>
          {f.overrideRules && (
            <Input
              label="Override reason"
              value={f.overrideReason}
              onChange={e => set({ overrideReason: e.target.value })}
              error={errors.overrideReason}
              maxLength={300}
              hint="5 to 300 characters."
              required
            />
          )}
        </>
      )}
      {quote && <QuoteBox q={quote} />}
    </Modal>
  );
}

function QuoteBox({ q }: { q: Quote }) {
  return (
    <div className="glass mt-2 p-3 text-[14px]" data-testid="quote">
      {!q.available && (
        <div className="mb-2">
          <Alert tone="bad">
            <ul>
              {q.problems.map((p, i) => (
                <li key={i}>{p.message}</li>
              ))}
            </ul>
          </Alert>
        </div>
      )}
      <dl className="grid grid-cols-2 gap-y-1">
        <dt className="text-muted">Slot</dt>
        <dd className="text-right">{q.slotLabel ?? '-'}</dd>
        <dt className="text-muted">Fee</dt>
        <dd className="text-right">{inr(q.baseFeePaise)}</dd>
        {q.surchargePaise > 0 && (
          <>
            <dt className="text-muted">Weekend surcharge</dt>
            <dd className="text-right">{inr(q.surchargePaise)}</dd>
          </>
        )}
        <dt className="text-muted">GST (estimate)</dt>
        <dd className="text-right">{inr(q.gstEstimatePaise)}</dd>
        {q.depositPaise > 0 && (
          <>
            <dt className="text-muted">Deposit</dt>
            <dd className="text-right">{inr(q.depositPaise)}</dd>
          </>
        )}
        <dt className="font-semibold">Estimated total</dt>
        <dd className="text-right font-semibold">{inr(q.estimatedTotalPaise)}</dd>
      </dl>
      {q.cancellationTiers.length > 1 && (
        <p className="mt-2 text-[12.5px] text-muted">
          Refund:{' '}
          {q.cancellationTiers
            .map(t => `${pctText(t.refundPct)} from ${t.minHoursBefore} h before`)
            .join(', ')}
        </p>
      )}
      {q.requiresApproval && <p className="mt-1 text-[12.5px] text-muted">This booking goes for approval.</p>}
    </div>
  );
}
