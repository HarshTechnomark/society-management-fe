/**
 * Pure form logic of the slot editor and bulk add (spec 8.3, 8.4, BR-19-1 to BR-19-9). The server decides; these checks
 * only catch what can be seen before sending.
 */
import type {
  EvChargerType,
  SizeCategory,
  Slot,
  SlotBulkInput,
  SlotInput,
  SlotPatch,
  SlotUsage,
  StructureType,
  VehicleClass,
} from '@/types/parking.slots';
import { STRUCTURE_TYPES, VEHICLE_CLASSES, SLOT_USAGES } from '@/types/parking.slots';

export const SLOT_CODE_RE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
export const EV_KW_RE = /^\d{1,2}(\.\d)?$/;

export interface SlotForm {
  slotCode: string;
  structureType: StructureType;
  vehicleClass: VehicleClass;
  slotUsage: SlotUsage;
  /** null = the default of BR-19-2 (open slots uncovered, every other type covered). */
  isCovered: boolean | null;
  sizeCategory: SizeCategory;
  levelLabel: string;
  locationNodeId: number | null;
  unit: { id: number; label: string } | null;
  isEvCharging: boolean;
  evChargerType: EvChargerType | '';
  evRatedKw: string;
  mapX: string;
  mapY: string;
  notes: string;
}

export const emptySlotForm = (): SlotForm => ({
  slotCode: '',
  structureType: 'BASEMENT',
  vehicleClass: 'FOUR_WHEELER',
  slotUsage: 'RESIDENT',
  isCovered: null,
  sizeCategory: 'STANDARD',
  levelLabel: '',
  locationNodeId: null,
  unit: null,
  isEvCharging: false,
  evChargerType: '',
  evRatedKw: '',
  mapX: '',
  mapY: '',
  notes: '',
});

/** BR-19-2 default. */
export const defaultCovered = (t: StructureType) => t !== 'OPEN';

export function formFromSlot(s: Slot & { notes?: string | null }): SlotForm {
  return {
    slotCode: s.slotCode,
    structureType: s.structureType,
    vehicleClass: s.vehicleClass,
    slotUsage: s.slotUsage,
    isCovered: s.isCovered,
    sizeCategory: s.sizeCategory,
    levelLabel: s.levelLabel ?? '',
    locationNodeId: s.location?.id ?? null,
    unit: s.parkingUnit,
    isEvCharging: s.isEvCharging,
    evChargerType: s.evChargerType ?? '',
    evRatedKw: s.evRatedKw ?? '',
    mapX: s.mapX == null ? '' : String(s.mapX),
    mapY: s.mapY == null ? '' : String(s.mapY),
    notes: s.notes ?? '',
  };
}

export const normaliseCode = (c: string) => c.trim().toUpperCase();

/** What the plan allows the form to send (Premium fields give 402 otherwise). */
export interface SlotFormPlan {
  ev: boolean;
  map: boolean;
}

export function slotFormErrors(f: SlotForm, plan: SlotFormPlan): Record<string, string> {
  const e: Record<string, string> = {};
  const code = normaliseCode(f.slotCode);
  if (!code) e.slotCode = 'Enter a slot code.';
  else if (!SLOT_CODE_RE.test(code))
    e.slotCode = 'Use letters, digits and hyphens (up to 20), starting with a letter or digit.';
  if (f.levelLabel.trim().length > 20) e.levelLabel = 'Up to 20 characters.';
  if (f.notes.trim().length > 300) e.notes = 'Up to 300 characters.';
  if (f.unit && f.slotUsage !== 'RESIDENT') e.unitId = 'Only a resident slot can be sold as its own unit.';
  if (plan.ev && f.isEvCharging) {
    if (!f.evChargerType) e.evChargerType = 'Choose the charger type.';
    const kw = f.evRatedKw.trim();
    if (kw && (!EV_KW_RE.test(kw) || Number(kw) < 1 || Number(kw) > 60))
      e.evRatedKw = 'Between 1.0 and 60.0 kW, for example 7.4.';
  }
  if (plan.map) {
    const x = f.mapX.trim();
    const y = f.mapY.trim();
    if (!!x !== !!y) e.mapX = 'Give both map positions or neither.';
    for (const [k, v] of [
      ['mapX', x],
      ['mapY', y],
    ] as const)
      if (v && (!/^\d+$/.test(v) || Number(v) > 10000)) e[k] = 'A whole number from 0 to 10000.';
  }
  return e;
}

/** The 8.3 POST body. EV and map fields are sent only when the plan has them. */
export function slotBody(f: SlotForm, plan: SlotFormPlan): SlotInput {
  const body: SlotInput = {
    slotCode: normaliseCode(f.slotCode),
    structureType: f.structureType,
    vehicleClass: f.vehicleClass,
    slotUsage: f.slotUsage,
    isCovered: f.isCovered ?? defaultCovered(f.structureType),
    sizeCategory: f.sizeCategory,
    levelLabel: f.levelLabel.trim() || null,
    locationNodeId: f.locationNodeId,
    unitId: f.unit?.id ?? null,
    notes: f.notes.trim() || null,
  };
  if (plan.ev) {
    body.isEvCharging = f.isEvCharging;
    body.evChargerType = f.isEvCharging && f.evChargerType ? f.evChargerType : null;
    body.evRatedKw = f.isEvCharging && f.evRatedKw.trim() ? f.evRatedKw.trim() : null;
  }
  if (plan.map) {
    body.mapX = f.mapX.trim() ? Number(f.mapX) : null;
    body.mapY = f.mapY.trim() ? Number(f.mapY) : null;
  }
  return body;
}

/**
 * The PATCH body: only fields that changed (BR-19-8 refuses class, usage and unit changes while allotted, so unchanged
 * values are never sent) plus `version`. Null when nothing changed.
 */
export function slotPatchBody(before: Slot & { notes?: string | null }, f: SlotForm, plan: SlotFormPlan) {
  const was = slotBody(formFromSlot(before), plan);
  const now = slotBody(f, plan);
  const patch: SlotPatch = { version: before.version };
  let changed = false;
  for (const k of Object.keys(now) as (keyof SlotInput)[]) {
    if (JSON.stringify(now[k] ?? null) !== JSON.stringify(was[k] ?? null)) {
      (patch as unknown as Record<string, unknown>)[k] = now[k];
      changed = true;
    }
  }
  return changed ? patch : null;
}

// ------------------------------------------------------------------ bulk (8.4)
export interface BulkForm {
  mode: 'range' | 'rows';
  prefix: string;
  from: string;
  to: string;
  padding: string;
  rowsText: string;
  structureType: StructureType;
  vehicleClass: VehicleClass;
  slotUsage: SlotUsage;
  isCovered: boolean | null;
  sizeCategory: SizeCategory;
  levelLabel: string;
  locationNodeId: number | null;
}

export const emptyBulkForm = (): BulkForm => ({
  mode: 'range',
  prefix: '',
  from: '1',
  to: '',
  padding: '3',
  rowsText: '',
  structureType: 'BASEMENT',
  vehicleClass: 'FOUR_WHEELER',
  slotUsage: 'RESIDENT',
  isCovered: null,
  sizeCategory: 'STANDARD',
  levelLabel: '',
  locationNodeId: null,
});

/** Codes a range makes (BR-19-9): prefix + zero-padded number. */
export function rangeCodes(prefix: string, from: number, to: number, padding: number): string[] {
  const out: string[] = [];
  for (let n = from; n <= to && out.length <= 500; n++)
    out.push(normaliseCode(prefix) + String(n).padStart(padding, '0'));
  return out;
}

const pickEnum = <T extends string>(v: string | undefined, all: readonly T[]): T | undefined => {
  const u = (v ?? '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_') as T;
  return all.includes(u) ? u : undefined;
};

/**
 * Pasted rows, one slot per line: `code[, structure[, class[, usage]]]` separated by commas or tabs (a spreadsheet
 * paste). Missing columns take the shared values. Returns the rows and the line problems.
 */
export function parseRows(text: string, shared: BulkForm): { rows: SlotInput[]; problems: string[] } {
  const rows: SlotInput[] = [];
  const problems: string[] = [];
  text
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .forEach((line, i) => {
      const [code, st, vc, us] = line.split(/\t|,/).map(c => c.trim());
      const slotCode = normaliseCode(code ?? '');
      const structureType = st ? pickEnum(st, STRUCTURE_TYPES) : shared.structureType;
      const vehicleClass = vc ? pickEnum(vc, VEHICLE_CLASSES) : shared.vehicleClass;
      const slotUsage = us ? pickEnum(us, SLOT_USAGES) : shared.slotUsage;
      if (!SLOT_CODE_RE.test(slotCode)) problems.push(`Line ${i + 1}: "${code}" is not a valid slot code.`);
      else if (!structureType) problems.push(`Line ${i + 1}: unknown structure "${st}".`);
      else if (!vehicleClass) problems.push(`Line ${i + 1}: unknown vehicle class "${vc}".`);
      else if (!slotUsage) problems.push(`Line ${i + 1}: unknown usage "${us}".`);
      else
        rows.push({
          slotCode,
          structureType,
          vehicleClass,
          slotUsage,
          isCovered: shared.isCovered ?? defaultCovered(structureType),
          sizeCategory: shared.sizeCategory,
          levelLabel: shared.levelLabel.trim() || null,
          locationNodeId: shared.locationNodeId,
        });
    });
  return { rows, problems };
}

/** Codes that appear more than once (the server would answer 409 SLOT_CODE_EXISTS with them). */
export const duplicateCodes = (codes: string[]) => [
  ...new Set(codes.filter((c, i) => codes.indexOf(c) !== i)),
];

export function bulkErrors(f: BulkForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.mode === 'range') {
    const prefix = normaliseCode(f.prefix);
    if (prefix.length > 10 || !/^[A-Z0-9-]*$/.test(prefix)) e.prefix = 'Up to 10 letters, digits or hyphens.';
    const from = Number(f.from);
    const to = Number(f.to);
    const pad = Number(f.padding || '3');
    if (!/^\d+$/.test(f.from.trim()) || from > 99999) e.from = 'A whole number from 0 to 99999.';
    if (!/^\d+$/.test(f.to.trim())) e.to = 'A whole number.';
    else if (!e.from && (to < from || to - from > 499))
      e.to = 'At least the first number and at most 499 more.';
    if (!/^\d$/.test(f.padding.trim() || '3') || pad < 1 || pad > 5) e.padding = 'From 1 to 5 digits.';
    if (!e.prefix && !e.from && !e.to && !e.padding) {
      const codes = rangeCodes(prefix, from, to, pad);
      const bad = codes.find(c => !SLOT_CODE_RE.test(c));
      if (bad) e.prefix = `"${bad}" is not a valid slot code.`;
    }
  } else {
    const { rows, problems } = parseRows(f.rowsText, f);
    if (problems.length) e.rowsText = problems.slice(0, 5).join(' ');
    else if (rows.length === 0) e.rowsText = 'Paste at least one slot.';
    else if (rows.length > 500) e.rowsText = 'At most 500 slots at a time.';
    else {
      const d = duplicateCodes(rows.map(r => r.slotCode));
      if (d.length) e.rowsText = `Codes repeated: ${d.join(', ')}.`;
    }
  }
  if (f.levelLabel.trim().length > 20) e.levelLabel = 'Up to 20 characters.';
  return e;
}

export function bulkBody(f: BulkForm): SlotBulkInput {
  const shared = {
    slotUsage: f.slotUsage,
    isCovered: f.isCovered ?? defaultCovered(f.structureType),
    sizeCategory: f.sizeCategory,
    levelLabel: f.levelLabel.trim() || null,
    locationNodeId: f.locationNodeId,
  };
  if (f.mode === 'range')
    return {
      range: {
        prefix: normaliseCode(f.prefix),
        from: Number(f.from),
        to: Number(f.to),
        padding: Number(f.padding || '3'),
      },
      structureType: f.structureType,
      vehicleClass: f.vehicleClass,
      ...shared,
    };
  return { rows: parseRows(f.rowsText, f).rows };
}
