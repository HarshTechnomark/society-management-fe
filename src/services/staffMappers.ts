/** Module 20 mappers: raw API shapes of staff, domestic help, roster, attendance, leave, gate and work app. */
import type {
  Absence,
  AttendanceSummary,
  AttendanceSummaryRow,
  BlacklistResult,
  CheckinCode,
  Credential,
  CurrentVerification,
  DownloadUrl,
  EntryResult,
  GatePerson,
  GenerateResult,
  Help,
  HelpDetail,
  HelpLink,
  HelpLookup,
  HelpType,
  HelpUnitRef,
  IdName,
  InsideNow,
  InsidePerson,
  Leave,
  LoginStatus,
  MyHelpAdded,
  MyHelpDetail,
  MyHelpLink,
  MyReview,
  Review,
  Schedule,
  Shift,
  ShiftTemplate,
  Staff,
  StaffDetail,
  StaffExitResult,
  StaffFull,
  StaffLoginInvite,
  Verification,
  Visit,
  VisitLite,
  WorkAttendance,
  WorkMe,
} from '@/types/staff';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

/** `"07:30:00"` → `"07:30"` (TIME columns may carry seconds); null stays null. */
export const hhmm = (v: unknown): string | null => {
  const s = strOrNull(v);
  return s ? s.slice(0, 5) : null;
};
/** Decimal strings ("4.33", "1.0") stay strings; numbers become strings; null stays null. */
const decOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
const strList = (v: unknown): string[] =>
  arr(v)
    .map(x => str(x))
    .filter(Boolean);

function idName(v: unknown): IdName | null {
  if (!v || typeof v !== 'object') return null;
  const o = obj(v);
  return { id: num(o.id), name: str(o.name) };
}

export function mapCurrentVerification(raw: unknown): CurrentVerification {
  const r = obj(raw);
  return {
    id: numOrNull(r.id),
    verificationType: str(r.verificationType ?? r.type, 'OTHER') as CurrentVerification['verificationType'],
    status: str(r.status, 'SUBMITTED') as CurrentVerification['status'],
    expiresOn: strOrNull(r.expiresOn),
  };
}

// ---------------------------------------------------------------- staff

export function mapStaff(raw: unknown): Staff {
  const r = obj(raw);
  const login = r.login ? obj(r.login) : null;
  return {
    id: num(r.id),
    employeeCode: strOrNull(r.employeeCode),
    name: str(r.name),
    mobile: str(r.mobile),
    category: str(r.category, 'OTHER') as Staff['category'],
    designation: strOrNull(r.designation),
    employerType: str(r.employerType, 'SOCIETY') as Staff['employerType'],
    vendor: idName(r.vendor),
    status: str(r.status, 'ACTIVE') as Staff['status'],
    joiningDate: str(r.joiningDate),
    verificationStatus: str(r.verificationStatus, 'NOT_SUBMITTED') as Staff['verificationStatus'],
    photoFileId: numOrNull(r.photoFileId),
    login: login
      ? {
          roleKey: str(login.roleKey, 'maintenance_staff') as 'guard' | 'maintenance_staff',
          status: strOrNull(login.status) as LoginStatus | null,
        }
      : null,
    insideNow: bool(r.insideNow),
    version: num(r.version, 1),
  };
}

export function mapStaffFull(raw: unknown): StaffFull {
  const r = obj(raw);
  return {
    ...mapStaff(r),
    defaultShiftName: strOrNull(r.defaultShiftName),
    defaultShiftStart: hhmm(r.defaultShiftStart),
    defaultShiftEnd: hhmm(r.defaultShiftEnd),
    weeklyOffMask: num(r.weeklyOffMask, 1),
    emergencyContactName: strOrNull(r.emergencyContactName),
    emergencyContactMobile: strOrNull(r.emergencyContactMobile),
    address: strOrNull(r.address),
    notes: strOrNull(r.notes),
    qrVersion: num(r.qrVersion, 1),
    agencyStaffRef: strOrNull(r.agencyStaffRef),
    gender: strOrNull(r.gender) as StaffFull['gender'],
    dateOfBirth: strOrNull(r.dateOfBirth),
  };
}

export function mapStaffDetail(raw: unknown): StaffDetail {
  const r = obj(raw);
  return {
    ...mapStaffFull(r),
    exitDate: strOrNull(r.exitDate),
    exitReason: strOrNull(r.exitReason) as StaffDetail['exitReason'],
    statusReason: strOrNull(r.statusReason),
    blacklisted: bool(r.blacklisted) || str(r.status) === 'BLACKLISTED',
    currentVerifications: arr(r.currentVerifications).map(mapCurrentVerification),
    upcomingShifts: arr(r.upcomingShifts).map(mapShift),
    thisMonth: r.thisMonth ? mapSummaryRow(r.thisMonth) : null,
  };
}

export function mapExitResult(raw: unknown): StaffExitResult {
  const r = obj(raw);
  const staff = r.staff ? obj(r.staff) : r.id ? r : null;
  return {
    staff: staff ? mapStaffFull(staff) : null,
    cancelledShifts: num(r.cancelledShifts),
    cancelledLeave: num(r.cancelledLeave),
    closedVisit: bool(r.closedVisit),
    loginEnded: bool(r.loginEnded),
  };
}

export function mapLoginInvite(raw: unknown): StaffLoginInvite {
  const r = obj(raw);
  const inv = obj(r.invitation);
  return {
    staffId: num(r.staffId),
    userId: numOrNull(r.userId),
    invitation: { id: num(inv.id), status: str(inv.status, 'PENDING'), expiresAt: strOrNull(inv.expiresAt) },
    loginRoleKey: str(r.loginRoleKey, 'maintenance_staff') as StaffLoginInvite['loginRoleKey'],
  };
}

export function mapCredential(raw: unknown): Credential {
  const r = obj(raw);
  return {
    personType: str(r.personType, 'STAFF') as Credential['personType'],
    personId: num(r.personId),
    passcode: str(r.passcode),
    qrPayload: str(r.qrPayload),
    qrVersion: num(r.qrVersion, 1),
  };
}

export function mapBlacklistResult(raw: unknown): BlacklistResult {
  const r = obj(raw);
  return {
    id: num(r.id),
    status: str(r.status) as BlacklistResult['status'],
    blacklistEntryId: numOrNull(r.blacklistEntryId),
  };
}

// ---------------------------------------------------------------- help

export function mapHelpUnit(raw: unknown): HelpUnitRef {
  const r = obj(raw);
  return {
    linkId: num(r.linkId ?? r.id),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    status: str(r.status, 'ACTIVE') as HelpUnitRef['status'],
  };
}

export function mapHelp(raw: unknown): Help {
  const r = obj(raw);
  return {
    id: num(r.id),
    name: str(r.name),
    mobile: strOrNull(r.mobile),
    helpType: str(r.helpType, 'OTHER') as Help['helpType'],
    status: str(r.status, 'ACTIVE') as Help['status'],
    verificationStatus: str(r.verificationStatus, 'NOT_SUBMITTED') as Help['verificationStatus'],
    photoFileId: numOrNull(r.photoFileId),
    ratingAvg: decOrNull(r.ratingAvg),
    ratingCount: num(r.ratingCount),
    units: arr(r.units).map(mapHelpUnit),
    insideNow: bool(r.insideNow),
    version: num(r.version, 1),
  };
}

export function mapSchedule(raw: unknown): Schedule {
  const r = obj(raw);
  return {
    workDaysMask: num(r.workDaysMask, 127),
    slot1From: hhmm(r.slot1From) ?? '',
    slot1To: hhmm(r.slot1To) ?? '',
    slot2From: hhmm(r.slot2From),
    slot2To: hhmm(r.slot2To),
  };
}

const switches = (r: Record<string, unknown>) => ({
  notifyOnEntry: r.notifyOnEntry === undefined ? true : bool(r.notifyOnEntry),
  notifyOnExit: bool(r.notifyOnExit),
  absenceAlert: r.absenceAlert === undefined ? true : bool(r.absenceAlert),
  absenceGraceMinutes: numOrNull(r.absenceGraceMinutes),
});

export function mapHelpLink(raw: unknown): HelpLink {
  const r = obj(raw);
  // The schedule may come flat (7.4 columns) or nested as in 8.19.
  const sched = mapSchedule(r.schedule ? obj(r.schedule) : r);
  return {
    ...mapHelpUnit(r),
    ...sched,
    ...switches(r),
    domesticHelpId: num(r.domesticHelpId),
    startDate: strOrNull(r.startDate),
    endDate: strOrNull(r.endDate),
    endReason: strOrNull(r.endReason) as HelpLink['endReason'],
    addedVia: strOrNull(r.addedVia) as HelpLink['addedVia'],
    version: num(r.version, 1),
  };
}

export function mapVisitLite(raw: unknown): VisitLite {
  const r = obj(raw);
  return {
    id: numOrNull(r.id ?? r.visitId),
    workDate: strOrNull(r.workDate),
    inAt: str(r.inAt),
    outAt: strOrNull(r.outAt),
    missingExit: bool(r.missingExit),
    isOfflineCapture: bool(r.isOfflineCapture),
  };
}

export function mapHelpDetail(raw: unknown): HelpDetail {
  const r = obj(raw);
  const links = arr(r.links ?? r.units).map(mapHelpLink);
  return {
    ...mapHelp(r),
    // The detail's `links` carry the schedule; keep `units` in step for list-style rendering.
    units: links.map(({ linkId, unitId, unitLabel, status }) => ({ linkId, unitId, unitLabel, status })),
    gender: strOrNull(r.gender) as HelpDetail['gender'],
    emergencyContactName: strOrNull(r.emergencyContactName),
    emergencyContactMobile: strOrNull(r.emergencyContactMobile),
    address: strOrNull(r.address),
    statusReason: strOrNull(r.statusReason),
    addedVia: strOrNull(r.addedVia) as HelpDetail['addedVia'],
    approvedAt: strOrNull(r.approvedAt),
    qrVersion: numOrNull(r.qrVersion),
    createdAt: strOrNull(r.createdAt),
    links,
    currentVerifications: arr(r.currentVerifications).map(mapCurrentVerification),
    recentVisits: arr(r.recentVisits ?? r.visits).map(mapVisitLite),
    upcomingAbsences: arr(r.upcomingAbsences).map(mapAbsence),
    reviews: arr(r.reviews).map(x => {
      const o = obj(x);
      return {
        linkId: num(o.linkId),
        unitLabel: strOrNull(o.unitLabel),
        ratingStars: num(o.ratingStars),
        reviewText: strOrNull(o.reviewText),
        reviewStatus: str(o.reviewStatus, 'PUBLISHED') as HelpDetail['reviews'][number]['reviewStatus'],
        reviewedAt: strOrNull(o.reviewedAt),
      };
    }),
  };
}

export function mapAbsence(raw: unknown): Absence {
  const r = obj(raw);
  return {
    id: num(r.id),
    domesticHelpId: num(r.domesticHelpId),
    fromDate: str(r.fromDate ?? r.leaveFrom),
    toDate: str(r.toDate ?? r.leaveTo),
    leaveStatus: str(r.leaveStatus, 'APPROVED') as Absence['leaveStatus'],
    reason: strOrNull(r.reason ?? r.leaveReason),
    reportedByMe: r.reportedByMe === undefined ? null : bool(r.reportedByMe),
  };
}

export function mapReview(raw: unknown): Review {
  const r = obj(raw);
  return {
    linkId: num(r.linkId),
    domesticHelpId: num(r.domesticHelpId),
    helpName: str(r.helpName),
    unitLabel: strOrNull(r.unitLabel),
    ratingStars: num(r.ratingStars),
    reviewText: strOrNull(r.reviewText),
    reviewStatus: str(r.reviewStatus, 'PENDING') as Review['reviewStatus'],
    reviewedAt: strOrNull(r.reviewedAt),
    reviewModerationNote: strOrNull(r.reviewModerationNote),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- verifications

export function mapVerification(raw: unknown): Verification {
  const r = obj(raw);
  const person = r.person ? obj(r.person) : {};
  return {
    id: num(r.id),
    personType: str(r.personType, 'STAFF') as Verification['personType'],
    personId: num(r.personId ?? r.staffId ?? r.domesticHelpId),
    personName: strOrNull(r.personName ?? person.name),
    verificationType: str(r.verificationType, 'OTHER') as Verification['verificationType'],
    status: str(r.status, 'SUBMITTED') as Verification['status'],
    idDocumentType: strOrNull(r.idDocumentType) as Verification['idDocumentType'],
    idLast4: strOrNull(r.idLast4),
    title: strOrNull(r.title),
    policeStation: strOrNull(r.policeStation),
    referenceNo: strOrNull(r.referenceNo),
    submittedOn: str(r.submittedOn),
    verifiedOn: strOrNull(r.verifiedOn),
    expiresOn: strOrNull(r.expiresOn),
    documentFileId: numOrNull(r.documentFileId),
    backFileId: numOrNull(r.backFileId),
    rejectionReason: strOrNull(r.rejectionReason),
    submittedVia: str(r.submittedVia, 'ADMIN') as Verification['submittedVia'],
    isCurrent: r.isCurrent === undefined ? true : bool(r.isCurrent),
    version: num(r.version, 1),
  };
}

export function mapDownloadUrl(raw: unknown): DownloadUrl {
  const r = obj(raw);
  return { url: str(r.url), expiresAt: strOrNull(r.expiresAt) };
}

// ---------------------------------------------------------------- roster

export function mapShift(raw: unknown): Shift {
  const r = obj(raw);
  const staff = r.staff ? obj(r.staff) : {};
  return {
    id: num(r.id),
    staffId: num(r.staffId ?? staff.id),
    staffName: str(r.staffName ?? staff.name),
    category: strOrNull(r.category ?? staff.category) as Shift['category'],
    dutyDate: str(r.dutyDate),
    shiftName: str(r.shiftName),
    startTime: hhmm(r.startTime) ?? '',
    endTime: hhmm(r.endTime) ?? '',
    startAt: str(r.startAt),
    endAt: str(r.endAt),
    locationNodeId: numOrNull(r.locationNodeId),
    postLabel: strOrNull(r.postLabel),
    status: str(r.status, 'DRAFT') as Shift['status'],
    attendance: strOrNull(r.attendance) as Shift['attendance'],
    note: strOrNull(r.note),
    cancelReason: strOrNull(r.cancelReason),
    version: num(r.version, 1),
  };
}

export function mapGenerateResult(raw: unknown): GenerateResult {
  const r = obj(raw);
  const s = obj(r.skipped);
  return {
    created: num(r.created),
    skipped: {
      weeklyOff: num(s.weeklyOff),
      onLeave: num(s.onLeave),
      existing: num(s.existing),
      holiday: num(s.holiday),
      noDefault: num(s.noDefault),
    },
  };
}

/** `staff.shiftTemplates` (7.7) as stored: `[{ name, start, end }]`. */
export function mapShiftTemplates(raw: unknown): ShiftTemplate[] {
  return arr(raw)
    .map(obj)
    .map(t => ({ name: str(t.name), start: hhmm(t.start) ?? '', end: hhmm(t.end) ?? '' }))
    .filter(t => t.name && t.start && t.end);
}

// ---------------------------------------------------------------- attendance

export function mapVisit(raw: unknown): Visit {
  const r = obj(raw);
  const shift = r.shift ? obj(r.shift) : null;
  return {
    id: num(r.id),
    personType: str(r.personType, 'STAFF') as Visit['personType'],
    personId: num(r.personId),
    name: str(r.name),
    workDate: str(r.workDate),
    inAt: str(r.inAt),
    outAt: strOrNull(r.outAt),
    inMethod: str(r.inMethod, 'MANUAL') as Visit['inMethod'],
    outMethod: strOrNull(r.outMethod) as Visit['outMethod'],
    gate: strOrNull(r.gate),
    shift: shift
      ? { id: num(shift.id), shiftName: str(shift.shiftName), startTime: hhmm(shift.startTime) ?? '' }
      : null,
    lateMinutes: numOrNull(r.lateMinutes),
    isLate: bool(r.isLate),
    workedMinutes: numOrNull(r.workedMinutes),
    missingExit: bool(r.missingExit),
    isOfflineCapture: bool(r.isOfflineCapture),
    overrideReason: strOrNull(r.overrideReason),
    correctionReason: strOrNull(r.correctionReason),
    voided: bool(r.voided) || !!r.voidedAt,
    version: num(r.version, 1),
  };
}

export function mapInsidePerson(raw: unknown, personType: InsidePerson['personType']): InsidePerson {
  const r = obj(raw);
  return {
    personType: str(r.personType, personType) as InsidePerson['personType'],
    personId: num(r.personId ?? r.staffId ?? r.domesticHelpId ?? r.id),
    visitId: numOrNull(r.visitId ?? r.openVisitId),
    name: str(r.name),
    label: str(r.label ?? r.category ?? r.helpType),
    photoFileId: numOrNull(r.photoFileId),
    inAt: str(r.inAt),
    gate: strOrNull(r.gate),
    units: strList(r.units),
  };
}

export function mapInside(raw: unknown): InsideNow {
  const r = obj(raw);
  return {
    staff: arr(r.staff).map(x => mapInsidePerson(x, 'STAFF')),
    help: arr(r.help).map(x => mapInsidePerson(x, 'HELP')),
  };
}

export function mapSummaryRow(raw: unknown): AttendanceSummaryRow {
  const r = obj(raw);
  return {
    staffId: num(r.staffId),
    name: str(r.name),
    category: strOrNull(r.category) as AttendanceSummaryRow['category'],
    employerType: strOrNull(r.employerType) as AttendanceSummaryRow['employerType'],
    scheduledShifts: num(r.scheduledShifts),
    presentShifts: num(r.presentShifts),
    lateShifts: num(r.lateShifts),
    absentShifts: num(r.absentShifts),
    onLeaveShifts: num(r.onLeaveShifts),
    upcomingShifts: num(r.upcomingShifts),
    leaveDays: decOrNull(r.leaveDays) ?? '0.0',
    workedMinutes: num(r.workedMinutes),
    extraMinutes: num(r.extraMinutes),
    missingExits: num(r.missingExits),
    unscheduledVisits: num(r.unscheduledVisits),
  };
}

export function mapSummary(raw: unknown): AttendanceSummary {
  const r = obj(raw);
  const t = obj(r.totals);
  return {
    month: str(r.month),
    lateGraceMinutes: num(r.lateGraceMinutes, 10),
    items: arr(r.items).map(mapSummaryRow),
    totals: {
      staff: num(t.staff),
      scheduledShifts: num(t.scheduledShifts),
      presentShifts: num(t.presentShifts),
      absentShifts: num(t.absentShifts),
      onLeaveShifts: num(t.onLeaveShifts),
      upcomingShifts: num(t.upcomingShifts),
    },
  };
}

// ---------------------------------------------------------------- leave

export function mapLeave(raw: unknown): Leave {
  const r = obj(raw);
  return {
    id: num(r.id),
    personType: str(r.personType, 'STAFF') as Leave['personType'],
    personId: num(r.personId),
    name: str(r.name),
    leaveType: str(r.leaveType, 'OTHER') as Leave['leaveType'],
    leaveFrom: str(r.leaveFrom),
    leaveTo: str(r.leaveTo),
    isHalfDay: bool(r.isHalfDay),
    leaveDays: decOrNull(r.leaveDays) ?? '0.0',
    leaveStatus: str(r.leaveStatus, 'PENDING') as Leave['leaveStatus'],
    leaveReason: strOrNull(r.leaveReason),
    requestedVia: strOrNull(r.requestedVia) as Leave['requestedVia'],
    requestedByName: strOrNull(r.requestedByName),
    requestedByUserId: numOrNull(r.requestedByUserId),
    staffUserId: numOrNull(r.staffUserId),
    decidedByName: strOrNull(r.decidedByName),
    decidedAt: strOrNull(r.decidedAt),
    decisionNote: strOrNull(r.decisionNote),
    affectedShifts: num(r.affectedShifts),
    createdAt: strOrNull(r.createdAt),
    version: num(r.version, 1),
  };
}

// ---------------------------------------------------------------- resident

export function mapMyHelpLink(raw: unknown): MyHelpLink {
  const r = obj(raw);
  const h = obj(r.help);
  const today = r.today ? obj(r.today) : null;
  const review = r.myReview ? obj(r.myReview) : null;
  return {
    linkId: num(r.linkId),
    unitId: num(r.unitId),
    unitLabel: str(r.unitLabel),
    status: str(r.status, 'ACTIVE') as MyHelpLink['status'],
    help: {
      id: num(h.id),
      name: str(h.name),
      helpType: str(h.helpType, 'OTHER') as MyHelpLink['help']['helpType'],
      mobile: strOrNull(h.mobile),
      photoFileId: numOrNull(h.photoFileId),
      status: str(h.status, 'ACTIVE') as MyHelpLink['help']['status'],
      verificationStatus: str(
        h.verificationStatus,
        'NOT_SUBMITTED',
      ) as MyHelpLink['help']['verificationStatus'],
      ratingAvg: decOrNull(h.ratingAvg),
      ratingCount: num(h.ratingCount),
    },
    schedule: mapSchedule(r.schedule ? obj(r.schedule) : r),
    startDate: strOrNull(r.startDate),
    endDate: strOrNull(r.endDate),
    ...switches(r),
    today: today
      ? {
          state: str(today.state, 'NOT_YET') as NonNullable<MyHelpLink['today']>['state'],
          lastInAt: strOrNull(today.lastInAt),
          lastOutAt: strOrNull(today.lastOutAt),
        }
      : null,
    myReview: review
      ? {
          ratingStars: num(review.ratingStars),
          reviewStatus: str(review.reviewStatus, 'PUBLISHED') as NonNullable<
            MyHelpLink['myReview']
          >['reviewStatus'],
          reviewText: strOrNull(review.reviewText),
        }
      : null,
    canReview: bool(r.canReview),
    version: num(r.version, 1),
  };
}

export function mapMyHelpDetail(raw: unknown): MyHelpDetail {
  const r = obj(raw);
  return {
    ...mapMyHelpLink(r),
    reviews: arr(r.reviews ?? r.publishedReviews).map(x => {
      const o = obj(x);
      return {
        ratingStars: num(o.ratingStars),
        reviewText: strOrNull(o.reviewText),
        reviewedAt: strOrNull(o.reviewedAt),
      };
    }),
    absences: arr(r.absences ?? r.upcomingAbsences).map(mapAbsence),
  };
}

export function mapMyHelpAdded(raw: unknown): MyHelpAdded {
  const r = obj(raw);
  return { ...mapMyHelpLink(r), pendingApproval: bool(r.pendingApproval) };
}

export function mapLookup(raw: unknown): HelpLookup {
  const r = obj(raw);
  if (!bool(r.found)) return { found: false };
  return {
    found: true,
    helpId: num(r.helpId),
    displayName: str(r.displayName),
    helpType: str(r.helpType, 'OTHER') as HelpType,
    photoFileId: numOrNull(r.photoFileId),
    verificationStatus: str(r.verificationStatus, 'NOT_SUBMITTED') as Help['verificationStatus'],
    ratingAvg: decOrNull(r.ratingAvg),
    ratingCount: num(r.ratingCount),
    canAdd: bool(r.canAdd),
    reason: strOrNull(r.reason) as 'NOT_AVAILABLE' | 'ALREADY_LINKED' | null,
  };
}

export function mapMyReview(raw: unknown): MyReview {
  const r = obj(raw);
  return {
    linkId: num(r.linkId),
    ratingStars: num(r.ratingStars),
    reviewText: strOrNull(r.reviewText),
    reviewStatus: str(r.reviewStatus, 'PUBLISHED') as MyReview['reviewStatus'],
  };
}

// ---------------------------------------------------------------- gate and work

export function mapGatePerson(raw: unknown): GatePerson {
  const r = obj(raw);
  return {
    personType: str(r.personType, 'HELP') as GatePerson['personType'],
    personId: num(r.personId),
    name: str(r.name),
    label: str(r.label),
    photoFileId: numOrNull(r.photoFileId),
    status: str(r.status, 'ACTIVE') as GatePerson['status'],
    verificationStatus: str(r.verificationStatus, 'NOT_SUBMITTED') as GatePerson['verificationStatus'],
    mobile: strOrNull(r.mobile),
    units: strList(r.units),
    todaySchedule: arr(r.todaySchedule).map(x => {
      const o = obj(x);
      return {
        unitLabel: strOrNull(o.unitLabel ?? o.shiftName),
        from: hhmm(o.from ?? o.startTime) ?? '',
        to: hhmm(o.to ?? o.endTime) ?? '',
      };
    }),
    insideNow: bool(r.insideNow),
    openVisitId: numOrNull(r.openVisitId),
    canEnter: bool(r.canEnter),
    blockReason: strOrNull(r.blockReason) as GatePerson['blockReason'],
    onAbsenceToday: bool(r.onAbsenceToday),
  };
}

export function mapEntryResult(raw: unknown): EntryResult {
  const r = obj(raw);
  return {
    visitId: num(r.visitId),
    personType: str(r.personType, 'STAFF') as EntryResult['personType'],
    personId: num(r.personId),
    direction: str(r.direction, 'IN') as EntryResult['direction'],
    inAt: str(r.inAt),
    outAt: strOrNull(r.outAt),
    isOfflineCapture: bool(r.isOfflineCapture),
    lateMinutes: numOrNull(r.lateMinutes),
    notifiedUnits: num(r.notifiedUnits),
    replayed: bool(r.replayed),
  };
}

export function mapCheckinCode(raw: unknown): CheckinCode {
  const r = obj(raw);
  return { payload: str(r.payload), expiresAt: str(r.expiresAt) };
}

export function mapWorkMe(raw: unknown): WorkMe {
  const r = obj(raw);
  return {
    staffId: num(r.staffId),
    name: str(r.name),
    category: str(r.category, 'OTHER') as WorkMe['category'],
    status: str(r.status, 'ACTIVE') as WorkMe['status'],
    employerType: str(r.employerType, 'SOCIETY') as WorkMe['employerType'],
    vendorName: strOrNull(r.vendorName),
    photoFileId: numOrNull(r.photoFileId),
    mobile: strOrNull(r.mobile),
    todayShifts: arr(r.todayShifts).map(mapShift),
    insideNow: bool(r.insideNow),
    openVisitInAt: strOrNull(r.openVisitInAt),
    selfCheckInEnabled: bool(r.selfCheckInEnabled),
  };
}

export function mapWorkAttendance(raw: unknown, month = ''): WorkAttendance {
  const r = obj(raw);
  return {
    month: str(r.month, month),
    visits: arr(r.visits ?? r.items).map(mapVisit),
    summary: r.summary ? mapSummaryRow(r.summary) : null,
  };
}
