/** Response mapping of the module 19 waitlist, lottery and My parking calls (8.16 to 8.20): one place that reads backend shapes. */
import { ApiError } from '@/lib/apiClient';
import type {
  AcceptResult,
  AllotmentShort,
  Draw,
  DrawEntry,
  DrawSlotProblem,
  DrawStatus,
  DrawSummary,
  MeGuestBooking,
  MeParkingUnit,
  MeRecentDraw,
  MeSlot,
  MeVehicle,
  PriorityGroup,
  SlotOption,
  VehicleClass,
  VehicleLimits,
  VehicleWarning,
  VehicleWriteResult,
  WaitlistItem,
} from '@/types/parking.me';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

const CLASSES: VehicleClass[] = ['FOUR_WHEELER', 'TWO_WHEELER'];
const vclass = (v: unknown): VehicleClass => (v === 'TWO_WHEELER' ? 'TWO_WHEELER' : 'FOUR_WHEELER');
const group = (v: unknown): PriorityGroup => (v === 'ADDITIONAL' ? 'ADDITIONAL' : 'NO_SLOT');
const drawStatus = (v: unknown): DrawStatus | null =>
  v === 'PENDING' || v === 'CONFIRMED' || v === 'REJECTED' ? v : null;

/** `PLO/2026-27/000001` → `PLO-2026-27-000001` (BR-19-57: the URL key). */
export const drawKeyOf = (drawRef: string): string => drawRef.replace(/\//g, '-');

export function mapWaitlistItem(raw: unknown): WaitlistItem {
  const r = obj(raw);
  const slot = r.offeredSlot == null ? null : obj(r.offeredSlot);
  return {
    id: num(r.id),
    unitLabel: str(r.unitLabel),
    vehicleClass: vclass(r.vehicleClass),
    wantsEv: bool(r.wantsEv),
    preferCovered: bool(r.preferCovered),
    priorityGroup: group(r.priorityGroup),
    status: str(r.status, 'WAITING') as WaitlistItem['status'],
    queuedAt: str(r.queuedAt),
    queuePosition: numOrNull(r.queuePosition),
    offeredSlot: slot ? { id: num(slot.id), slotCode: str(slot.slotCode) } : null,
    offerExpiresAt: strOrNull(r.offerExpiresAt),
    drawRef: strOrNull(r.drawRef),
    drawRank: numOrNull(r.drawRank),
    drawStatus: drawStatus(r.drawStatus),
    version: num(r.version, 1),
  };
}

export function mapAllotment(raw: unknown): AllotmentShort | null {
  if (raw == null) return null;
  const r = obj(raw);
  const slot = obj(r.slot);
  const unit = r.unit == null ? null : obj(r.unit);
  return {
    id: num(r.id),
    slot: { id: num(slot.id), slotCode: str(slot.slotCode), vehicleClass: vclass(slot.vehicleClass) },
    unit: unit ? { id: num(unit.id), label: str(unit.label) } : null,
    tenure: str(r.tenure, 'SOCIETY_ALLOTTED') as AllotmentShort['tenure'],
    status: str(r.status),
    fromDate: str(r.fromDate),
    toDate: strOrNull(r.toDate),
    monthlyChargePaise: num(r.monthlyChargePaise),
    version: num(r.version, 1),
  };
}

/** Accept answers the item with `allotment` (the 8.6 item) next to its fields. */
export function mapAcceptResult(raw: unknown): AcceptResult {
  const r = obj(raw);
  return { item: mapWaitlistItem(r), allotment: mapAllotment(r.allotment) };
}

function mapDrawEntry(raw: unknown): DrawEntry {
  const r = obj(raw);
  return {
    entryId: num(r.entryId),
    unitLabel: str(r.unitLabel),
    priorityGroup: group(r.priorityGroup),
    drawHash: str(r.drawHash),
    rank: num(r.rank),
    slotCode: strOrNull(r.slotCode),
  };
}

const person = (v: unknown): { id: number; name: string } | null => {
  if (v == null) return null;
  const p = obj(v);
  return { id: num(p.id), name: str(p.name) };
};

function drawHeader(r: Record<string, unknown>): Omit<Draw, 'entries'> {
  const drawRef = str(r.drawRef);
  return {
    drawRef,
    drawKey: str(r.drawKey) || drawKeyOf(drawRef),
    algorithm: str(r.algorithm, 'LOTTERY_V1'),
    seedText: str(r.seedText),
    snapshotHash: str(r.snapshotHash),
    drawStatus: drawStatus(r.drawStatus) ?? 'PENDING',
    drawnBy: person(r.drawnBy),
    resultFileId: numOrNull(r.resultFileId),
  };
}

export function mapDraw(raw: unknown): Draw {
  const r = obj(raw);
  return {
    ...drawHeader(r),
    entries: arr(r.entries)
      .map(mapDrawEntry)
      .sort((a, b) => a.rank - b.rank),
  };
}

/** `GET /parking/waitlist/draws` item (`DrawSummaryDto`). */
export function mapDrawSummary(raw: unknown): DrawSummary {
  const r = obj(raw);
  return {
    ...drawHeader(r),
    vehicleClass: vclass(r.vehicleClass),
    drawnAt: strOrNull(r.drawnAt),
    decidedAt: strOrNull(r.decidedAt),
    decidedBy: person(r.decidedBy),
    entryCount: num(r.entryCount),
    slotCount: num(r.slotCount),
  };
}

function mapRecentDraw(raw: unknown): MeRecentDraw {
  const r = obj(raw);
  const drawRef = str(r.drawRef);
  return {
    entryId: num(r.entryId),
    vehicleClass: vclass(r.vehicleClass),
    drawRef,
    drawKey: str(r.drawKey) || drawKeyOf(drawRef),
    drawStatus: drawStatus(r.drawStatus) ?? 'CONFIRMED',
    drawRank: numOrNull(r.drawRank),
    allotmentId: numOrNull(r.allotmentId),
    closedAt: strOrNull(r.closedAt),
  };
}

/** `422 DRAW_SLOTS_INVALID`: one `errors[]` item per bad slot `{ field: 'slotIds', message: <code>, slotId, slotCode? }`. */
export function drawSlotProblems(e: unknown): DrawSlotProblem[] {
  if (!(e instanceof ApiError) || e.code !== 'DRAW_SLOTS_INVALID') return [];
  return (e.errors ?? [])
    .filter(x => x.slotId != null)
    .map(x => ({ slotId: num(x.slotId), slotCode: strOrNull(x.slotCode), reason: str(x.message) }));
}

export function mapSlotOption(raw: unknown): SlotOption {
  const r = obj(raw);
  const loc = r.location == null ? null : obj(r.location);
  return {
    id: num(r.id),
    slotCode: str(r.slotCode),
    vehicleClass: vclass(r.vehicleClass),
    isCovered: bool(r.isCovered),
    isEvCharging: bool(r.isEvCharging),
    levelLabel: strOrNull(r.levelLabel),
    locationLabel: loc ? strOrNull(loc.pathLabel) : null,
  };
}

function mapMeSlot(raw: unknown): MeSlot {
  const r = obj(raw);
  return {
    allotmentId: num(r.allotmentId),
    slotCode: str(r.slotCode),
    tenure: str(r.tenure, 'SOCIETY_ALLOTTED') as MeSlot['tenure'],
    fromDate: str(r.fromDate),
    toDate: strOrNull(r.toDate),
    location: strOrNull(r.location),
    isEvCharging: bool(r.isEvCharging),
    monthlyChargePaise: num(r.monthlyChargePaise),
  };
}
function mapMeVehicle(raw: unknown): MeVehicle {
  const r = obj(raw);
  return {
    id: num(r.id),
    regNoDisplay: str(r.regNoDisplay),
    vehicleClass: vclass(r.vehicleClass),
    status: str(r.status, 'PENDING_VERIFICATION') as MeVehicle['status'],
    insuranceValidTo: strOrNull(r.insuranceValidTo),
    stickers: arr(r.stickers).map(s => str(s)),
    version: num(r.version, 1),
  };
}
function mapGuestBooking(raw: unknown): MeGuestBooking {
  const r = obj(raw);
  return {
    id: num(r.id),
    slotCode: str(r.slotCode),
    guestName: strOrNull(r.guestName),
    guestRegNo: strOrNull(r.guestRegNo),
    status: str(r.status),
    guestStartsAt: str(r.guestStartsAt),
    guestEndsAt: str(r.guestEndsAt),
  };
}
function mapLimits(raw: unknown): VehicleLimits | null {
  if (raw == null) return null;
  const r = obj(raw);
  const out: VehicleLimits = {};
  for (const c of CLASSES) {
    if (r[c] == null) continue;
    const x = obj(r[c]);
    out[c] = { limit: num(x.limit), current: num(x.current) };
  }
  return out;
}

export function mapMeParkingUnit(raw: unknown): MeParkingUnit {
  const r = obj(raw);
  return {
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    slots: arr(r.slots).map(mapMeSlot),
    vehicles: arr(r.vehicles).map(mapMeVehicle),
    limits: mapLimits(r.limits),
    waitlist: r.waitlist == null ? null : arr(r.waitlist).map(mapWaitlistItem),
    guestBookings: r.guestBookings == null ? null : arr(r.guestBookings).map(mapGuestBooking),
    openViolationsAgainstUnit: numOrNull(r.openViolationsAgainstUnit),
    recentDraws: r.recentDraws == null ? null : arr(r.recentDraws).map(mapRecentDraw),
  };
}
/** 8.18 `{ units: MeParkingUnitDto[] }`. */
export const mapMeParking = (raw: unknown): MeParkingUnit[] => arr(obj(raw).units).map(mapMeParkingUnit);

const WARNINGS = new Set<VehicleWarning>(['INSURANCE_EXPIRED', 'PUC_EXPIRED', 'OVER_LIMIT']);
export function mapVehicleWrite(raw: unknown): VehicleWriteResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    unitLabel: str(obj(r.unit).label),
    regNoDisplay: str(r.regNoDisplay),
    vehicleClass: vclass(r.vehicleClass),
    status: str(r.status, 'PENDING_VERIFICATION') as VehicleWriteResult['status'],
    insuranceValidTo: strOrNull(r.insuranceValidTo),
    pucValidTo: strOrNull(r.pucValidTo),
    version: num(r.version, 1),
    warnings: arr(r.warnings).filter((w): w is VehicleWarning => WARNINGS.has(w as VehicleWarning)),
  };
}
