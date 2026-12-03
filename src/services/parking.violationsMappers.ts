/** Module 19 FE-C mappers: raw API shapes of violations and guest parking to the typed screen shapes. */
import type {
  FineResult,
  GuestBoard,
  GuestSession,
  GuestStatus,
  GuestSummary,
  InsideEntry,
  MyViolations,
  OffenderRow,
  VehicleClass,
  Violation,
  ViolationAgainstMe,
  ViolationCreated,
  ViolationDetail,
  ViolationGate,
  ViolationSource,
  ViolationStatus,
  ViolationType,
} from '@/types/parking.violations';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

const boolOrNull = (v: unknown): boolean | null => (v === null || v === undefined ? null : bool(v));

export function mapViolation(raw: unknown): Violation {
  const r = obj(raw);
  const slot = r.slot ? obj(r.slot) : null;
  const unit = r.offenderUnit ? obj(r.offenderUnit) : null;
  const rep = r.reporter ? obj(r.reporter) : null;
  return {
    id: num(r.id),
    violationNo: str(r.violationNo),
    violationType: str(r.violationType, 'OTHER') as ViolationType,
    source: str(r.source, 'ADMIN') as ViolationSource,
    status: str(r.status, 'OPEN') as ViolationStatus,
    regNo: strOrNull(r.regNo),
    regNoDisplay: strOrNull(r.regNoDisplay),
    slot: slot ? { id: num(slot.id), slotCode: str(slot.slotCode) } : null,
    locationNodeId: numOrNull(r.locationNodeId),
    locationText: strOrNull(r.locationText),
    offenderUnit: unit ? { id: num(unit.id), label: str(unit.label) } : null,
    reporter: rep
      ? {
          name: strOrNull(rep.name),
          unitLabel: strOrNull(rep.unitLabel),
          source: str(rep.source, 'ADMIN') as ViolationSource,
        }
      : null,
    photoCount: num(r.photoCount),
    duplicateCount: num(r.duplicateCount),
    isConfirmed: boolOrNull(r.isConfirmed),
    finePaise: numOrNull(r.finePaise),
    ruleViolationId: numOrNull(r.ruleViolationId),
    fineLeviedAt: strOrNull(r.fineLeviedAt),
    escalatedAt: strOrNull(r.escalatedAt),
    createdAt: str(r.createdAt),
    version: num(r.version, 1),
  };
}

/** `GET /gate/parking/violations` item (`ViolationGateDto`). */
export function mapViolationGate(raw: unknown): ViolationGate {
  const r = obj(raw);
  return {
    id: num(r.id),
    violationNo: str(r.violationNo),
    violationType: str(r.violationType, 'OTHER') as ViolationType,
    status: str(r.status, 'OPEN') as ViolationStatus,
    regNo: strOrNull(r.regNo),
    regNoDisplay: strOrNull(r.regNoDisplay),
    slotCode: strOrNull(r.slotCode),
    location: strOrNull(r.location),
    locationText: strOrNull(r.locationText),
    offenderUnitLabel: strOrNull(r.offenderUnitLabel),
    createdAt: str(r.createdAt),
    escalatedAt: strOrNull(r.escalatedAt),
    version: num(r.version, 1),
  };
}

export function mapViolationDetail(raw: unknown): ViolationDetail {
  const r = obj(raw);
  return {
    ...mapViolation(raw),
    note: strOrNull(r.note),
    visitorEntryId: numOrNull(r.visitorEntryId),
    ownerNotifiedAt: strOrNull(r.ownerNotifiedAt),
    acknowledgedAt: strOrNull(r.acknowledgedAt),
    resolvedAt: strOrNull(r.resolvedAt),
    resolutionNote: strOrNull(r.resolutionNote),
    warningSentAt: strOrNull(r.warningSentAt),
    photos: arr(r.photos).map(p => {
      const o = obj(p);
      return { fileId: num(o.fileId), url: strOrNull(o.url) };
    }),
    timeline: arr(r.timeline).map(t => {
      const o = obj(t);
      return { at: strOrNull(o.at), label: str(o.label), byName: strOrNull(o.byName) };
    }),
  };
}

export function mapAgainstMe(raw: unknown): ViolationAgainstMe {
  const r = obj(raw);
  return {
    id: num(r.id),
    violationNo: str(r.violationNo),
    violationType: str(r.violationType, 'OTHER') as ViolationType,
    regNo: strOrNull(r.regNo),
    slotCode: strOrNull(r.slotCode),
    status: str(r.status, 'OWNER_NOTIFIED') as ViolationStatus,
    createdAt: str(r.createdAt),
    photoUrl: strOrNull(r.photoUrl),
    version: num(r.version, 1),
  };
}

export function mapMyViolations(raw: unknown): MyViolations {
  const r = obj(raw);
  return {
    reportedByMe: arr(r.reportedByMe).map(mapViolation),
    againstMyUnits: arr(r.againstMyUnits).map(mapAgainstMe),
  };
}

export function mapViolationCreated(raw: unknown): ViolationCreated {
  const r = obj(raw);
  return {
    id: num(r.id),
    violationNo: str(r.violationNo),
    status: str(r.status, 'OPEN') as ViolationStatus,
    offenderUnitLabel: strOrNull(r.offenderUnitLabel),
    merged: bool(r.merged),
    version: num(r.version, 1),
  };
}

export function mapFineResult(raw: unknown): FineResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    violationNo: str(r.violationNo),
    finePaise: num(r.finePaise),
    ruleViolationId: num(r.ruleViolationId),
    fineLeviedAt: str(r.fineLeviedAt),
    version: num(r.version, 1),
  };
}

export function mapOffender(raw: unknown): OffenderRow {
  const r = obj(raw);
  return {
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    confirmedCount: num(r.confirmedCount),
    lastViolationAt: str(r.lastViolationAt),
    finedCount: num(r.finedCount),
    warningSentAt: strOrNull(r.warningSentAt),
  };
}

export function mapGuestSession(raw: unknown): GuestSession {
  const r = obj(raw);
  return {
    id: num(r.id),
    slotCode: str(r.slotCode),
    guestName: strOrNull(r.guestName),
    guestRegNo: strOrNull(r.guestRegNo),
    hostUnitLabel: strOrNull(r.hostUnitLabel),
    status: str(r.status, 'SCHEDULED') as GuestStatus,
    guestStartsAt: str(r.guestStartsAt),
    guestEndsAt: str(r.guestEndsAt),
    guestCheckedInAt: strOrNull(r.guestCheckedInAt),
    guestCheckedOutAt: strOrNull(r.guestCheckedOutAt),
    oneTimeChargePaise: num(r.oneTimeChargePaise),
    oneTimeInvoiceId: numOrNull(r.oneTimeInvoiceId),
    version: num(r.version, 1),
  };
}

export function mapGuestBoard(raw: unknown): GuestBoard {
  const r = obj(raw);
  return {
    free: arr(r.free).map(x => {
      const o = obj(x);
      return {
        id: num(o.id),
        slotCode: str(o.slotCode),
        vehicleClass: str(o.vehicleClass, 'FOUR_WHEELER') as VehicleClass,
        location: strOrNull(o.location),
      };
    }),
    active: arr(r.active).map(x => {
      const o = obj(x);
      return {
        id: num(o.id),
        slotCode: str(o.slotCode),
        guestName: strOrNull(o.guestName),
        guestRegNo: strOrNull(o.guestRegNo),
        hostUnitLabel: strOrNull(o.hostUnitLabel),
        guestEndsAt: str(o.guestEndsAt),
        overstay: bool(o.overstay),
      };
    }),
    bookingsToday: arr(r.bookingsToday).map(x => {
      const o = obj(x);
      return {
        id: num(o.id),
        slotCode: str(o.slotCode),
        guestName: strOrNull(o.guestName),
        guestRegNo: strOrNull(o.guestRegNo),
        hostUnitLabel: strOrNull(o.hostUnitLabel),
        guestStartsAt: str(o.guestStartsAt),
        guestEndsAt: str(o.guestEndsAt),
      };
    }),
  };
}

/** A module 17 gate entry (`GET /gate/visitors/entries`) reduced to what the guest check-in needs (never phones). */
export function mapInsideEntry(raw: unknown): InsideEntry {
  const r = obj(raw);
  return {
    id: num(r.id),
    visitorName: str(obj(r.visitor).name, 'Visitor'),
    unitId: numOrNull(r.unitId),
    unitLabel: strOrNull(r.unitLabel),
    vehicleNumber: strOrNull(r.vehicleNumber),
  };
}

/** `guest` of `ParkingSummaryDto` (8.2). */
export function mapGuestSummary(raw: unknown): GuestSummary {
  const g = obj(obj(raw).guest);
  return { total: num(g.total), occupied: num(g.occupied) };
}
