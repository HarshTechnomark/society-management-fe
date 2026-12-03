'use client';
import { useState } from 'react';
import { UnitPicker } from '@/components/maintenance/invoices/InvoiceBits';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { parkingSlotsService } from '@/services/parking.slots';
import {
  EV_CHARGER_TYPES,
  SIZE_CATEGORIES,
  SLOT_USAGES,
  STRUCTURE_TYPES,
  VEHICLE_CLASSES,
  type Slot,
  type SlotDetail,
} from '@/types/parking.slots';
import {
  CLASS_LABEL,
  EV_LABEL,
  SIZE_LABEL,
  STRUCTURE_LABEL,
  USAGE_LABEL,
  fieldErrorsOf,
  isStale,
  optionsOf,
  parkingError,
} from '../format';
import { PlaceSelect, type PlaceOption } from './pickers';
import {
  defaultCovered,
  emptySlotForm,
  formFromSlot,
  slotBody,
  slotFormErrors,
  slotPatchBody,
  type SlotForm,
  type SlotFormPlan,
} from './slotForm';

/** Add slot or Edit slot (spec 8.3). EV fields appear with `parking.ev_charging`, map fields with `parking.parking_map`. */
export function SlotEditor({
  slot,
  plan,
  places,
  onClose,
  onSaved,
}: {
  /** null = a new slot. */
  slot: SlotDetail | null;
  plan: SlotFormPlan;
  places: PlaceOption[];
  onClose: () => void;
  onSaved: (s: Slot) => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<SlotForm>(() => (slot ? formFromSlot(slot) : emptySlotForm()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SlotForm>(k: K, v: SlotForm[K]) => setF(x => ({ ...x, [k]: v }));
  const allotted = !!slot?.current;

  const save = async () => {
    const e = slotFormErrors(f, plan);
    setErrors(e);
    setFormError(null);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      let saved: Slot;
      if (slot) {
        const body = slotPatchBody(slot, f, plan);
        if (!body) {
          onClose();
          return;
        }
        saved = await parkingSlotsService.updateSlot(slot.id, body);
        toast.show(`Slot ${saved.slotCode} saved.`);
      } else {
        saved = await parkingSlotsService.createSlot(slotBody(f, plan));
        toast.show(`Slot ${saved.slotCode} added.`);
      }
      onSaved(saved);
    } catch (err) {
      setErrors(fieldErrorsOf(err));
      setFormError(parkingError(err));
      setStale(isStale(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title={slot ? `Edit slot ${slot.slotCode}` : 'Add slot'}
      size={640}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void save()}>
            {slot ? 'Save slot' : 'Add slot'}
          </Button>
        </div>
      }
    >
      {formError && (
        <Alert tone="bad">
          {formError} {stale && 'Close this panel and open the slot again.'}
        </Alert>
      )}
      {allotted && (
        <Alert tone="info">
          This slot is allotted, so its vehicle class, usage and parking unit cannot change until the
          allotment ends.
        </Alert>
      )}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Input
          label="Slot code"
          required
          value={f.slotCode}
          onChange={e => set('slotCode', e.target.value.toUpperCase())}
          error={errors.slotCode}
          hint="For example B1-045. Letters, digits and hyphens."
          maxLength={20}
        />
        <Input
          label="Level"
          value={f.levelLabel}
          onChange={e => set('levelLabel', e.target.value)}
          error={errors.levelLabel}
          hint="For example B1 or Ground."
          maxLength={20}
        />
        <Select
          label="Structure"
          required
          value={f.structureType}
          onChange={e => set('structureType', e.target.value as SlotForm['structureType'])}
          options={optionsOf(STRUCTURE_LABEL, STRUCTURE_TYPES)}
          error={errors.structureType}
        />
        <Select
          label="Vehicle class"
          required
          value={f.vehicleClass}
          disabled={allotted}
          onChange={e => set('vehicleClass', e.target.value as SlotForm['vehicleClass'])}
          options={optionsOf(CLASS_LABEL, VEHICLE_CLASSES)}
          error={errors.vehicleClass}
        />
        <Select
          label="Usage"
          value={f.slotUsage}
          disabled={allotted}
          onChange={e => set('slotUsage', e.target.value as SlotForm['slotUsage'])}
          options={optionsOf(USAGE_LABEL, SLOT_USAGES)}
          error={errors.slotUsage}
          hint="Guest slots are for visitors; reserved slots are never allotted."
        />
        <Select
          label="Size"
          value={f.sizeCategory}
          onChange={e => set('sizeCategory', e.target.value as SlotForm['sizeCategory'])}
          options={optionsOf(SIZE_LABEL, SIZE_CATEGORIES)}
        />
      </div>
      <Checkbox
        label="Covered"
        checked={f.isCovered ?? defaultCovered(f.structureType)}
        onChange={e => set('isCovered', e.target.checked)}
      />
      <PlaceSelect
        value={f.locationNodeId}
        onChange={v => set('locationNodeId', v)}
        places={places}
        error={errors.locationNodeId}
      />
      {f.slotUsage === 'RESIDENT' && !allotted && (
        <div className="mb-4">
          <UnitPicker
            label="Sold as its own unit (optional)"
            value={f.unit}
            onChange={u => set('unit', u ? { id: u.id, label: u.label } : null)}
            error={errors.unitId}
          />
          <p className="mt-1 text-[12.5px] text-muted">
            Pick the parking-only unit when the slot was sold separately.
          </p>
        </div>
      )}
      {f.slotUsage === 'RESIDENT' && allotted && f.unit && (
        <p className="mb-4 text-[13.5px]">Parking unit: {f.unit.label}</p>
      )}
      {plan.ev && (
        <fieldset className="mb-2 rounded-2xl border border-[var(--line)] p-3">
          <legend className="px-1 text-[13px] font-semibold">EV charging</legend>
          <Checkbox
            label="This slot has an EV charger"
            checked={f.isEvCharging}
            onChange={e => set('isEvCharging', e.target.checked)}
          />
          {f.isEvCharging && (
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Select
                label="Charger type"
                required
                value={f.evChargerType}
                onChange={e => set('evChargerType', e.target.value as SlotForm['evChargerType'])}
                options={[{ value: '', label: 'Choose' }, ...optionsOf(EV_LABEL, EV_CHARGER_TYPES)]}
                error={errors.evChargerType}
              />
              <Input
                label="Rated power (kW)"
                inputMode="decimal"
                value={f.evRatedKw}
                onChange={e => set('evRatedKw', e.target.value)}
                error={errors.evRatedKw}
                hint="1.0 to 60.0, for example 7.4."
              />
            </div>
          )}
        </fieldset>
      )}
      {plan.map && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Input
            label="Map position across (0 to 10000)"
            inputMode="numeric"
            value={f.mapX}
            onChange={e => set('mapX', e.target.value)}
            error={errors.mapX}
          />
          <Input
            label="Map position down (0 to 10000)"
            inputMode="numeric"
            value={f.mapY}
            onChange={e => set('mapY', e.target.value)}
            error={errors.mapY}
          />
        </div>
      )}
      <Textarea
        label="Notes"
        value={f.notes}
        onChange={e => set('notes', e.target.value)}
        error={errors.notes}
        maxLength={300}
      />
    </Drawer>
  );
}
