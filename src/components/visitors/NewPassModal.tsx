'use client';
import { useState } from 'react';
import { FlatPicker, FormDialog, Segments } from '@/components/residents/common';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useFeature } from '@/hooks/useFeature';
import { WEEKDAYS } from '@/services/visitorsMappers';
import { visitorsService } from '@/services/visitors.service';
import type { PassInput, PassType, VisitorType, Weekday } from '@/types/visitors';
import { TYPE_LABEL, WEEKDAY_LABEL, fieldErrorsOf, gateError, localToIso, normaliseMobile } from './format';

export interface PassForm {
  passType: PassType;
  hostType: 'UNIT' | 'SOCIETY';
  unitId: number | null;
  visitorType: VisitorType;
  visitorName: string;
  visitorMobile: string;
  purpose: string;
  guestCount: string;
  validFrom: string;
  validUntil: string;
  maxEntries: string;
  startDate: string;
  endDate: string;
  daysOfWeek: Weekday[];
  windowStart: string;
  windowEnd: string;
  noteForGuard: string;
  sendToVisitor: boolean;
}

export const emptyPassForm: PassForm = {
  passType: 'ONE_TIME',
  hostType: 'UNIT',
  unitId: null,
  visitorType: 'GUEST',
  visitorName: '',
  visitorMobile: '',
  purpose: '',
  guestCount: '1',
  validFrom: '',
  validUntil: '',
  maxEntries: '1',
  startDate: '',
  endDate: '',
  daysOfWeek: [],
  windowStart: '',
  windowEnd: '',
  noteForGuard: '',
  sendToVisitor: true,
};

/** Client checks of spec 8.10.3; the server checks BR-17-28 again. */
export function passErrors(f: PassForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.hostType === 'UNIT' && !f.unitId) e.unitId = 'Choose a flat.';
  const name = f.visitorName.trim();
  if (name.length < 2 || name.length > 120) e.visitorName = 'Enter the visitor name (2 to 120 characters).';
  if (f.visitorMobile && !/^[6-9]\d{9}$/.test(normaliseMobile(f.visitorMobile)))
    e.visitorMobile = 'Enter a 10-digit Indian mobile number.';
  const guests = Number(f.guestCount);
  if (!Number.isInteger(guests) || guests < 1 || guests > 200) e.guestCount = 'Guests: 1 to 200.';
  if (f.passType === 'ONE_TIME') {
    if (!f.validFrom) e.validFrom = 'Choose when the pass starts.';
    if (!f.validUntil) e.validUntil = 'Choose when the pass ends.';
    else if (f.validFrom && f.validUntil <= f.validFrom) e.validUntil = 'The end must be after the start.';
    const max = Number(f.maxEntries);
    if (!Number.isInteger(max) || max < 1 || max > 20) e.maxEntries = 'Entries: 1 to 20.';
  } else {
    if (!f.startDate) e.startDate = 'Choose the first day.';
    if (!f.endDate) e.endDate = 'Choose the last day.';
    else if (f.startDate && f.endDate < f.startDate) e.endDate = 'The last day must be after the first.';
    if (f.daysOfWeek.length === 0) e.daysOfWeek = 'Choose at least one day.';
    if (!f.windowStart) e.windowStart = 'Choose the start time.';
    if (!f.windowEnd) e.windowEnd = 'Choose the end time.';
    else if (f.windowStart && f.windowEnd <= f.windowStart)
      e.windowEnd = 'The end time must be after the start.';
  }
  return e;
}

/** The POST body: only the fields of the pass type, empty optional fields left out. */
export function passBody(f: PassForm): PassInput {
  const mobile = normaliseMobile(f.visitorMobile);
  const base: PassInput = {
    passType: f.passType,
    hostType: f.hostType,
    ...(f.hostType === 'UNIT' && f.unitId ? { unitId: f.unitId } : {}),
    visitorType: f.visitorType,
    visitorName: f.visitorName.trim(),
    ...(mobile ? { visitorMobile: mobile, sendToVisitor: f.sendToVisitor } : {}),
    ...(f.purpose.trim() ? { purpose: f.purpose.trim() } : {}),
    guestCount: Number(f.guestCount),
    ...(f.noteForGuard.trim() ? { noteForGuard: f.noteForGuard.trim() } : {}),
  };
  if (f.passType === 'ONE_TIME')
    return {
      ...base,
      validFrom: localToIso(f.validFrom),
      validUntil: localToIso(f.validUntil),
      maxEntries: Number(f.maxEntries),
    };
  return {
    ...base,
    startDate: f.startDate,
    endDate: f.endDate,
    daysOfWeek: WEEKDAYS.filter(d => f.daysOfWeek.includes(d)),
    windowStart: f.windowStart,
    windowEnd: f.windowEnd,
  };
}

/** Admin "New pass" (spec 11.1 Passes, 8.10.3): for a flat or, on Premium, a society event. */
export function NewPassModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [f, setF] = useState<PassForm>(emptyPassForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const eventPasses = useFeature('visitor.event_guest_list');
  const recurring = useFeature('visitor.frequent_recurring_passes');
  const set = (patch: Partial<PassForm>) => setF(prev => ({ ...prev, ...patch }));
  return (
    <FormDialog
      title="New pass"
      description="The guard admits the visitor with the code or QR. Admin passes never show the code here."
      submitLabel="Create pass"
      wide
      onClose={onClose}
      onDone={onCreated}
      onSubmit={async () => {
        const e = passErrors(f);
        setErrors(e);
        if (Object.keys(e).length) return { error: 'Check the highlighted fields.' };
        try {
          await visitorsService.createPass(passBody(f));
          return { message: 'Pass created' };
        } catch (err) {
          setErrors(fieldErrorsOf(err));
          return { error: gateError(err) };
        }
      }}
    >
      <Segments
        label="Pass type"
        options={[
          { key: 'ONE_TIME' as const, label: 'One time' },
          ...(recurring ? [{ key: 'RECURRING' as const, label: 'Recurring' }] : []),
        ]}
        value={f.passType}
        onChange={k => set({ passType: k })}
      />
      {eventPasses && (
        <Segments
          label="Host"
          options={[
            { key: 'UNIT' as const, label: 'For a flat' },
            { key: 'SOCIETY' as const, label: 'Society event' },
          ]}
          value={f.hostType}
          onChange={k => set({ hostType: k })}
        />
      )}
      {f.hostType === 'UNIT' && (
        <FlatPicker value={f.unitId} onChange={id => set({ unitId: id })} error={errors.unitId} />
      )}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Visitor type"
          value={f.visitorType}
          onChange={e => set({ visitorType: e.target.value as VisitorType })}
          options={(Object.keys(TYPE_LABEL) as VisitorType[]).map(t => ({ value: t, label: TYPE_LABEL[t] }))}
        />
        <Input
          label="Visitor name"
          value={f.visitorName}
          onChange={e => set({ visitorName: e.target.value })}
          error={errors.visitorName}
          required
        />
        <Input
          label="Visitor mobile (optional)"
          inputMode="tel"
          value={f.visitorMobile}
          onChange={e => set({ visitorMobile: e.target.value })}
          error={errors.visitorMobile}
        />
        <Input
          label="Purpose (optional)"
          value={f.purpose}
          onChange={e => set({ purpose: e.target.value })}
          maxLength={120}
        />
        <Input
          label="Guests"
          type="number"
          min={1}
          max={200}
          value={f.guestCount}
          onChange={e => set({ guestCount: e.target.value })}
          error={errors.guestCount}
          hint="More than 10 needs group invites in your plan."
        />
      </div>
      {f.passType === 'ONE_TIME' ? (
        <div className="grid gap-x-3 sm:grid-cols-3">
          <Input
            label="Valid from"
            type="datetime-local"
            value={f.validFrom}
            onChange={e => set({ validFrom: e.target.value })}
            error={errors.validFrom}
          />
          <Input
            label="Valid until"
            type="datetime-local"
            value={f.validUntil}
            onChange={e => set({ validUntil: e.target.value })}
            error={errors.validUntil}
          />
          <Input
            label="Entries allowed"
            type="number"
            min={1}
            max={20}
            value={f.maxEntries}
            onChange={e => set({ maxEntries: e.target.value })}
            error={errors.maxEntries}
          />
        </div>
      ) : (
        <>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Input
              label="First day"
              type="date"
              value={f.startDate}
              onChange={e => set({ startDate: e.target.value })}
              error={errors.startDate}
            />
            <Input
              label="Last day"
              type="date"
              value={f.endDate}
              onChange={e => set({ endDate: e.target.value })}
              error={errors.endDate}
            />
            <Input
              label="From time"
              type="time"
              value={f.windowStart}
              onChange={e => set({ windowStart: e.target.value })}
              error={errors.windowStart}
            />
            <Input
              label="To time"
              type="time"
              value={f.windowEnd}
              onChange={e => set({ windowEnd: e.target.value })}
              error={errors.windowEnd}
            />
          </div>
          <fieldset className="mb-4">
            <legend className="mb-1.5 text-[13px] font-semibold">Days</legend>
            <div className="flex flex-wrap gap-3">
              {WEEKDAYS.map(d => (
                <Checkbox
                  key={d}
                  label={WEEKDAY_LABEL[d]}
                  checked={f.daysOfWeek.includes(d)}
                  onChange={e =>
                    set({
                      daysOfWeek: e.target.checked ? [...f.daysOfWeek, d] : f.daysOfWeek.filter(x => x !== d),
                    })
                  }
                />
              ))}
            </div>
            {errors.daysOfWeek && (
              <p role="alert" className="mt-1 text-[12.5px] text-bad">
                {errors.daysOfWeek}
              </p>
            )}
          </fieldset>
        </>
      )}
      <Input
        label="Note for the guard (optional)"
        value={f.noteForGuard}
        onChange={e => set({ noteForGuard: e.target.value })}
        maxLength={200}
      />
      {f.visitorMobile.trim() !== '' && (
        <Checkbox
          label="Send the pass to the visitor by SMS and WhatsApp"
          checked={f.sendToVisitor}
          onChange={e => set({ sendToVisitor: e.target.checked })}
        />
      )}
    </FormDialog>
  );
}
