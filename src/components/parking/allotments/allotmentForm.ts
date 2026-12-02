/**
 * Pure form logic of the Allot drawer (spec 8.7, BR-19-10 to BR-19-14, BR-19-19, BR-19-21). The server decides and
 * re-checks every rule under the slot lock; these checks only catch what is visible before sending.
 */
import { addDaysIST } from '@/lib/indiaDate';
import type { AllotmentInput, ChargeMode, Slot } from '@/types/parking.slots';
import { rupeesToPaise } from '../format';

export interface AllotForm {
  slot: Slot | null;
  unit: { id: number; label: string } | null;
  tenure: 'OWNED' | 'SOCIETY_ALLOTTED' | 'RENTED';
  fromDate: string;
  toDate: string;
  migration: boolean;
  /** '' = the society default (`parking.defaultChargeMode`, NONE for owned). */
  chargeMode: ChargeMode | '';
  monthly: string;
  oneTime: string;
  documentFileId: number | null;
  reason: string;
}

export const emptyAllotForm = (today: string, slot: Slot | null = null): AllotForm => ({
  slot,
  unit: null,
  tenure: 'SOCIETY_ALLOTTED',
  fromDate: today,
  toDate: '',
  migration: false,
  chargeMode: '',
  monthly: '',
  oneTime: '',
  documentFileId: null,
  reason: '',
});

export interface AllotPlan {
  /** `parking.parking_charges`: charge fields may be sent. */
  charges: boolean;
  /** `parking.slot_swap_rental_marketplace`: RENTED may be chosen. */
  rental: boolean;
}

export function allotErrors(f: AllotForm, today: string, plan: AllotPlan): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.slot) e.slotId = 'Choose a slot.';
  else if (f.slot.status !== 'ACTIVE') e.slotId = 'This slot is out of service.';
  else if (f.slot.slotUsage === 'GUEST' || f.slot.slotUsage === 'RESERVED')
    e.slotId = 'Guest and reserved slots cannot be allotted to a flat.';
  if (!f.unit) e.unitId = 'Choose a flat.';
  const lo = addDaysIST(today, -365);
  const hi = addDaysIST(today, 365);
  if (!f.fromDate) e.fromDate = 'Choose the start date.';
  else if (f.fromDate < lo || f.fromDate > hi) e.fromDate = 'Within a year back or a year ahead.';
  if (f.toDate && f.fromDate && f.toDate < f.fromDate) e.toDate = 'The end cannot be before the start.';
  if (f.tenure === 'RENTED') {
    if (!plan.rental) e.tenure = 'Renting out slots is not part of your plan.';
    else if (f.slot && !f.slot.current)
      e.tenure = 'Only a slot that is allotted to a flat can be rented out.';
    else if (f.slot?.current && f.unit && f.slot.current.unitId === f.unit.id)
      e.unitId = 'The renter must be a different flat.';
  }
  if (f.tenure === 'OWNED' && !f.migration && !f.documentFileId)
    e.documentFileId = 'Attach the allotment letter or sale deed extract.';
  if (f.slot?.slotUsage === 'DIFFERENTLY_ABLED' && f.reason.trim().length < 5)
    e.reason = 'Give a reason of at least 5 characters for a differently-abled slot.';
  if (f.reason.trim().length > 200) e.reason = 'Up to 200 characters.';
  if (plan.charges) {
    const m = rupeesToPaise(f.monthly);
    const o = rupeesToPaise(f.oneTime);
    if (m === null || m > 10_000_000) e.monthly = 'An amount up to ₹1,00,000.';
    else if (f.chargeMode === 'MONTHLY_ADHOC' && m === 0)
      e.monthly = 'A monthly invoice needs an amount above zero.';
    if (o === null || o > 10_000_000) e.oneTime = 'An amount up to ₹1,00,000.';
  }
  return e;
}

export function allotBody(f: AllotForm, plan: AllotPlan): AllotmentInput {
  const body: AllotmentInput = {
    slotId: f.slot!.id,
    unitId: f.unit!.id,
    tenure: f.tenure,
    fromDate: f.fromDate,
    toDate: f.toDate || null,
    source: f.migration ? 'MIGRATION' : 'ADMIN',
  };
  if (f.tenure === 'RENTED') body.parentAllotmentId = f.slot?.current?.allotmentId ?? null;
  if (f.documentFileId) body.documentFileId = f.documentFileId;
  if (f.reason.trim()) body.reason = f.reason.trim();
  if (plan.charges) {
    if (f.chargeMode) body.chargeMode = f.chargeMode;
    if (f.monthly.trim()) body.monthlyChargePaise = rupeesToPaise(f.monthly) ?? 0;
    if (f.oneTime.trim()) body.oneTimeChargePaise = rupeesToPaise(f.oneTime) ?? 0;
  }
  return body;
}

/** BR-19-12 seen before sending: the chosen slot already has a holder whose dates overlap the asked range. */
export function visibleClash(
  f: AllotForm,
): { unitLabel: string; fromDate: string; toDate: string | null } | null {
  const c = f.slot?.current;
  if (!c || f.tenure === 'RENTED' || !f.fromDate) return null;
  const aTo = f.toDate || '9999-12-31';
  const bTo = c.toDate ?? '9999-12-31';
  return f.fromDate <= bTo && c.fromDate <= aTo
    ? { unitLabel: c.unitLabel, fromDate: c.fromDate, toDate: c.toDate }
    : null;
}
