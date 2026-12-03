'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import {
  CLASS_LABEL,
  CLASS_PLURAL,
  TENURE_LABEL,
  VEHICLE_CHIP,
  WAITLIST_CHIP,
  parkingError,
  whenText,
} from '@/components/parking/waitlist/format';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip, type Tone } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { todayIST, addDaysIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { parkingMeService as svc } from '@/services/parking.me';
import type { MeParkingUnit, MeVehicle, VehicleClass } from '@/types/parking.me';
import { PARKING_RESIDENT_LINKS_C, type ParkingLink } from '../hookups.feC';
import { PARKING_ME_FEATURE, ParkingPlanGate } from './ParkingPlanGate';

export const PARKING_ME_PATH = '/resident/parking';

/** Insurance badge: red when the date has passed, amber within 30 days. */
export function insuranceBadge(validTo: string | null, today = todayIST()): [string, Tone] | null {
  if (!validTo) return null;
  if (validTo < today) return ['Insurance expired', 'bad'];
  if (validTo <= addDaysIST(today, 30)) return [`Insurance till ${shortDate(validTo)}`, 'warn'];
  return [`Insurance till ${shortDate(validTo)}`, 'ok'];
}

/** "1 of 2 cars". */
export function limitText(cls: VehicleClass, l: { limit: number; current: number }): string {
  const [one, many] = CLASS_PLURAL[cls];
  return `${l.current} of ${l.limit} ${l.limit === 1 ? one : many}`;
}

/** Spec 11.2 My parking: per flat, slots (with recent lottery wins), vehicles, limits, waitlist status and guest bookings. */
export function MyParkingScreen() {
  return (
    <ParkingPlanGate title="Parking">
      <Inner />
    </ParkingPlanGate>
  );
}

function Inner() {
  const load = useLoad(() => svc.myParking(), 'me-parking');
  const mayAdd = usePermission(PERMISSIONS.resident.household.create);
  const inPlan = useFeature(PARKING_ME_FEATURE);
  const canAdd = mayAdd && inPlan;
  return (
    <Page>
      <PageHead
        title="My parking"
        sub="Your slots, vehicles and place on the waitlist."
        actions={
          canAdd ? (
            <Link href={`${PARKING_ME_PATH}/vehicles/new`} className={buttonClasses('primary', 'sm')}>
              Add vehicle
            </Link>
          ) : undefined
        }
      />
      <ParkingLinks />
      {load.loading ? (
        <div className="skeleton h-48 w-full" />
      ) : load.error ? (
        <ErrorState error={load.error} action={<Button onClick={load.reload}>Retry</Button>} />
      ) : !load.data?.length ? (
        <EmptyState title="No flat linked" text="Your flat is not linked to your account yet." />
      ) : (
        <div className="flex flex-col gap-4">
          {load.data.map(u => (
            <UnitCard key={u.unitId} unit={u} many={load.data!.length > 1} onChanged={load.reload} />
          ))}
        </div>
      )}
    </Page>
  );
}

/** Guest parking and parking problems (FE-C pages), each shown with its permission and plan key. */
function ParkingLinks() {
  return (
    <nav aria-label="More parking" className="mb-4 flex flex-wrap gap-2">
      {PARKING_RESIDENT_LINKS_C.map(l => (
        <ParkingLinkItem key={l.href} link={l} />
      ))}
    </nav>
  );
}

function ParkingLinkItem({ link }: { link: ParkingLink }) {
  const may = usePermission(link.permission);
  const inPlan = useFeature(link.feature);
  if (!may || !inPlan) return null;
  return (
    <Link href={link.href} className={buttonClasses('glass', 'sm')}>
      {link.label}
    </Link>
  );
}

function UnitCard({ unit, many, onChanged }: { unit: MeParkingUnit; many: boolean; onChanged: () => void }) {
  const mayRemove = usePermission(PERMISSIONS.resident.household.delete);
  const inPlan = useFeature(PARKING_ME_FEATURE);
  const canRemove = mayRemove && inPlan;
  const [removing, setRemoving] = useState<MeVehicle | null>(null);
  const limits = unit.limits
    ? (Object.entries(unit.limits) as [VehicleClass, { limit: number; current: number }][])
    : [];
  return (
    <Card title={many ? `Flat ${unit.unitLabel}` : undefined}>
      <div className="flex flex-col gap-5">
        {(unit.openViolationsAgainstUnit ?? 0) > 0 && (
          <p
            role="status"
            className="rounded-2xl bg-[#f6dcda] px-3 py-2 text-[13.5px] font-semibold text-[#8a1d17]"
          >
            {unit.openViolationsAgainstUnit === 1
              ? '1 parking complaint is open against your flat.'
              : `${unit.openViolationsAgainstUnit} parking complaints are open against your flat.`}
          </p>
        )}

        <section aria-label={`Slots of ${unit.unitLabel}`}>
          <h2 className="mb-2 text-[16px] font-bold">Slots</h2>
          {unit.slots.length === 0 ? (
            <p className="text-[13.5px] text-muted">
              No slot allotted.{' '}
              {unit.waitlist !== null && (
                <Link href={`${PARKING_ME_PATH}/waitlist`} className="font-semibold text-navy underline">
                  Join the waitlist
                </Link>
              )}
            </p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {unit.slots.map(s => (
                <li key={s.allotmentId} className="rounded-2xl bg-white/60 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[17px] font-bold">{s.slotCode}</span>
                    <Chip tone="info">{TENURE_LABEL[s.tenure]}</Chip>
                    {s.isEvCharging && <Chip tone="ok">EV charging</Chip>}
                  </div>
                  {s.location && <p className="text-[13.5px] text-ink-2">{s.location}</p>}
                  <p className="text-[12.5px] text-muted">
                    From {shortDate(s.fromDate)}
                    {s.toDate ? ` to ${shortDate(s.toDate)}` : ''}
                    {s.monthlyChargePaise > 0 ? ` · ${inr(s.monthlyChargePaise)} a month` : ''}
                  </p>
                </li>
              ))}
            </ul>
          )}
          {unit.recentDraws !== null && unit.recentDraws.length > 0 && (
            <ul aria-label={`Lottery wins of ${unit.unitLabel}`} className="mt-2 flex flex-col gap-1.5">
              {unit.recentDraws.map(d => (
                <li key={d.entryId} className="rounded-2xl bg-white/60 px-3 py-2 text-[13.5px]">
                  <span className="font-semibold">Won in lottery {d.drawRef}</span>{' '}
                  <span className="text-muted">
                    ({CLASS_LABEL[d.vehicleClass]}
                    {d.drawRank != null ? `, rank ${d.drawRank}` : ''}) —
                  </span>{' '}
                  <Link
                    href={`${PARKING_ME_PATH}/draws/${d.drawKey}`}
                    className="font-semibold text-navy underline"
                  >
                    How was this decided?
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label={`Vehicles of ${unit.unitLabel}`}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-[16px] font-bold">Vehicles</h2>
            {limits.length > 0 && (
              <p className="text-[13px] text-muted">{limits.map(([c, l]) => limitText(c, l)).join(' · ')}</p>
            )}
          </div>
          {unit.vehicles.length === 0 ? (
            <p className="text-[13.5px] text-muted">No vehicle registered.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {unit.vehicles.map(v => {
                const [label, tone] = VEHICLE_CHIP[v.status];
                const ins = insuranceBadge(v.insuranceValidTo);
                return (
                  <li key={v.id} className="rounded-2xl bg-white/60 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[16px] font-bold">{v.regNoDisplay}</span>
                      <Chip tone={tone}>{label}</Chip>
                    </div>
                    <p className="text-[13px] text-ink-2">{CLASS_LABEL[v.vehicleClass]}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {ins && <Chip tone={ins[1]}>{ins[0]}</Chip>}
                      {v.stickers.map(s => (
                        <Chip key={s} tone="neutral">
                          Sticker {s}
                        </Chip>
                      ))}
                    </div>
                    {canRemove && v.status !== 'INACTIVE' && (
                      <Button size="xs" variant="ghost" className="mt-2" onClick={() => setRemoving(v)}>
                        Remove
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {unit.waitlist !== null && unit.waitlist.length > 0 && (
          <section aria-label={`Waitlist of ${unit.unitLabel}`}>
            <h2 className="mb-2 text-[16px] font-bold">Waitlist</h2>
            <ul className="flex flex-col gap-2">
              {unit.waitlist.map(w => {
                const [label, tone] = WAITLIST_CHIP[w.status];
                return (
                  <li
                    key={w.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/60 p-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{CLASS_LABEL[w.vehicleClass]}</span>
                        <Chip tone={tone}>{label}</Chip>
                      </div>
                      <p className="text-[13px] text-muted">
                        {w.status === 'OFFERED' && w.offeredSlot
                          ? `Slot ${w.offeredSlot.slotCode} offered · answer by ${whenText(w.offerExpiresAt)}`
                          : w.queuePosition
                            ? `Position ${w.queuePosition} in the queue`
                            : ''}
                      </p>
                    </div>
                    <Link
                      href={`${PARKING_ME_PATH}/waitlist`}
                      className={buttonClasses(w.status === 'OFFERED' ? 'primary' : 'glass', 'sm')}
                    >
                      {w.status === 'OFFERED' ? 'See offer' : 'Details'}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {unit.guestBookings !== null && unit.guestBookings.length > 0 && (
          <section aria-label={`Guest bookings of ${unit.unitLabel}`}>
            <h2 className="mb-2 text-[16px] font-bold">Guest parking</h2>
            <ul className="flex flex-col gap-1.5">
              {unit.guestBookings.map(g => (
                <li key={g.id} className="rounded-2xl bg-white/60 px-3 py-2 text-[13.5px]">
                  <span className="font-semibold">{g.slotCode}</span>
                  {g.guestName ? ` · ${g.guestName}` : ''}
                  {g.guestRegNo ? ` · ${g.guestRegNo}` : ''} · {whenText(g.guestStartsAt)} to{' '}
                  {whenText(g.guestEndsAt)}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {removing && (
        <RemoveVehicle
          vehicle={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null);
            onChanged();
          }}
        />
      )}
    </Card>
  );
}

/** DELETE /me/vehicles/:id: the vehicle becomes inactive, its stickers are revoked and the office is told to collect them. */
function RemoveVehicle({
  vehicle,
  onClose,
  onDone,
}: {
  vehicle: MeVehicle;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await svc.removeVehicle(vehicle.id, vehicle.version);
      toast.show(`${vehicle.regNoDisplay} removed`);
      onDone();
    } catch (e) {
      setError(parkingError(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Remove ${vehicle.regNoDisplay}?`}
      description="Use this when you sold the vehicle or no longer park it here. Its stickers stop working; hand them back to the office."
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Keep
          </Button>
          <Button variant="danger" onClick={() => void remove()} loading={busy}>
            Remove vehicle
          </Button>
        </>
      }
    >
      {error && (
        <p role="alert" className="text-[13.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}
