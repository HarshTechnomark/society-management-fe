/**
 * Module 21 part D pure rules for the meter screens (spec 5.7, 8.8, 8.9): meter form checks (BR-21-62), live
 * consumption and flag hints of the route grid (BR-21-63 … 65) and the request bodies the forms send. The API decides.
 */
import type {
  MeterDetail,
  MeterInput,
  MeterPatch,
  MeterReplaceInput,
  MeterScope,
  MeterType,
  ReadingInput,
  ReadingType,
} from '@/types/vendors';
import { BILLABLE_METER_TYPES, toMilli } from '../format';

export const METER_CODE_RE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;
export const MULTIPLIER_RE = /^\d{1,5}\.\d{4}$/;
/** 10^15 milli-units (7.9 / 7.10). */
export const MAX_READING_MILLI = 1e15;
/** 10^12 milli-units: RESET consumption (BR-21-64). */
export const MAX_RESET_CONSUMPTION_MILLI = 1e12;
/** Reject, void and reset reasons: 10 to 300 characters. */
export const REASON_MIN = 10;
export const REASON_MAX = 300;
/** 8.9.2: at most 500 readings in one call. */
export const MAX_READINGS_PER_CALL = 500;
export const IMPORT_HEADER = 'meterCode,readingDate,readingValue,note';

/** BR-21-62: billable only for flat meters of water, electricity or gas. */
export const canBeBillable = (scope: MeterScope, type: MeterType) =>
  scope === 'UNIT' && BILLABLE_METER_TYPES.includes(type);

/** "1.5" → "1.5000"; anything else stays as typed so the check can name it. */
export function normaliseMultiplier(text: string): string {
  const t = text.trim();
  if (/^\d{1,5}(\.\d{0,4})?$/.test(t)) {
    const [w, f = ''] = t.split('.');
    return `${w}.${f.padEnd(4, '0')}`;
  }
  return t;
}
export function multiplierProblem(text: string): string | null {
  const m = normaliseMultiplier(text);
  if (!MULTIPLIER_RE.test(m)) return 'Use a number with up to 4 decimals, for example 1.0000.';
  const v = Number(m);
  if (v < 0.0001 || v > 10000) return 'Use a multiplier from 0.0001 to 10000.';
  return null;
}

export interface MeterFormState {
  meterCode: string;
  meterType: MeterType;
  scope: MeterScope;
  unit: { id: number; label: string } | null;
  assetId: string;
  multiplier: string;
  isBillable: boolean;
  serialNo: string;
  installedOn: string;
  initialReading: string;
  notes: string;
}

export const emptyMeterForm = (): MeterFormState => ({
  meterCode: '',
  meterType: 'WATER',
  scope: 'UNIT',
  unit: null,
  assetId: '',
  multiplier: '1.0000',
  isBillable: true,
  serialNo: '',
  installedOn: '',
  initialReading: '0',
  notes: '',
});

export const meterFormOf = (m: MeterDetail): MeterFormState => ({
  meterCode: m.meterCode,
  meterType: m.meterType,
  scope: m.scope,
  unit: m.unit,
  assetId: m.asset ? String(m.asset.id) : '',
  multiplier: m.multiplier,
  isBillable: m.isBillable,
  serialNo: m.serialNo ?? '',
  installedOn: m.installedOn ?? '',
  initialReading: String(m.initialReadingMilli / 1000),
  notes: m.notes ?? '',
});

/** Field problems of the meter form (BR-21-62, 8.8.2). `editing` skips create-only fields. */
export function meterFormProblems(
  f: MeterFormState,
  today: string,
  editing = false,
): Partial<Record<keyof MeterFormState, string>> {
  const out: Partial<Record<keyof MeterFormState, string>> = {};
  if (!editing && !METER_CODE_RE.test(f.meterCode.trim().toUpperCase()))
    out.meterCode = 'Use 2 to 30 capital letters, digits or hyphens, starting with a letter or digit.';
  if (f.scope === 'UNIT' && !f.unit) out.unit = 'Choose the flat.';
  if (f.scope === 'ASSET' && !(Number(f.assetId) > 0)) out.assetId = 'Choose the asset.';
  const mp = multiplierProblem(f.multiplier);
  if (mp) out.multiplier = mp;
  if (f.serialNo.trim().length > 60) out.serialNo = 'Use at most 60 characters.';
  if (f.installedOn && f.installedOn > today) out.installedOn = 'The install date cannot be in the future.';
  const init = toMilli(f.initialReading || '0');
  if (init == null || init > MAX_READING_MILLI)
    out.initialReading = 'Enter a reading of 0 or more with up to 3 decimals.';
  if (f.notes.trim().length > 500) out.notes = 'Use at most 500 characters.';
  return out;
}

export function meterCreateBody(f: MeterFormState): MeterInput {
  const billable = canBeBillable(f.scope, f.meterType) && f.isBillable;
  return {
    meterCode: f.meterCode.trim().toUpperCase(),
    meterType: f.meterType,
    scope: f.scope,
    ...(f.scope === 'UNIT' && f.unit ? { unitId: f.unit.id } : {}),
    ...(f.scope === 'ASSET' ? { assetId: Number(f.assetId) } : {}),
    multiplier: normaliseMultiplier(f.multiplier),
    isBillable: billable,
    ...(f.serialNo.trim() ? { serialNo: f.serialNo.trim() } : {}),
    ...(f.installedOn ? { installedOn: f.installedOn } : {}),
    initialReadingMilli: toMilli(f.initialReading || '0') ?? 0,
    ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
  };
}

/** Only the changed fields, plus the version (8.8.2 PATCH). The initial reading only while there is no reading. */
export function meterPatchBody(m: MeterDetail, f: MeterFormState): MeterPatch {
  const body: MeterPatch = { version: m.version };
  if (m.scope === 'UNIT' && f.unit && f.unit.id !== m.unit?.id) body.unitId = f.unit.id;
  if (m.scope === 'ASSET' && Number(f.assetId) !== m.asset?.id) body.assetId = Number(f.assetId);
  const mult = normaliseMultiplier(f.multiplier);
  if (mult !== m.multiplier) body.multiplier = mult;
  const billable = canBeBillable(m.scope, m.meterType) && f.isBillable;
  if (billable !== m.isBillable) body.isBillable = billable;
  if (f.serialNo.trim() !== (m.serialNo ?? '')) body.serialNo = f.serialNo.trim() || null;
  if (f.installedOn !== (m.installedOn ?? '')) body.installedOn = f.installedOn || null;
  const init = toMilli(f.initialReading || '0');
  if (m.lastReadingMilli == null && init != null && init !== m.initialReadingMilli)
    body.initialReadingMilli = init;
  if (f.notes.trim() !== (m.notes ?? '')) body.notes = f.notes.trim() || null;
  return body;
}

export interface ReplaceFormState {
  replacedOn: string;
  finalReading: string;
  newMeterCode: string;
  newSerialNo: string;
  newInitialReading: string;
}
/** BR-21-71, 8.8.3. */
export function replaceProblems(
  f: ReplaceFormState,
  m: Pick<MeterDetail, 'lastReadingDate' | 'lastReadingMilli'>,
  today: string,
): Partial<Record<keyof ReplaceFormState, string>> {
  const out: Partial<Record<keyof ReplaceFormState, string>> = {};
  if (!f.replacedOn) out.replacedOn = 'Choose the date.';
  else if (f.replacedOn > today) out.replacedOn = 'The date cannot be in the future.';
  else if (m.lastReadingDate && f.replacedOn <= m.lastReadingDate)
    out.replacedOn = 'The date must be after the latest reading.';
  if (f.finalReading.trim()) {
    const v = toMilli(f.finalReading);
    if (v == null || v > MAX_READING_MILLI) out.finalReading = 'Enter a reading with up to 3 decimals.';
    else if (m.lastReadingMilli != null && v < m.lastReadingMilli)
      out.finalReading = 'The final reading is below the latest reading.';
  }
  if (!METER_CODE_RE.test(f.newMeterCode.trim().toUpperCase()))
    out.newMeterCode = 'Use 2 to 30 capital letters, digits or hyphens.';
  if (f.newSerialNo.trim().length > 60) out.newSerialNo = 'Use at most 60 characters.';
  const init = toMilli(f.newInitialReading);
  if (init == null || init > MAX_READING_MILLI)
    out.newInitialReading = 'Enter the new meter reading with up to 3 decimals.';
  return out;
}
export function replaceBody(f: ReplaceFormState, version: number): MeterReplaceInput {
  const fin = f.finalReading.trim() ? toMilli(f.finalReading) : null;
  return {
    replacedOn: f.replacedOn,
    ...(fin != null ? { finalReadingMilli: fin } : {}),
    newMeterCode: f.newMeterCode.trim().toUpperCase(),
    ...(f.newSerialNo.trim() ? { newSerialNo: f.newSerialNo.trim() } : {}),
    newInitialReadingMilli: toMilli(f.newInitialReading) ?? 0,
    version,
  };
}

// ---------------------------------------------------------------- route grid (8.9.2)

export interface EntryRow {
  value: string;
  readingType: ReadingType;
  /** RESET only: the consumption the reader worked out (BR-21-64). */
  resetConsumption: string;
  resetReason: string;
  photo: { fileId: number; name: string } | null;
  note: string;
}
export const emptyEntry = (): EntryRow => ({
  value: '',
  readingType: 'NORMAL',
  resetConsumption: '',
  resetReason: '',
  photo: null,
  note: '',
});

export interface LivePreview {
  /** Consumption the entry gives (before the server multiplier), null when it cannot be worked out. */
  consumptionMilli: number | null;
  /** A problem that stops saving this row. */
  problem: string | null;
  /** A hint that does not block (BR-21-64 HIGH, BR-21-65 ZERO); the server sets the real flag on save. */
  hint: 'HIGH' | 'ZERO' | null;
}

/**
 * Live consumption and checks for one grid row (BR-21-63 … 65). HIGH is hinted when the row carries the usual use
 * (`averageConsumptionMilli`, 3 approved readings) and the society factor; ZERO is hinted for flat meters.
 */
export function livePreview(
  e: EntryRow,
  row: {
    lastReadingMilli: number | null;
    lastReadingDate: string | null;
    isFlat: boolean;
    averageConsumptionMilli?: number | null;
    highFactor?: number | null;
  },
  readingDate: string,
): LivePreview {
  const none: LivePreview = { consumptionMilli: null, problem: null, hint: null };
  if (!e.value.trim()) return none;
  const v = toMilli(e.value);
  if (v == null || v > MAX_READING_MILLI)
    return { ...none, problem: 'Enter a number with up to 3 decimals.' };
  if (row.lastReadingDate && readingDate <= row.lastReadingDate)
    return { ...none, problem: 'The date must be after the last reading.' };
  let consumption: number | null;
  if (e.readingType === 'RESET') {
    const c = toMilli(e.resetConsumption);
    if (c == null || c > MAX_RESET_CONSUMPTION_MILLI)
      return { ...none, problem: 'Enter the consumption for a meter reset.' };
    const reason = e.resetReason.trim().length;
    if (reason < REASON_MIN || reason > REASON_MAX)
      return { consumptionMilli: c, problem: 'Give the reset reason (10 to 300 characters).', hint: null };
    consumption = c;
  } else {
    if (row.lastReadingMilli != null && v < row.lastReadingMilli)
      return { ...none, problem: 'Below the last reading. Choose meter reset if it rolled over.' };
    consumption = row.lastReadingMilli == null ? null : v - row.lastReadingMilli;
  }
  if (e.note.trim().length > 300)
    return { consumptionMilli: consumption, problem: 'Note: at most 300 characters.', hint: null };
  const avg = row.averageConsumptionMilli ?? null;
  const high =
    consumption != null && avg != null && avg > 0 && !!row.highFactor && consumption > avg * row.highFactor;
  return {
    consumptionMilli: consumption,
    problem: null,
    hint: high ? 'HIGH' : consumption === 0 && row.isFlat ? 'ZERO' : null,
  };
}

/** The 8.9.2 item of a filled row. */
export function readingInputOf(meterId: number, e: EntryRow, readingDate: string): ReadingInput {
  return {
    meterId,
    readingDate,
    readingMilli: toMilli(e.value) ?? 0,
    ...(e.readingType !== 'NORMAL' ? { readingType: e.readingType } : {}),
    ...(e.readingType === 'RESET'
      ? { consumptionMilli: toMilli(e.resetConsumption) ?? 0, resetReason: e.resetReason.trim() }
      : {}),
    ...(e.photo ? { photoFileId: e.photo.fileId } : {}),
    ...(e.note.trim() ? { note: e.note.trim() } : {}),
  };
}

/** `readings[3].readingMilli` → 3 (the item index of an 8.9.2 field error). */
export function readingIndexOf(field: string | undefined): number | null {
  const m = /^readings\[(\d+)\]|^readings\.(\d+)/.exec(field ?? '');
  return m ? Number(m[1] ?? m[2]) : null;
}

// ---------------------------------------------------------------- resident consumption (8.9.6)

/** "2026-10" and n → the n months ending there, oldest first. */
export function monthsEnding(last: string, n: number): string[] {
  const [y, m] = last.split('-').map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
