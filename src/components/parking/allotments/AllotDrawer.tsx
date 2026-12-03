'use client';
import { useState } from 'react';
import { UnitPicker } from '@/components/maintenance/invoices/InvoiceBits';
import { FileField } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { conflictOf } from '@/services/parking.slots.mappers';
import { parkingSlotsService } from '@/services/parking.slots';
import { CHARGE_MODES, type Slot, type SlotConflict } from '@/types/parking.slots';
import { CHARGE_MODE_LABEL, fieldErrorsOf, optionsOf, parkingError, rangeText } from '../format';
import { SlotPicker } from '../slots/pickers';
import {
  allotBody,
  allotErrors,
  emptyAllotForm,
  visibleClash,
  type AllotForm,
  type AllotPlan,
} from './allotmentForm';

/** Who holds the slot on the asked dates (BR-19-12), shown inline next to the slot (spec 11.1 "conflict"). */
export function ConflictNote({ c, from }: { c: SlotConflict; from: 'server' | 'preview' }) {
  return (
    <Alert tone={from === 'server' ? 'bad' : 'warn'} className="mb-3">
      <span data-testid="slot-conflict">
        {from === 'server' ? 'This slot is already allotted' : 'This slot is held'} by{' '}
        <strong>{c.unitLabel}</strong> from {rangeText(c.fromDate, c.toDate)}.{' '}
        {from === 'server'
          ? 'End that allotment first or pick other dates.'
          : 'Pick dates after it ends, or end that allotment first.'}
      </span>
    </Alert>
  );
}

/** Allot (spec 8.7): slot, flat search by label, tenure, dates, charge, document upload, reason. */
export function AllotDrawer({
  slot,
  plan,
  onClose,
  onDone,
}: {
  slot: Slot | null;
  plan: AllotPlan;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const today = todayIST();
  const [f, setF] = useState<AllotForm>(() => emptyAllotForm(today, slot));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SlotConflict | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof AllotForm>(k: K, v: AllotForm[K]) => {
    setF(x => ({ ...x, [k]: v }));
    if (k === 'slot' || k === 'fromDate' || k === 'toDate' || k === 'tenure') setConflict(null);
  };
  const preview = visibleClash(f);

  const submit = async () => {
    const e = allotErrors(f, today, plan);
    setErrors(e);
    setFormError(null);
    setConflict(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const r = await parkingSlotsService.allot(allotBody(f, plan));
      const raised = r.invoices.length
        ? ` Invoice ${r.invoices.map(i => `${i.invoiceNo} for ${inr(i.totalPaise)}`).join(', ')} raised.`
        : '';
      toast.show(`${r.slot.slotCode} allotted to ${r.unit?.label ?? 'the flat'}.${raised}`);
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SLOT_ALREADY_ALLOTTED') {
        setConflict(
          conflictOf(err.errors) ?? { unitLabel: 'another flat', fromDate: f.fromDate, toDate: null },
        );
      } else {
        setErrors(fieldErrorsOf(err));
        setFormError(parkingError(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title="Allot a slot"
      size={640}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Allot
          </Button>
        </div>
      }
    >
      {formError && <Alert tone="bad">{formError}</Alert>}
      <SlotPicker label="Slot" value={f.slot} onChange={s => set('slot', s)} error={errors.slotId} />
      {conflict ? (
        <ConflictNote c={conflict} from="server" />
      ) : (
        preview && <ConflictNote c={preview} from="preview" />
      )}
      <div className="mb-4">
        <UnitPicker
          label="Flat"
          required
          value={f.unit}
          onChange={u => set('unit', u)}
          error={errors.unitId}
        />
      </div>
      <Select
        label="Tenure"
        value={f.tenure}
        onChange={e => set('tenure', e.target.value as AllotForm['tenure'])}
        error={errors.tenure}
        options={[
          { value: 'SOCIETY_ALLOTTED', label: 'Society allotted (common-area slot)' },
          { value: 'OWNED', label: 'Owned (bought with the flat or as its own unit)' },
          ...(plan.rental ? [{ value: 'RENTED', label: 'Rented (used by another flat)' }] : []),
        ]}
      />
      {f.tenure === 'RENTED' && f.slot?.current && (
        <p className="-mt-2 mb-4 text-[13px] text-muted">
          Rented from {f.slot.current.unitLabel}; the dates must fall inside theirs.
        </p>
      )}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Input
          label="From"
          type="date"
          required
          value={f.fromDate}
          onChange={e => set('fromDate', e.target.value)}
          error={errors.fromDate}
          hint="A future date makes it scheduled."
        />
        <Input
          label="To (optional)"
          type="date"
          value={f.toDate}
          onChange={e => set('toDate', e.target.value)}
          error={errors.toDate}
          hint="Leave empty for no end date."
        />
      </div>
      <Checkbox
        label="This records an existing allotment (onboarding, no document needed)"
        checked={f.migration}
        onChange={e => set('migration', e.target.checked)}
      />
      {plan.charges && (
        <fieldset className="mb-2 rounded-2xl border border-[var(--line)] p-3">
          <legend className="px-1 text-[13px] font-semibold">Charge</legend>
          <Select
            label="How it is charged"
            value={f.chargeMode}
            onChange={e => set('chargeMode', e.target.value as AllotForm['chargeMode'])}
            options={[{ value: '', label: 'Society default' }, ...optionsOf(CHARGE_MODE_LABEL, CHARGE_MODES)]}
            hint="Billing rule: billed with maintenance. Monthly invoice: this module raises one invoice each month."
          />
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Input
              label="Monthly charge (₹)"
              inputMode="decimal"
              value={f.monthly}
              onChange={e => set('monthly', e.target.value)}
              error={errors.monthly}
              hint="Empty uses the default for the vehicle class."
            />
            <Input
              label="One-time charge (₹)"
              inputMode="decimal"
              value={f.oneTime}
              onChange={e => set('oneTime', e.target.value)}
              error={errors.oneTime}
              hint="Raised as one invoice now."
            />
          </div>
        </fieldset>
      )}
      {f.tenure === 'OWNED' && (
        <>
          <FileField
            label="Allotment letter or sale deed extract"
            purpose="PARKING_RECORD"
            onChange={id => set('documentFileId', id)}
            hint={f.migration ? 'Optional for an existing record.' : 'Needed for an owned slot.'}
          />
          {errors.documentFileId && (
            <p role="alert" className="-mt-3 mb-4 text-[12.5px] font-medium text-bad">
              {errors.documentFileId}
            </p>
          )}
        </>
      )}
      <Textarea
        label={
          f.slot?.slotUsage === 'DIFFERENTLY_ABLED' ? 'Reason (needed for this slot)' : 'Reason (optional)'
        }
        value={f.reason}
        onChange={e => set('reason', e.target.value)}
        error={errors.reason}
        maxLength={200}
      />
    </Drawer>
  );
}
