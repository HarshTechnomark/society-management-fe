'use client';
import { useId } from 'react';
import { UnitPicker } from '@/components/maintenance/invoices/InvoiceBits';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { WEEKDAY_SHORT } from '../format';
import type { LinkDraft } from './helpForm';

/** Monday-first day order of the day picker (bit 0 = Sunday in the mask). */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * One flat link's fields (8.11): flat (create only), work days, slot 1, optional slot 2, entry / exit notifications,
 * absence alert and grace. `noShowOn` = the Premium `staff.help_no_show_alert` key (the switch acts only with it).
 */
export function LinkFields({
  value,
  onChange,
  errors,
  withUnit,
  noShowOn,
  idPrefix = '',
}: {
  value: LinkDraft;
  onChange: (p: Partial<LinkDraft>) => void;
  errors: Record<string, string>;
  withUnit: boolean;
  noShowOn: boolean;
  idPrefix?: string;
}) {
  const groupId = useId();
  const toggle = (d: number) =>
    onChange({ days: value.days.includes(d) ? value.days.filter(x => x !== d) : [...value.days, d].sort() });
  return (
    <div>
      {withUnit && (
        <UnitPicker
          label={`${idPrefix}Flat`}
          value={value.unitId ? { id: value.unitId, label: value.unitLabel } : null}
          onChange={u => onChange({ unitId: u?.id ?? null, unitLabel: u?.label ?? '' })}
          required
          error={errors.unitId}
        />
      )}
      <fieldset className="mb-4" aria-describedby={errors.workDaysMask ? `${groupId}-err` : undefined}>
        <legend className="mb-1.5 text-[13px] font-semibold">{idPrefix}Work days</legend>
        <div className="flex flex-wrap gap-x-3">
          {DAY_ORDER.map(d => (
            <Checkbox
              key={d}
              className="mb-1"
              label={WEEKDAY_SHORT[d]}
              checked={value.days.includes(d)}
              onChange={() => toggle(d)}
            />
          ))}
        </div>
        {errors.workDaysMask && (
          <p id={`${groupId}-err`} role="alert" className="text-[12.5px] font-medium text-bad">
            {errors.workDaysMask}
          </p>
        )}
      </fieldset>
      <div className="grid grid-cols-2 gap-x-3">
        <Input
          label={`${idPrefix}Slot from`}
          type="time"
          value={value.slot1From}
          onChange={e => onChange({ slot1From: e.target.value })}
          error={errors.slot1From}
          required
        />
        <Input
          label={`${idPrefix}Slot to`}
          type="time"
          value={value.slot1To}
          onChange={e => onChange({ slot1To: e.target.value })}
          error={errors.slot1To}
          required
        />
      </div>
      <Checkbox
        label="Second time slot (for example evenings)"
        checked={value.secondSlot}
        onChange={e => onChange({ secondSlot: e.target.checked })}
      />
      {value.secondSlot && (
        <div className="grid grid-cols-2 gap-x-3">
          <Input
            label={`${idPrefix}Second slot from`}
            type="time"
            value={value.slot2From}
            onChange={e => onChange({ slot2From: e.target.value })}
            error={errors.slot2From}
            required
          />
          <Input
            label={`${idPrefix}Second slot to`}
            type="time"
            value={value.slot2To}
            onChange={e => onChange({ slot2To: e.target.value })}
            error={errors.slot2To}
            required
          />
        </div>
      )}
      <Checkbox
        label="Notify the flat when she enters"
        checked={value.notifyOnEntry}
        onChange={e => onChange({ notifyOnEntry: e.target.checked })}
      />
      <Checkbox
        label="Notify the flat when she leaves"
        checked={value.notifyOnExit}
        onChange={e => onChange({ notifyOnExit: e.target.checked })}
      />
      <Checkbox
        label="Alert the flat if she has not come"
        checked={value.absenceAlert}
        onChange={e => onChange({ absenceAlert: e.target.checked })}
      />
      {!noShowOn && (
        <p className="-mt-3 mb-4 text-[12.5px] text-muted">
          &quot;Not come yet&quot; alerts need the Premium plan; the switch is kept for later.
        </p>
      )}
      {value.absenceAlert && (
        <Input
          label={`${idPrefix}Alert after (minutes)`}
          inputMode="numeric"
          value={value.grace}
          onChange={e => onChange({ grace: e.target.value.replace(/\D/g, '') })}
          hint="10 to 240 minutes after the first slot starts. Empty uses the society setting."
          error={errors.absenceGraceMinutes}
        />
      )}
    </div>
  );
}
