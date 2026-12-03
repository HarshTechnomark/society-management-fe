'use client';
import { useState, type FormEvent } from 'react';
import { downloadBlob } from '@/components/maintenance/ledger/format';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { todayIST } from '@/lib/indiaDate';
import {
  FUEL_TYPES,
  PLATE_FORMATS,
  VEHICLE_CLASSES,
  VEHICLE_STATUSES,
  parkingVehiclesService as svc,
  type FuelType,
  type LookupResult,
  type PlateFormat,
  type VehicleClass,
  type VehicleListQuery,
  type VehicleStatus,
} from '@/services/parking.vehicles';
import {
  CLASS_LABEL,
  FUEL_LABEL,
  PARKING_FEATURE,
  PLATE_LABEL,
  VEHICLE_STATUS_LABEL,
  VEHICLE_STATUS_TONE,
  dayText,
  isPast,
  parkingError,
  plainParkingError,
} from './format';
import { LookupCard } from './LookupCard';
import { RegisterVehicleDialog } from './RegisterVehicleDialog';
import { VehicleDrawer } from './VehicleDrawer';

export interface VehicleFilters {
  status: VehicleStatus | '';
  vehicleClass: VehicleClass | '';
  fuelType: FuelType | '';
  plateFormat: PlateFormat | '';
  insuranceExpiring: boolean;
  q: string;
  page: number;
}
export const initialVehicleFilters: VehicleFilters = {
  status: '',
  vehicleClass: '',
  fuelType: '',
  plateFormat: '',
  insuranceExpiring: false,
  q: '',
  page: 1,
};

/** The 8.11 query of the filters (empty values dropped; no status = the API default, registered vehicles). */
export function vehicleListQuery(f: VehicleFilters): VehicleListQuery {
  return {
    ...(f.status ? { status: [f.status] } : {}),
    ...(f.vehicleClass ? { vehicleClass: f.vehicleClass } : {}),
    ...(f.fuelType ? { fuelType: f.fuelType } : {}),
    ...(f.plateFormat ? { plateFormat: f.plateFormat } : {}),
    ...(f.insuranceExpiring ? { insuranceExpiring: 30 as const } : {}),
    ...(f.q.trim() ? { q: f.q.trim() } : {}),
    page: f.page,
    limit: 20,
  };
}

/** The admin lookup box at the top of the tab (8.12 `GET /vehicles/lookup`). */
function LookupBox({ onOpen }: { onOpen: (id: number) => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await svc.lookup(text.trim()));
    } catch (x) {
      setError(parkingError(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="mb-4" aria-label="Vehicle lookup">
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label="Look up a vehicle number"
            value={text}
            maxLength={16}
            placeholder="MH 12 AB 1234"
            onChange={e => setText(e.target.value)}
          />
        </div>
        <div className="pb-4">
          <Button type="submit" variant="glass" loading={busy}>
            Look up
          </Button>
        </div>
      </div>
      {error && <Alert tone="bad">{error}</Alert>}
      {result && (
        <LookupCard
          result={result}
          actions={
            result.kind === 'RESIDENT' ? (
              <Button size="xs" variant="glass" onClick={() => onOpen(result.vehicleId)}>
                Open vehicle
              </Button>
            ) : undefined
          }
        />
      )}
    </form>
  );
}

/**
 * Admin › Parking › Vehicles (spec 11.1): pending banner, lookup box, filters, table, Register vehicle, the
 * verification drawer and Export (step-up). Self-contained so the parking shell only renders `<VehiclesTab />`.
 */
export function VehiclesTab() {
  const V = PERMISSIONS.parking.vehicles;
  const canCreate = usePermission(V.create);
  const canExport = usePermission(V.export);
  const registryOn = useFeature(PARKING_FEATURE.registry);
  const lookupOn = useFeature(PARKING_FEATURE.lookup);
  const toast = useToast();
  const [f, setF] = useState<VehicleFilters>(initialVehicleFilters);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [registering, setRegistering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const set = (p: Partial<VehicleFilters>) => setF(prev => ({ ...prev, page: 1, ...p }));
  const query = vehicleListQuery(f);
  const load = useLoad(
    () =>
      svc.list(query).catch(e => {
        throw plainParkingError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const pending = useLoad(() => svc.pendingCount().catch(() => 0), `pending-${tick}`);
  const changed = () => setTick(t => t + 1);
  const today = todayIST();

  const exportCsv = async () => {
    setExporting(true);
    try {
      const blob = await svc.exportCsv({ ...query, page: undefined, limit: undefined });
      downloadBlob(blob, `vehicles-${today}.csv`);
    } catch (e) {
      toast.show(parkingError(e), 'error');
    } finally {
      setExporting(false);
    }
  };
  const waiting = pending.data ?? 0;

  return (
    <div>
      {waiting > 0 && (
        <div className="mb-3">
          <Alert tone="warn">
            {waiting} {waiting === 1 ? 'vehicle is' : 'vehicles are'} waiting for verification.{' '}
            <Button size="xs" variant="glass" onClick={() => set({ status: 'PENDING_VERIFICATION' })}>
              Show them
            </Button>
          </Alert>
        </div>
      )}
      {lookupOn && <LookupBox onOpen={setOpen} />}
      <div className="mb-2 grid grid-cols-2 gap-x-3 md:grid-cols-4">
        <Select
          label="Status"
          value={f.status}
          onChange={e => set({ status: e.target.value as VehicleStatus | '' })}
          options={[
            { value: '', label: 'Registered (all)' },
            ...VEHICLE_STATUSES.map(s => ({ value: s, label: VEHICLE_STATUS_LABEL[s] })),
          ]}
        />
        <Select
          label="Class"
          value={f.vehicleClass}
          onChange={e => set({ vehicleClass: e.target.value as VehicleClass | '' })}
          options={[
            { value: '', label: 'Any class' },
            ...VEHICLE_CLASSES.map(c => ({ value: c, label: CLASS_LABEL[c] })),
          ]}
        />
        <Select
          label="Fuel"
          value={f.fuelType}
          onChange={e => set({ fuelType: e.target.value as FuelType | '' })}
          options={[
            { value: '', label: 'Any fuel' },
            ...FUEL_TYPES.map(x => ({ value: x, label: FUEL_LABEL[x] })),
          ]}
        />
        <Select
          label="Number format"
          value={f.plateFormat}
          onChange={e => set({ plateFormat: e.target.value as PlateFormat | '' })}
          options={[
            { value: '', label: 'Any format' },
            ...PLATE_FORMATS.map(x => ({ value: x, label: PLATE_LABEL[x] })),
          ]}
        />
        <Input
          label="Search"
          type="search"
          placeholder="Number, make or model"
          value={f.q}
          maxLength={40}
          onChange={e => set({ q: e.target.value })}
        />
        <label className="flex items-center gap-2 pb-4 pt-6 text-[14px]">
          <input
            type="checkbox"
            checked={f.insuranceExpiring}
            onChange={e => set({ insuranceExpiring: e.target.checked })}
          />
          Insurance expiring in 30 days
        </label>
        <div className="col-span-2 flex items-end justify-end gap-2 pb-4">
          {canExport && (
            <Button variant="glass" loading={exporting} onClick={() => void exportCsv()}>
              Export CSV
            </Button>
          )}
          {canCreate && registryOn && <Button onClick={() => setRegistering(true)}>Register vehicle</Button>}
        </div>
      </div>
      <LoadState
        load={load}
        feature="The vehicle registry"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: 'No vehicles registered',
          text: 'Vehicles that residents or the office register show here.',
          action:
            canCreate && registryOn ? (
              <Button onClick={() => setRegistering(true)}>Register vehicle</Button>
            ) : undefined,
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Vehicles"
              head={['Number', 'Flat', 'Class', 'Fuel', 'Make / model', 'Status', 'Insurance', 'Sticker', '']}
            >
              {data.items.map(v => {
                const sticker = v.stickers.find(s => s.status === 'ISSUED');
                const expired = isPast(v.insuranceValidTo, today);
                return (
                  <tr key={v.id} className={tr}>
                    <td data-label="Number" className={`${td} font-mono font-semibold`}>
                      {v.regNoDisplay}
                      {v.isOverLimit && (
                        <Chip tone="warn" className="ml-1">
                          Over limit
                        </Chip>
                      )}
                    </td>
                    <td data-label="Flat" className={td}>
                      {v.unit.label}
                    </td>
                    <td data-label="Class" className={td}>
                      {CLASS_LABEL[v.vehicleClass]}
                    </td>
                    <td data-label="Fuel" className={td}>
                      {FUEL_LABEL[v.fuelType]}
                    </td>
                    <td data-label="Make / model" className={td}>
                      {[v.make, v.model].filter(Boolean).join(' ') || '-'}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={VEHICLE_STATUS_TONE[v.status]}>{VEHICLE_STATUS_LABEL[v.status]}</Chip>
                    </td>
                    <td
                      data-label="Insurance"
                      className={`${td} ${expired ? 'font-semibold text-bad' : ''}`}
                      data-expired={expired ? 'true' : undefined}
                    >
                      {v.insuranceValidTo ? dayText(v.insuranceValidTo) : '-'}
                      {expired && <span className="sr-only"> (expired)</span>}
                    </td>
                    <td data-label="Sticker" className={td}>
                      {sticker?.stickerNo ?? '-'}
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <Button
                        size="xs"
                        variant="glass"
                        onClick={() => setOpen(v.id)}
                        aria-label={`Open ${v.regNoDisplay}`}
                      >
                        {v.status === 'PENDING_VERIFICATION' ? 'Verify' : 'Open'}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={f.page}
              totalPages={data.totalPages}
              onPage={p => setF(prev => ({ ...prev, page: p }))}
              label="Pages of vehicles"
            />
          </>
        )}
      </LoadState>
      {open != null && <VehicleDrawer id={open} onClose={() => setOpen(null)} onChanged={changed} />}
      {registering && (
        <RegisterVehicleDialog
          onClose={() => setRegistering(false)}
          onDone={v => {
            setRegistering(false);
            changed();
            setOpen(v.id);
          }}
        />
      )}
    </div>
  );
}
