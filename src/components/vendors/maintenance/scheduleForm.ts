/**
 * Maintenance schedule form (8.6.2) as plain functions: the form state, its checks (BR-21-53, 55 and the field limits),
 * the request bodies and the BR-21-53 recurrence (the S10 live preview and calendar; the server's dates win on save).
 */
import { todayIST, addDaysIST } from '@/lib/indiaDate';
import type {
  AssigneeType,
  Frequency,
  Priority,
  Schedule,
  ScheduleInput,
  SchedulePatch,
  ScheduleWorkType,
  TriggerType,
} from '@/types/vendors';
import { milliText, toMilli } from '../format';
import { paiseInput, rupeesText } from '../assets/partC';

// ---------------------------------------------------------------- recurrence (BR-21-53)

const MONTH_STEP: Partial<Record<Frequency, number>> = {
  MONTHLY: 1,
  QUARTERLY: 3,
  HALF_YEARLY: 6,
  YEARLY: 12,
};
const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};
const fmt = (d: Date) => d.toISOString().slice(0, 10);
const lastDay = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate();

export interface Recurrence {
  frequency: Frequency | null;
  intervalCount: number;
  weekday?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string | null;
}

/** True when the frequency has what it needs (WEEKLY a weekday, month-based a day of month, interval 1–12). */
export function recurrenceValid(r: Recurrence): boolean {
  if (!r.frequency || !/^\d{4}-\d{2}-\d{2}$/.test(r.startDate)) return false;
  if (!Number.isInteger(r.intervalCount) || r.intervalCount < 1 || r.intervalCount > 12) return false;
  if (r.frequency === 'WEEKLY') return !!r.weekday && r.weekday >= 1 && r.weekday <= 7;
  if (MONTH_STEP[r.frequency]) return !!r.dayOfMonth && r.dayOfMonth >= 1 && r.dayOfMonth <= 31;
  return true;
}

/**
 * The next `n` occurrences on or after `from` (and `startDate`), none after `endDate` (BR-21-53). Empty when the
 * settings do not fit together.
 */
export function occurrences(r: Recurrence, from: string, n = 12): string[] {
  if (!recurrenceValid(r)) return [];
  const floor = from > r.startDate ? from : r.startDate;
  const out: string[] = [];
  const push = (d: string) => {
    if (r.endDate && d > r.endDate) return false;
    if (d >= floor) out.push(d);
    return out.length < n;
  };
  const start = parse(r.startDate);
  const iv = r.intervalCount;
  const guard = 5000;
  if (r.frequency === 'DAILY') {
    for (let k = 0; k < guard * 10; k++) {
      const d = new Date(start.getTime() + k * iv * 86_400_000);
      if (!push(fmt(d))) break;
    }
  } else if (r.frequency === 'WEEKLY') {
    const isoDow = ((start.getUTCDay() + 6) % 7) + 1;
    const first = new Date(start.getTime() + ((r.weekday! - isoDow + 7) % 7) * 86_400_000);
    for (let k = 0; k < guard * 10; k++) {
      const d = new Date(first.getTime() + k * 7 * iv * 86_400_000);
      if (!push(fmt(d))) break;
    }
  } else {
    const step = MONTH_STEP[r.frequency!]! * iv;
    const y0 = start.getUTCFullYear();
    const m0 = start.getUTCMonth();
    for (let k = 0; k < guard; k++) {
      const m = m0 + k * step;
      const y = y0 + Math.floor(m / 12);
      const mm = ((m % 12) + 12) % 12;
      const d = new Date(Date.UTC(y, mm, Math.min(r.dayOfMonth!, lastDay(y, mm))));
      const iso = fmt(d);
      if (iso < r.startDate) continue;
      if (!push(iso)) break;
    }
  }
  return out;
}

/** Occurrences of an ACTIVE calendar schedule within [from, to] (not before its `nextDueDate`). */
export function occurrencesIn(s: Schedule, from: string, to: string): string[] {
  if (s.status !== 'ACTIVE' || s.triggerType === 'METER' || !s.frequency) return [];
  const floor = s.nextDueDate && s.nextDueDate > from ? s.nextDueDate : from;
  return occurrences({ ...s, endDate: s.endDate && s.endDate < to ? s.endDate : to }, floor, 62);
}

// ---------------------------------------------------------------- form

export interface ScheduleForm {
  title: string;
  targetMode: 'asset' | 'location';
  assetId: number | null;
  locationNodeId: number | null;
  workType: ScheduleWorkType;
  triggerType: TriggerType;
  frequency: Frequency;
  intervalCount: string;
  weekday: number;
  dayOfMonth: string;
  startDate: string;
  endDate: string;
  leadDays: string;
  graceDays: string;
  meterId: number | null;
  meterInterval: string;
  earlyWarning: string;
  lastServiceMeter: string;
  checklistTemplateId: string;
  assigneeType: AssigneeType;
  assigneeStaffId: number | null;
  assigneeVendorId: number | null;
  vendorContractId: number | null;
  priority: Priority;
  estimatedCost: string;
  photoRequired: boolean;
  instructions: string;
}

export interface ScheduleFormCaps {
  meterTrigger: boolean;
  checklists: boolean;
}

export const emptyScheduleForm = (assetId: number | null = null): ScheduleForm => ({
  title: '',
  targetMode: 'asset',
  assetId,
  locationNodeId: null,
  workType: 'PREVENTIVE',
  triggerType: 'CALENDAR',
  frequency: 'MONTHLY',
  intervalCount: '1',
  weekday: 1,
  dayOfMonth: String(Number(todayIST().slice(8, 10))),
  startDate: todayIST(),
  endDate: '',
  leadDays: '3',
  graceDays: '7',
  meterId: null,
  meterInterval: '',
  earlyWarning: '',
  lastServiceMeter: '',
  checklistTemplateId: '',
  assigneeType: 'UNASSIGNED',
  assigneeStaffId: null,
  assigneeVendorId: null,
  vendorContractId: null,
  priority: 'P3',
  estimatedCost: '',
  photoRequired: true,
  instructions: '',
});

const milliInput = (m: number | null) => (m == null ? '' : milliText(m).replace(/,/g, ''));

export const scheduleFormOf = (s: Schedule): ScheduleForm => ({
  title: s.title,
  targetMode: s.assetId == null && s.locationNodeId != null ? 'location' : 'asset',
  assetId: s.assetId,
  locationNodeId: s.locationNodeId,
  workType: s.workType,
  triggerType: s.triggerType,
  frequency: s.frequency ?? 'MONTHLY',
  intervalCount: String(s.intervalCount || 1),
  weekday: s.weekday ?? 1,
  dayOfMonth: s.dayOfMonth == null ? '1' : String(s.dayOfMonth),
  startDate: s.startDate,
  endDate: s.endDate ?? '',
  leadDays: String(s.leadDays),
  graceDays: String(s.graceDays),
  meterId: s.meterId,
  meterInterval: milliInput(s.meterIntervalMilli),
  earlyWarning: milliInput(s.earlyWarningMilli),
  lastServiceMeter: milliInput(s.lastServiceMeterMilli),
  checklistTemplateId: s.checklistTemplateId == null ? '' : String(s.checklistTemplateId),
  assigneeType: s.assigneeType,
  assigneeStaffId: s.assigneeStaffId,
  assigneeVendorId: s.assigneeVendorId,
  vendorContractId: s.vendorContractId,
  priority: s.priority,
  estimatedCost: paiseInput(s.estimatedCostPaise),
  photoRequired: s.photoRequired,
  instructions: s.instructions ?? '',
});

export const usesCalendar = (t: TriggerType) => t !== 'METER';
export const usesMeter = (t: TriggerType) => t !== 'CALENDAR';

/** The form's recurrence, for the live preview. */
export const recurrenceOf = (f: ScheduleForm): Recurrence => ({
  frequency: f.frequency,
  intervalCount: Number(f.intervalCount),
  weekday: f.frequency === 'WEEKLY' ? f.weekday : null,
  dayOfMonth: MONTH_STEP[f.frequency] ? Number(f.dayOfMonth) : null,
  startDate: f.startDate,
  endDate: f.endDate || null,
});

const intIn = (v: string, min: number, max: number) => {
  const t = v.trim();
  return /^\d+$/.test(t) && Number(t) >= min && Number(t) <= max;
};

export function scheduleFormErrors(
  f: ScheduleForm,
  caps: ScheduleFormCaps,
  creating: boolean,
): Record<string, string> {
  const e: Record<string, string> = {};
  const len = f.title.trim().length;
  if (len < 3 || len > 150) e.title = 'Enter 3 to 150 characters.';
  if (f.targetMode === 'asset' && f.assetId == null) e.assetId = 'Choose an asset.';
  if (f.targetMode === 'location' && f.locationNodeId == null) e.locationNodeId = 'Choose a location.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.startDate)) e.startDate = 'Enter the start date.';
  else if (creating && f.startDate < addDaysIST(todayIST(), -365))
    e.startDate = 'The start date can be at most a year back.';
  if (f.endDate && f.endDate < f.startDate) e.endDate = 'The end date must be on or after the start date.';
  if (!intIn(f.leadDays, 0, 30)) e.leadDays = 'Enter 0 to 30 days.';
  if (!intIn(f.graceDays, 0, 60)) e.graceDays = 'Enter 0 to 60 days.';
  if (f.triggerType !== 'CALENDAR' && !caps.meterTrigger)
    e.triggerType = 'Meter-based plans are not in your plan.';
  if (usesCalendar(f.triggerType)) {
    if (!intIn(f.intervalCount, 1, 12)) e.intervalCount = 'Enter 1 to 12.';
    if (MONTH_STEP[f.frequency] && !intIn(f.dayOfMonth, 1, 31)) e.dayOfMonth = 'Enter a day from 1 to 31.';
  }
  if (usesMeter(f.triggerType)) {
    if (f.meterId == null) e.meterId = 'Choose the meter.';
    const iv = toMilli(f.meterInterval);
    if (iv == null || iv < 1 || iv > 1e12) e.meterIntervalMilli = 'Enter the interval, for example 250.';
    if (f.earlyWarning.trim()) {
      const w = toMilli(f.earlyWarning);
      if (w == null || (iv != null && w > iv)) e.earlyWarningMilli = 'Enter 0 up to the interval.';
    }
    if (f.lastServiceMeter.trim()) {
      const l = toMilli(f.lastServiceMeter);
      if (l == null || l > 1e15) e.lastServiceMeterMilli = 'Enter a meter reading.';
    }
  }
  if (caps.checklists && f.checklistTemplateId.trim() && !/^[1-9]\d{0,9}$/.test(f.checklistTemplateId.trim()))
    e.checklistTemplateId = 'Enter the template number.';
  if (f.assigneeType === 'STAFF' && f.assigneeStaffId == null) e.assigneeStaffId = 'Choose the staff member.';
  if (f.assigneeType === 'VENDOR' && f.assigneeVendorId == null) e.assigneeVendorId = 'Choose the vendor.';
  const cost = rupeesText(f.estimatedCost);
  if (cost != null && (Number.isNaN(cost) || cost > 10_000_000_000))
    e.estimatedCostPaise = 'Enter an amount in rupees.';
  if (f.instructions.trim().length > 2000) e.instructions = 'Use at most 2000 characters.';
  return e;
}

export function scheduleBody(f: ScheduleForm, caps: ScheduleFormCaps): ScheduleInput {
  const cal = usesCalendar(f.triggerType);
  const met = usesMeter(f.triggerType);
  const cost = rupeesText(f.estimatedCost);
  const body: ScheduleInput = {
    title: f.title.trim(),
    assetId: f.targetMode === 'asset' ? f.assetId : null,
    locationNodeId: f.targetMode === 'location' ? f.locationNodeId : null,
    workType: f.workType,
    triggerType: f.triggerType,
    frequency: cal ? f.frequency : null,
    intervalCount: cal ? Number(f.intervalCount) : 1,
    weekday: cal && f.frequency === 'WEEKLY' ? f.weekday : null,
    dayOfMonth: cal && MONTH_STEP[f.frequency] ? Number(f.dayOfMonth) : null,
    startDate: f.startDate,
    endDate: f.endDate || null,
    leadDays: Number(f.leadDays),
    graceDays: Number(f.graceDays),
    assigneeType: f.assigneeType,
    assigneeStaffId: f.assigneeType === 'STAFF' ? f.assigneeStaffId : null,
    assigneeVendorId: f.assigneeType === 'VENDOR' ? f.assigneeVendorId : null,
    vendorContractId: f.assigneeType === 'VENDOR' ? f.vendorContractId : null,
    priority: f.priority,
    estimatedCostPaise: cost == null || Number.isNaN(cost) ? null : cost,
    photoRequired: f.photoRequired,
    instructions: f.instructions.trim() || null,
  };
  if (met) {
    body.meterId = f.meterId;
    body.meterIntervalMilli = toMilli(f.meterInterval);
    if (f.earlyWarning.trim()) body.earlyWarningMilli = toMilli(f.earlyWarning);
    if (f.lastServiceMeter.trim()) body.lastServiceMeterMilli = toMilli(f.lastServiceMeter);
  } else if (caps.meterTrigger) {
    body.meterId = null;
    body.meterIntervalMilli = null;
  }
  if (caps.checklists)
    body.checklistTemplateId = f.checklistTemplateId.trim() ? Number(f.checklistTemplateId.trim()) : null;
  return body;
}

export const schedulePatch = (f: ScheduleForm, caps: ScheduleFormCaps, version: number): SchedulePatch => ({
  ...scheduleBody(f, caps),
  version,
});
