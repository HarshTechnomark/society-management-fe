/**
 * Response mapping for module 19 slots, allotments and charges (spec 8.2 to 8.10). The contract is the backend README
 * "RESPONSE CONTRACT"; the mappers stay tolerant: unknown enum values pass through, EV and map fields stay `undefined`
 * when the plan leaves them out, `evRatedKw` is kept as a string.
 */
import { arr, bool, num, numOrNull, obj, str, strOrNull, paged } from './visitorsMappers';
import type {
  Allotment,
  AllotmentDetail,
  AllotmentInvoice,
  ClassCounts,
  ParkingMap,
  ParkingSummary,
  ReconcileRow,
  Slot,
  SlotConflict,
  SlotCurrent,
  SlotDetail,
  SwapResult,
  TransferResult,
} from '@/types/parking.slots';

export { paged };

const idLabel = (v: unknown) => {
  const o = obj(v);
  return o.id == null ? null : { id: num(o.id), label: str(o.label ?? o.name) };
};

function mapCurrent(v: unknown): SlotCurrent | null {
  if (v == null) return null;
  const c = obj(v);
  const u = c.user == null ? null : obj(c.user);
  return {
    allotmentId: num(c.allotmentId),
    tenure: str(c.tenure) as SlotCurrent['tenure'],
    unitId: num(c.unitId),
    unitLabel: str(c.unitLabel),
    fromDate: str(c.fromDate),
    toDate: strOrNull(c.toDate),
    user: u
      ? { allotmentId: num(u.allotmentId), unitLabel: str(u.unitLabel), toDate: strOrNull(u.toDate) }
      : null,
  };
}

export function mapSlot(raw: unknown): Slot {
  const s = obj(raw);
  const loc = obj(s.location);
  const out: Slot = {
    id: num(s.id),
    slotCode: str(s.slotCode),
    structureType: str(s.structureType) as Slot['structureType'],
    vehicleClass: str(s.vehicleClass, 'FOUR_WHEELER') as Slot['vehicleClass'],
    slotUsage: str(s.slotUsage, 'RESIDENT') as Slot['slotUsage'],
    isCovered: bool(s.isCovered),
    sizeCategory: str(s.sizeCategory, 'STANDARD') as Slot['sizeCategory'],
    levelLabel: strOrNull(s.levelLabel),
    location: loc.id != null ? { id: num(loc.id), pathLabel: str(loc.pathLabel ?? loc.name) } : null,
    parkingUnit: idLabel(s.parkingUnit),
    isEvCharging: bool(s.isEvCharging),
    status: str(s.status, 'ACTIVE') as Slot['status'],
    version: num(s.version, 1),
    onOffer: bool(s.onOffer),
    current: mapCurrent(s.current),
  };
  if ('evChargerType' in s) out.evChargerType = strOrNull(s.evChargerType) as Slot['evChargerType'];
  if ('evRatedKw' in s) out.evRatedKw = s.evRatedKw == null ? null : String(s.evRatedKw);
  if ('evMeterId' in s) out.evMeterId = numOrNull(s.evMeterId);
  if ('mapX' in s) out.mapX = numOrNull(s.mapX);
  if ('mapY' in s) out.mapY = numOrNull(s.mapY);
  return out;
}

export function mapSlotDetail(raw: unknown): SlotDetail {
  const s = obj(raw);
  const offer = s.offer == null ? null : obj(s.offer);
  return {
    ...mapSlot(raw),
    notes: strOrNull(s.notes),
    allotments: arr(s.allotments).map(r => {
      const a = obj(r);
      return {
        id: num(a.id),
        tenure: str(a.tenure) as SlotDetail['allotments'][number]['tenure'],
        unitLabel: strOrNull(a.unitLabel ?? obj(a.unit).label),
        fromDate: str(a.fromDate),
        toDate: strOrNull(a.toDate),
        status: str(a.status) as SlotDetail['allotments'][number]['status'],
        endReason: strOrNull(a.endReason) as SlotDetail['allotments'][number]['endReason'],
      };
    }),
    openViolations: num(s.openViolations),
    offer: offer
      ? {
          waitlistId: num(offer.waitlistId),
          unitLabel: str(offer.unitLabel),
          offerExpiresAt: str(offer.offerExpiresAt),
        }
      : null,
  };
}

const counts = (v: unknown): ClassCounts => {
  const c = obj(v);
  return {
    total: num(c.total),
    allotted: num(c.allotted),
    free: num(c.free),
    outOfService: num(c.outOfService),
  };
};

export function mapSummary(raw: unknown): ParkingSummary {
  const s = obj(raw);
  const by = obj(s.byClass);
  const w = obj(s.waitlist);
  const g = obj(s.guest);
  return {
    total: num(s.total),
    byClass: { FOUR_WHEELER: counts(by.FOUR_WHEELER), TWO_WHEELER: counts(by.TWO_WHEELER) },
    guest: { total: num(g.total), occupied: num(g.occupied) },
    waitlist: { FOUR_WHEELER: num(w.FOUR_WHEELER), TWO_WHEELER: num(w.TWO_WHEELER) },
    pendingVehicles: num(s.pendingVehicles),
    openViolations: num(s.openViolations),
  };
}

export function mapParkingMap(raw: unknown): ParkingMap {
  const m = obj(raw);
  const loc = obj(m.location);
  return {
    location: { id: num(loc.id), pathLabel: str(loc.pathLabel ?? loc.name) },
    slots: arr(m.slots).map(r => {
      const s = obj(r);
      return {
        id: num(s.id),
        slotCode: str(s.slotCode),
        mapX: numOrNull(s.mapX),
        mapY: numOrNull(s.mapY),
        vehicleClass: str(s.vehicleClass) as ParkingMap['slots'][number]['vehicleClass'],
        slotUsage: str(s.slotUsage) as ParkingMap['slots'][number]['slotUsage'],
        isEvCharging: bool(s.isEvCharging),
        status: str(s.status) as ParkingMap['slots'][number]['status'],
        occupancy: str(s.occupancy, 'FREE') as ParkingMap['slots'][number]['occupancy'],
      };
    }),
  };
}

export function mapAllotment(raw: unknown): Allotment {
  const a = obj(raw);
  const slot = obj(a.slot);
  return {
    id: num(a.id),
    slot: {
      id: num(slot.id),
      slotCode: str(slot.slotCode),
      vehicleClass: str(slot.vehicleClass, 'FOUR_WHEELER') as Allotment['slot']['vehicleClass'],
    },
    unit: idLabel(a.unit),
    tenure: str(a.tenure) as Allotment['tenure'],
    source: str(a.source, 'ADMIN') as Allotment['source'],
    status: str(a.status) as Allotment['status'],
    fromDate: str(a.fromDate),
    toDate: strOrNull(a.toDate),
    parentAllotmentId: numOrNull(a.parentAllotmentId),
    chargeMode: str(a.chargeMode, 'NONE') as Allotment['chargeMode'],
    monthlyChargePaise: num(a.monthlyChargePaise),
    lastBilledMonth: strOrNull(a.lastBilledMonth),
    oneTimeChargePaise: num(a.oneTimeChargePaise),
    oneTimeInvoiceId: numOrNull(a.oneTimeInvoiceId),
    documentFileId: numOrNull(a.documentFileId),
    reason: strOrNull(a.reason),
    endReason: strOrNull(a.endReason) as Allotment['endReason'],
    version: num(a.version, 1),
  };
}

const mapInvoices = (v: unknown): AllotmentInvoice[] =>
  arr(v).map(r => {
    const i = obj(r);
    return {
      invoiceId: num(i.invoiceId ?? i.id),
      invoiceNo: str(i.invoiceNo),
      totalPaise: num(i.totalPaise),
      ...(i.status != null ? { status: str(i.status) } : {}),
    };
  });

export function mapAllotmentDetail(raw: unknown): AllotmentDetail {
  const a = obj(raw);
  const prev = a.previous == null ? null : obj(a.previous);
  return {
    ...mapAllotment(raw),
    rentals: arr(a.rentals).map(mapAllotment),
    previous: prev ? { id: num(prev.id), unitLabel: strOrNull(prev.unitLabel) } : null,
    invoices: mapInvoices(a.invoices),
  };
}

export const mapAllotmentCreated = (raw: unknown) => ({
  ...mapAllotment(raw),
  invoices: mapInvoices(obj(raw).invoices),
});

export function mapTransfer(raw: unknown): TransferResult {
  const o = obj(raw);
  return { ended: mapAllotment(o.ended), created: mapAllotment(o.created) };
}
export function mapSwap(raw: unknown): SwapResult {
  const o = obj(raw);
  return { ended: arr(o.ended).map(mapAllotment), created: arr(o.created).map(mapAllotment) };
}

export function mapReconcileRow(raw: unknown): ReconcileRow {
  const r = obj(raw);
  return {
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    allotments: arr(r.allotments).map(x => {
      const a = obj(x);
      return {
        allotmentId: num(a.allotmentId),
        slotCode: str(a.slotCode),
        chargeMode: str(a.chargeMode, 'NONE') as ReconcileRow['allotments'][number]['chargeMode'],
        monthlyChargePaise: num(a.monthlyChargePaise),
      };
    }),
    expectedPaise: num(r.expectedPaise),
    adhocInvoicedPaise: num(r.adhocInvoicedPaise),
  };
}

/** `errors[0]` of a `409 SLOT_ALREADY_ALLOTTED` (`{ unitLabel, fromDate, toDate }`), or null. */
export function conflictOf(errors: unknown): SlotConflict | null {
  const e = obj(arr(errors)[0]);
  if (e.unitLabel == null && e.fromDate == null) return null;
  return { unitLabel: str(e.unitLabel), fromDate: str(e.fromDate), toDate: strOrNull(e.toDate) };
}
