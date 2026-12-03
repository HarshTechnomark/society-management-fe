/**
 * The 28 `parking.*` settings of spec 7.7, grouped as 11.1 asks (Vehicles, Charges, Guest parking, Stickers,
 * Violations, Waitlist), with their limits so the form can say what is wrong before saving. Money keys are typed in
 * rupees and sent in paise.
 */
import type { SettingItem } from '@/types/societySetup';
import { paiseToRupees, rupeesToPaise } from '../format';

export interface SettingDef {
  key: string;
  label: string;
  kind: 'int' | 'bool' | 'enum' | 'money';
  min?: number;
  max?: number;
  /** Unit after the number ("hours", "days"). */
  unit?: string;
  options?: { value: string; label: string }[];
  hint?: string;
}
export interface SettingGroup {
  title: string;
  /** Plan feature that makes the group meaningful; shown with a note when missing (never hidden). */
  feature?: string;
  defs: SettingDef[];
}

export const PARKING_SETTING_GROUPS: SettingGroup[] = [
  {
    title: 'Vehicles',
    defs: [
      { key: 'parking.maxFourWheelersPerUnit', label: 'Most cars per flat', kind: 'int', min: 1, max: 10 },
      { key: 'parking.maxTwoWheelersPerUnit', label: 'Most bikes per flat', kind: 'int', min: 1, max: 10 },
      {
        key: 'parking.requireVehicleVerification',
        label: 'Vehicles added by residents need verification',
        kind: 'bool',
      },
      {
        key: 'parking.allowOtherPlateFormat',
        label: 'Allow number plates that are not Indian format',
        kind: 'bool',
      },
      {
        key: 'parking.lookupShowsOwnerName',
        label: 'Guards see the owner’s first name on lookup',
        kind: 'bool',
      },
      {
        key: 'parking.inactiveVehicleRetentionDays',
        label: 'Keep removed vehicles for',
        kind: 'int',
        min: 90,
        max: 3650,
        unit: 'days',
      },
    ],
  },
  {
    title: 'Charges',
    feature: 'parking.parking_charges',
    defs: [
      {
        key: 'parking.defaultChargeMode',
        label: 'Default charge for new allotments',
        kind: 'enum',
        options: [
          { value: 'NONE', label: 'No charge' },
          { value: 'BILLING_RULE', label: 'Billing rule (with maintenance)' },
          { value: 'MONTHLY_ADHOC', label: 'Monthly invoice from parking' },
        ],
      },
      {
        key: 'parking.defaultMonthlyChargeFourWheelerPaise',
        label: 'Default monthly charge for a car slot',
        kind: 'money',
        min: 0,
        max: 10_000_000,
      },
      {
        key: 'parking.defaultMonthlyChargeTwoWheelerPaise',
        label: 'Default monthly charge for a bike slot',
        kind: 'money',
        min: 0,
        max: 10_000_000,
      },
      {
        key: 'parking.evTariffPerKwhPaise',
        label: 'EV charging rate per kWh',
        kind: 'money',
        min: 0,
        max: 10_000,
        hint: 'Used for metered EV slots (Premium).',
      },
    ],
  },
  {
    title: 'Guest parking',
    feature: 'parking.visitor_parking',
    defs: [
      {
        key: 'parking.guestSlotMaxHours',
        label: 'Longest guest stay',
        kind: 'int',
        min: 1,
        max: 72,
        unit: 'hours',
      },
      {
        key: 'parking.guestOverstayGraceMinutes',
        label: 'Grace before an overstay',
        kind: 'int',
        min: 0,
        max: 120,
        unit: 'minutes',
      },
      {
        key: 'parking.guestOverstayFeePerHourPaise',
        label: 'Overstay fee per hour',
        kind: 'money',
        min: 0,
        max: 100_000,
        hint: '₹0 means no fee.',
      },
      {
        key: 'parking.guestPreBookMaxDaysAhead',
        label: 'Residents can book guest parking up to',
        kind: 'int',
        min: 1,
        max: 30,
        unit: 'days ahead',
      },
      {
        key: 'parking.guestPreBookMaxPerUnitPerDay',
        label: 'Guest bookings per flat per day',
        kind: 'int',
        min: 1,
        max: 5,
      },
    ],
  },
  {
    title: 'Stickers',
    feature: 'parking.stickers_rfid_tags',
    defs: [
      {
        key: 'parking.stickerValidityMonths',
        label: 'Sticker valid for',
        kind: 'int',
        min: 0,
        max: 60,
        unit: 'months',
        hint: '0 means stickers never expire.',
      },
      { key: 'parking.stickerFeePaise', label: 'Sticker fee', kind: 'money', min: 0, max: 100_000 },
      {
        key: 'parking.stickerReplacementFeePaise',
        label: 'Replacement sticker fee',
        kind: 'money',
        min: 0,
        max: 100_000,
      },
    ],
  },
  {
    title: 'Violations',
    feature: 'parking.parking_fines',
    defs: [
      {
        key: 'parking.violationEscalationMinutes',
        label: 'Escalate an unanswered complaint after',
        kind: 'int',
        min: 5,
        max: 240,
        unit: 'minutes',
      },
      {
        key: 'parking.repeatOffenderWarnCount',
        label: 'Warn a flat after this many complaints',
        kind: 'int',
        min: 2,
        max: 10,
      },
      {
        key: 'parking.repeatOffenderWindowDays',
        label: 'Count complaints over the last',
        kind: 'int',
        min: 7,
        max: 180,
        unit: 'days',
      },
      { key: 'parking.defaultFinePaise', label: 'Default fine', kind: 'money', min: 100, max: 1_000_000 },
    ],
  },
  {
    title: 'Waitlist',
    feature: 'parking.waitlist_fair_lottery',
    defs: [
      {
        key: 'parking.waitlistMode',
        label: 'How free slots are given',
        kind: 'enum',
        options: [
          { value: 'FIFO', label: 'First come, first served' },
          { value: 'LOTTERY', label: 'Lottery' },
        ],
      },
      {
        key: 'parking.waitlistRequiresVehicle',
        label: 'A flat needs a registered vehicle to join',
        kind: 'bool',
      },
      { key: 'parking.waitlistOnlyWithoutSlot', label: 'Only flats without a slot can join', kind: 'bool' },
      { key: 'parking.waitlistBlockOnDues', label: 'Flats with unpaid dues cannot join', kind: 'bool' },
      {
        key: 'parking.waitlistDuesLimitPaise',
        label: 'Dues allowed before blocking',
        kind: 'money',
        min: 0,
        max: 100_000_000,
      },
      {
        key: 'parking.offerAcceptDays',
        label: 'Days to accept an offered slot',
        kind: 'int',
        min: 1,
        max: 30,
        unit: 'days',
      },
    ],
  },
];

export const PARKING_SETTING_DEFS = PARKING_SETTING_GROUPS.flatMap(g => g.defs);

/** The text a field shows for a stored value. */
export function draftOf(def: SettingDef, value: unknown): string | boolean {
  if (def.kind === 'bool') return value === true || value === 'true';
  if (def.kind === 'money') return paiseToRupees(Number(value ?? 0));
  return value == null ? '' : String(value);
}

/** The value to send, or an error message. */
export function parseDraft(def: SettingDef, draft: string | boolean): { value?: unknown; error?: string } {
  if (def.kind === 'bool') return { value: draft === true };
  const text = String(draft).trim();
  if (def.kind === 'enum') {
    return def.options?.some(o => o.value === text) ? { value: text } : { error: 'Choose an option.' };
  }
  if (def.kind === 'money') {
    const p = rupeesToPaise(text);
    if (p === null || text === '') return { error: 'Enter an amount in rupees, for example 500.' };
    if ((def.min !== undefined && p < def.min) || (def.max !== undefined && p > def.max))
      return { error: `From ${paiseToRupees(def.min ?? 0)} to ${paiseToRupees(def.max ?? 0)} rupees.` };
    return { value: p };
  }
  if (!/^\d+$/.test(text)) return { error: 'Enter a whole number.' };
  const n = Number(text);
  if ((def.min !== undefined && n < def.min) || (def.max !== undefined && n > def.max))
    return { error: `From ${def.min} to ${def.max}.` };
  return { value: n };
}

export const rowsByKey = (items: SettingItem[]) => new Map(items.map(i => [i.key, i]));
