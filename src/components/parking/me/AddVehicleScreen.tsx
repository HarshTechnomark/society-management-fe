'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { CLASS_LABEL, FUEL_OPTIONS, WARNING_TEXT, parkingError } from '@/components/parking/waitlist/format';
import { FileField } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { ApiError } from '@/lib/apiClient';
import { parkingMeService as svc } from '@/services/parking.me';
import type { FuelType, VehicleClass, VehicleInput, VehicleWriteResult } from '@/types/parking.me';
import { PARKING_ME_PATH, limitText } from './MyParkingScreen';
import { PARKING_ME_FEATURE, ParkingPlanGate } from './ParkingPlanGate';

interface Form {
  unitId: string;
  regNo: string;
  vehicleClass: VehicleClass;
  fuelType: FuelType;
  make: string;
  model: string;
  colour: string;
  rcFileId: number | null;
  insuranceFileId: number | null;
  pucFileId: number | null;
  insuranceValidTo: string;
  pucValidTo: string;
}
type Errors = Partial<Record<keyof Form, string>>;

/** Client checks before the API (BR-19-23 runs on the server): 4 to 16 characters, letters, digits, spaces and hyphens. */
export function vehicleFormErrors(f: Form): Errors {
  const e: Errors = {};
  if (!f.unitId) e.unitId = 'Choose your flat.';
  const plate = f.regNo.trim();
  if (!plate) e.regNo = 'Enter the number plate.';
  else if (plate.length < 4 || plate.length > 16 || !/^[A-Za-z0-9 -]+$/.test(plate))
    e.regNo = 'Use the number as on the plate, for example MH 12 AB 1234.';
  return e;
}

export function vehicleBody(f: Form): VehicleInput {
  const text = (v: string) => (v.trim() ? v.trim() : undefined);
  const body: VehicleInput = {
    unitId: Number(f.unitId),
    regNo: f.regNo.trim(),
    vehicleClass: f.vehicleClass,
    fuelType: f.fuelType,
  };
  const optional = {
    make: text(f.make),
    model: text(f.model),
    colour: text(f.colour),
    rcFileId: f.rcFileId ?? undefined,
    insuranceFileId: f.insuranceFileId ?? undefined,
    pucFileId: f.pucFileId ?? undefined,
    insuranceValidTo: f.insuranceValidTo || undefined,
    pucValidTo: f.pucValidTo || undefined,
  };
  for (const [k, v] of Object.entries(optional)) if (v !== undefined) Object.assign(body, { [k]: v });
  return body;
}

/** Spec 11.2 Add vehicle (8.19): plate with a format hint, class, fuel, make, model, colour, RC / insurance / PUC, expiry dates. */
export function AddVehicleScreen() {
  return (
    <ParkingPlanGate title="Add vehicle">
      <Inner />
    </ParkingPlanGate>
  );
}

function Inner() {
  const params = useSearchParams();
  const units = useLoad(() => svc.myParking(), 'me-parking-units');
  const mayCreate = usePermission(PERMISSIONS.resident.household.create);
  const inPlan = useFeature(PARKING_ME_FEATURE);
  const [saved, setSaved] = useState<VehicleWriteResult | null>(null);

  return (
    <Page>
      <PageHead title="Add vehicle" sub="The office verifies it before stickers are issued." />
      {!mayCreate || !inPlan ? (
        <Alert tone="info">You cannot add vehicles right now. Ask the society office.</Alert>
      ) : units.loading ? (
        <div className="skeleton h-64 w-full" />
      ) : units.error ? (
        <ErrorState error={units.error} action={<Button onClick={units.reload}>Retry</Button>} />
      ) : saved ? (
        <Saved vehicle={saved} onAnother={() => setSaved(null)} />
      ) : (
        <VehicleForm
          units={units.data ?? []}
          initialUnit={params?.get('unitId') ?? ''}
          onSaved={v => {
            setSaved(v);
            units.reload();
          }}
        />
      )}
    </Page>
  );
}

function Saved({ vehicle, onAnother }: { vehicle: VehicleWriteResult; onAnother: () => void }) {
  const pending = vehicle.status === 'PENDING_VERIFICATION';
  return (
    <Card>
      <div role="status" className="flex flex-col items-start gap-2">
        <p className="font-mono text-[20px] font-bold">{vehicle.regNoDisplay}</p>
        <p className="text-[15px] font-semibold">
          {pending ? 'Waiting for verification' : 'Vehicle registered'}
        </p>
        <p className="text-[13.5px] text-muted">
          {pending
            ? 'The society office will check the documents. You will get a notification when it is verified.'
            : 'Your vehicle is on the society list.'}
        </p>
        {vehicle.warnings.map(w => (
          <Alert key={w} tone="warn">
            {WARNING_TEXT[w]}
          </Alert>
        ))}
        <div className="mt-2 flex flex-wrap gap-2">
          <Link href={PARKING_ME_PATH} className={buttonClasses('primary', 'sm')}>
            Back to My parking
          </Link>
          <Button variant="glass" size="sm" onClick={onAnother}>
            Add another vehicle
          </Button>
        </div>
      </div>
    </Card>
  );
}

function VehicleForm({
  units,
  initialUnit,
  onSaved,
}: {
  units: {
    unitId: number;
    unitLabel: string;
    limits: Partial<Record<VehicleClass, { limit: number; current: number }>> | null;
  }[];
  initialUnit: string;
  onSaved: (v: VehicleWriteResult) => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<Form>({
    unitId: units.some(u => String(u.unitId) === initialUnit)
      ? initialUnit
      : units.length === 1
        ? String(units[0].unitId)
        : '',
    regNo: '',
    vehicleClass: 'FOUR_WHEELER',
    fuelType: 'PETROL',
    make: '',
    model: '',
    colour: '',
    rcFileId: null,
    insuranceFileId: null,
    pucFileId: null,
    insuranceValidTo: '',
    pucValidTo: '',
  });
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Form>) => setF(s => ({ ...s, ...p }));
  const unit = units.find(u => String(u.unitId) === f.unitId);
  const limit = unit?.limits?.[f.vehicleClass];

  const submit = async () => {
    const e = vehicleFormErrors(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const v = await svc.addVehicle(vehicleBody(f));
      toast.show(`${v.regNoDisplay} added`);
      onSaved(v);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'VEHICLE_NUMBER_INVALID' || err.code === 'PLATE_FORMAT_NOT_ALLOWED')
      )
        setErrors({ regNo: parkingError(err) });
      else if (err instanceof ApiError && err.code === 'VALIDATION_FAILED' && err.errors?.length) {
        const fe: Errors = {};
        for (const x of err.errors) if (x.field in f) fe[x.field as keyof Form] = x.message;
        setErrors(fe);
      }
      setError(parkingError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <form
        noValidate
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        {units.length > 1 && (
          <Select
            label="Flat"
            required
            value={f.unitId}
            error={errors.unitId}
            onChange={e => set({ unitId: e.target.value })}
            options={[
              { value: '', label: 'Choose your flat' },
              ...units.map(u => ({ value: String(u.unitId), label: u.unitLabel })),
            ]}
          />
        )}
        {units.length === 1 && <p className="mb-3 text-[13.5px] text-muted">Flat {units[0].unitLabel}</p>}
        <Input
          label="Number plate"
          required
          value={f.regNo}
          maxLength={16}
          autoCapitalize="characters"
          error={errors.regNo}
          onChange={e => set({ regNo: e.target.value.toUpperCase() })}
          placeholder="MH 12 AB 1234"
          hint="MH 12 AB 1234 or 22 BH 1234 AA"
        />
        <Select
          label="Vehicle type"
          value={f.vehicleClass}
          onChange={e => set({ vehicleClass: e.target.value as VehicleClass })}
          options={(['FOUR_WHEELER', 'TWO_WHEELER'] as VehicleClass[]).map(c => ({
            value: c,
            label: CLASS_LABEL[c],
          }))}
          hint={limit ? `Your flat has ${limitText(f.vehicleClass, limit)}.` : undefined}
        />
        <Select
          label="Fuel"
          value={f.fuelType}
          onChange={e => set({ fuelType: e.target.value as FuelType })}
          options={FUEL_OPTIONS}
        />
        <div className="grid gap-x-3 sm:grid-cols-3">
          <Input
            label="Make"
            value={f.make}
            maxLength={40}
            onChange={e => set({ make: e.target.value })}
            placeholder="Maruti"
          />
          <Input
            label="Model"
            value={f.model}
            maxLength={40}
            onChange={e => set({ model: e.target.value })}
            placeholder="Swift"
          />
          <Input
            label="Colour"
            value={f.colour}
            maxLength={30}
            onChange={e => set({ colour: e.target.value })}
            placeholder="White"
          />
        </div>
        <FileField
          label="RC (registration certificate)"
          purpose="VEHICLE_DOCUMENT"
          camera
          onChange={id => set({ rcFileId: id })}
        />
        <FileField
          label="Insurance"
          purpose="VEHICLE_DOCUMENT"
          camera
          onChange={id => set({ insuranceFileId: id })}
        />
        <Input
          label="Insurance valid till"
          type="date"
          value={f.insuranceValidTo}
          error={errors.insuranceValidTo}
          onChange={e => set({ insuranceValidTo: e.target.value })}
        />
        <FileField
          label="PUC certificate"
          purpose="VEHICLE_DOCUMENT"
          camera
          onChange={id => set({ pucFileId: id })}
        />
        <Input
          label="PUC valid till"
          type="date"
          value={f.pucValidTo}
          error={errors.pucValidTo}
          onChange={e => set({ pucValidTo: e.target.value })}
        />
        {error && (
          <Alert tone="bad" className="mb-3">
            {error}
          </Alert>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy}>
            Add vehicle
          </Button>
          <Link href={PARKING_ME_PATH} className={buttonClasses('glass')}>
            Cancel
          </Link>
        </div>
      </form>
    </Card>
  );
}
