'use client';
import { useState } from 'react';
import { FileField, FlatPicker } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useFeature } from '@/hooks/useFeature';
import { ApiError } from '@/lib/apiClient';
import {
  FUEL_TYPES,
  VEHICLE_CLASSES,
  parkingVehiclesService as svc,
  type FuelType,
  type VehicleClass,
  type VehicleInput,
  type VehicleWrite,
} from '@/services/parking.vehicles';
import { CLASS_LABEL, FUEL_LABEL, PARKING_FEATURE, WARNING_TEXT, parkingError } from './format';

interface Form {
  unitId: number | null;
  regNo: string;
  vehicleClass: VehicleClass;
  fuelType: FuelType;
  make: string;
  model: string;
  colour: string;
  insuranceValidTo: string;
  pucValidTo: string;
  rcFileId: number | null;
  insuranceFileId: number | null;
  pucFileId: number | null;
  overLimitReason: string;
}
const EMPTY: Form = {
  unitId: null,
  regNo: '',
  vehicleClass: 'FOUR_WHEELER',
  fuelType: 'PETROL',
  make: '',
  model: '',
  colour: '',
  insuranceValidTo: '',
  pucValidTo: '',
  rcFileId: null,
  insuranceFileId: null,
  pucFileId: null,
  overLimitReason: '',
};

/** Client checks of 8.11 (the API checks again): flat, 4–16 character number, text lengths, reason 5–200. */
export function registerErrors(f: Form, needReason: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.unitId) e.unitId = 'Choose the flat.';
  const n = f.regNo.trim().length;
  if (n < 4 || n > 16) e.regNo = 'Enter the vehicle number (4 to 16 characters).';
  if (f.make.trim().length > 40) e.make = 'Up to 40 characters.';
  if (f.model.trim().length > 40) e.model = 'Up to 40 characters.';
  if (f.colour.trim().length > 30) e.colour = 'Up to 30 characters.';
  const r = f.overLimitReason.trim().length;
  if (needReason && (r < 5 || r > 200)) e.overLimitReason = 'Enter a reason of 5 to 200 characters.';
  return e;
}

/** The POST body of the form (empty optional fields left out). */
export function registerBody(f: Form, withReason: boolean): VehicleInput {
  const opt = (v: string) => (v.trim() ? v.trim() : undefined);
  return {
    unitId: f.unitId!,
    regNo: f.regNo.trim(),
    vehicleClass: f.vehicleClass,
    fuelType: f.fuelType,
    ...(opt(f.make) ? { make: opt(f.make) } : {}),
    ...(opt(f.model) ? { model: opt(f.model) } : {}),
    ...(opt(f.colour) ? { colour: opt(f.colour) } : {}),
    ...(f.insuranceValidTo ? { insuranceValidTo: f.insuranceValidTo } : {}),
    ...(f.pucValidTo ? { pucValidTo: f.pucValidTo } : {}),
    ...(f.rcFileId ? { rcFileId: f.rcFileId } : {}),
    ...(f.insuranceFileId ? { insuranceFileId: f.insuranceFileId } : {}),
    ...(f.pucFileId ? { pucFileId: f.pucFileId } : {}),
    ...(withReason && f.overLimitReason.trim() ? { overLimitReason: f.overLimitReason.trim() } : {}),
  };
}

/** Admin "Register vehicle" (8.11 POST): an admin's vehicle starts ACTIVE (BR-19-27) unless the number format is Other. */
export function RegisterVehicleDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (v: VehicleWrite) => void;
}) {
  const toast = useToast();
  const limitsOn = useFeature(PARKING_FEATURE.limits);
  const [f, setF] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [overLimit, setOverLimit] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Form>) => setF(prev => ({ ...prev, ...p }));

  const submit = async () => {
    const e = registerErrors(f, overLimit);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      const v = await svc.create(registerBody(f, overLimit));
      const notes = v.warnings.map(w => WARNING_TEXT[w]).join(' ');
      toast.show(
        `${v.regNoDisplay} registered${v.status === 'PENDING_VERIFICATION' ? ', waiting for verification' : ''}.${notes ? ` ${notes}` : ''}`,
      );
      onDone(v);
    } catch (x) {
      if (x instanceof ApiError && x.code === 'VEHICLE_LIMIT_EXCEEDED' && limitsOn) setOverLimit(true);
      if (x instanceof ApiError && x.code === 'VALIDATION_FAILED' && x.errors?.length) {
        setErrors(Object.fromEntries(x.errors.map(r => [r.field, r.message])));
      }
      setError(parkingError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title="Register vehicle"
      description="Vehicles registered by the office are active at once."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            {overLimit ? 'Register over the limit' : 'Register'}
          </Button>
        </>
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      <FlatPicker value={f.unitId} onChange={id => set({ unitId: id })} error={errors.unitId} />
      <Input
        label="Vehicle number"
        required
        value={f.regNo}
        maxLength={16}
        placeholder="MH 12 AB 1234"
        hint="MH 12 AB 1234 or 22 BH 1234 AA"
        error={errors.regNo}
        onChange={e => set({ regNo: e.target.value })}
      />
      <div className="grid grid-cols-2 gap-x-3">
        <Select
          label="Class"
          value={f.vehicleClass}
          onChange={e => set({ vehicleClass: e.target.value as VehicleClass })}
          options={VEHICLE_CLASSES.map(c => ({ value: c, label: CLASS_LABEL[c] }))}
        />
        <Select
          label="Fuel"
          value={f.fuelType}
          onChange={e => set({ fuelType: e.target.value as FuelType })}
          options={FUEL_TYPES.map(x => ({ value: x, label: FUEL_LABEL[x] }))}
        />
        <Input
          label="Make"
          value={f.make}
          maxLength={40}
          error={errors.make}
          onChange={e => set({ make: e.target.value })}
        />
        <Input
          label="Model"
          value={f.model}
          maxLength={40}
          error={errors.model}
          onChange={e => set({ model: e.target.value })}
        />
        <Input
          label="Colour"
          value={f.colour}
          maxLength={30}
          error={errors.colour}
          onChange={e => set({ colour: e.target.value })}
        />
        <span />
        <Input
          label="Insurance valid to"
          type="date"
          value={f.insuranceValidTo}
          error={errors.insuranceValidTo}
          onChange={e => set({ insuranceValidTo: e.target.value })}
        />
        <Input
          label="PUC valid to"
          type="date"
          value={f.pucValidTo}
          error={errors.pucValidTo}
          onChange={e => set({ pucValidTo: e.target.value })}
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
      <FileField label="PUC" purpose="VEHICLE_DOCUMENT" camera onChange={id => set({ pucFileId: id })} />
      {overLimit && (
        <Textarea
          label="Reason to go over the limit"
          required
          value={f.overLimitReason}
          maxLength={200}
          hint="5 to 200 characters. The vehicle is marked Over limit."
          error={errors.overLimitReason}
          onChange={e => set({ overLimitReason: e.target.value })}
        />
      )}
    </Modal>
  );
}
