'use client';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { UnitPicker } from '@/components/maintenance/invoices/InvoiceBits';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { conflictOf } from '@/services/parking.slots.mappers';
import { parkingSlotsService } from '@/services/parking.slots';
import { CHARGE_MODES, type AllotmentDetail, type Slot, type SlotConflict } from '@/types/parking.slots';
import {
  ALLOTMENT_STATUS_LABEL,
  ALLOTMENT_STATUS_TONE,
  CHARGE_MODE_LABEL,
  END_REASON_LABEL,
  SOURCE_LABEL,
  TENURE_LABEL,
  TENURE_TONE,
  chargeText,
  optionsOf,
  paiseToRupees,
  parkingError,
  plainError,
  rangeText,
  rupeesToPaise,
} from '../format';
import { SlotPicker } from '../slots/pickers';
import { ConflictNote } from './AllotDrawer';

export interface AllotmentRights {
  /** `parking.slots.edit` and `parking.slot_allotment` in the plan. */
  canEdit: boolean;
  /** `parking.parking_charges`: the charge fields can be changed. */
  charges: boolean;
  /** `parking.slot_swap_rental_marketplace`: swap. */
  swap: boolean;
}

type Action = 'charge' | 'end' | 'cancel' | 'transfer' | 'swap' | null;

/** Allotment detail (8.6) with End, Cancel, Transfer, Swap (Premium) and Edit charge (8.8, 8.9). */
export function AllotmentDrawer({
  id,
  rights,
  onClose,
  onChanged,
}: {
  id: number;
  rights: AllotmentRights;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [tick, setTick] = useState(0);
  const load = useLoad(() => parkingSlotsService.allotment(id), `${id}-${tick}`);
  const [action, setAction] = useState<Action>(null);
  const a = load.data;
  const open = !!a && (a.status === 'ACTIVE' || a.status === 'SCHEDULED');
  const holder = !!a && a.parentAllotmentId == null;
  const done = () => {
    setAction(null);
    setTick(t => t + 1);
    onChanged();
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={a ? `${a.slot.slotCode} · ${a.unit?.label ?? 'Guest'}` : 'Allotment'}
      size={640}
      footer={
        a &&
        rights.canEdit &&
        open && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="glass" onClick={() => setAction('charge')}>
              {rights.charges ? 'Edit charge' : 'Edit'}
            </Button>
            {a.status === 'ACTIVE' && holder && (
              <Button size="sm" variant="glass" onClick={() => setAction('transfer')}>
                Transfer
              </Button>
            )}
            {a.status === 'ACTIVE' && holder && rights.swap && (
              <Button size="sm" variant="glass" onClick={() => setAction('swap')}>
                Swap
              </Button>
            )}
            {a.status === 'SCHEDULED' ? (
              <Button size="sm" variant="danger-soft" onClick={() => setAction('cancel')}>
                Cancel allotment
              </Button>
            ) : (
              <Button size="sm" variant="danger-soft" onClick={() => setAction('end')}>
                End
              </Button>
            )}
          </div>
        )
      }
    >
      {load.error != null ? (
        <ErrorState
          error={plainError(load.error)}
          action={
            <Button size="sm" onClick={load.reload}>
              Try again
            </Button>
          }
        />
      ) : !a ? (
        <div className="skeleton h-48 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            <Chip tone={TENURE_TONE[a.tenure]}>{TENURE_LABEL[a.tenure] ?? a.tenure}</Chip>
            <Chip tone={ALLOTMENT_STATUS_TONE[a.status]}>{ALLOTMENT_STATUS_LABEL[a.status] ?? a.status}</Chip>
            <Chip>{SOURCE_LABEL[a.source] ?? a.source}</Chip>
          </div>
          <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[14px]">
            <Info label="Slot" value={a.slot.slotCode} />
            <Info label="Flat" value={a.unit?.label ?? '-'} />
            <Info label="Dates" value={rangeText(a.fromDate, a.toDate)} />
            <Info label="Charge" value={chargeText(a.chargeMode, a.monthlyChargePaise)} />
            {a.lastBilledMonth && <Info label="Last billed month" value={a.lastBilledMonth} />}
            {a.oneTimeChargePaise > 0 && <Info label="One-time charge" value={inr(a.oneTimeChargePaise)} />}
            {a.endReason && (
              <Info label="Ended because" value={END_REASON_LABEL[a.endReason] ?? a.endReason} />
            )}
            {a.previous && (
              <Info label="Came from" value={a.previous.unitLabel ?? `Allotment ${a.previous.id}`} />
            )}
            {a.reason && <Info label="Reason" value={a.reason} />}
            <Info label="Document" value={a.documentFileId ? 'Attached' : 'None'} />
          </dl>
          {a.rentals.length > 0 && (
            <section aria-label="Rentals" className="mb-4">
              <h3 className="mb-1 text-[14px] font-bold">Rented to</h3>
              <ul className="flex flex-col gap-1 text-[13.5px]">
                {a.rentals.map(r => (
                  <li key={r.id}>
                    {r.unit?.label ?? '-'} · {rangeText(r.fromDate, r.toDate)} ·{' '}
                    {ALLOTMENT_STATUS_LABEL[r.status] ?? r.status}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-label="Invoices">
            <h3 className="mb-1 text-[14px] font-bold">Invoices</h3>
            {a.invoices.length === 0 ? (
              <p className="text-[14px] text-muted">No invoice raised for this allotment.</p>
            ) : (
              <ul className="flex flex-col gap-1 text-[13.5px]">
                {a.invoices.map(i => (
                  <li key={i.invoiceId}>
                    {i.invoiceNo} · {inr(i.totalPaise)}
                    {i.status ? ` · ${i.status.toLowerCase().replace(/_/g, ' ')}` : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {action === 'charge' && (
            <ChargeDialog a={a} charges={rights.charges} onClose={() => setAction(null)} onDone={done} />
          )}
          {action === 'end' && <EndDialog a={a} onClose={() => setAction(null)} onDone={done} />}
          {action === 'cancel' && <CancelDialog a={a} onClose={() => setAction(null)} onDone={done} />}
          {action === 'transfer' && <TransferDialog a={a} onClose={() => setAction(null)} onDone={done} />}
          {action === 'swap' && <SwapDialog a={a} onClose={() => setAction(null)} onDone={done} />}
        </>
      )}
    </Drawer>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[12px] font-semibold text-muted">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** Shared run-and-report for the small dialogs. */
function useRun(onDone: () => void) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<SlotConflict | null>(null);
  const run = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    setError(null);
    setConflict(null);
    try {
      await fn();
      toast.show(message);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'SLOT_ALREADY_ALLOTTED' && conflictOf(e.errors))
        setConflict(conflictOf(e.errors));
      else setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, conflict, run, setError };
}

function Footer({
  busy,
  label,
  onClose,
  onGo,
  danger,
}: {
  busy: boolean;
  label: string;
  onClose: () => void;
  onGo: () => void;
  danger?: boolean;
}) {
  return (
    <>
      <Button variant="glass" onClick={onClose}>
        Back
      </Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={busy} onClick={onGo}>
        {label}
      </Button>
    </>
  );
}

/** PATCH (8.8): charge fields and `toDate`; extending re-checks BR-19-12. */
function ChargeDialog({
  a,
  charges,
  onClose,
  onDone,
}: {
  a: AllotmentDetail;
  charges: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const r = useRun(onDone);
  const [mode, setMode] = useState(a.chargeMode);
  const [monthly, setMonthly] = useState(paiseToRupees(a.monthlyChargePaise));
  const [toDate, setToDate] = useState(a.toDate ?? '');
  const go = () => {
    const paise = rupeesToPaise(monthly);
    if (charges && (paise === null || paise > 10_000_000))
      return r.setError('Enter an amount up to ₹1,00,000.');
    if (charges && mode === 'MONTHLY_ADHOC' && paise === 0)
      return r.setError('A monthly invoice needs an amount above zero.');
    if (toDate && toDate < a.fromDate) return r.setError('The end cannot be before the start.');
    const body: Parameters<typeof parkingSlotsService.updateAllotment>[1] = { version: a.version };
    if (charges && mode !== a.chargeMode) body.chargeMode = mode;
    if (charges && paise !== a.monthlyChargePaise) body.monthlyChargePaise = paise ?? 0;
    if ((toDate || null) !== a.toDate) body.toDate = toDate || null;
    if (Object.keys(body).length === 1) return onClose();
    void r.run(() => parkingSlotsService.updateAllotment(a.id, body), 'Allotment saved.');
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={charges ? 'Edit charge' : 'Edit allotment'}
      footer={<Footer busy={r.busy} label="Save" onClose={onClose} onGo={go} />}
    >
      {r.error && <Alert tone="bad">{r.error}</Alert>}
      {r.conflict && <ConflictNote c={r.conflict} from="server" />}
      {charges && (
        <>
          <Select
            label="How it is charged"
            value={mode}
            onChange={e => setMode(e.target.value as typeof mode)}
            options={optionsOf(CHARGE_MODE_LABEL, CHARGE_MODES)}
            hint="A change away from monthly invoice takes effect from next month."
          />
          <Input
            label="Monthly charge (₹)"
            inputMode="decimal"
            value={monthly}
            onChange={e => setMonthly(e.target.value)}
          />
        </>
      )}
      <Input
        label="To (optional)"
        type="date"
        value={toDate}
        onChange={e => setToDate(e.target.value)}
        hint="Leave empty for no end date."
      />
    </Modal>
  );
}

/** End (8.8, BR-19-15): a past date ends it now, a later one keeps it active until then. */
function EndDialog({ a, onClose, onDone }: { a: AllotmentDetail; onClose: () => void; onDone: () => void }) {
  const r = useRun(onDone);
  const [toDate, setToDate] = useState(todayIST() < a.fromDate ? a.fromDate : todayIST());
  const [endReason, setEndReason] = useState<'RELEASED' | 'REVOKED'>('RELEASED');
  const [note, setNote] = useState('');
  const go = () => {
    if (!toDate || toDate < a.fromDate)
      return r.setError(`The last day cannot be before ${shortDate(a.fromDate)}.`);
    void r.run(
      () =>
        parkingSlotsService.endAllotment(a.id, {
          version: a.version,
          toDate,
          endReason,
          endNote: note.trim() || null,
        }),
      `${a.slot.slotCode} allotment ends on ${shortDate(toDate)}.`,
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`End ${a.slot.slotCode} for ${a.unit?.label ?? 'this flat'}`}
      description={
        a.rentals.some(x => x.status === 'ACTIVE' || x.status === 'SCHEDULED')
          ? 'Its rentals end on the same day.'
          : undefined
      }
      footer={<Footer busy={r.busy} label="End allotment" danger onClose={onClose} onGo={go} />}
    >
      {r.error && <Alert tone="bad">{r.error}</Alert>}
      <Input label="Last day" type="date" required value={toDate} onChange={e => setToDate(e.target.value)} />
      <Select
        label="Why"
        value={endReason}
        onChange={e => setEndReason(e.target.value as typeof endReason)}
        options={[
          { value: 'RELEASED', label: 'Released by the flat' },
          { value: 'REVOKED', label: 'Revoked by the society' },
        ]}
      />
      <Textarea
        label="Note (optional)"
        value={note}
        onChange={e => setNote(e.target.value)}
        maxLength={300}
      />
    </Modal>
  );
}

function CancelDialog({
  a,
  onClose,
  onDone,
}: {
  a: AllotmentDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const r = useRun(onDone);
  const [note, setNote] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      title={`Cancel the scheduled allotment of ${a.slot.slotCode}?`}
      footer={
        <Footer
          busy={r.busy}
          label="Cancel allotment"
          danger
          onClose={onClose}
          onGo={() =>
            void r.run(
              () =>
                parkingSlotsService.cancelAllotment(a.id, {
                  version: a.version,
                  endNote: note.trim() || null,
                }),
              'Allotment cancelled.',
            )
          }
        />
      }
    >
      {r.error && <Alert tone="bad">{r.error}</Alert>}
      <Textarea
        label="Note (optional)"
        value={note}
        onChange={e => setNote(e.target.value)}
        maxLength={300}
      />
    </Modal>
  );
}

/** Transfer (8.9, BR-19-16): ends the day before and starts the same slot for the other flat. */
function TransferDialog({
  a,
  onClose,
  onDone,
}: {
  a: AllotmentDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const r = useRun(onDone);
  const [unit, setUnit] = useState<{ id: number; label: string } | null>(null);
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState('');
  const go = () => {
    if (!unit) return r.setError('Choose the flat to transfer to.');
    if (unit.id === a.unit?.id) return r.setError('Choose a different flat.');
    if (!date || date <= a.fromDate)
      return r.setError(`The transfer date must be after ${shortDate(a.fromDate)}.`);
    void r.run(
      () =>
        parkingSlotsService.transfer(a.id, {
          version: a.version,
          toUnitId: unit.id,
          transferDate: date,
          endNote: note.trim() || null,
        }),
      `${a.slot.slotCode} transferred to ${unit.label} from ${shortDate(date)}.`,
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Transfer ${a.slot.slotCode}`}
      description={`${a.unit?.label ?? 'The flat'} keeps it until the day before; the new flat gets the same terms.`}
      footer={<Footer busy={r.busy} label="Transfer" onClose={onClose} onGo={go} />}
    >
      {r.error && <Alert tone="bad">{r.error}</Alert>}
      {r.conflict && <ConflictNote c={r.conflict} from="server" />}
      <div className="mb-4">
        <UnitPicker label="To flat" required value={unit} onChange={setUnit} />
      </div>
      <Input
        label="Transfer date"
        type="date"
        required
        value={date}
        onChange={e => setDate(e.target.value)}
      />
      <Textarea
        label="Note (optional)"
        value={note}
        onChange={e => setNote(e.target.value)}
        maxLength={300}
      />
    </Modal>
  );
}

/** Swap (8.9, BR-19-17, Premium): two active holders of the same vehicle class exchange slots. */
function SwapDialog({ a, onClose, onDone }: { a: AllotmentDetail; onClose: () => void; onDone: () => void }) {
  const r = useRun(onDone);
  const [other, setOther] = useState<Slot | null>(null);
  const [date, setDate] = useState(todayIST());
  const go = async () => {
    if (!other?.current) return r.setError('Choose an allotted slot to swap with.');
    if (other.current.unitId === a.unit?.id) return r.setError('Choose a slot of another flat.');
    if (!date) return r.setError('Choose the swap date.');
    await r.run(
      async () => {
        // The other side's version comes from its detail (the slot list carries only the allotment id).
        const b = await parkingSlotsService.allotment(other.current!.allotmentId);
        return parkingSlotsService.swap({
          a: { allotmentId: a.id, version: a.version },
          b: { allotmentId: b.id, version: b.version },
          swapDate: date,
        });
      },
      `${a.slot.slotCode} and ${other.slotCode} swapped from ${shortDate(date)}.`,
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Swap ${a.slot.slotCode} with another flat`}
      description="Both allotments end the day before and each flat gets the other slot."
      footer={<Footer busy={r.busy} label="Swap" onClose={onClose} onGo={() => void go()} />}
    >
      {r.error && <Alert tone="bad">{r.error}</Alert>}
      <SlotPicker
        label="Swap with slot"
        value={other}
        onChange={setOther}
        vehicleClass={a.slot.vehicleClass}
        allotted
        exclude={a.slot.id}
      />
      <Input label="Swap date" type="date" required value={date} onChange={e => setDate(e.target.value)} />
    </Modal>
  );
}
