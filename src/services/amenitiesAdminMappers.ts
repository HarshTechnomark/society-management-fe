/**
 * Response mapping for the module 18 admin calls (spec 8.1 to 8.7, 8.10, 8.14 to 8.18). The contract is the backend
 * README "Response contract"; the mappers stay tolerant where it leaves room:
 * - lists come as `data: []` with top-level `pagination` (or `data: { items, pagination }`);
 * - TIME columns may come as `HH:mm:ss` and are cut to `HH:mm`; DECIMAL percentages may come as numbers;
 * - a blackout may carry `amenity: { id, name }` or a flat `amenityName`;
 * - booking detail `timeline` items take `at` (or `createdAt`), `label` (or `action`), `byName`, `note`;
 * - the 8.18 report comes as `{ rows|items|amenities: [], totals }` or as a bare array (totals then summed here).
 */
import { arr, bool, num, numOrNull, obj, str, strOrNull, paged } from './visitorsMappers';
import { mapDamage } from './amenitiesResidentMappers';
import type {
  Amenity,
  AmenityListItem,
  AmenityRules,
  Availability,
  Blackout,
  BookingAction,
  BookingDetail,
  BookingShort,
  BookingWriteResult,
  CalendarData,
  CancelResult,
  CancellationTier,
  FixedSlot,
  LimitsView,
  LocationRef,
  OpeningHour,
  Quote,
  SummaryReport,
  SummaryRow,
} from '@/types/amenities';

export { paged };
type Obj = Record<string, unknown>;

/** `17:00:00` → `17:00`; keeps `24:00`. */
export const hm = (v: unknown): string | null => {
  const s = strOrNull(v);
  return s ? s.slice(0, 5) : null;
};
/** `50` or `'50'` → `'50.0000'`. */
export const pct = (v: unknown): string => {
  const n = num(v, 0);
  return n.toFixed(4);
};

export function mapLocation(v: unknown, fallbackId?: unknown): LocationRef | null {
  const o = obj(v);
  if (o.id != null) return { id: num(o.id), pathLabel: str(o.pathLabel ?? o.name) };
  return fallbackId != null ? { id: num(fallbackId), pathLabel: '' } : null;
}

export const mapTiers = (v: unknown): CancellationTier[] =>
  arr(v).map(t => ({ minHoursBefore: num(obj(t).minHoursBefore), refundPct: pct(obj(t).refundPct) }));

export const mapFixedSlots = (v: unknown): FixedSlot[] | null =>
  v == null
    ? null
    : arr(v).map(raw => {
        const s = obj(raw);
        return {
          days: arr(s.days).map(d => num(d)),
          start: hm(s.start) ?? '',
          end: hm(s.end) ?? '',
          label: strOrNull(s.label),
        };
      });

export const mapOpeningHours = (v: unknown): OpeningHour[] =>
  arr(v).map(raw => {
    const h = obj(raw);
    return { day: num(h.day), open: hm(h.open) ?? '', close: hm(h.close) ?? '' };
  });

export function mapAmenityListItem(raw: unknown): AmenityListItem {
  const a = obj(raw);
  const rules = obj(a.rules);
  return {
    id: num(a.id),
    name: str(a.name),
    amenityType: str(a.amenityType, 'OTHER') as AmenityListItem['amenityType'],
    status: str(a.status, 'ACTIVE') as AmenityListItem['status'],
    location: mapLocation(a.location, a.locationNodeId),
    capacity: num(a.capacity),
    bookingMode: str(a.bookingMode, 'EXCLUSIVE') as AmenityListItem['bookingMode'],
    slotModel: str(a.slotModel, 'FREE_DURATION') as AmenityListItem['slotModel'],
    pricingModel: str(a.pricingModel ?? rules.pricingModel, 'FREE') as AmenityListItem['pricingModel'],
    memberRatePaise: num(a.memberRatePaise ?? rules.memberRatePaise),
    depositPaise: num(a.depositPaise ?? rules.depositPaise),
    requiresApproval: bool(a.requiresApproval ?? rules.requiresApproval),
    upcomingBookings: num(a.upcomingBookings),
    coverPhotoFileId: numOrNull(a.coverPhotoFileId),
    coverPhotoUrl: strOrNull(a.coverPhotoUrl),
    version: num(a.version, 1),
  };
}

export function mapRules(raw: unknown): AmenityRules | null {
  if (raw == null) return null;
  const r = obj(raw);
  return {
    id: num(r.id),
    amenityId: num(r.amenityId),
    eligibleRelations: arr(r.eligibleRelations).map(x => str(x)) as AmenityRules['eligibleRelations'],
    ownerOfRentedUnitCanBook: bool(r.ownerOfRentedUnitCanBook),
    minNoticeMinutes: num(r.minNoticeMinutes),
    maxAdvanceDays: num(r.maxAdvanceDays, 60),
    maxBookingsPerUnitPerWeek: numOrNull(r.maxBookingsPerUnitPerWeek),
    maxBookingsPerUnitPerMonth: numOrNull(r.maxBookingsPerUnitPerMonth),
    maxActiveBookingsPerUnit: numOrNull(r.maxActiveBookingsPerUnit),
    maxHeadcountPerBooking: numOrNull(r.maxHeadcountPerBooking),
    closedOnHolidays: bool(r.closedOnHolidays),
    pricingModel: str(r.pricingModel, 'FREE') as AmenityRules['pricingModel'],
    memberRatePaise: num(r.memberRatePaise),
    guestBookingAllowed: bool(r.guestBookingAllowed),
    guestRatePaise: num(r.guestRatePaise),
    weekendSurchargePct: pct(r.weekendSurchargePct),
    paymentMode: str(r.paymentMode, 'NONE') as AmenityRules['paymentMode'],
    depositPaise: num(r.depositPaise),
    requiresApproval: bool(r.requiresApproval),
    checkInRequired: r.checkInRequired === undefined ? true : bool(r.checkInRequired),
    waitlistEnabled: bool(r.waitlistEnabled),
    cancellationTiers: mapTiers(r.cancellationTiers),
    cancelCutoffMinutes: num(r.cancelCutoffMinutes),
    duesBlockExempt: bool(r.duesBlockExempt),
    termsText: strOrNull(r.termsText),
    version: num(r.version, 1),
  };
}

export function mapAmenity(raw: unknown): Amenity {
  const a = obj(raw);
  return {
    id: num(a.id),
    name: str(a.name),
    amenityType: str(a.amenityType, 'OTHER') as Amenity['amenityType'],
    description: strOrNull(a.description),
    locationNodeId: num(a.locationNodeId ?? obj(a.location).id),
    coverPhotoFileId: numOrNull(a.coverPhotoFileId),
    coverPhotoUrl: strOrNull(a.coverPhotoUrl),
    capacity: num(a.capacity),
    bookingMode: str(a.bookingMode, 'EXCLUSIVE') as Amenity['bookingMode'],
    slotModel: str(a.slotModel, 'FREE_DURATION') as Amenity['slotModel'],
    fixedSlots: mapFixedSlots(a.fixedSlots),
    openingHours: mapOpeningHours(a.openingHours),
    slotGranularityMinutes: numOrNull(a.slotGranularityMinutes),
    minDurationMinutes: numOrNull(a.minDurationMinutes),
    maxDurationMinutes: numOrNull(a.maxDurationMinutes),
    bufferMinutes: num(a.bufferMinutes),
    checkInTime: hm(a.checkInTime),
    checkOutTime: hm(a.checkOutTime),
    minNights: numOrNull(a.minNights),
    maxNights: numOrNull(a.maxNights),
    sortOrder: num(a.sortOrder),
    status: str(a.status, 'ACTIVE') as Amenity['status'],
    inactiveReason: strOrNull(a.inactiveReason),
    location: mapLocation(a.location, a.locationNodeId),
    rules: mapRules(a.rules),
    version: num(a.version, 1),
    ...(a.affectedFutureBookings != null ? { affectedFutureBookings: num(a.affectedFutureBookings) } : {}),
    ...(a.activeFutureBookings != null ? { activeFutureBookings: num(a.activeFutureBookings) } : {}),
  };
}

export function mapBlackout(raw: unknown): Blackout {
  const b = obj(raw);
  const amenity = obj(b.amenity);
  return {
    id: num(b.id),
    amenityId: numOrNull(b.amenityId ?? amenity.id),
    amenityName: strOrNull(b.amenityName ?? amenity.name),
    kind: str(b.kind, 'OTHER') as Blackout['kind'],
    title: str(b.title),
    startAt: str(b.startAt),
    endAt: str(b.endAt),
    cancelExisting: b.cancelExisting === undefined ? true : bool(b.cancelExisting),
    cancelledCount: num(b.cancelledCount),
    version: num(b.version, 1),
  };
}

/** POST /amenities/blackouts: `{ blackout, overlappingBookings }` (also accepts a bare blackout). */
export function mapBlackoutCreated(raw: unknown): { blackout: Blackout; overlappingBookings: number } {
  const o = obj(raw);
  if (o.blackout)
    return { blackout: mapBlackout(o.blackout), overlappingBookings: num(o.overlappingBookings) };
  return { blackout: mapBlackout(o), overlappingBookings: num(o.overlappingBookings) };
}

export function mapBookingShort(raw: unknown): BookingShort {
  const b = obj(raw);
  const amenity = obj(b.amenity);
  const unit = obj(b.unit);
  return {
    id: num(b.id),
    bookingNo: str(b.bookingNo),
    status: str(b.status, 'CONFIRMED') as BookingShort['status'],
    holdReason: strOrNull(b.holdReason) as BookingShort['holdReason'],
    holdExpiresAt: strOrNull(b.holdExpiresAt),
    amenityId: num(b.amenityId ?? amenity.id),
    amenityName: str(b.amenityName ?? amenity.name),
    bookedFor: str(b.bookedFor, 'UNIT') as BookingShort['bookedFor'],
    unitId: numOrNull(b.unitId ?? unit.id),
    unitLabel: strOrNull(b.unitLabel ?? unit.label),
    localDate: str(b.localDate),
    slotLabel: str(b.slotLabel),
    startAt: str(b.startAt),
    endAt: str(b.endAt),
    headcount: num(b.headcount, 1),
    feePaise: num(b.feePaise),
    chargeTotalPaise: num(b.chargeTotalPaise),
    depositPaise: num(b.depositPaise),
    depositStatus: str(b.depositStatus, 'NONE') as BookingShort['depositStatus'],
    damageStatus: str(b.damageStatus, 'NONE') as BookingShort['damageStatus'],
    version: num(b.version, 1),
  };
}

export function mapWriteResult(raw: unknown, message?: string): BookingWriteResult {
  const o = obj(raw);
  const c = o.checkout == null ? null : obj(o.checkout);
  const pe = o.paymentError == null ? null : obj(o.paymentError);
  return {
    booking: mapBookingShort(o.booking ?? o),
    checkout: c
      ? {
          orderId: num(c.orderId),
          grossAmountPaise: num(c.grossAmountPaise),
          expiresAt: str(c.expiresAt),
          gateway: c.gateway == null ? null : obj(c.gateway),
        }
      : null,
    paymentError: pe ? { code: str(pe.code), message: str(pe.message) } : null,
    ...(message ? { message } : {}),
  };
}

const ACTIONS: readonly BookingAction[] = [
  'CANCEL',
  'CHECK_IN',
  'CHECK_OUT',
  'NO_SHOW',
  'RECORD_DAMAGE',
  'DECIDE_DAMAGE',
  'RELEASE_DEPOSIT',
];

export function mapBookingDetail(raw: unknown): BookingDetail {
  const b = obj(raw);
  const short = mapBookingShort(b);
  const amenity = obj(b.amenity);
  const unit = b.unit == null ? null : obj(b.unit);
  const by = b.bookedBy == null ? null : obj(b.bookedBy);
  const inv = b.invoice == null ? null : obj(b.invoice);
  const dep = b.deposit == null ? null : obj(b.deposit);
  const ap = b.approval == null ? null : obj(b.approval);
  const snap = obj(b.priceSnapshot);
  return {
    ...short,
    bookerRelation: strOrNull(b.bookerRelation),
    isAdminBooking: bool(b.isAdminBooking),
    rulesOverridden: bool(b.rulesOverridden),
    overrideReason: strOrNull(b.overrideReason),
    isForGuests: bool(b.isForGuests),
    purpose: strOrNull(b.purpose),
    actualHeadcount: numOrNull(b.actualHeadcount),
    nights: numOrNull(b.nights),
    rateType: str(b.rateType, 'MEMBER') as BookingDetail['rateType'],
    ratePaise: num(b.ratePaise),
    baseFeePaise: num(b.baseFeePaise),
    surchargePaise: num(b.surchargePaise),
    paymentMode: str(b.paymentMode, 'NONE') as BookingDetail['paymentMode'],
    creditedPaise: num(b.creditedPaise),
    refundPct: b.refundPct == null ? null : pct(b.refundPct),
    depositRefundedPaise: num(b.depositRefundedPaise),
    depositSettleRequestedAt: strOrNull(b.depositSettleRequestedAt),
    cancelledAt: strOrNull(b.cancelledAt),
    cancelSource: strOrNull(b.cancelSource) as BookingDetail['cancelSource'],
    cancelReason: strOrNull(b.cancelReason),
    decisionNote: strOrNull(b.decisionNote),
    approvalRequestId: numOrNull(b.approvalRequestId),
    checkedInAt: strOrNull(b.checkedInAt),
    checkInMethod: strOrNull(b.checkInMethod) as BookingDetail['checkInMethod'],
    checkedOutAt: strOrNull(b.checkedOutAt),
    completedAt: strOrNull(b.completedAt),
    noShowAt: strOrNull(b.noShowAt),
    damageProposedPaise: num(b.damageProposedPaise),
    damageNote: strOrNull(b.damageNote),
    damageRecordedByUserId: numOrNull(b.damageRecordedByUserId),
    damageChargedPaise: num(b.damageChargedPaise),
    damageDeductedPaise: num(b.damageDeductedPaise),
    damageInvoiceId: numOrNull(b.damageInvoiceId),
    gstEstimatePaise: numOrNull(snap.gstEstimatePaise),
    createdAt: strOrNull(b.createdAt),
    amenity: { id: num(amenity.id ?? b.amenityId), name: str(amenity.name ?? b.amenityName) },
    unit: unit ? { id: num(unit.id), label: str(unit.label ?? unit.unitLabel) } : null,
    bookedBy: by ? { id: num(by.id), name: str(by.name) } : null,
    invoice: inv
      ? {
          id: num(inv.id),
          invoiceNo: str(inv.invoiceNo),
          totalPaise: num(inv.totalPaise),
          outstandingPaise: num(inv.outstandingPaise),
        }
      : null,
    deposit: dep ? { id: num(dep.id), status: str(dep.status), receivedPaise: num(dep.receivedPaise) } : null,
    approval: ap ? { status: str(ap.status), statusLabel: str(ap.statusLabel ?? ap.status) } : null,
    damage: mapDamage(b.damage),
    timeline: timelineInOrder(
      arr(b.timeline).map(raw => {
        const t = obj(raw);
        return {
          at: str(t.at ?? t.createdAt),
          label: str(t.label ?? t.action ?? t.event),
          byName: strOrNull(t.byName ?? t.actorName),
          note: strOrNull(t.note ?? t.reason),
        };
      }),
    ),
    allowedActions: arr(b.allowedActions)
      .map(x => str(x))
      .filter((x): x is BookingAction => (ACTIONS as readonly string[]).includes(x)),
  };
}

/**
 * Oldest first by time, then the server's order (audit id ascending) for the same instant: entries of the same minute look
 * alike in the drawer, so their order must be deterministic.
 */
export function timelineInOrder<T extends { at: string }>(items: T[]): T[] {
  let last = -Infinity; // an unparsable time takes the time of the entry before it (a total order: time, then index)
  return items
    .map((item, index) => {
      const ms = Date.parse(item.at);
      if (!Number.isNaN(ms)) last = ms;
      return { item, index, ms: Number.isNaN(ms) ? last : ms };
    })
    .sort((a, b) => a.ms - b.ms || a.index - b.index)
    .map(x => x.item);
}

export function mapCancelResult(raw: unknown): CancelResult {
  const c = obj(raw);
  return {
    id: num(c.id),
    status: str(c.status, 'CANCELLED') as CancelResult['status'],
    refundPct: c.refundPct == null ? null : pct(c.refundPct),
    creditedPaise: num(c.creditedPaise),
    depositStatus: str(c.depositStatus, 'NONE') as CancelResult['depositStatus'],
    depositNote: strOrNull(c.depositNote),
    version: num(c.version, 1),
  };
}

export function mapCalendar(raw: unknown): CalendarData {
  const o = obj(raw);
  return {
    amenities: arr(o.amenities).map(x => {
      const a = obj(x);
      return {
        id: num(a.id),
        name: str(a.name),
        status: str(a.status, 'ACTIVE') as CalendarData['amenities'][number]['status'],
      };
    }),
    bookings: arr(o.bookings).map(x => {
      const b = obj(x);
      return {
        id: num(b.id),
        bookingNo: str(b.bookingNo),
        amenityId: num(b.amenityId),
        amenityName: str(b.amenityName),
        unitLabel: strOrNull(b.unitLabel),
        bookedFor: str(b.bookedFor, 'UNIT') as 'UNIT' | 'SOCIETY',
        status: str(b.status) as CalendarData['bookings'][number]['status'],
        startAt: str(b.startAt),
        endAt: str(b.endAt),
        headcount: num(b.headcount, 1),
        slotLabel: str(b.slotLabel),
      };
    }),
    blackouts: arr(o.blackouts).map(x => {
      const b = obj(x);
      return {
        id: num(b.id),
        amenityId: numOrNull(b.amenityId),
        kind: str(b.kind, 'OTHER') as CalendarData['blackouts'][number]['kind'],
        title: str(b.title),
        startAt: str(b.startAt),
        endAt: str(b.endAt),
      };
    }),
  };
}

function mapSummaryRow(raw: unknown): SummaryRow {
  const r = obj(raw);
  return {
    amenityId: numOrNull(r.amenityId),
    name: str(r.name ?? r.amenityName),
    bookings: num(r.bookings),
    completed: num(r.completed),
    cancelled: num(r.cancelled),
    noShows: num(r.noShows),
    bookedHours: num(r.bookedHours),
    feeBilledPaise: num(r.feeBilledPaise),
    creditedPaise: num(r.creditedPaise),
    damageChargedPaise: num(r.damageChargedPaise),
    depositsHeldPaise: num(r.depositsHeldPaise),
  };
}

export function mapSummary(raw: unknown): SummaryReport {
  const o = obj(raw);
  const rows = (Array.isArray(raw) ? raw : arr(o.rows ?? o.items ?? o.amenities)).map(mapSummaryRow);
  const sum = (k: keyof SummaryRow) => rows.reduce((s, r) => s + (r[k] as number), 0);
  const totals: SummaryRow = o.totals
    ? { ...mapSummaryRow(o.totals), name: 'Total', amenityId: null }
    : {
        amenityId: null,
        name: 'Total',
        bookings: sum('bookings'),
        completed: sum('completed'),
        cancelled: sum('cancelled'),
        noShows: sum('noShows'),
        bookedHours: Math.round(sum('bookedHours') * 10) / 10,
        feeBilledPaise: sum('feeBilledPaise'),
        creditedPaise: sum('creditedPaise'),
        damageChargedPaise: sum('damageChargedPaise'),
        depositsHeldPaise: sum('depositsHeldPaise'),
      };
  return { rows, totals };
}

const mapLimit = (v: unknown) => (v == null ? null : { limit: num(obj(v).limit), used: num(obj(v).used) });

export function mapQuote(raw: unknown): Quote {
  const q = obj(raw);
  const l = obj(q.limits);
  const limits: LimitsView = { week: mapLimit(l.week), month: mapLimit(l.month), active: mapLimit(l.active) };
  return {
    available: bool(q.available),
    amenityId: num(q.amenityId),
    localDate: strOrNull(q.localDate),
    slotLabel: strOrNull(q.slotLabel),
    startAt: strOrNull(q.startAt),
    endAt: strOrNull(q.endAt),
    rateType: str(q.rateType, 'MEMBER') as Quote['rateType'],
    ratePaise: num(q.ratePaise),
    baseFeePaise: num(q.baseFeePaise),
    surchargePaise: num(q.surchargePaise),
    feePaise: num(q.feePaise),
    gstEstimatePaise: num(q.gstEstimatePaise),
    depositPaise: num(q.depositPaise),
    estimatedTotalPaise: num(q.estimatedTotalPaise),
    paymentMode: str(q.paymentMode, 'NONE') as Quote['paymentMode'],
    requiresApproval: bool(q.requiresApproval),
    limits,
    cancellationTiers: mapTiers(q.cancellationTiers),
    cancelCutoffMinutes: num(q.cancelCutoffMinutes),
    termsText: strOrNull(q.termsText),
    problems: arr(q.problems).map(p => {
      const o = obj(p);
      return {
        code: str(o.code),
        message: str(o.message),
        ...(o.details ? { details: obj(o.details) } : {}),
      };
    }),
  };
}

/** 8.5 is passed through with light normalisation (times cut to `HH:mm`). */
export function mapAvailability(raw: unknown): Availability {
  const a = obj(raw) as Obj;
  return {
    amenityId: num(a.amenityId),
    slotModel: str(a.slotModel, 'FIXED_SLOTS') as Availability['slotModel'],
    bookingMode: str(a.bookingMode, 'EXCLUSIVE') as Availability['bookingMode'],
    capacity: num(a.capacity),
    generatedAt: str(a.generatedAt),
    ...(a.days
      ? {
          days: arr(a.days).map(x => {
            const d = obj(x);
            return {
              date: str(d.date),
              closed: bool(d.closed),
              ...(d.slots
                ? {
                    slots: arr(d.slots).map(y => {
                      const s = obj(y);
                      return {
                        start: hm(s.start) ?? '',
                        end: hm(s.end) ?? '',
                        label: strOrNull(s.label),
                        state: str(s.state, 'AVAILABLE') as never,
                        remaining: numOrNull(s.remaining),
                        mine: bool(s.mine),
                        title: strOrNull(s.title),
                        unitLabel: strOrNull(s.unitLabel),
                      };
                    }),
                  }
                : {}),
              ...(d.open
                ? {
                    open: arr(d.open).map(y => ({
                      start: hm(obj(y).start) ?? '',
                      end: hm(obj(y).end) ?? '',
                    })),
                  }
                : {}),
              ...(d.busy ? { busy: arr(d.busy) as never } : {}),
              blackouts: arr(d.blackouts) as never,
            };
          }),
        }
      : {}),
    ...(a.nights ? { nights: arr(a.nights) as never } : {}),
  };
}
