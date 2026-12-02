'use client';
import { useState } from 'react';
import { FlatPicker } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { todayIST } from '@/lib/indiaDate';
import { parkingWaitlistService as svc } from '@/services/parking.me';
import { drawSlotProblems } from '@/services/parking.meMappers';
import type { Draw, DrawSlotProblem, SlotOption, VehicleClass, WaitlistItem } from '@/types/parking.me';
import { CLASS_LABEL, parkingError, slotProblemText, whenText } from './format';

const CLASS_OPTIONS = (['FOUR_WHEELER', 'TWO_WHEELER'] as VehicleClass[]).map(c => ({
  value: c,
  label: CLASS_LABEL[c],
}));
const slotText = (s: SlotOption) =>
  [
    s.slotCode,
    s.locationLabel ?? s.levelLabel,
    s.isCovered ? 'covered' : 'open',
    s.isEvCharging ? 'EV' : null,
  ]
    .filter(Boolean)
    .join(' · ');

function FreeSlots({
  vehicleClass,
  children,
}: {
  vehicleClass: VehicleClass;
  children: (s: SlotOption[]) => React.ReactNode;
}) {
  const load = useLoad(() => svc.freeSlots(vehicleClass), vehicleClass);
  if (load.loading) return <div className="skeleton h-16 w-full" />;
  if (load.error)
    return (
      <Alert tone="bad">
        Free slots could not be loaded. {parkingError(load.error)}{' '}
        <button type="button" className="underline" onClick={load.reload}>
          Retry
        </button>
      </Alert>
    );
  const slots = load.data ?? [];
  if (!slots.length)
    return (
      <Alert tone="info">
        No free {CLASS_LABEL[vehicleClass].toLowerCase()} slots. Add or free a slot first.
      </Alert>
    );
  return <>{children(slots)}</>;
}

/** 8.16 Add on behalf (BR-19-52): flat, class and preferences. */
export function AddFlatDialog({
  open,
  vehicleClass,
  onClose,
  onDone,
}: {
  open: boolean;
  vehicleClass: VehicleClass;
  onClose: () => void;
  onDone: (item: WaitlistItem) => void;
}) {
  const toast = useToast();
  const [unitId, setUnitId] = useState<number | null>(null);
  const [cls, setCls] = useState<VehicleClass>(vehicleClass);
  const [wantsEv, setWantsEv] = useState(false);
  const [preferCovered, setPreferCovered] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!unitId) return setError('Choose a flat.');
    setBusy(true);
    setError(null);
    try {
      const item = await svc.join({
        unitId,
        vehicleClass: cls,
        wantsEv,
        preferCovered,
        ...(note.trim() ? { preferenceNote: note.trim() } : {}),
      });
      toast.show(`${item.unitLabel} added to the waitlist`);
      onDone(item);
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add flat to the waitlist"
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Add flat
          </Button>
        </>
      }
    >
      <FlatPicker value={unitId} onChange={id => setUnitId(id)} />
      <Select
        label="Vehicle type"
        value={cls}
        onChange={e => setCls(e.target.value as VehicleClass)}
        options={CLASS_OPTIONS}
      />
      <Checkbox
        label="Wants an EV charging slot"
        checked={wantsEv}
        onChange={e => setWantsEv(e.target.checked)}
      />
      <Checkbox
        label="Prefers a covered slot"
        checked={preferCovered}
        onChange={e => setPreferCovered(e.target.checked)}
      />
      <Textarea
        label="Preference note (optional)"
        value={note}
        maxLength={200}
        onChange={e => setNote(e.target.value)}
      />
      {error && <Alert tone="bad">{error}</Alert>}
    </Modal>
  );
}

/** FIFO offer (BR-19-54): a free slot of the class; out-of-turn needs a reason, a non-EV slot for an EV entry needs "Offer anyway". */
export function OfferDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: WaitlistItem;
  onClose: () => void;
  onDone: (item: WaitlistItem) => void;
}) {
  const toast = useToast();
  const [slotId, setSlotId] = useState('');
  const [ignorePreference, setIgnore] = useState(false);
  const [needReason, setNeedReason] = useState(entry.queuePosition !== null && entry.queuePosition > 1);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!slotId) return setError('Choose a slot.');
    if (needReason && reason.trim().length < 5)
      return setError('Give a reason of at least 5 characters to offer out of turn.');
    setBusy(true);
    setError(null);
    try {
      const item = await svc.offer(entry.id, {
        version: entry.version,
        slotId: Number(slotId),
        ...(ignorePreference ? { ignorePreference: true } : {}),
        ...(needReason && reason.trim() ? { overrideReason: reason.trim() } : {}),
      });
      toast.show(`Slot ${item.offeredSlot?.slotCode ?? ''} offered to ${item.unitLabel}`);
      onDone(item);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'NOT_HEAD_OF_QUEUE') setNeedReason(true);
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Offer a slot to ${entry.unitLabel}`}
      description={`${CLASS_LABEL[entry.vehicleClass]} · position ${entry.queuePosition ?? '-'}${entry.wantsEv ? ' · wants EV' : ''}${entry.preferCovered ? ' · prefers covered' : ''}`}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Offer slot
          </Button>
        </>
      }
    >
      <FreeSlots vehicleClass={entry.vehicleClass}>
        {slots => (
          <Select
            label="Slot"
            value={slotId}
            onChange={e => setSlotId(e.target.value)}
            options={[
              { value: '', label: 'Choose a slot' },
              ...slots.map(s => ({ value: String(s.id), label: slotText(s) })),
            ]}
          />
        )}
      </FreeSlots>
      {entry.wantsEv && (
        <Checkbox
          label="Offer anyway if the slot has no EV charger"
          checked={ignorePreference}
          onChange={e => setIgnore(e.target.checked)}
        />
      )}
      {needReason && (
        <Textarea
          label="Reason to offer out of turn"
          hint="This flat is not first in the queue. The reason is kept in the audit trail."
          value={reason}
          maxLength={200}
          onChange={e => setReason(e.target.value)}
        />
      )}
      <p className="text-[12.5px] text-muted">The flat gets the offer and has a few days to accept it.</p>
      {error && <Alert tone="bad">{error}</Alert>}
    </Modal>
  );
}

/** Accept on behalf (BR-19-55): from today or a later date. */
export function AcceptDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: WaitlistItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [fromDate, setFrom] = useState(todayIST());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await svc.accept(entry.id, { version: entry.version, ...(fromDate ? { fromDate } : {}) });
      toast.show(
        `${r.allotment?.slot.slotCode ?? entry.offeredSlot?.slotCode ?? 'Slot'} allotted to ${entry.unitLabel}`,
      );
      onDone();
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Accept the offer for ${entry.unitLabel}`}
      description={`Slot ${entry.offeredSlot?.slotCode ?? '-'} · offer open until ${whenText(entry.offerExpiresAt)}`}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Accept and allot
          </Button>
        </>
      }
    >
      <Input
        label="Allotted from"
        type="date"
        value={fromDate}
        min={todayIST()}
        onChange={e => setFrom(e.target.value)}
        hint="Use this when the flat accepted on paper or by phone."
      />
      {error && <Alert tone="bad">{error}</Alert>}
    </Modal>
  );
}

/** Decline or withdraw on behalf, with an optional reason. */
export function CloseEntryDialog({
  entry,
  action,
  onClose,
  onDone,
}: {
  entry: WaitlistItem;
  action: 'decline' | 'withdraw';
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const decline = action === 'decline';
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const body = { version: entry.version, ...(reason.trim() ? { reason: reason.trim() } : {}) };
      await (decline ? svc.decline(entry.id, body) : svc.withdraw(entry.id, body));
      toast.show(
        decline ? `Offer declined for ${entry.unitLabel}` : `${entry.unitLabel} removed from the waitlist`,
      );
      onDone();
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={decline ? `Decline the offer for ${entry.unitLabel}` : `Withdraw ${entry.unitLabel}`}
      description={
        decline
          ? 'A lottery offer passes to the next flat in line automatically.'
          : 'The flat leaves the waitlist. It can join again later at the back of the queue.'
      }
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={busy}>
            {decline ? 'Decline offer' : 'Withdraw'}
          </Button>
        </>
      }
    >
      <Textarea
        label="Reason (optional)"
        value={reason}
        maxLength={300}
        onChange={e => setReason(e.target.value)}
      />
      {error && <Alert tone="bad">{error}</Alert>}
    </Modal>
  );
}

const PRINTABLE = /^[\x20-\x7E]+$/;
/** BR-19-56: 1 to 200 free slots of the class and a seed text of 8 to 120 printable characters. */
export function RunLotteryDialog({
  open,
  vehicleClass,
  waiting,
  onClose,
  onDone,
}: {
  open: boolean;
  vehicleClass: VehicleClass;
  waiting: number;
  onClose: () => void;
  onDone: (draw: Draw) => void;
}) {
  const toast = useToast();
  const [picked, setPicked] = useState<number[]>([]);
  const [seed, setSeed] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<DrawSlotProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const seedError =
    seed && (seed.length < 8 || seed.length > 120 || !PRINTABLE.test(seed))
      ? 'Use 8 to 120 letters, digits, spaces or punctuation.'
      : null;
  const toggle = (id: number) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const submit = async () => {
    if (!picked.length) return setError('Choose at least one slot.');
    if (picked.length > 200) return setError('Choose at most 200 slots.');
    if (!seed || seedError) return setError('Enter the seed text published before the draw.');
    setBusy(true);
    setError(null);
    setProblems([]);
    try {
      const draw = await svc.runDraw({ vehicleClass, slotIds: picked, seedText: seed });
      toast.show(`Lottery ${draw.drawRef} drawn. Another committee member must confirm it.`);
      onDone(draw);
    } catch (e) {
      setProblems(drawSlotProblems(e));
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  const problemOf = (id: number) => problems.find(p => p.slotId === id);
  const unknown = problems.filter(p => !picked.includes(p.slotId));
  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={`Run a ${CLASS_LABEL[vehicleClass].toLowerCase()} lottery`}
      description={`${waiting} ${waiting === 1 ? 'flat is' : 'flats are'} waiting. Flats with no slot yet come first; within each group the seed decides.`}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} loading={busy}>
            Run lottery
          </Button>
        </>
      }
    >
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">
          Slots to give out ({picked.length} chosen)
        </legend>
        <FreeSlots vehicleClass={vehicleClass}>
          {slots => (
            <ul className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
              {slots.map(s => {
                const p = problemOf(s.id);
                return (
                  <li key={s.id}>
                    <Checkbox
                      label={slotText(s)}
                      checked={picked.includes(s.id)}
                      onChange={() => toggle(s.id)}
                      error={p ? `${s.slotCode}: ${slotProblemText(p.reason)}` : null}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </FreeSlots>
      </fieldset>
      <Input
        label="Seed text"
        value={seed}
        maxLength={120}
        onChange={e => setSeed(e.target.value)}
        error={seedError}
        placeholder="Sensex close 14-Nov-2026 77,412.35"
        hint="A value published before the draw that nobody can choose, for example a stock index close. Tell residents in advance which value you will use."
      />
      {error && (
        <Alert tone="bad">
          {error}
          {unknown.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {unknown.map(p => (
                <li key={p.slotId}>
                  {p.slotCode ?? `Slot ${p.slotId}`}: {slotProblemText(p.reason)}
                </li>
              ))}
            </ul>
          )}
        </Alert>
      )}
    </Modal>
  );
}
