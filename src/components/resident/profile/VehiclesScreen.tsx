'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { insuranceBadge } from '@/components/parking/me/MyParkingScreen';
import { PARKING_ME_FEATURE, ParkingPlanGate } from '@/components/parking/me/ParkingPlanGate';
import { CLASS_LABEL, VEHICLE_CHIP } from '@/components/parking/waitlist/format';
import { Empty, NeedsInternet, PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { onResidentScopeChange } from '@/lib/resident/units';
import { parkingMeService as svc } from '@/services/parking.me';
import type { MeParkingUnit, MeVehicle } from '@/types/parking.me';
import { ProfilePage } from './ProfileList';

/**
 * Vehicles (spec 25 section 11.10, module 19 `GET /me/parking`, `DELETE /me/vehicles/:id`): my vehicles per flat with
 * class, status, insurance and stickers; Add vehicle and Remove follow `resident.household.create/delete` and the
 * `parking.vehicle_registry` plan key. Slots, waitlist and guest parking stay on `/profile/parking`.
 */
export function VehiclesScreen() {
  return (
    <ParkingPlanGate title="Vehicles">
      <Inner />
    </ParkingPlanGate>
  );
}

function Inner() {
  const { t } = useT();
  const online = useOnline();
  const load = useLoad(() => svc.myParking(), 'me-vehicles');
  const mayAdd = usePermission(PERMISSIONS.resident.household.create);
  const inPlan = useFeature(PARKING_ME_FEATURE);
  const [removing, setRemoving] = useState<MeVehicle | null>(null);
  const { reload } = load;
  useEffect(() => onResidentScopeChange(() => reload()), [reload]);
  const units = load.data ?? [];
  const many = units.length > 1;
  return (
    <ProfilePage
      title={t('profile.vehicles.title')}
      lead={t('profile.vehicles.lead')}
      backLabel={t('tab.profile')}
      testId="vehicles-screen"
    >
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {mayAdd && inPlan && (
          <Link
            href={residentHref('/profile/vehicles/new')}
            aria-disabled={!online}
            className={buttonClasses('primary', 'sm')}
          >
            {t('profile.vehicles.add')}
          </Link>
        )}
        <Link href={residentHref('/profile/parking')} className={buttonClasses('glass', 'sm')}>
          {t('profile.row.parking')}
        </Link>
      </div>
      {load.loading && !load.data ? (
        <Skeleton lines={4} card />
      ) : load.error != null ? (
        <PageError error={load.error} onRetry={load.reload} />
      ) : units.every(u => u.vehicles.length === 0) ? (
        <Empty title={t('profile.vehicles.empty')} text={t('profile.vehicles.emptyText')} />
      ) : (
        <div className="flex flex-col gap-4">
          {units.map(u => (
            <UnitVehicles key={u.unitId} unit={u} many={many} onRemove={setRemoving} />
          ))}
        </div>
      )}
      {removing && (
        <RemoveVehicle
          vehicle={removing}
          onClose={() => setRemoving(null)}
          onDone={() => {
            setRemoving(null);
            load.reload();
          }}
        />
      )}
    </ProfilePage>
  );
}

function UnitVehicles({
  unit,
  many,
  onRemove,
}: {
  unit: MeParkingUnit;
  many: boolean;
  onRemove: (v: MeVehicle) => void;
}) {
  const { t } = useT();
  const online = useOnline();
  const mayRemove = usePermission(PERMISSIONS.resident.household.delete);
  const inPlan = useFeature(PARKING_ME_FEATURE);
  if (unit.vehicles.length === 0 && !many) return null;
  return (
    <section className="glass p-4 sm:p-5" aria-label={t('profile.vehicles.ofFlat', { unit: unit.unitLabel })}>
      {many && <h2 className="mb-2 text-[17px] font-bold">{unit.unitLabel}</h2>}
      {unit.vehicles.length === 0 ? (
        <p className="text-[13.5px] text-muted">{t('profile.vehicles.none')}</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {unit.vehicles.map(v => {
            const [label, tone] = VEHICLE_CHIP[v.status];
            const ins = insuranceBadge(v.insuranceValidTo);
            return (
              <li key={v.id} className="rounded-2xl bg-white/60 p-3" data-testid="vehicle-card">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[16px] font-bold">{v.regNoDisplay}</span>
                  <Chip tone={tone}>{label}</Chip>
                </div>
                <p className="text-[13px] text-ink-2">{CLASS_LABEL[v.vehicleClass]}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  {ins && <Chip tone={ins[1]}>{ins[0]}</Chip>}
                  {v.stickers.map(s => (
                    <Chip key={s} tone="neutral">
                      {t('profile.vehicles.sticker', { number: s })}
                    </Chip>
                  ))}
                </div>
                {mayRemove && inPlan && v.status !== 'INACTIVE' && (
                  <Button
                    size="xs"
                    variant="ghost"
                    className="mt-2"
                    disabled={!online}
                    onClick={() => onRemove(v)}
                  >
                    {t('profile.vehicles.remove')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function RemoveVehicle({
  vehicle,
  onClose,
  onDone,
}: {
  vehicle: MeVehicle;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await svc.removeVehicle(vehicle.id, vehicle.version);
      toast.show(t('profile.vehicles.removed', { reg: vehicle.regNoDisplay }));
      onDone();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={t('profile.vehicles.removeTitle', { reg: vehicle.regNoDisplay })}
      description={t('profile.vehicles.removeText')}
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            {t('profile.vehicles.keep')}
          </Button>
          <Button variant="danger" disabled={!online} onClick={() => void remove()} loading={busy}>
            {t('profile.vehicles.remove')}
          </Button>
        </>
      }
    >
      {!online && <NeedsInternet />}
      {error && (
        <p role="alert" className="text-[13.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </Modal>
  );
}
