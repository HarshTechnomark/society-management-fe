'use client';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { parkingSlotsService } from '@/services/parking.slots';
import { SIZE_CATEGORIES, SLOT_USAGES, STRUCTURE_TYPES, VEHICLE_CLASSES } from '@/types/parking.slots';
import { CLASS_LABEL, SIZE_LABEL, STRUCTURE_LABEL, USAGE_LABEL, optionsOf, parkingError } from '../format';
import { PlaceSelect, type PlaceOption } from './pickers';
import {
  bulkBody,
  bulkErrors,
  defaultCovered,
  emptyBulkForm,
  normaliseCode,
  parseRows,
  rangeCodes,
  type BulkForm,
} from './slotForm';

/** Bulk add (spec 8.4): a code range or pasted rows, up to 500, all or nothing. */
export function BulkSlotsDialog({
  places,
  onClose,
  onDone,
}: {
  places: PlaceOption[];
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [f, setF] = useState<BulkForm>(emptyBulkForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof BulkForm>(k: K, v: BulkForm[K]) => setF(x => ({ ...x, [k]: v }));

  const liveErrors = bulkErrors(f);
  const preview =
    f.mode === 'range'
      ? !liveErrors.prefix && !liveErrors.from && !liveErrors.to && !liveErrors.padding
        ? rangeCodes(f.prefix, Number(f.from), Number(f.to), Number(f.padding || '3'))
        : []
      : parseRows(f.rowsText, f).rows.map(r => r.slotCode);

  const submit = async () => {
    setErrors(liveErrors);
    setFormError(null);
    if (Object.keys(liveErrors).length) return;
    setBusy(true);
    try {
      const r = await parkingSlotsService.bulkCreate(bulkBody(f));
      toast.show(`${r.created} ${r.created === 1 ? 'slot' : 'slots'} added.`);
      onDone();
    } catch (e) {
      setFormError(parkingError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      title="Bulk add slots"
      description="Up to 500 slots at a time. If any code clashes, nothing is added."
      size={640}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-muted" aria-live="polite">
            {preview.length > 0
              ? `${preview.length} ${preview.length === 1 ? 'slot' : 'slots'}: ${preview[0]}${
                  preview.length > 1 ? ` to ${preview[preview.length - 1]}` : ''
                }`
              : 'No slots yet'}
          </span>
          <span className="flex gap-2">
            <Button variant="glass" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} onClick={() => void submit()}>
              Add slots
            </Button>
          </span>
        </div>
      }
    >
      {formError && <Alert tone="bad">{formError}</Alert>}
      <Segments
        label="How to add"
        options={[
          { key: 'range' as const, label: 'Code range' },
          { key: 'rows' as const, label: 'Paste rows' },
        ]}
        value={f.mode}
        onChange={k => {
          set('mode', k);
          setErrors({});
        }}
      />
      {f.mode === 'range' ? (
        <div className="grid gap-x-4 sm:grid-cols-4">
          <Input
            label="Prefix"
            value={f.prefix}
            onChange={e => set('prefix', normaliseCode(e.target.value))}
            error={errors.prefix}
            hint="For example B1-"
            maxLength={10}
          />
          <Input
            label="From"
            inputMode="numeric"
            value={f.from}
            onChange={e => set('from', e.target.value)}
            error={errors.from}
          />
          <Input
            label="To"
            inputMode="numeric"
            value={f.to}
            onChange={e => set('to', e.target.value)}
            error={errors.to}
          />
          <Input
            label="Digits"
            inputMode="numeric"
            value={f.padding}
            onChange={e => set('padding', e.target.value)}
            error={errors.padding}
            hint="3 makes 001"
          />
        </div>
      ) : (
        <Textarea
          label="Slots, one per line"
          rows={8}
          value={f.rowsText}
          onChange={e => set('rowsText', e.target.value)}
          error={errors.rowsText}
          hint="Code, then optionally structure, class and usage, separated by commas or tabs. Example: B1-001, BASEMENT, FOUR_WHEELER. Missing columns use the values below."
        />
      )}
      <p className="mb-2 text-[13px] font-semibold">
        {f.mode === 'range' ? 'Every slot gets' : 'Defaults for missing columns'}
      </p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Select
          label="Structure"
          required
          value={f.structureType}
          onChange={e => set('structureType', e.target.value as BulkForm['structureType'])}
          options={optionsOf(STRUCTURE_LABEL, STRUCTURE_TYPES)}
        />
        <Select
          label="Vehicle class"
          required
          value={f.vehicleClass}
          onChange={e => set('vehicleClass', e.target.value as BulkForm['vehicleClass'])}
          options={optionsOf(CLASS_LABEL, VEHICLE_CLASSES)}
        />
        <Select
          label="Usage"
          value={f.slotUsage}
          onChange={e => set('slotUsage', e.target.value as BulkForm['slotUsage'])}
          options={optionsOf(USAGE_LABEL, SLOT_USAGES)}
        />
        <Select
          label="Size"
          value={f.sizeCategory}
          onChange={e => set('sizeCategory', e.target.value as BulkForm['sizeCategory'])}
          options={optionsOf(SIZE_LABEL, SIZE_CATEGORIES)}
        />
        <Input
          label="Level"
          value={f.levelLabel}
          onChange={e => set('levelLabel', e.target.value)}
          error={errors.levelLabel}
          maxLength={20}
        />
        <PlaceSelect value={f.locationNodeId} onChange={v => set('locationNodeId', v)} places={places} />
      </div>
      <Checkbox
        label="Covered"
        checked={f.isCovered ?? defaultCovered(f.structureType)}
        onChange={e => set('isCovered', e.target.checked)}
      />
    </Drawer>
  );
}
