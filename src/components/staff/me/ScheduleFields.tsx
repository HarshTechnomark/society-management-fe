'use client';
import { Avatar } from '@/components/access/Avatar';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Switch } from '@/components/ui/Switch';
import { cx } from '@/components/ui/cx';
import type { HelpType, PersonVerificationStatus } from '@/types/staff';
import { HELP_TYPE_LABEL, VERIFICATION_CHIP, WEEKDAY_SHORT, ratingLabel } from '../format';
import type { ScheduleErrors, ScheduleForm } from './daily';

/** Weekday chips, Monday first. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];

/** 11.2 step 2: work days (weekday chips) and one or two time slots. */
export function DaysAndSlots({
  form,
  errors,
  onChange,
}: {
  form: ScheduleForm;
  errors: ScheduleErrors;
  onChange: (f: ScheduleForm) => void;
}) {
  const toggle = (d: number) =>
    onChange({ ...form, days: form.days.includes(d) ? form.days.filter(x => x !== d) : [...form.days, d] });
  return (
    <div className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-semibold">Work days</legend>
        <div className="flex flex-wrap gap-1.5">
          {ORDER.map(d => {
            const on = form.days.includes(d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(d)}
                className={cx(
                  'h-10 min-w-[52px] rounded-full px-3 text-[14px] font-semibold',
                  on ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink',
                )}
              >
                {WEEKDAY_SHORT[d]}
              </button>
            );
          })}
        </div>
        {errors.days && (
          <p role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
            {errors.days}
          </p>
        )}
      </fieldset>
      <div className="grid grid-cols-2 gap-2">
        <Input
          label="Comes at"
          type="time"
          value={form.slot1From}
          onChange={e => onChange({ ...form, slot1From: e.target.value })}
          error={errors.slot1}
        />
        <Input
          label="Leaves at"
          type="time"
          value={form.slot1To}
          onChange={e => onChange({ ...form, slot1To: e.target.value })}
        />
      </div>
      {form.twoSlots ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Second visit at"
              type="time"
              value={form.slot2From}
              onChange={e => onChange({ ...form, slot2From: e.target.value })}
              error={errors.slot2}
            />
            <Input
              label="Second visit ends"
              type="time"
              value={form.slot2To}
              onChange={e => onChange({ ...form, slot2To: e.target.value })}
            />
          </div>
          <button
            type="button"
            className="self-start text-[13px] font-semibold text-navy underline"
            onClick={() => onChange({ ...form, twoSlots: false, slot2From: '', slot2To: '' })}
          >
            Remove the second visit
          </button>
        </>
      ) : (
        <button
          type="button"
          className="self-start text-[13px] font-semibold text-navy underline"
          onClick={() => onChange({ ...form, twoSlots: true, slot2From: '18:30', slot2To: '20:00' })}
        >
          Add a second visit in the day
        </button>
      )}
    </div>
  );
}

/** 11.2 step 3: entry, exit and absence alert switches. The absence alert is Premium (hidden on lower plans). */
export function AlertSwitches({
  form,
  errors,
  withAlert,
  onChange,
}: {
  form: ScheduleForm;
  errors: ScheduleErrors;
  withAlert: boolean;
  onChange: (f: ScheduleForm) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <Row text="Tell me when she enters">
        <Switch
          label="Tell me when she enters"
          checked={form.notifyOnEntry}
          onChange={v => onChange({ ...form, notifyOnEntry: v })}
        />
      </Row>
      <Row text="Tell me when she leaves">
        <Switch
          label="Tell me when she leaves"
          checked={form.notifyOnExit}
          onChange={v => onChange({ ...form, notifyOnExit: v })}
        />
      </Row>
      {withAlert && (
        <>
          <Row
            text="Alert me if she has not come"
            sub="Sent once a day after the first visit time plus the wait."
          >
            <Switch
              label="Alert me if she has not come"
              checked={form.absenceAlert}
              onChange={v => onChange({ ...form, absenceAlert: v })}
            />
          </Row>
          {form.absenceAlert && (
            <Input
              label="Wait before the alert (minutes)"
              inputMode="numeric"
              placeholder="Society default"
              hint="10 to 240 minutes. Leave blank for the society default."
              value={form.grace}
              onChange={e => onChange({ ...form, grace: e.target.value.replace(/\D/g, '') })}
              error={errors.grace}
            />
          )}
        </>
      )}
    </div>
  );
}

function Row({ text, sub, children }: { text: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/60 px-3 py-2.5">
      <div>
        <p className="text-[14.5px] font-semibold">{text}</p>
        {sub && <p className="text-[12.5px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  );
}

/** Initials, name, type, police verification badge and (with ratings) the rating. */
export function HelpFace({
  name,
  helpType,
  verificationStatus,
  rating,
  children,
}: {
  name: string;
  helpType: HelpType;
  verificationStatus: PersonVerificationStatus;
  rating?: { avg: string | null; count: number } | null;
  children?: React.ReactNode;
}) {
  const [vLabel, vTone] = VERIFICATION_CHIP[verificationStatus] ?? [verificationStatus, 'neutral'];
  return (
    <div className="flex items-start gap-3">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-bold">{name}</p>
        <p className="text-[13px] text-ink-2">{HELP_TYPE_LABEL[helpType] ?? helpType}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <Chip tone={vTone}>Police verification: {vLabel}</Chip>
          {rating && <Chip tone="gold">★ {ratingLabel(rating.avg, rating.count)}</Chip>}
          {children}
        </div>
      </div>
    </div>
  );
}
