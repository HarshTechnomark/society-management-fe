'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import {
  CLASS_LABEL,
  DRAW_CHIP,
  GROUP_LABEL,
  PARKING_FEATURE,
  WAITLIST_CHIP,
  parkingError,
  whenText,
} from '@/components/parking/waitlist/format';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useCountdown } from '@/hooks/useCountdown';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { shortDate } from '@/lib/money';
import { parkingMeService as svc } from '@/services/parking.me';
import { drawKeyOf } from '@/services/parking.meMappers';
import type { MeParkingUnit, VehicleClass, WaitlistItem } from '@/types/parking.me';
import { PARKING_ME_PATH } from './MyParkingScreen';
import { ParkingPlanGate } from './ParkingPlanGate';

const CLASSES: VehicleClass[] = ['FOUR_WHEELER', 'TWO_WHEELER'];
export const drawPath = (drawRef: string) => `${PARKING_ME_PATH}/draws/${drawKeyOf(drawRef)}`;

/** Spec 11.2 Waitlist: Join (class, EV, covered), position, offer card with Accept / Decline and deadline, lottery result link. */
export function MyWaitlistScreen() {
  return (
    <ParkingPlanGate title="Parking waitlist" feature={PARKING_FEATURE.waitlist}>
      <Inner />
    </ParkingPlanGate>
  );
}

function Inner() {
  const load = useLoad(() => svc.myParking(), 'me-parking-waitlist');
  const canJoin = usePermission(PERMISSIONS.resident.household.create);
  const canAnswer = usePermission(PERMISSIONS.resident.household.edit);
  const inPlan = useFeature(PARKING_FEATURE.waitlist);
  const units = load.data ?? [];
  return (
    <Page>
      <PageHead
        title="Parking waitlist"
        sub="Join the queue for a slot. When a slot is offered to you, accept it before the deadline."
        actions={
          <Link href={PARKING_ME_PATH} className={buttonClasses('glass', 'sm')}>
            My parking
          </Link>
        }
      />
      {load.loading ? (
        <div className="skeleton h-48 w-full" />
      ) : load.error ? (
        <ErrorState error={load.error} action={<Button onClick={load.reload}>Retry</Button>} />
      ) : (
        <div className="flex flex-col gap-4">
          {units.map(u => (
            <Card key={u.unitId} title={units.length > 1 ? `Flat ${u.unitLabel}` : 'Your place in the queue'}>
              {(u.waitlist ?? []).length === 0 ? (
                <p className="text-[13.5px] text-muted">Your flat is not on the waitlist.</p>
              ) : (
                <ul className="flex flex-col gap-3">
                  {(u.waitlist ?? []).map(w => (
                    <EntryCard key={w.id} entry={w} canAnswer={canAnswer && inPlan} onChanged={load.reload} />
                  ))}
                </ul>
              )}
            </Card>
          ))}
          {canJoin && inPlan && units.length > 0 && <JoinCard units={units} onJoined={load.reload} />}
        </div>
      )}
    </Page>
  );
}

/** "3 days", "5 hours", "12 minutes": offers stay open for days (`parking.offerAcceptDays`). */
export function leftText(seconds: number): string {
  const unit = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
  if (seconds >= 86_400) return unit(Math.floor(seconds / 86_400), 'day');
  if (seconds >= 3_600) return unit(Math.floor(seconds / 3_600), 'hour');
  return unit(Math.max(1, Math.ceil(seconds / 60)), 'minute');
}

function Deadline({ until }: { until: string | null }) {
  const left = useCountdown(until);
  if (!until) return null;
  return (
    <p className="text-[13px] font-semibold text-[#6f4200]">
      {left > 0 ? `Answer by ${whenText(until)} (${leftText(left)} left)` : 'The offer has ended'}
    </p>
  );
}

function EntryCard({
  entry,
  canAnswer,
  onChanged,
}: {
  entry: WaitlistItem;
  canAnswer: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<'accept' | 'decline' | 'withdraw' | null>(null);
  const [confirm, setConfirm] = useState<'decline' | 'withdraw' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, tone] = WAITLIST_CHIP[entry.status];
  const offered = entry.status === 'OFFERED';
  const run = async (kind: 'accept' | 'decline' | 'withdraw') => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === 'accept') {
        const r = await svc.accept(entry.id, { version: entry.version });
        toast.show(`Slot ${r.allotment?.slot.slotCode ?? entry.offeredSlot?.slotCode ?? ''} is yours`);
      } else if (kind === 'decline') {
        await svc.decline(entry.id, entry.version);
        toast.show('Offer declined');
      } else {
        await svc.withdraw(entry.id, entry.version);
        toast.show('You left the waitlist');
      }
      setConfirm(null);
      onChanged();
    } catch (e) {
      setConfirm(null);
      setError(parkingError(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <li
      className={
        offered ? 'rounded-2xl border-2 border-gold bg-[#fbf2df] p-3.5' : 'rounded-2xl bg-white/60 p-3.5'
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[15px] font-bold">{CLASS_LABEL[entry.vehicleClass]}</span>
        <Chip tone={tone}>{label}</Chip>
        {entry.wantsEv && <Chip tone="info">EV charging</Chip>}
        {entry.preferCovered && <Chip tone="info">Covered</Chip>}
      </div>
      <p className="mt-1 text-[13.5px] text-ink-2">
        {entry.queuePosition ? `Position ${entry.queuePosition} · ` : ''}
        {GROUP_LABEL[entry.priorityGroup]} · joined {shortDate(entry.queuedAt)}
      </p>
      {offered && entry.offeredSlot && (
        <div className="mt-2">
          <p className="text-[16px] font-bold">Slot {entry.offeredSlot.slotCode} is offered to you</p>
          <Deadline until={entry.offerExpiresAt} />
        </div>
      )}
      {entry.drawRef && entry.drawStatus && (
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
          Lottery {entry.drawRef}
          {entry.drawRank != null && entry.drawStatus !== 'REJECTED' ? `, rank ${entry.drawRank}` : ''}
          <Chip tone={DRAW_CHIP[entry.drawStatus][1]}>{DRAW_CHIP[entry.drawStatus][0]}</Chip>
          <Link href={drawPath(entry.drawRef)} className="font-semibold text-navy underline">
            How was this decided?
          </Link>
        </p>
      )}
      {canAnswer && (
        <div className="mt-3 flex flex-wrap gap-2">
          {offered && (
            <>
              <Button
                size="sm"
                onClick={() => void run('accept')}
                loading={busy === 'accept'}
                disabled={!!busy}
              >
                Accept slot
              </Button>
              <Button size="sm" variant="glass" onClick={() => setConfirm('decline')} disabled={!!busy}>
                Decline
              </Button>
            </>
          )}
          <Button size="sm" variant="ghost" onClick={() => setConfirm('withdraw')} disabled={!!busy}>
            Leave waitlist
          </Button>
        </div>
      )}
      {error && (
        <Alert tone="bad" className="mt-2">
          {error}
        </Alert>
      )}
      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={
          confirm === 'decline' ? `Decline slot ${entry.offeredSlot?.slotCode ?? ''}?` : 'Leave the waitlist?'
        }
        description={
          confirm === 'decline'
            ? 'The slot goes to the next flat in line. You leave the waitlist and can join again at the back of the queue.'
            : 'You lose your place in the queue. You can join again later at the back of the queue.'
        }
        footer={
          <>
            <Button variant="glass" onClick={() => setConfirm(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={() => confirm && void run(confirm)} loading={busy !== null}>
              {confirm === 'decline' ? 'Decline' : 'Leave waitlist'}
            </Button>
          </>
        }
      >
        {null}
      </Modal>
    </li>
  );
}

function JoinCard({ units, onJoined }: { units: MeParkingUnit[]; onJoined: () => void }) {
  const toast = useToast();
  const [unitId, setUnitId] = useState(units.length === 1 ? String(units[0].unitId) : '');
  const unit = units.find(u => String(u.unitId) === unitId);
  const joined = new Set((unit?.waitlist ?? []).map(w => w.vehicleClass));
  const open = CLASSES.filter(c => !joined.has(c));
  const [cls, setCls] = useState<VehicleClass | ''>('');
  const chosen: VehicleClass | '' = cls && open.includes(cls) ? cls : (open[0] ?? '');
  const [wantsEv, setWantsEv] = useState(false);
  const [preferCovered, setPreferCovered] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (unit && open.length === 0) return null;
  const submit = async () => {
    if (!unitId) return setError('Choose your flat.');
    if (!chosen) return;
    setBusy(true);
    setError(null);
    try {
      const item = await svc.joinWaitlist({
        unitId: Number(unitId),
        vehicleClass: chosen,
        wantsEv,
        preferCovered,
        ...(note.trim() ? { preferenceNote: note.trim() } : {}),
      });
      toast.show(
        item.queuePosition ? `You are number ${item.queuePosition} in the queue` : 'You joined the waitlist',
      );
      setNote('');
      onJoined();
    } catch (e) {
      setError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Join the waitlist" sub="Flats with no slot yet are offered slots first.">
      {units.length > 1 && (
        <Select
          label="Flat"
          value={unitId}
          onChange={e => setUnitId(e.target.value)}
          options={[
            { value: '', label: 'Choose your flat' },
            ...units.map(u => ({ value: String(u.unitId), label: u.unitLabel })),
          ]}
        />
      )}
      <Select
        label="Vehicle type"
        value={chosen}
        onChange={e => setCls(e.target.value as VehicleClass)}
        options={(unit ? open : CLASSES).map(c => ({ value: c, label: CLASS_LABEL[c] }))}
      />
      <Checkbox
        label="I need an EV charging slot"
        checked={wantsEv}
        onChange={e => setWantsEv(e.target.checked)}
      />
      <Checkbox
        label="I prefer a covered slot"
        checked={preferCovered}
        onChange={e => setPreferCovered(e.target.checked)}
      />
      <Textarea
        label="Anything else (optional)"
        value={note}
        maxLength={200}
        onChange={e => setNote(e.target.value)}
      />
      {error && (
        <Alert tone="bad" className="mb-3">
          {error}
        </Alert>
      )}
      <Button onClick={() => void submit()} loading={busy}>
        Join waitlist
      </Button>
    </Card>
  );
}
