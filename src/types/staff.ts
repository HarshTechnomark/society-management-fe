/**
 * Module 20 (Domestic help and society staff) shapes: society staff (8.2-8.8), domestic help (8.9-8.14),
 * verifications (8.15), roster (8.16), attendance (8.17), leave (8.18), resident daily help (8.19-8.22), gate
 * (8.23, 8.24) and the work app (8.25). Field names follow spec 20 section 8 and the BE RESPONSE CONTRACT
 * (`src/modules/staff/README.md` on `tmp/20-prep-be`). Phones arrive masked unless the route says otherwise.
 */

// ---------------------------------------------------------------- enumerations (spec 7.1-7.6)

export const STAFF_CATEGORIES = [
  'SECURITY_GUARD',
  'SECURITY_SUPERVISOR',
  'HOUSEKEEPING',
  'ELECTRICIAN',
  'PLUMBER',
  'GARDENER',
  'LIFT_OPERATOR',
  'MANAGER',
  'OFFICE_ASSISTANT',
  'OTHER',
] as const;
export type StaffCategory = (typeof STAFF_CATEGORIES)[number];

export const STAFF_STATUSES = ['ACTIVE', 'SUSPENDED', 'BLACKLISTED', 'EXITED'] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const EMPLOYER_TYPES = ['SOCIETY', 'AGENCY'] as const;
export type EmployerType = (typeof EMPLOYER_TYPES)[number];

export const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'UNDISCLOSED'] as const;
export type Gender = (typeof GENDERS)[number];

export const EXIT_REASONS = [
  'RESIGNED',
  'TERMINATED',
  'AGENCY_REPLACED',
  'CONTRACT_ENDED',
  'DECEASED',
  'OTHER',
] as const;
export type ExitReason = (typeof EXIT_REASONS)[number];

export const LOGIN_ROLES = ['guard', 'maintenance_staff'] as const;
export type LoginRole = (typeof LOGIN_ROLES)[number];
export type LoginStatus = 'ACTIVE' | 'SUSPENDED' | 'INVITED';

export const VERIFICATION_STATUSES = [
  'NOT_SUBMITTED',
  'SUBMITTED',
  'VERIFIED',
  'REJECTED',
  'EXPIRED',
] as const;
/** The mirror on the person (7.1 / 7.3); a record itself is never NOT_SUBMITTED. */
export type PersonVerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export type VerificationStatus = Exclude<PersonVerificationStatus, 'NOT_SUBMITTED'>;

export const HELP_TYPES = [
  'MAID',
  'COOK',
  'DRIVER',
  'NANNY',
  'ELDERLY_CARE',
  'CAR_CLEANER',
  'LAUNDRY',
  'TUTOR',
  'OTHER',
] as const;
export type HelpType = (typeof HELP_TYPES)[number];

export const HELP_STATUSES = [
  'PENDING_APPROVAL',
  'ACTIVE',
  'INACTIVE',
  'SUSPENDED',
  'BLACKLISTED',
  'REJECTED',
] as const;
export type HelpStatus = (typeof HELP_STATUSES)[number];
export type AddedVia = 'RESIDENT' | 'ADMIN';

export const LINK_STATUSES = ['PENDING_APPROVAL', 'ACTIVE', 'ENDED', 'REJECTED'] as const;
export type LinkStatus = (typeof LINK_STATUSES)[number];
export const LINK_END_REASONS = [
  'REMOVED_BY_RESIDENT',
  'REMOVED_BY_ADMIN',
  'ADDER_LEFT_UNIT',
  'UNIT_ARCHIVED',
  'HELP_REJECTED',
  'HELP_DELETED',
] as const;
export type LinkEndReason = (typeof LINK_END_REASONS)[number];

export const REVIEW_STATUSES = ['PENDING', 'PUBLISHED', 'HIDDEN'] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const SHIFT_STATUSES = ['DRAFT', 'PUBLISHED', 'ON_LEAVE', 'CANCELLED'] as const;
export type ShiftStatus = (typeof SHIFT_STATUSES)[number];
export type ShiftSource = 'MANUAL' | 'GENERATED';
/** BR-20-44 per shift; null for DRAFT and CANCELLED. */
export const SHIFT_ATTENDANCE = ['PRESENT', 'LATE', 'ABSENT', 'ON_LEAVE', 'UPCOMING'] as const;
export type ShiftAttendance = (typeof SHIFT_ATTENDANCE)[number];

export type PersonType = 'STAFF' | 'HELP';
export const VISIT_METHODS = [
  'GUARD_QR',
  'GUARD_PASSCODE',
  'GUARD_SEARCH',
  'SELF_QR',
  'GUARD_SHIFT',
  'MANUAL',
  'AUTO_CLOSE',
] as const;
/** `AUTO_CLOSE` is an out method only. */
export type VisitMethod = (typeof VISIT_METHODS)[number];
export type GateMethod = 'GUARD_QR' | 'GUARD_PASSCODE' | 'GUARD_SEARCH';
export type Direction = 'IN' | 'OUT';
/** 6.6, derived on the FE: OPEN (inside), CLOSED, VOID. */
export type VisitState = 'OPEN' | 'CLOSED' | 'VOID';

export const STAFF_LEAVE_TYPES = ['CASUAL', 'SICK', 'EARNED', 'UNPAID', 'COMP_OFF', 'OTHER'] as const;
export type StaffLeaveType = (typeof STAFF_LEAVE_TYPES)[number];
export type LeaveType = StaffLeaveType | 'HELP_ABSENCE';
export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];
export type RequestedVia = 'WORK_APP' | 'ADMIN' | 'RESIDENT';

export const VERIFICATION_TYPES = [
  'POLICE',
  'ID_PROOF',
  'ADDRESS_PROOF',
  'MEDICAL_FITNESS',
  'AGENCY_LICENCE',
  'OTHER',
] as const;
export type VerificationType = (typeof VERIFICATION_TYPES)[number];
export const ID_DOCUMENT_TYPES = [
  'AADHAAR',
  'PAN',
  'VOTER_ID',
  'DRIVING_LICENCE',
  'PASSPORT',
  'OTHER',
] as const;
export type IdDocumentType = (typeof ID_DOCUMENT_TYPES)[number];

/** 8.19 `today.state`. */
export const TODAY_STATES = ['INSIDE', 'LEFT', 'NOT_YET', 'ON_LEAVE', 'OFF_TODAY'] as const;
export type TodayState = (typeof TODAY_STATES)[number];
/** 8.23 `blockReason`. */
export type BlockReason = 'BLACKLISTED' | 'NOT_ACTIVE' | 'NO_ACTIVE_UNITS' | 'VERIFICATION_REQUIRED';

// ---------------------------------------------------------------- common

export interface IdName {
  id: number;
  name: string;
}
export interface CurrentVerification {
  id: number | null;
  verificationType: VerificationType;
  status: VerificationStatus;
  expiresOn: string | null;
}
export interface ListResult<T> {
  items: T[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}
export type ListQuery = { page?: number; limit?: number; sortOrder?: 'asc' | 'desc' };

// ---------------------------------------------------------------- society staff (8.2-8.8)

export interface StaffLogin {
  roleKey: LoginRole;
  status: LoginStatus | null;
}

/** 8.2 list item. */
export interface Staff {
  id: number;
  employeeCode: string | null;
  name: string;
  mobile: string;
  category: StaffCategory;
  designation: string | null;
  employerType: EmployerType;
  vendor: IdName | null;
  status: StaffStatus;
  joiningDate: string;
  verificationStatus: PersonVerificationStatus;
  photoFileId: number | null;
  login: StaffLogin | null;
  insideNow: boolean;
  version: number;
}

/** 8.3 create response (8.2 item plus these). */
export interface StaffFull extends Staff {
  defaultShiftName: string | null;
  defaultShiftStart: string | null;
  defaultShiftEnd: string | null;
  weeklyOffMask: number;
  emergencyContactName: string | null;
  emergencyContactMobile: string | null;
  address: string | null;
  notes: string | null;
  qrVersion: number;
  agencyStaffRef: string | null;
  gender: Gender | null;
  dateOfBirth: string | null;
}

/** 8.4 GET detail. */
export interface StaffDetail extends StaffFull {
  exitDate: string | null;
  exitReason: ExitReason | null;
  statusReason: string | null;
  blacklisted: boolean;
  currentVerifications: CurrentVerification[];
  upcomingShifts: Shift[];
  thisMonth: AttendanceSummaryRow | null;
}

export interface StaffListQuery extends ListQuery {
  q?: string;
  status?: StaffStatus[];
  category?: StaffCategory[];
  employerType?: EmployerType;
  vendorId?: number;
  verificationStatus?: PersonVerificationStatus;
  hasLogin?: boolean;
  sortBy?: 'name' | 'joiningDate' | 'category' | 'createdAt';
}

export interface StaffInput {
  name: string;
  mobile: string;
  employeeCode?: string | null;
  gender?: Gender | null;
  dateOfBirth?: string | null;
  photoFileId?: number | null;
  category: StaffCategory;
  designation?: string | null;
  employerType?: EmployerType;
  vendorId?: number | null;
  agencyStaffRef?: string | null;
  joiningDate: string;
  defaultShiftName?: string | null;
  defaultShiftStart?: string | null;
  defaultShiftEnd?: string | null;
  weeklyOffMask?: number;
  emergencyContactName?: string | null;
  emergencyContactMobile?: string | null;
  address?: string | null;
  notes?: string | null;
}
export type StaffPatch = Partial<StaffInput> & { version: number };

export interface StaffExitInput {
  exitDate: string;
  exitReason: ExitReason;
  reason: string;
  version: number;
}
/** 8.5 exit response. */
export interface StaffExitResult {
  /** The StaffDto after the exit (BE contract: `StaffDto & { counts }`). */
  staff: StaffFull | null;
  cancelledShifts: number;
  cancelledLeave: number;
  closedVisit: boolean;
  loginEnded: boolean;
}

/** 8.6 invite response. */
export interface StaffLoginInvite {
  staffId: number;
  userId: number | null;
  invitation: { id: number; status: string; expiresAt: string | null };
  loginRoleKey: LoginRole;
}

/** 8.7 credential (staff, help, resident). */
export interface Credential {
  personType: PersonType;
  personId: number;
  passcode: string;
  qrPayload: string;
  qrVersion: number;
}
export interface RegenerateInput {
  passcode: boolean;
  qr: boolean;
  version: number;
}

/** 8.8 blacklist response. */
export interface BlacklistResult {
  id: number;
  status: StaffStatus | HelpStatus;
  blacklistEntryId: number | null;
}

// ---------------------------------------------------------------- domestic help (8.9-8.14)

export interface HelpUnitRef {
  linkId: number;
  unitId: number;
  unitLabel: string;
  status: LinkStatus;
}

/** 8.9 list item. `ratingAvg` is a decimal string ("4.33") or null. */
export interface Help {
  id: number;
  name: string;
  mobile: string | null;
  helpType: HelpType;
  status: HelpStatus;
  verificationStatus: PersonVerificationStatus;
  photoFileId: number | null;
  ratingAvg: string | null;
  ratingCount: number;
  units: HelpUnitRef[];
  insideNow: boolean;
  version: number;
}

export interface Schedule {
  workDaysMask: number;
  slot1From: string;
  slot1To: string;
  slot2From: string | null;
  slot2To: string | null;
}
export interface LinkSwitches {
  notifyOnEntry: boolean;
  notifyOnExit: boolean;
  absenceAlert: boolean;
  absenceGraceMinutes: number | null;
}

/** `LinkDto` (8.11, admin; also the detail's `links`). The schedule is flattened from `schedule` for forms. */
export interface HelpLink extends HelpUnitRef, Schedule, LinkSwitches {
  domesticHelpId: number;
  startDate: string | null;
  endDate: string | null;
  endReason: LinkEndReason | null;
  addedVia: AddedVia | null;
  version: number;
}

/** A visit row in a detail (last 10 visits) or the resident log (8.22). */
export interface VisitLite {
  id: number | null;
  /** In the admin detail only. */
  workDate: string | null;
  inAt: string;
  outAt: string | null;
  missingExit: boolean;
  isOfflineCapture: boolean;
}

/** 8.9 detail. */
export interface HelpDetail extends Help {
  gender: Gender | null;
  emergencyContactName: string | null;
  emergencyContactMobile: string | null;
  address: string | null;
  statusReason: string | null;
  addedVia: AddedVia | null;
  approvedAt: string | null;
  qrVersion: number | null;
  createdAt: string | null;
  /** Every link, newest first. */
  links: HelpLink[];
  currentVerifications: CurrentVerification[];
  /** Last 10 non-void visits. */
  recentVisits: VisitLite[];
  upcomingAbsences: Absence[];
  /** Only with `staff.rate_and_review_help`, else []. */
  reviews: HelpReview[];
}
export interface HelpReview {
  linkId: number;
  unitLabel: string | null;
  ratingStars: number;
  reviewText: string | null;
  reviewStatus: ReviewStatus;
  reviewedAt: string | null;
}

export interface HelpListQuery extends ListQuery {
  q?: string;
  status?: HelpStatus[];
  helpType?: HelpType[];
  unitId?: number;
  verificationStatus?: PersonVerificationStatus;
  sortBy?: 'name' | 'createdAt' | 'ratingAvg';
}

/** 8.11 link fields (also 8.10 `links[]` and 8.21). */
export interface LinkInput {
  unitId?: number;
  workDaysMask?: number;
  slot1From?: string;
  slot1To?: string;
  slot2From?: string | null;
  slot2To?: string | null;
  notifyOnEntry?: boolean;
  notifyOnExit?: boolean;
  absenceAlert?: boolean;
  absenceGraceMinutes?: number | null;
}
export interface HelpInput {
  name: string;
  mobile?: string | null;
  gender?: Gender | null;
  helpType: HelpType;
  photoFileId?: number | null;
  emergencyContactName?: string | null;
  emergencyContactMobile?: string | null;
  address?: string | null;
  links?: (LinkInput & { unitId: number; slot1From: string; slot1To: string })[];
}
export type HelpPatch = Partial<Omit<HelpInput, 'links'>> & { version: number };

/** 8.13 absence. */
export interface AbsenceInput {
  fromDate: string;
  toDate: string;
  reason?: string | null;
}
export interface Absence {
  id: number;
  domesticHelpId: number;
  fromDate: string;
  toDate: string;
  leaveStatus: LeaveStatus;
  reason: string | null;
  /** Resident lists only (never the reporting unit). */
  reportedByMe: boolean | null;
}

/** 8.14 review item. */
export interface Review {
  linkId: number;
  domesticHelpId: number;
  helpName: string;
  unitLabel: string | null;
  ratingStars: number;
  reviewText: string | null;
  reviewStatus: ReviewStatus;
  reviewedAt: string | null;
  reviewModerationNote: string | null;
  version: number;
}
export interface ReviewListQuery extends ListQuery {
  reviewStatus?: ReviewStatus;
  domesticHelpId?: number;
  sortBy?: 'reviewedAt';
}

// ---------------------------------------------------------------- verifications (8.15)

export interface Verification {
  id: number;
  personType: PersonType;
  personId: number;
  personName: string | null;
  verificationType: VerificationType;
  status: VerificationStatus;
  idDocumentType: IdDocumentType | null;
  idLast4: string | null;
  title: string | null;
  policeStation: string | null;
  referenceNo: string | null;
  submittedOn: string;
  verifiedOn: string | null;
  expiresOn: string | null;
  documentFileId: number | null;
  backFileId: number | null;
  rejectionReason: string | null;
  submittedVia: AddedVia;
  isCurrent: boolean;
  version: number;
}
export interface VerificationListQuery extends ListQuery {
  personType?: PersonType;
  personId?: number;
  verificationType?: VerificationType;
  status?: VerificationStatus[];
  current?: boolean;
  expiringWithinDays?: number;
  sortBy?: 'expiresOn' | 'createdAt';
}
export interface VerificationInput {
  personType: PersonType;
  personId: number;
  verificationType: VerificationType;
  status: 'SUBMITTED' | 'VERIFIED';
  idDocumentType?: IdDocumentType | null;
  idLast4?: string | null;
  title?: string | null;
  policeStation?: string | null;
  referenceNo?: string | null;
  submittedOn: string;
  verifiedOn?: string | null;
  expiresOn?: string | null;
  documentFileId?: number | null;
  backFileId?: number | null;
}
export type VerificationPatch = Partial<
  Omit<VerificationInput, 'personType' | 'personId' | 'verificationType' | 'status'>
> & { version: number };
export interface VerifyInput {
  verifiedOn: string;
  expiresOn?: string | null;
  documentFileId?: number | null;
  version: number;
}
/** Resident upload (8.15): POLICE, SUBMITTED only. */
export interface ResidentVerificationInput {
  submittedOn: string;
  policeStation?: string | null;
  referenceNo?: string | null;
  documentFileId: number;
}
export interface DownloadUrl {
  url: string;
  expiresAt: string | null;
}

// ---------------------------------------------------------------- roster (8.16)

export interface Shift {
  id: number;
  staffId: number;
  staffName: string;
  category: StaffCategory | null;
  dutyDate: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  startAt: string;
  endAt: string;
  locationNodeId: number | null;
  postLabel: string | null;
  status: ShiftStatus;
  attendance: ShiftAttendance | null;
  note: string | null;
  cancelReason: string | null;
  version: number;
}
export interface ShiftQuery {
  fromDate: string;
  toDate: string;
  staffId?: number;
  category?: StaffCategory;
  status?: ShiftStatus[];
  locationNodeId?: number;
}
export interface ShiftInput {
  staffId: number;
  dutyDate: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  locationNodeId?: number | null;
  postLabel?: string | null;
  note?: string | null;
}
export type ShiftPatch = Partial<Omit<ShiftInput, 'staffId'>> & { version: number };
export interface GenerateInput {
  fromDate: string;
  toDate: string;
  staffIds?: number[];
  skipHolidays?: boolean;
}
export interface GenerateResult {
  created: number;
  skipped: { weeklyOff: number; onLeave: number; existing: number; holiday: number; noDefault: number };
}
/** `staff.shiftTemplates` (7.7). */
export interface ShiftTemplate {
  name: string;
  start: string;
  end: string;
}

// ---------------------------------------------------------------- attendance (8.17)

export interface Visit {
  id: number;
  personType: PersonType;
  personId: number;
  name: string;
  workDate: string;
  inAt: string;
  outAt: string | null;
  inMethod: VisitMethod;
  outMethod: VisitMethod | null;
  gate: string | null;
  shift: { id: number; shiftName: string; startTime: string } | null;
  lateMinutes: number | null;
  isLate: boolean;
  workedMinutes: number | null;
  missingExit: boolean;
  isOfflineCapture: boolean;
  overrideReason: string | null;
  correctionReason: string | null;
  voided: boolean;
  version: number;
}
export interface VisitQuery extends ListQuery {
  fromDate: string;
  toDate: string;
  personType?: PersonType;
  staffId?: number;
  domesticHelpId?: number;
  method?: VisitMethod;
  missingExit?: boolean;
  includeVoid?: boolean;
  sortBy?: 'inAt';
}
export interface InsidePerson {
  personType: PersonType;
  personId: number;
  visitId: number | null;
  name: string;
  /** Category for staff, help type for help. */
  label: string;
  photoFileId: number | null;
  inAt: string;
  gate: string | null;
  /** Help flat labels; [] for staff. */
  units: string[];
}
export interface InsideNow {
  staff: InsidePerson[];
  help: InsidePerson[];
}
export interface ManualVisitInput {
  personType: PersonType;
  personId: number;
  inAt: string;
  outAt: string;
  inLocationNodeId?: number | null;
  reason: string;
}

/** 8.17 summary row (also `thisMonth` on the staff detail). `leaveDays` is a decimal string. */
export interface AttendanceSummaryRow {
  staffId: number;
  name: string;
  category: StaffCategory | null;
  employerType: EmployerType | null;
  scheduledShifts: number;
  presentShifts: number;
  lateShifts: number;
  absentShifts: number;
  onLeaveShifts: number;
  upcomingShifts: number;
  leaveDays: string;
  workedMinutes: number;
  extraMinutes: number;
  missingExits: number;
  unscheduledVisits: number;
}
export interface AttendanceSummary {
  month: string;
  lateGraceMinutes: number;
  items: AttendanceSummaryRow[];
  totals: {
    staff: number;
    scheduledShifts: number;
    presentShifts: number;
    absentShifts: number;
    onLeaveShifts: number;
    upcomingShifts: number;
  };
}
export interface SummaryQuery {
  month: string;
  category?: StaffCategory;
  employerType?: EmployerType;
  vendorId?: number;
}
export interface ExportInput {
  month: string;
  format: 'CSV' | 'XLSX';
  includeVisits?: boolean;
}

// ---------------------------------------------------------------- leave (8.18)

export interface Leave {
  id: number;
  personType: PersonType;
  personId: number;
  name: string;
  leaveType: LeaveType;
  leaveFrom: string;
  leaveTo: string;
  isHalfDay: boolean;
  leaveDays: string;
  leaveStatus: LeaveStatus;
  leaveReason: string | null;
  requestedVia: RequestedVia | null;
  requestedByName: string | null;
  /** User who asked (8.18, 20.3 addition): Approve / Reject are hidden from them (BR-20-42 maker-checker). */
  requestedByUserId: number | null;
  /** The staff member's own login user id (null for helps and staff without login): they never decide their own leave. */
  staffUserId: number | null;
  decidedByName: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  affectedShifts: number;
  createdAt: string | null;
  version: number;
}
export interface LeaveQuery extends ListQuery {
  leaveStatus?: LeaveStatus[];
  staffId?: number;
  personType?: PersonType;
  fromDate?: string;
  toDate?: string;
  sortBy?: 'leaveFrom' | 'createdAt';
}
export interface LeaveInput {
  staffId: number;
  leaveType: StaffLeaveType;
  fromDate: string;
  toDate: string;
  isHalfDay?: boolean;
  reason?: string | null;
  approveNow?: boolean;
}

// ---------------------------------------------------------------- resident (8.19-8.22)

export interface MyHelpPerson {
  id: number;
  name: string;
  helpType: HelpType;
  mobile: string | null;
  photoFileId: number | null;
  status: HelpStatus;
  verificationStatus: PersonVerificationStatus;
  ratingAvg: string | null;
  ratingCount: number;
}
/** 8.19 item. */
export interface MyHelpLink extends LinkSwitches {
  linkId: number;
  unitId: number;
  unitLabel: string;
  status: LinkStatus;
  help: MyHelpPerson;
  schedule: Schedule;
  startDate: string | null;
  endDate: string | null;
  today: { state: TodayState; lastInAt: string | null; lastOutAt: string | null } | null;
  myReview: { ratingStars: number; reviewStatus: ReviewStatus; reviewText: string | null } | null;
  /** BR-20-51: the link is old enough and the plan has reviews. */
  canReview: boolean;
  version: number;
}
/** 8.19 detail: published review texts (no names, no units) and upcoming absences. */
export interface MyHelpDetail extends MyHelpLink {
  reviews: { ratingStars: number; reviewText: string | null; reviewedAt: string | null }[];
  absences: Absence[];
}
/** 8.21 response. */
export interface MyHelpAdded extends MyHelpLink {
  pendingApproval: boolean;
}
/** 8.20 lookup. */
export type HelpLookup =
  | { found: false }
  | {
      found: true;
      helpId: number;
      displayName: string;
      helpType: HelpType;
      photoFileId: number | null;
      verificationStatus: PersonVerificationStatus;
      ratingAvg: string | null;
      ratingCount: number;
      canAdd: boolean;
      reason: 'NOT_AVAILABLE' | 'ALREADY_LINKED' | null;
    };
export interface MyHelpAddInput extends Omit<LinkInput, 'unitId'> {
  unitId: number;
  domesticHelpId?: number;
  newHelp?: { name: string; mobile?: string | null; helpType: HelpType; photoFileId?: number | null };
}
export interface ReviewInput {
  ratingStars: number;
  reviewText?: string | null;
}
export interface MyReview {
  linkId: number;
  ratingStars: number;
  reviewText: string | null;
  reviewStatus: ReviewStatus;
}

// ---------------------------------------------------------------- gate (8.23, 8.24)

/** 8.23 lookup response, also the search item. */
export interface GatePerson {
  personType: PersonType;
  personId: number;
  name: string;
  label: string;
  photoFileId: number | null;
  status: StaffStatus | HelpStatus;
  verificationStatus: PersonVerificationStatus;
  mobile: string | null;
  units: string[];
  todaySchedule: { unitLabel: string | null; from: string; to: string }[];
  insideNow: boolean;
  openVisitId: number | null;
  canEnter: boolean;
  blockReason: BlockReason | null;
  onAbsenceToday: boolean;
}
export interface GateEntryInput {
  clientEventId: string;
  personType: PersonType;
  personId: number;
  method: GateMethod;
  direction: Direction;
  occurredAt?: string;
  locationNodeId?: number | null;
  overrideReason?: string | null;
}
/** 8.24 response (also the self check-in of 8.25). */
export interface EntryResult {
  visitId: number;
  personType: PersonType;
  personId: number;
  direction: Direction;
  inAt: string;
  outAt: string | null;
  isOfflineCapture: boolean;
  lateMinutes: number | null;
  notifiedUnits: number;
  replayed: boolean;
}
export interface CheckinCode {
  payload: string;
  expiresAt: string;
}

// ---------------------------------------------------------------- work app (8.25)

export interface WorkMe {
  staffId: number;
  name: string;
  category: StaffCategory;
  status: StaffStatus;
  employerType: EmployerType;
  vendorName: string | null;
  photoFileId: number | null;
  mobile: string | null;
  todayShifts: Shift[];
  insideNow: boolean;
  openVisitInAt: string | null;
  selfCheckInEnabled: boolean;
}
export interface WorkAttendance {
  month: string;
  visits: Visit[];
  summary: AttendanceSummaryRow | null;
}
export interface WorkLeaveInput {
  leaveType: StaffLeaveType;
  fromDate: string;
  toDate: string;
  isHalfDay?: boolean;
  reason?: string | null;
}
