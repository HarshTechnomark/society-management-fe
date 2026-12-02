/**
 * The amenity editor form (spec 11.2) as plain strings and booleans, with the pure conversions to the 8.2 / 8.3 bodies
 * and the client-side checks of BR-18-3 to BR-18-7. The server repeats every check (`422 AMENITY_CONFIG_INVALID`).
 */
import type {
  Amenity,
  AmenityCatalogueInput,
  AmenityRulesInput,
  AmenityType,
  BookingMode,
  EligibleRelation,
  PaymentMode,
  PricingModel,
  SlotModel,
} from '@/types/amenities';

export interface SlotRow {
  days: number[];
  start: string;
  end: string;
  label: string;
}
export interface DayHours {
  closed: boolean;
  open: string;
  close: string;
}
export interface TierRow {
  minHoursBefore: string;
  refundPct: string;
}

export interface AmenityForm {
  // Details
  name: string;
  amenityType: AmenityType;
  description: string;
  locationNodeId: string;
  coverPhotoFileId: number | null;
  capacity: string;
  sortOrder: string;
  // Slots and hours
  bookingMode: BookingMode;
  slotModel: SlotModel;
  /** Index = weekday, 0 = Sunday. */
  hours: DayHours[];
  fixedSlots: SlotRow[];
  slotGranularityMinutes: string;
  minDurationMinutes: string;
  maxDurationMinutes: string;
  bufferMinutes: string;
  checkInTime: string;
  checkOutTime: string;
  minNights: string;
  maxNights: string;
  // Rules and pricing
  eligibleRelations: EligibleRelation[];
  ownerOfRentedUnitCanBook: boolean;
  minNoticeMinutes: string;
  maxAdvanceDays: string;
  maxBookingsPerUnitPerWeek: string;
  maxBookingsPerUnitPerMonth: string;
  maxActiveBookingsPerUnit: string;
  maxHeadcountPerBooking: string;
  closedOnHolidays: boolean;
  pricingModel: PricingModel;
  /** Rupees as typed. */
  memberRate: string;
  guestBookingAllowed: boolean;
  guestRate: string;
  weekendSurchargePct: string;
  paymentMode: PaymentMode;
  deposit: string;
  requiresApproval: boolean;
  checkInRequired: boolean;
  waitlistEnabled: boolean;
  tiers: TierRow[];
  cancelCutoffMinutes: string;
  duesBlockExempt: boolean;
  termsText: string;
}

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const HM_END = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;
const toMin = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const rupees = (paise: number) => (paise ? String(paise / 100) : '0');
const optNum = (v: number | null | undefined) => (v == null ? '' : String(v));
/** Rupees text → paise. */
export const toPaise = (v: string) => Math.round(Number(v || '0') * 100);
const intOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
/** `20` → `'20.0000'`. */
export const pct4 = (v: string) => (Number(v || '0') || 0).toFixed(4);

export function emptyForm(): AmenityForm {
  return {
    name: '',
    amenityType: 'CLUBHOUSE',
    description: '',
    locationNodeId: '',
    coverPhotoFileId: null,
    capacity: '',
    sortOrder: '0',
    bookingMode: 'EXCLUSIVE',
    slotModel: 'FREE_DURATION',
    hours: Array.from({ length: 7 }, () => ({ closed: false, open: '06:00', close: '22:00' })),
    fixedSlots: [{ days: [0, 1, 2, 3, 4, 5, 6], start: '06:00', end: '07:00', label: '' }],
    slotGranularityMinutes: '30',
    minDurationMinutes: '60',
    maxDurationMinutes: '240',
    bufferMinutes: '0',
    checkInTime: '12:00',
    checkOutTime: '11:00',
    minNights: '1',
    maxNights: '3',
    eligibleRelations: ['OWNER', 'TENANT', 'FAMILY'],
    ownerOfRentedUnitCanBook: false,
    minNoticeMinutes: '120',
    maxAdvanceDays: '60',
    maxBookingsPerUnitPerWeek: '',
    maxBookingsPerUnitPerMonth: '',
    maxActiveBookingsPerUnit: '',
    maxHeadcountPerBooking: '',
    closedOnHolidays: false,
    pricingModel: 'FREE',
    memberRate: '0',
    guestBookingAllowed: false,
    guestRate: '0',
    weekendSurchargePct: '0',
    paymentMode: 'NONE',
    deposit: '0',
    requiresApproval: false,
    checkInRequired: true,
    waitlistEnabled: false,
    tiers: [{ minHoursBefore: '0', refundPct: '100' }],
    cancelCutoffMinutes: '0',
    duesBlockExempt: false,
    termsText: '',
  };
}

export function formFromAmenity(a: Amenity): AmenityForm {
  const base = emptyForm();
  const hours = Array.from({ length: 7 }, (_, day) => {
    const h = a.openingHours.find(x => x.day === day);
    return h
      ? { closed: false, open: h.open, close: h.close }
      : { closed: true, open: '06:00', close: '22:00' };
  });
  const r = a.rules;
  return {
    ...base,
    name: a.name,
    amenityType: a.amenityType,
    description: a.description ?? '',
    locationNodeId: a.locationNodeId ? String(a.locationNodeId) : '',
    coverPhotoFileId: a.coverPhotoFileId,
    capacity: String(a.capacity),
    sortOrder: String(a.sortOrder),
    bookingMode: a.bookingMode,
    slotModel: a.slotModel,
    hours,
    fixedSlots: a.fixedSlots?.length
      ? a.fixedSlots.map(s => ({ days: [...s.days], start: s.start, end: s.end, label: s.label ?? '' }))
      : base.fixedSlots,
    slotGranularityMinutes: optNum(a.slotGranularityMinutes) || base.slotGranularityMinutes,
    minDurationMinutes: optNum(a.minDurationMinutes) || base.minDurationMinutes,
    maxDurationMinutes: optNum(a.maxDurationMinutes) || base.maxDurationMinutes,
    bufferMinutes: String(a.bufferMinutes),
    checkInTime: a.checkInTime ?? base.checkInTime,
    checkOutTime: a.checkOutTime ?? base.checkOutTime,
    minNights: optNum(a.minNights) || base.minNights,
    maxNights: optNum(a.maxNights) || base.maxNights,
    ...(r
      ? {
          eligibleRelations: [...r.eligibleRelations],
          ownerOfRentedUnitCanBook: r.ownerOfRentedUnitCanBook,
          minNoticeMinutes: String(r.minNoticeMinutes),
          maxAdvanceDays: String(r.maxAdvanceDays),
          maxBookingsPerUnitPerWeek: optNum(r.maxBookingsPerUnitPerWeek),
          maxBookingsPerUnitPerMonth: optNum(r.maxBookingsPerUnitPerMonth),
          maxActiveBookingsPerUnit: optNum(r.maxActiveBookingsPerUnit),
          maxHeadcountPerBooking: optNum(r.maxHeadcountPerBooking),
          closedOnHolidays: r.closedOnHolidays,
          pricingModel: r.pricingModel,
          memberRate: rupees(r.memberRatePaise),
          guestBookingAllowed: r.guestBookingAllowed,
          guestRate: rupees(r.guestRatePaise),
          weekendSurchargePct: String(Number(r.weekendSurchargePct)),
          paymentMode: r.paymentMode,
          deposit: rupees(r.depositPaise),
          requiresApproval: r.requiresApproval,
          checkInRequired: r.checkInRequired,
          waitlistEnabled: r.waitlistEnabled,
          tiers: r.cancellationTiers.map(t => ({
            minHoursBefore: String(t.minHoursBefore),
            refundPct: String(Number(t.refundPct)),
          })),
          cancelCutoffMinutes: String(r.cancelCutoffMinutes),
          duesBlockExempt: r.duesBlockExempt,
          termsText: r.termsText ?? '',
        }
      : {}),
  };
}

/** The 7.1 fields of a POST, or of a PATCH (the server ignores none, so only the model's own fields are sent). */
export function catalogueBody(f: AmenityForm): AmenityCatalogueInput {
  const fixed = f.slotModel === 'FIXED_SLOTS';
  const free = f.slotModel === 'FREE_DURATION';
  const nightly = f.slotModel === 'NIGHTLY';
  return {
    name: f.name.trim(),
    amenityType: f.amenityType,
    description: f.description.trim() || null,
    locationNodeId: Number(f.locationNodeId),
    coverPhotoFileId: f.coverPhotoFileId,
    capacity: Number(f.capacity),
    bookingMode: f.bookingMode,
    slotModel: f.slotModel,
    fixedSlots: fixed
      ? f.fixedSlots.map(s => ({
          days: [...s.days].sort((a, b) => a - b),
          start: s.start,
          end: s.end,
          ...(s.label.trim() ? { label: s.label.trim() } : {}),
        }))
      : null,
    openingHours: nightly
      ? []
      : f.hours.flatMap((h, day) => (h.closed ? [] : [{ day, open: h.open, close: h.close }])),
    slotGranularityMinutes: free ? Number(f.slotGranularityMinutes) : null,
    minDurationMinutes: free ? Number(f.minDurationMinutes) : null,
    maxDurationMinutes: free ? Number(f.maxDurationMinutes) : null,
    bufferMinutes: f.bookingMode === 'SHARED' || nightly ? 0 : Number(f.bufferMinutes || '0'),
    checkInTime: nightly ? f.checkInTime : null,
    checkOutTime: nightly ? f.checkOutTime : null,
    minNights: nightly ? Number(f.minNights) : null,
    maxNights: nightly ? Number(f.maxNights) : null,
    sortOrder: Number(f.sortOrder || '0'),
  };
}

/** Which 7.1 fields belong to each tab (the PATCH of that tab sends only these). */
export const DETAILS_FIELDS = [
  'name',
  'amenityType',
  'description',
  'locationNodeId',
  'coverPhotoFileId',
  'capacity',
  'sortOrder',
] as const;
export const SLOTS_FIELDS = [
  'bookingMode',
  'slotModel',
  'fixedSlots',
  'openingHours',
  'slotGranularityMinutes',
  'minDurationMinutes',
  'maxDurationMinutes',
  'bufferMinutes',
  'checkInTime',
  'checkOutTime',
  'minNights',
  'maxNights',
] as const;

export function patchOf(f: AmenityForm, fields: readonly (keyof AmenityCatalogueInput)[]) {
  const all = catalogueBody(f);
  return Object.fromEntries(fields.map(k => [k, all[k]])) as Partial<AmenityCatalogueInput>;
}

export function rulesBody(f: AmenityForm): AmenityRulesInput {
  const free = f.pricingModel === 'FREE';
  return {
    eligibleRelations: f.eligibleRelations,
    ownerOfRentedUnitCanBook: f.ownerOfRentedUnitCanBook,
    minNoticeMinutes: Number(f.minNoticeMinutes || '0'),
    maxAdvanceDays: Number(f.maxAdvanceDays || '0'),
    maxBookingsPerUnitPerWeek: intOrNull(f.maxBookingsPerUnitPerWeek),
    maxBookingsPerUnitPerMonth: intOrNull(f.maxBookingsPerUnitPerMonth),
    maxActiveBookingsPerUnit: intOrNull(f.maxActiveBookingsPerUnit),
    maxHeadcountPerBooking: intOrNull(f.maxHeadcountPerBooking),
    closedOnHolidays: f.closedOnHolidays,
    pricingModel: f.pricingModel,
    memberRatePaise: free ? 0 : toPaise(f.memberRate),
    guestBookingAllowed: f.guestBookingAllowed,
    guestRatePaise: free || !f.guestBookingAllowed ? 0 : toPaise(f.guestRate),
    weekendSurchargePct: pct4(free ? '0' : f.weekendSurchargePct),
    paymentMode: f.paymentMode,
    depositPaise: f.paymentMode === 'PAY_NOW' ? toPaise(f.deposit) : 0,
    requiresApproval: f.requiresApproval,
    checkInRequired: f.checkInRequired,
    waitlistEnabled: f.waitlistEnabled,
    cancellationTiers: f.tiers.map(t => ({
      minHoursBefore: Number(t.minHoursBefore || '0'),
      refundPct: pct4(t.refundPct),
    })),
    cancelCutoffMinutes: Number(f.cancelCutoffMinutes || '0'),
    duesBlockExempt: f.duesBlockExempt,
    termsText: f.termsText.trim() || null,
  };
}

const intIn = (v: string, min: number, max: number) => /^\d+$/.test(v.trim()) && +v >= min && +v <= max;

/** BR-18-1 to BR-18-6 on the Details and Slots tabs. */
export function catalogueErrors(f: AmenityForm): Record<string, string> {
  const e: Record<string, string> = {};
  const name = f.name.trim();
  if (name.length < 2 || name.length > 80) e.name = 'Name: 2 to 80 characters.';
  if (!f.locationNodeId) e.locationNodeId = 'Choose where the amenity is.';
  if (!intIn(f.capacity, 1, 2000)) e.capacity = 'Capacity: 1 to 2,000 people.';
  if (f.description.length > 1000) e.description = 'Description: up to 1,000 characters.';
  if (!intIn(f.sortOrder || '0', 0, 999)) e.sortOrder = 'Order: 0 to 999.';
  if (f.bookingMode === 'SHARED' && f.slotModel !== 'FIXED_SLOTS')
    e.bookingMode = 'Shared booking works only with fixed slots.';
  if (f.slotModel === 'NIGHTLY' && f.bookingMode !== 'EXCLUSIVE')
    e.bookingMode = 'Nightly booking is always exclusive.';
  if (f.slotModel !== 'NIGHTLY') {
    const open = f.hours.filter(h => !h.closed);
    if (open.length === 0) e.openingHours = 'Open on at least one day.';
    f.hours.forEach((h, day) => {
      if (h.closed) return;
      if (!HM.test(h.open) || !HM_END.test(h.close) || toMin(h.close) <= toMin(h.open))
        e[`openingHours.${day}`] = 'Closing time must be after opening time.';
    });
  }
  if (f.slotModel === 'FIXED_SLOTS') {
    if (f.fixedSlots.length < 1 || f.fixedSlots.length > 48) e.fixedSlots = 'Add 1 to 48 slots.';
    f.fixedSlots.forEach((s, i) => {
      if (s.days.length === 0) e[`fixedSlots.${i}`] = 'Pick at least one day.';
      else if (!HM.test(s.start) || !HM_END.test(s.end) || toMin(s.end) <= toMin(s.start))
        e[`fixedSlots.${i}`] = 'The slot must end after it starts.';
      else if (s.label.length > 40) e[`fixedSlots.${i}`] = 'Label: up to 40 characters.';
    });
  }
  if (f.slotModel === 'FREE_DURATION') {
    const g = Number(f.slotGranularityMinutes);
    const min = Number(f.minDurationMinutes);
    const max = Number(f.maxDurationMinutes);
    if (![15, 30, 60].includes(g)) e.slotGranularityMinutes = 'Choose 15, 30 or 60 minutes.';
    if (!intIn(f.minDurationMinutes, 1, 1440) || min % g)
      e.minDurationMinutes = 'Minimum: a multiple of the step.';
    if (!intIn(f.maxDurationMinutes, 1, 1440) || max % g || max < min)
      e.maxDurationMinutes = 'Maximum: a multiple of the step, at least the minimum.';
  }
  if (f.bookingMode === 'EXCLUSIVE' && f.slotModel !== 'NIGHTLY' && !intIn(f.bufferMinutes || '0', 0, 240))
    e.bufferMinutes = 'Buffer: 0 to 240 minutes.';
  if (f.slotModel === 'NIGHTLY') {
    if (!HM.test(f.checkInTime)) e.checkInTime = 'Enter a time.';
    if (!HM.test(f.checkOutTime)) e.checkOutTime = 'Enter a time.';
    else if (HM.test(f.checkInTime) && toMin(f.checkOutTime) > toMin(f.checkInTime))
      e.checkOutTime = 'Check-out must be at or before check-in time.';
    if (!intIn(f.minNights, 1, 30)) e.minNights = 'Nights: 1 to 30.';
    if (!intIn(f.maxNights, 1, 30) || Number(f.maxNights) < Number(f.minNights))
      e.maxNights = 'Nights: 1 to 30, at least the minimum.';
  }
  return e;
}

/** BR-18-7 on the Rules and pricing tab. */
export function rulesErrors(f: AmenityForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (f.eligibleRelations.length === 0) e.eligibleRelations = 'Pick who can book.';
  if (!intIn(f.minNoticeMinutes, 0, 10080)) e.minNoticeMinutes = 'Notice: 0 to 10,080 minutes.';
  if (!intIn(f.maxAdvanceDays, 1, 365)) e.maxAdvanceDays = 'Advance: 1 to 365 days.';
  const lim: [keyof AmenityForm, number][] = [
    ['maxBookingsPerUnitPerWeek', 50],
    ['maxBookingsPerUnitPerMonth', 100],
    ['maxActiveBookingsPerUnit', 20],
  ];
  for (const [k, max] of lim) {
    const v = String(f[k]);
    if (v.trim() !== '' && !intIn(v, 1, max)) e[k] = `Leave empty for no limit, or 1 to ${max}.`;
  }
  const cap = Number(f.capacity) || 2000;
  if (f.maxHeadcountPerBooking.trim() !== '' && !intIn(f.maxHeadcountPerBooking, 1, cap))
    e.maxHeadcountPerBooking = `Leave empty, or 1 to ${cap} (the capacity).`;
  const money = (v: string) => /^\d+(\.\d{1,2})?$/.test(v.trim()) && toPaise(v) <= 10_000_000;
  if (f.pricingModel !== 'FREE') {
    if (!money(f.memberRate)) e.memberRate = 'Enter an amount up to ₹1,00,000.';
    if (f.guestBookingAllowed && !money(f.guestRate)) e.guestRate = 'Enter an amount up to ₹1,00,000.';
    if (f.paymentMode === 'NONE') e.paymentMode = 'A paid amenity needs a payment mode.';
    const s = Number(f.weekendSurchargePct);
    if (!/^\d{1,3}(\.\d{1,4})?$/.test(f.weekendSurchargePct.trim()) || s > 200)
      e.weekendSurchargePct = 'Surcharge: 0 to 200 %.';
  }
  if (f.pricingModel === 'PER_HOUR' && f.slotModel !== 'FREE_DURATION')
    e.pricingModel = 'Per hour pricing works only with free duration.';
  if (f.paymentMode === 'PAY_NOW' && f.deposit.trim() !== '' && f.deposit.trim() !== '0') {
    const d = toPaise(f.deposit);
    if (!money(f.deposit) || d < 100) e.deposit = 'Deposit: 0, or ₹1 to ₹1,00,000.';
  }
  if (f.tiers.length < 1 || f.tiers.length > 5) e.tiers = 'Add 1 to 5 tiers.';
  else {
    const hours = f.tiers.map(t => Number(t.minHoursBefore));
    const pcts = f.tiers.map(t => Number(t.refundPct));
    const ok =
      f.tiers.every(
        t => /^\d+$/.test(t.minHoursBefore.trim()) && /^\d{1,3}(\.\d+)?$/.test(t.refundPct.trim()),
      ) &&
      pcts.every(p => p >= 0 && p <= 100) &&
      hours.every((h, i) => i === 0 || h < hours[i - 1]) &&
      pcts.every((p, i) => i === 0 || p <= pcts[i - 1]) &&
      hours[hours.length - 1] === 0;
    if (!ok)
      e.tiers =
        'Tiers go from the most hours to 0 hours, hours falling and refund % not rising; the last tier is 0 hours.';
  }
  if (!intIn(f.cancelCutoffMinutes, 0, 10080)) e.cancelCutoffMinutes = 'Cut-off: 0 to 10,080 minutes.';
  if (f.termsText.length > 2000) e.termsText = 'House rules: up to 2,000 characters.';
  return e;
}

/** Field names of the server `errors[]` (`rules.memberRatePaise`, `fixedSlots[2].end`) → form field keys. */
export function serverFieldKey(field: string): string {
  const f = field.replace(/^rules\./, '').replace(/\[(\d+)\]/g, '.$1');
  const map: Record<string, string> = {
    memberRatePaise: 'memberRate',
    guestRatePaise: 'guestRate',
    depositPaise: 'deposit',
    cancellationTiers: 'tiers',
  };
  const head = f.split('.')[0];
  if (head === 'cancellationTiers') return 'tiers';
  if (head === 'fixedSlots' && f.split('.')[1] !== undefined) return `fixedSlots.${f.split('.')[1]}`;
  if (head === 'openingHours') return 'openingHours';
  return map[f] ?? f;
}
