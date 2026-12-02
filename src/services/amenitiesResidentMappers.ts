/** Response mapping for the module 18 resident calls (8.5, 8.8, 8.9, 8.11 to 8.14, 8.19): one place that reconciles backend shapes. */
import type {
  Availability,
  AvailabilityDay,
  AvailabilitySlot,
  BookingDamage,
  BookingShort,
  BookingConstraints,
  BookingWriteResult,
  BusyInterval,
  CancelResult,
  CancellationTier,
  Checkout,
  LimitUsage,
  LocationRef,
  MyAmenity,
  MyBookingDetail,
  Paged,
  Quote,
  QuoteProblem,
} from '@/types/amenities';
import type { Pagination } from '@/lib/apiClient';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

type Obj = Record<string, unknown>;

export function mapLocation(raw: unknown): LocationRef | null {
  if (raw == null) return null;
  if (typeof raw === 'string') return { id: 0, pathLabel: raw };
  const r = obj(raw);
  const label = str(r.pathLabel ?? r.label ?? r.name);
  return label || r.id != null ? { id: num(r.id), pathLabel: label } : null;
}

const hmOrNull = (v: unknown): string | null => {
  const t = strOrNull(v);
  return t ? t.slice(0, 5) : null;
};
/** The flat booking constraints of an 8.19 item or an 8.5 response; a missing field is null (picker default). */
export function mapConstraints(raw: unknown): BookingConstraints {
  const r = obj(raw);
  return {
    slotGranularityMinutes: numOrNull(r.slotGranularityMinutes),
    minDurationMinutes: numOrNull(r.minDurationMinutes),
    maxDurationMinutes: numOrNull(r.maxDurationMinutes),
    bufferMinutes: numOrNull(r.bufferMinutes),
    checkInTime: hmOrNull(r.checkInTime),
    checkOutTime: hmOrNull(r.checkOutTime),
    minNights: numOrNull(r.minNights),
    maxNights: numOrNull(r.maxNights),
    maxHeadcountPerBooking: numOrNull(r.maxHeadcountPerBooking),
    maxHeadcount: numOrNull(r.maxHeadcount),
    minNoticeMinutes: numOrNull(r.minNoticeMinutes),
    maxAdvanceDays: numOrNull(r.maxAdvanceDays),
  };
}

/** 8.19 item (`GET /me/amenities` answers a plain array, no pagination). */
export function mapMyAmenity(raw: unknown): MyAmenity {
  const r = obj(raw);
  return {
    id: num(r.id),
    name: str(r.name),
    amenityType: str(r.amenityType, 'OTHER') as MyAmenity['amenityType'],
    description: strOrNull(r.description),
    coverPhotoFileId: numOrNull(r.coverPhotoFileId),
    coverPhotoUrl: strOrNull(r.coverPhotoUrl),
    location: mapLocation(r.location),
    capacity: num(r.capacity, 1),
    bookingMode: str(r.bookingMode, 'EXCLUSIVE') as MyAmenity['bookingMode'],
    slotModel: str(r.slotModel, 'FIXED_SLOTS') as MyAmenity['slotModel'],
    pricingModel: str(r.pricingModel, 'FREE') as MyAmenity['pricingModel'],
    myRatePaise: num(r.myRatePaise),
    guestRatePaise: numOrNull(r.guestRatePaise),
    depositPaise: num(r.depositPaise),
    paymentMode: str(r.paymentMode, 'NONE') as MyAmenity['paymentMode'],
    requiresApproval: bool(r.requiresApproval),
    waitlistEnabled: bool(r.waitlistEnabled),
    eligible: r.eligible === undefined ? true : bool(r.eligible),
    notEligibleReason: strOrNull(r.notEligibleReason),
    notEligibleText: strOrNull(r.notEligibleText),
    termsText: strOrNull(r.termsText),
    ...mapConstraints(r),
  };
}
export const mapMyAmenities = (raw: unknown): MyAmenity[] => arr(raw).map(mapMyAmenity);

function mapSlot(raw: unknown): AvailabilitySlot {
  const r = obj(raw);
  return {
    start: str(r.start).slice(0, 5),
    end: str(r.end).slice(0, 5),
    label: strOrNull(r.label),
    state: str(r.state, 'CLOSED') as AvailabilitySlot['state'],
    remaining: numOrNull(r.remaining),
    mine: bool(r.mine),
    title: strOrNull(r.title),
    unitLabel: strOrNull(r.unitLabel),
  };
}
function mapBusy(raw: unknown): BusyInterval {
  const r = obj(raw);
  return {
    startAt: str(r.startAt),
    endAt: str(r.endAt),
    kind: str(r.kind, 'BOOKED') as BusyInterval['kind'],
    unitLabel: strOrNull(r.unitLabel),
    title: strOrNull(r.title),
  };
}
function mapDay(raw: unknown): AvailabilityDay {
  const r = obj(raw);
  return {
    date: str(r.date),
    closed: bool(r.closed),
    ...(r.slots !== undefined ? { slots: arr(r.slots).map(mapSlot) } : {}),
    ...(r.open !== undefined
      ? {
          open: arr(r.open).map(o => ({
            start: str(obj(o).start).slice(0, 5),
            end: str(obj(o).end).slice(0, 5),
          })),
        }
      : {}),
    ...(r.busy !== undefined ? { busy: arr(r.busy).map(mapBusy) } : {}),
    blackouts: arr(r.blackouts).map(b => {
      const x = obj(b);
      return { id: num(x.id), title: str(x.title), startAt: str(x.startAt), endAt: str(x.endAt) };
    }),
  };
}
/** 8.5 availability. */
export function mapAvailability(raw: unknown): Availability {
  const r = obj(raw);
  return {
    amenityId: num(r.amenityId),
    slotModel: str(r.slotModel, 'FIXED_SLOTS') as Availability['slotModel'],
    bookingMode: str(r.bookingMode, 'EXCLUSIVE') as Availability['bookingMode'],
    capacity: num(r.capacity, 1),
    ...mapConstraints(r),
    ...(r.days !== undefined ? { days: arr(r.days).map(mapDay) } : {}),
    ...(r.nights !== undefined
      ? {
          nights: arr(r.nights).map(n => {
            const x = obj(n);
            return {
              date: str(x.date),
              state: str(x.state, 'CLOSED') as AvailabilitySlot['state'],
              title: strOrNull(x.title),
            };
          }),
        }
      : {}),
    generatedAt: str(r.generatedAt),
  };
}

const usage = (v: unknown): LimitUsage | null =>
  v && typeof v === 'object' ? { limit: num(obj(v).limit), used: num(obj(v).used) } : null;
export const mapTiers = (v: unknown): CancellationTier[] =>
  arr(v).map(t => ({ minHoursBefore: num(obj(t).minHoursBefore), refundPct: str(obj(t).refundPct, '0') }));

/** 8.8 quote. */
export function mapQuote(raw: unknown): Quote {
  const r = obj(raw);
  const l = obj(r.limits);
  return {
    available: bool(r.available),
    amenityId: num(r.amenityId),
    localDate: strOrNull(r.localDate),
    slotLabel: strOrNull(r.slotLabel),
    startAt: strOrNull(r.startAt),
    endAt: strOrNull(r.endAt),
    rateType: str(r.rateType, 'MEMBER') as Quote['rateType'],
    ratePaise: num(r.ratePaise),
    baseFeePaise: num(r.baseFeePaise),
    surchargePaise: num(r.surchargePaise),
    feePaise: num(r.feePaise),
    gstEstimatePaise: num(r.gstEstimatePaise),
    depositPaise: num(r.depositPaise),
    estimatedTotalPaise: num(r.estimatedTotalPaise),
    paymentMode: str(r.paymentMode, 'NONE') as Quote['paymentMode'],
    requiresApproval: bool(r.requiresApproval),
    limits: { week: usage(l.week), month: usage(l.month), active: usage(l.active) },
    cancellationTiers: mapTiers(r.cancellationTiers),
    cancelCutoffMinutes: num(r.cancelCutoffMinutes),
    termsText: strOrNull(r.termsText),
    problems: arr(r.problems).map((p): QuoteProblem => ({
      code: str(obj(p).code),
      message: str(obj(p).message),
      ...(obj(p).details ? { details: obj(obj(p).details) } : {}),
    })),
  };
}

/** 8.9 short booking (also the 8.11 list rows). */
export function mapBookingShort(raw: unknown): BookingShort {
  const r = obj(raw);
  const amenity = obj(r.amenity);
  const unit = obj(r.unit);
  return {
    id: num(r.id),
    bookingNo: str(r.bookingNo),
    status: str(r.status, 'CONFIRMED') as BookingShort['status'],
    holdReason: (strOrNull(r.holdReason) as BookingShort['holdReason']) ?? null,
    holdExpiresAt: strOrNull(r.holdExpiresAt),
    amenityId: num(r.amenityId ?? amenity.id),
    amenityName: str(r.amenityName ?? amenity.name),
    bookedFor: str(r.bookedFor, 'UNIT') as BookingShort['bookedFor'],
    unitId: numOrNull(r.unitId ?? unit.id),
    unitLabel: strOrNull(r.unitLabel ?? unit.label),
    localDate: str(r.localDate),
    slotLabel: str(r.slotLabel),
    startAt: str(r.startAt),
    endAt: str(r.endAt),
    headcount: num(r.headcount, 1),
    feePaise: num(r.feePaise),
    chargeTotalPaise: num(r.chargeTotalPaise),
    depositPaise: num(r.depositPaise),
    depositStatus: str(r.depositStatus, 'NONE') as BookingShort['depositStatus'],
    damageStatus: str(r.damageStatus, 'NONE') as BookingShort['damageStatus'],
    version: num(r.version),
  };
}

export function mapBookingPage(data: unknown[], p?: Pagination): Paged<BookingShort> {
  const items = data.map(mapBookingShort);
  return { items, total: p?.total ?? items.length, totalPages: p?.totalPages ?? 1 };
}

function mapCheckoutDto(raw: unknown): Checkout | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = obj(raw);
  return {
    orderId: num(r.orderId),
    grossAmountPaise: num(r.grossAmountPaise),
    expiresAt: str(r.expiresAt),
    gateway: r.gateway && typeof r.gateway === 'object' ? (r.gateway as Obj) : null,
  };
}

/** 8.9 / 8.12 / 8.13 `{ booking, checkout, paymentError }` plus the envelope message. */
export function mapWriteResult(data: unknown, message?: string): BookingWriteResult {
  const r = obj(data);
  const pe = r.paymentError ? obj(r.paymentError) : null;
  return {
    booking: mapBookingShort(r.booking ?? data),
    checkout: mapCheckoutDto(r.checkout),
    paymentError: pe ? { code: str(pe.code), message: str(pe.message) } : null,
    ...(message ? { message } : {}),
  };
}

/** 8.11 detail. */
export function mapMyBookingDetail(raw: unknown): MyBookingDetail {
  const r = obj(raw);
  const pay = r.payable ? obj(r.payable) : null;
  const rp = r.refundPreview ? obj(r.refundPreview) : null;
  return {
    ...mapBookingShort(raw),
    checkInToken: strOrNull(r.checkInToken),
    payable: pay ? { amountPaise: num(pay.amountPaise), holdExpiresAt: str(pay.holdExpiresAt) } : null,
    refundPreview: rp ? { refundPct: str(rp.refundPct, '0'), creditPaise: num(rp.creditPaise) } : null,
    damage: mapDamage(r.damage),
    depositRefundedPaise: num(r.depositRefundedPaise),
    depositSettleRequestedAt: strOrNull(r.depositSettleRequestedAt),
    damageChargedPaise: num(r.damageChargedPaise),
    damageDeductedPaise: num(r.damageDeductedPaise),
    damageInvoiceId: numOrNull(r.damageInvoiceId),
  };
}

/** `damage` of a booking detail (8.10, 8.11) with its photo links; photos without a link are left out. */
export function mapDamage(raw: unknown): BookingDamage | null {
  if (!raw) return null;
  const d = obj(raw);
  return {
    status: str(d.status, 'PROPOSED') as BookingDamage['status'],
    proposedPaise: num(d.proposedPaise),
    note: strOrNull(d.note),
    photos: arr(d.photos).flatMap(p => {
      const x = obj(p);
      const url = strOrNull(x.url);
      return url ? [{ fileId: num(x.fileId), url }] : [];
    }),
  };
}

/** 8.14 cancel. */
export function mapCancelResult(raw: unknown): CancelResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: str(r.status, 'CANCELLED') as CancelResult['status'],
    refundPct: strOrNull(r.refundPct),
    creditedPaise: num(r.creditedPaise),
    depositStatus: str(r.depositStatus, 'NONE') as CancelResult['depositStatus'],
    depositNote: strOrNull(r.depositNote),
    version: num(r.version),
  };
}
