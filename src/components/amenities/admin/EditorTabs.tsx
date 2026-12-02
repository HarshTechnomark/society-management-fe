'use client';
import { useState, type ReactNode } from 'react';
import { PlaceSelect, usePlaces } from '@/components/security/pickers';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { cx } from '@/components/ui/cx';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useFeature } from '@/hooks/useFeature';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { AMENITY_TYPES, type EligibleRelation } from '@/types/amenities';
import type { AmenityForm } from './amenityForm';
import {
  MODE_LABEL,
  MODEL_LABEL,
  PAYMENT_LABEL,
  PRICING_LABEL,
  TYPE_LABEL,
  WEEKDAYS,
  WEEK_ORDER,
} from './format';

export type Errors = Record<string, string>;
export interface TabProps {
  f: AmenityForm;
  set: (p: Partial<AmenityForm>) => void;
  errors: Errors;
  disabled?: boolean;
}

const NOT_IN_PLAN = 'Not in your plan';

/** A labelled on/off row. */
function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div>
        <p className="text-[14px] font-semibold">{label}</p>
        {hint && <p className="text-[12.5px] text-muted">{hint}</p>}
      </div>
      <Switch label={label} checked={checked} onChange={onChange} disabled={disabled} />
    </div>
  );
}

/** Radio cards (booking mode, slot model). */
function RadioCards<K extends string>({
  label,
  value,
  options,
  onChange,
  error,
  disabled,
}: {
  label: string;
  value: K;
  options: { key: K; title: string; text: string; locked?: boolean }[];
  onChange: (k: K) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <fieldset className="mb-4">
      <legend className="mb-1.5 text-[13px] font-semibold">{label}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {options.map(o => (
          <label
            key={o.key}
            className={cx(
              'flex cursor-pointer flex-col gap-0.5 rounded-2xl border p-3 text-[13px]',
              value === o.key ? 'border-navy bg-white/80' : 'border-[var(--line)] bg-white/40',
              (o.locked || disabled) && 'cursor-not-allowed opacity-60',
            )}
          >
            <span className="flex items-center gap-2 font-semibold">
              <input
                type="radio"
                name={label}
                value={o.key}
                checked={value === o.key}
                disabled={o.locked || disabled}
                onChange={() => onChange(o.key)}
                className="accent-[#143041]"
              />
              {o.title}
            </span>
            <span className="text-muted">{o.locked ? NOT_IN_PLAN : o.text}</span>
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-x-3 sm:grid-cols-2">{children}</div>;
}

/** Details tab: name, type, location, capacity, description, cover photo. */
export function DetailsTab({
  f,
  set,
  errors,
  disabled,
  coverPhotoUrl = null,
}: TabProps & { coverPhotoUrl?: string | null }) {
  const { spots } = usePlaces();
  const [photo, setPhoto] = useState<string | null>(null);
  return (
    <div>
      <Input
        label="Name"
        value={f.name}
        onChange={e => set({ name: e.target.value })}
        error={errors.name}
        required
        disabled={disabled}
      />
      <Grid>
        <Select
          label="Type"
          value={f.amenityType}
          onChange={e => set({ amenityType: e.target.value as AmenityForm['amenityType'] })}
          options={AMENITY_TYPES.map(t => ({ value: t, label: TYPE_LABEL[t] }))}
          disabled={disabled}
        />
        <Input
          label="Capacity (people)"
          inputMode="numeric"
          value={f.capacity}
          onChange={e => set({ capacity: e.target.value })}
          error={errors.capacity}
          required
          disabled={disabled}
        />
      </Grid>
      <PlaceSelect
        spots={spots}
        label="Location"
        emptyLabel="Choose a location"
        value={f.locationNodeId}
        onChange={v => set({ locationNodeId: v })}
        error={errors.locationNodeId}
      />
      <Textarea
        label="Description (shown to residents)"
        value={f.description}
        onChange={e => set({ description: e.target.value })}
        error={errors.description}
        disabled={disabled}
      />
      <Input
        label="List order"
        inputMode="numeric"
        value={f.sortOrder}
        onChange={e => set({ sortOrder: e.target.value })}
        error={errors.sortOrder}
        hint="Lower numbers come first."
        disabled={disabled}
      />
      <div className="mb-4">
        <label htmlFor="amenity-cover" className="mb-1.5 block text-[13px] font-semibold">
          Cover photo
        </label>
        <input
          id="amenity-cover"
          type="file"
          accept="image/png,image/jpeg"
          disabled={disabled || !fileUploadAvailable()}
          onChange={async e => {
            const file = e.target.files?.[0];
            if (!file) return;
            setPhoto(`Uploading ${file.name}...`);
            try {
              const r = await uploadFile(file, 'AMENITY_PHOTO');
              set({ coverPhotoFileId: r.fileId });
              setPhoto(`Attached: ${file.name}`);
            } catch {
              setPhoto('The photo could not be uploaded. Try again.');
            }
          }}
          className="block w-full text-[14px]"
        />
        {!fileUploadAvailable() && (
          <p className="mt-1 text-[12.5px] text-muted">File upload is not available yet.</p>
        )}
        {photo && <p className="mt-1 text-[12.5px] text-muted">{photo}</p>}
        {!photo && f.coverPhotoFileId && coverPhotoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverPhotoUrl}
            alt="Current cover photo"
            className="mt-2 max-h-40 rounded-2xl object-cover"
          />
        )}
        {!photo && f.coverPhotoFileId && !coverPhotoUrl && (
          <p className="mt-1 text-[12.5px] text-muted">A photo is attached.</p>
        )}
        {errors.coverPhotoFileId && (
          <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
            {errors.coverPhotoFileId}
          </p>
        )}
      </div>
    </div>
  );
}

/** Slots and hours tab. */
export function SlotsTab({ f, set, errors, disabled }: TabProps) {
  const slotTypes = useFeature('amenities.slot_types');
  const shared = useFeature('amenities.exclusive_vs_capacity_booking');
  const nightly = useFeature('amenities.guest_room_hotel_style_booking');
  const setDay = (day: number, p: Partial<AmenityForm['hours'][number]>) =>
    set({ hours: f.hours.map((h, i) => (i === day ? { ...h, ...p } : h)) });
  const setSlot = (i: number, p: Partial<AmenityForm['fixedSlots'][number]>) =>
    set({ fixedSlots: f.fixedSlots.map((s, j) => (j === i ? { ...s, ...p } : s)) });
  return (
    <div>
      <RadioCards
        label="Booking mode"
        value={f.bookingMode}
        onChange={k => set({ bookingMode: k, ...(k === 'SHARED' ? { slotModel: 'FIXED_SLOTS' } : {}) })}
        error={errors.bookingMode}
        disabled={disabled}
        options={[
          { key: 'EXCLUSIVE', title: MODE_LABEL.EXCLUSIVE, text: 'One flat at a time (hall, court).' },
          {
            key: 'SHARED',
            title: MODE_LABEL.SHARED,
            text: 'Many flats up to the capacity (gym, pool).',
            locked: !shared,
          },
        ]}
      />
      <RadioCards
        label="Slot model"
        value={f.slotModel}
        onChange={k => set({ slotModel: k })}
        error={errors.slotModel}
        disabled={disabled}
        options={[
          {
            key: 'FIXED_SLOTS',
            title: MODEL_LABEL.FIXED_SLOTS,
            text: 'Set slots like 06:00–07:00.',
            locked: !slotTypes,
          },
          {
            key: 'FREE_DURATION',
            title: MODEL_LABEL.FREE_DURATION,
            text: 'Any start and length within hours.',
          },
          {
            key: 'NIGHTLY',
            title: MODEL_LABEL.NIGHTLY,
            text: 'Check-in and check-out by night.',
            locked: !slotTypes || !nightly,
          },
        ]}
      />

      {f.slotModel !== 'NIGHTLY' && (
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[13px] font-semibold">Opening hours</legend>
          <ul aria-label="Opening hours" className="flex flex-col gap-2">
            {WEEK_ORDER.map(day => {
              const h = f.hours[day];
              return (
                <li key={day} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white/50 p-2">
                  <span className="w-10 text-[14px] font-semibold">{WEEKDAYS[day]}</span>
                  <label className="flex items-center gap-1.5 text-[13px]">
                    <Switch
                      label={`${WEEKDAYS[day]} closed`}
                      checked={h.closed}
                      onChange={v => setDay(day, { closed: v })}
                      disabled={disabled}
                    />
                    Closed
                  </label>
                  {!h.closed && (
                    <>
                      <input
                        type="time"
                        aria-label={`${WEEKDAYS[day]} opens`}
                        value={h.open}
                        onChange={e => setDay(day, { open: e.target.value })}
                        disabled={disabled}
                        className="rounded-xl border border-[var(--line)] bg-white px-2 py-1 text-[14px]"
                      />
                      <span aria-hidden="true">–</span>
                      <input
                        type="time"
                        aria-label={`${WEEKDAYS[day]} closes`}
                        value={h.close === '24:00' ? '23:59' : h.close}
                        onChange={e =>
                          setDay(day, { close: e.target.value === '23:59' ? '24:00' : e.target.value })
                        }
                        disabled={disabled}
                        className="rounded-xl border border-[var(--line)] bg-white px-2 py-1 text-[14px]"
                      />
                    </>
                  )}
                  {errors[`openingHours.${day}`] && (
                    <span role="alert" className="w-full text-[12.5px] font-medium text-bad">
                      {errors[`openingHours.${day}`]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {errors.openingHours && (
            <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
              {errors.openingHours}
            </p>
          )}
        </fieldset>
      )}

      {f.slotModel === 'FIXED_SLOTS' && (
        <fieldset className="mb-4">
          <legend className="mb-1.5 text-[13px] font-semibold">Slots</legend>
          <ul aria-label="Slots" className="flex flex-col gap-2">
            {f.fixedSlots.map((s, i) => (
              <li key={i} className="rounded-2xl bg-white/50 p-3" aria-label={`Slot ${i + 1}`}>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <input
                    type="time"
                    aria-label={`Slot ${i + 1} start`}
                    value={s.start}
                    onChange={e => setSlot(i, { start: e.target.value })}
                    disabled={disabled}
                    className="rounded-xl border border-[var(--line)] bg-white px-2 py-1 text-[14px]"
                  />
                  <span aria-hidden="true">–</span>
                  <input
                    type="time"
                    aria-label={`Slot ${i + 1} end`}
                    value={s.end === '24:00' ? '23:59' : s.end}
                    onChange={e => setSlot(i, { end: e.target.value === '23:59' ? '24:00' : e.target.value })}
                    disabled={disabled}
                    className="rounded-xl border border-[var(--line)] bg-white px-2 py-1 text-[14px]"
                  />
                  <input
                    aria-label={`Slot ${i + 1} label`}
                    placeholder="Label (optional)"
                    value={s.label}
                    onChange={e => setSlot(i, { label: e.target.value })}
                    disabled={disabled}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--line)] bg-white px-2 py-1 text-[14px]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {WEEK_ORDER.map(d => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={s.days.includes(d)}
                      aria-label={`Slot ${i + 1} ${WEEKDAYS[d]}`}
                      disabled={disabled}
                      onClick={() =>
                        setSlot(i, {
                          days: s.days.includes(d) ? s.days.filter(x => x !== d) : [...s.days, d],
                        })
                      }
                      className={cx(
                        'rounded-full px-2.5 py-1 text-[12px] font-semibold',
                        s.days.includes(d) ? 'bg-navy text-[#FDF8EE]' : 'bg-white/70 text-ink-2',
                      )}
                    >
                      {WEEKDAYS[d]}
                    </button>
                  ))}
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={disabled}
                    onClick={() => setSlot(i, { days: [0, 1, 2, 3, 4, 5, 6] })}
                  >
                    Copy to all days
                  </Button>
                  {f.fixedSlots.length > 1 && (
                    <Button
                      size="xs"
                      variant="danger-soft"
                      disabled={disabled}
                      onClick={() => set({ fixedSlots: f.fixedSlots.filter((_, j) => j !== i) })}
                    >
                      Remove
                    </Button>
                  )}
                </div>
                {errors[`fixedSlots.${i}`] && (
                  <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
                    {errors[`fixedSlots.${i}`]}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {f.fixedSlots.length < 48 && (
            <Button
              size="sm"
              variant="glass"
              className="mt-2"
              disabled={disabled}
              onClick={() => {
                const last = f.fixedSlots[f.fixedSlots.length - 1];
                set({
                  fixedSlots: [
                    ...f.fixedSlots,
                    {
                      days: last ? [...last.days] : [0, 1, 2, 3, 4, 5, 6],
                      start: last?.end ?? '06:00',
                      end: '',
                      label: '',
                    },
                  ],
                });
              }}
            >
              Add slot
            </Button>
          )}
          {errors.fixedSlots && (
            <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
              {errors.fixedSlots}
            </p>
          )}
        </fieldset>
      )}

      {f.slotModel === 'FREE_DURATION' && (
        <Grid>
          <Select
            label="Step"
            value={f.slotGranularityMinutes}
            onChange={e => set({ slotGranularityMinutes: e.target.value })}
            error={errors.slotGranularityMinutes}
            disabled={disabled}
            options={[
              { value: '15', label: '15 minutes' },
              { value: '30', label: '30 minutes' },
              { value: '60', label: '1 hour' },
            ]}
          />
          <Input
            label="Minimum (minutes)"
            inputMode="numeric"
            value={f.minDurationMinutes}
            onChange={e => set({ minDurationMinutes: e.target.value })}
            error={errors.minDurationMinutes}
            disabled={disabled}
          />
          <Input
            label="Maximum (minutes)"
            inputMode="numeric"
            value={f.maxDurationMinutes}
            onChange={e => set({ maxDurationMinutes: e.target.value })}
            error={errors.maxDurationMinutes}
            disabled={disabled}
          />
        </Grid>
      )}
      {f.bookingMode === 'EXCLUSIVE' && f.slotModel !== 'NIGHTLY' && (
        <Input
          label="Buffer between bookings (minutes)"
          inputMode="numeric"
          value={f.bufferMinutes}
          onChange={e => set({ bufferMinutes: e.target.value })}
          error={errors.bufferMinutes}
          hint="Cleaning time kept free after each booking."
          disabled={disabled}
        />
      )}
      {f.slotModel === 'NIGHTLY' && (
        <Grid>
          <Input
            label="Check-in time"
            type="time"
            value={f.checkInTime}
            onChange={e => set({ checkInTime: e.target.value })}
            error={errors.checkInTime}
            disabled={disabled}
          />
          <Input
            label="Check-out time"
            type="time"
            value={f.checkOutTime}
            onChange={e => set({ checkOutTime: e.target.value })}
            error={errors.checkOutTime}
            disabled={disabled}
          />
          <Input
            label="Minimum nights"
            inputMode="numeric"
            value={f.minNights}
            onChange={e => set({ minNights: e.target.value })}
            error={errors.minNights}
            disabled={disabled}
          />
          <Input
            label="Maximum nights"
            inputMode="numeric"
            value={f.maxNights}
            onChange={e => set({ maxNights: e.target.value })}
            error={errors.maxNights}
            disabled={disabled}
          />
        </Grid>
      )}
    </div>
  );
}

const RELATIONS: { key: EligibleRelation; label: string }[] = [
  { key: 'OWNER', label: 'Owners' },
  { key: 'TENANT', label: 'Tenants' },
  { key: 'FAMILY', label: 'Family members' },
];

/** Rules and pricing tab (8.3). Keys of section 2.2 lock the matching fields. */
export function RulesTab({ f, set, errors, disabled }: TabProps) {
  const pricing = useFeature('amenities.pricing_rate_cards');
  const peak = useFeature('amenities.peak_pricing');
  const deposits = useFeature('amenities.deposits_refunds');
  const approval = useFeature('amenities.approval_rules');
  const cancellation = useFeature('amenities.cancellation_policy');
  const limits = useFeature('amenities.booking_limits');
  const waitlist = useFeature('amenities.waitlist_with_auto_promotion');
  const lockHint = (on: boolean) => (on ? undefined : NOT_IN_PLAN);
  const setTier = (i: number, p: Partial<AmenityForm['tiers'][number]>) =>
    set({ tiers: f.tiers.map((t, j) => (j === i ? { ...t, ...p } : t)) });
  const free = f.pricingModel === 'FREE';
  return (
    <div>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Who can book</legend>
        {RELATIONS.map(r => (
          <Checkbox
            key={r.key}
            className="mb-1"
            label={r.label}
            checked={f.eligibleRelations.includes(r.key)}
            disabled={disabled}
            onChange={e =>
              set({
                eligibleRelations: e.target.checked
                  ? [...f.eligibleRelations, r.key]
                  : f.eligibleRelations.filter(x => x !== r.key),
              })
            }
          />
        ))}
        {errors.eligibleRelations && (
          <p role="alert" className="text-[12.5px] font-medium text-bad">
            {errors.eligibleRelations}
          </p>
        )}
      </fieldset>
      <SwitchRow
        label="Owner of a rented flat can book"
        checked={f.ownerOfRentedUnitCanBook}
        onChange={v => set({ ownerOfRentedUnitCanBook: v })}
        disabled={disabled}
      />
      <Grid>
        <Input
          label="Minimum notice (minutes)"
          inputMode="numeric"
          value={f.minNoticeMinutes}
          onChange={e => set({ minNoticeMinutes: e.target.value })}
          error={errors.minNoticeMinutes}
          disabled={disabled}
        />
        <Input
          label="Book up to (days ahead)"
          inputMode="numeric"
          value={f.maxAdvanceDays}
          onChange={e => set({ maxAdvanceDays: e.target.value })}
          error={errors.maxAdvanceDays}
          disabled={disabled}
        />
        <Input
          label="Per flat per week"
          inputMode="numeric"
          placeholder="No limit"
          value={f.maxBookingsPerUnitPerWeek}
          onChange={e => set({ maxBookingsPerUnitPerWeek: e.target.value })}
          error={errors.maxBookingsPerUnitPerWeek}
          hint={lockHint(limits)}
          disabled={disabled || !limits}
        />
        <Input
          label="Per flat per month"
          inputMode="numeric"
          placeholder="No limit"
          value={f.maxBookingsPerUnitPerMonth}
          onChange={e => set({ maxBookingsPerUnitPerMonth: e.target.value })}
          error={errors.maxBookingsPerUnitPerMonth}
          hint={lockHint(limits)}
          disabled={disabled || !limits}
        />
        <Input
          label="Active bookings per flat"
          inputMode="numeric"
          placeholder="No limit"
          value={f.maxActiveBookingsPerUnit}
          onChange={e => set({ maxActiveBookingsPerUnit: e.target.value })}
          error={errors.maxActiveBookingsPerUnit}
          hint={lockHint(limits)}
          disabled={disabled || !limits}
        />
        <Input
          label="People per booking"
          inputMode="numeric"
          placeholder="Up to the capacity"
          value={f.maxHeadcountPerBooking}
          onChange={e => set({ maxHeadcountPerBooking: e.target.value })}
          error={errors.maxHeadcountPerBooking}
          disabled={disabled}
        />
      </Grid>
      <SwitchRow
        label="Closed on society holidays"
        checked={f.closedOnHolidays}
        onChange={v => set({ closedOnHolidays: v })}
        disabled={disabled}
      />

      <h4 className="mb-2 mt-2 text-[14px] font-bold uppercase tracking-wide text-muted">Pricing</h4>
      <Select
        label="Pricing"
        value={f.pricingModel}
        onChange={e => {
          const v = e.target.value as AmenityForm['pricingModel'];
          set({
            pricingModel: v,
            ...(v === 'FREE' && f.paymentMode !== 'PAY_NOW' ? { paymentMode: 'NONE' } : {}),
          });
        }}
        error={errors.pricingModel}
        hint={lockHint(pricing)}
        disabled={disabled || !pricing}
        options={(['FREE', 'PER_SLOT', 'PER_HOUR'] as const).map(p => ({
          value: p,
          label: PRICING_LABEL[p],
        }))}
      />
      {!free && (
        <Grid>
          <Input
            label="Member rate (₹)"
            inputMode="decimal"
            value={f.memberRate}
            onChange={e => set({ memberRate: e.target.value })}
            error={errors.memberRate}
            disabled={disabled}
          />
          <Input
            label="Weekend and holiday surcharge (%)"
            inputMode="decimal"
            value={f.weekendSurchargePct}
            onChange={e => set({ weekendSurchargePct: e.target.value })}
            error={errors.weekendSurchargePct}
            hint={lockHint(peak)}
            disabled={disabled || !peak}
          />
        </Grid>
      )}
      <SwitchRow
        label="Guests can be booked at a guest rate"
        checked={f.guestBookingAllowed}
        onChange={v => set({ guestBookingAllowed: v })}
        disabled={disabled}
      />
      {f.guestBookingAllowed && !free && (
        <Input
          label="Guest rate (₹)"
          inputMode="decimal"
          value={f.guestRate}
          onChange={e => set({ guestRate: e.target.value })}
          error={errors.guestRate}
          disabled={disabled}
        />
      )}
      <Select
        label="Payment"
        value={f.paymentMode}
        onChange={e => set({ paymentMode: e.target.value as AmenityForm['paymentMode'] })}
        error={errors.paymentMode}
        disabled={disabled}
        options={(['NONE', 'PAY_NOW', 'CHARGE_TO_UNIT'] as const).map(p => ({
          value: p,
          label: PAYMENT_LABEL[p],
        }))}
      />
      {f.paymentMode === 'PAY_NOW' && (
        <Input
          label="Refundable deposit (₹)"
          inputMode="decimal"
          value={f.deposit}
          onChange={e => set({ deposit: e.target.value })}
          error={errors.deposit}
          hint={lockHint(deposits) ?? 'Collected with the booking, refunded after the visit.'}
          disabled={disabled || !deposits}
        />
      )}

      <h4 className="mb-2 mt-2 text-[14px] font-bold uppercase tracking-wide text-muted">Booking flow</h4>
      <SwitchRow
        label="Needs approval"
        hint={lockHint(approval)}
        checked={f.requiresApproval}
        onChange={v => set({ requiresApproval: v })}
        disabled={disabled || !approval}
      />
      <SwitchRow
        label="Check-in required"
        hint="Without check-in the booking becomes a no-show."
        checked={f.checkInRequired}
        onChange={v => set({ checkInRequired: v })}
        disabled={disabled}
      />
      <SwitchRow
        label="Waitlist when taken"
        hint={lockHint(waitlist)}
        checked={f.waitlistEnabled}
        onChange={v => set({ waitlistEnabled: v })}
        disabled={disabled || !waitlist}
      />

      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Cancellation refunds</legend>
        {!cancellation && (
          <p className="mb-1 text-[12.5px] text-muted">{NOT_IN_PLAN}: full refund at any time.</p>
        )}
        <table className="w-full text-[14px]">
          <caption className="sr-only">Cancellation tiers</caption>
          <thead>
            <tr className="text-left text-[12px] uppercase tracking-wide text-muted">
              <th scope="col" className="py-1 pr-2 font-semibold">
                Hours before start
              </th>
              <th scope="col" className="py-1 pr-2 font-semibold">
                Refund %
              </th>
              <th scope="col" />
            </tr>
          </thead>
          <tbody>
            {f.tiers.map((t, i) => (
              <tr key={i}>
                <td className="py-1 pr-2">
                  <input
                    aria-label={`Tier ${i + 1} hours`}
                    inputMode="numeric"
                    value={t.minHoursBefore}
                    onChange={e => setTier(i, { minHoursBefore: e.target.value })}
                    disabled={disabled || !cancellation}
                    className="w-full rounded-xl border border-[var(--line)] bg-white px-2 py-1"
                  />
                </td>
                <td className="py-1 pr-2">
                  <input
                    aria-label={`Tier ${i + 1} refund`}
                    inputMode="decimal"
                    value={t.refundPct}
                    onChange={e => setTier(i, { refundPct: e.target.value })}
                    disabled={disabled || !cancellation}
                    className="w-full rounded-xl border border-[var(--line)] bg-white px-2 py-1"
                  />
                </td>
                <td className="py-1 text-right">
                  {f.tiers.length > 1 && (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={disabled || !cancellation}
                      onClick={() => set({ tiers: f.tiers.filter((_, j) => j !== i) })}
                    >
                      Remove
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {f.tiers.length < 5 && (
          <Button
            size="sm"
            variant="glass"
            className="mt-2"
            disabled={disabled || !cancellation}
            onClick={() => set({ tiers: [{ minHoursBefore: '', refundPct: '100' }, ...f.tiers] })}
          >
            Add tier
          </Button>
        )}
        {errors.tiers && (
          <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
            {errors.tiers}
          </p>
        )}
      </fieldset>
      <Input
        label="Residents cannot cancel in the last (minutes)"
        inputMode="numeric"
        value={f.cancelCutoffMinutes}
        onChange={e => set({ cancelCutoffMinutes: e.target.value })}
        error={errors.cancelCutoffMinutes}
        disabled={disabled}
      />
      <SwitchRow
        label="Bookable even with dues pending"
        checked={f.duesBlockExempt}
        onChange={v => set({ duesBlockExempt: v })}
        disabled={disabled}
      />
      <Textarea
        label="House rules"
        value={f.termsText}
        onChange={e => set({ termsText: e.target.value })}
        error={errors.termsText}
        disabled={disabled}
      />
    </div>
  );
}
