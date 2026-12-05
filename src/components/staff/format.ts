/**
 * Module 20 shared screen helpers: plan keys (spec 2.2), permission groups (2.1), labels and chip tones for every
 * state machine of section 6, weekday masks, time helpers and readable error texts (section 12).
 */
import type { Tone } from '@/components/ui/Chip';
import { PERMISSIONS } from '@/constants/permissions';
import { ApiError } from '@/lib/apiClient';
import type {
  BlockReason,
  EmployerType,
  ExitReason,
  HelpStatus,
  HelpType,
  IdDocumentType,
  LeaveStatus,
  LeaveType,
  LinkEndReason,
  LinkStatus,
  PersonVerificationStatus,
  ReviewStatus,
  ShiftAttendance,
  ShiftStatus,
  StaffCategory,
  StaffStatus,
  TodayState,
  VerificationType,
  Visit,
  VisitMethod,
  VisitState,
} from '@/types/staff';

// ---------------------------------------------------------------- plan keys (spec 2.2)

export const STAFF_FEATURE = {
  /** `/staff` and `/domestic-help` registers, credentials: the base key of every module 20 screen. */
  workerMaster: 'staff.worker_master',
  agencyStaff: 'staff.agency_staff',
  multiFlatLinking: 'staff.multi_flat_help_linking',
  gateEntry: 'staff.gate_entry_and_exit_for_help',
  residentVisibility: 'staff.resident_entry_visibility',
  shifts: 'staff.shifts_and_rosters',
  selfCheckIn: 'staff.geo_fenced_self_check_in',
  attendance: 'staff.attendance_register',
  leave: 'staff.leave_management',
  payrollExport: 'staff.payroll_ready_export',
  policeVerification: 'staff.police_verification_tracking',
  documentExpiry: 'staff.document_expiry_tracking',
  blacklist: 'staff.blacklist_and_gate_block',
  /** Premium. */
  reviews: 'staff.rate_and_review_help',
  /** Premium: the `absenceAlert` switch acts only with this. */
  noShowAlert: 'staff.help_no_show_alert',
  /** Premium: help absence intimation (resident and admin). */
  absences: 'staff.help_leave_intimation',
} as const;

/** Verification records of type POLICE need the police key, the other types the document key (2.2). */
export const verificationFeature = (t: VerificationType) =>
  t === 'POLICE' ? STAFF_FEATURE.policeVerification : STAFF_FEATURE.documentExpiry;

// ---------------------------------------------------------------- permissions (spec 2.1)

const P = PERMISSIONS.staff;
export const STAFF_PERMS = {
  staffView: P.societyStaff.view,
  staffCreate: P.societyStaff.create,
  staffEdit: P.societyStaff.edit,
  staffDelete: P.societyStaff.delete,
  helpView: P.domesticHelp.view,
  helpCreate: P.domesticHelp.create,
  helpEdit: P.domesticHelp.edit,
  helpDelete: P.domesticHelp.delete,
  helpApprove: P.domesticHelp.approve,
  attendanceView: P.attendance.view,
  attendanceEdit: P.attendance.edit,
  attendanceExport: P.attendance.export,
  /** Second key for login invite / end. */
  membersCreate: PERMISSIONS.settings.members.create,
  membersDelete: PERMISSIONS.settings.members.delete,
  /** Second key for blacklist / unblacklist. */
  visitorsEdit: PERMISSIONS.security.visitors.edit,
  /** `?reveal=contacts`. */
  contactsView: PERMISSIONS.residents.contacts.view,
  residentView: PERMISSIONS.resident.household.view,
  residentCreate: PERMISSIONS.resident.household.create,
  residentEdit: PERMISSIONS.resident.household.edit,
  residentDelete: PERMISSIONS.resident.household.delete,
  gate: PERMISSIONS.gate.staffEntry.create,
  work: PERMISSIONS.work.attendance.create,
} as const;

// ---------------------------------------------------------------- labels

export const CATEGORY_LABEL: Record<StaffCategory, string> = {
  SECURITY_GUARD: 'Security guard',
  SECURITY_SUPERVISOR: 'Security supervisor',
  HOUSEKEEPING: 'Housekeeping',
  ELECTRICIAN: 'Electrician',
  PLUMBER: 'Plumber',
  GARDENER: 'Gardener',
  LIFT_OPERATOR: 'Lift operator',
  MANAGER: 'Manager',
  OFFICE_ASSISTANT: 'Office assistant',
  OTHER: 'Other',
};
/** 11.1 segments of the Society staff tab. */
export const CATEGORY_GROUPS: Record<'security' | 'housekeeping' | 'technical', StaffCategory[]> = {
  security: ['SECURITY_GUARD', 'SECURITY_SUPERVISOR'],
  housekeeping: ['HOUSEKEEPING', 'GARDENER'],
  technical: ['ELECTRICIAN', 'PLUMBER', 'LIFT_OPERATOR'],
};
/** BR-20-10: `guard` only for the security categories. */
export const loginRolesFor = (c: StaffCategory): ('guard' | 'maintenance_staff')[] =>
  CATEGORY_GROUPS.security.includes(c) ? ['guard', 'maintenance_staff'] : ['maintenance_staff'];
export const LOGIN_ROLE_LABEL = { guard: 'Guard console', maintenance_staff: 'Staff app' } as const;

export const HELP_TYPE_LABEL: Record<HelpType, string> = {
  MAID: 'Maid',
  COOK: 'Cook',
  DRIVER: 'Driver',
  NANNY: 'Nanny',
  ELDERLY_CARE: 'Elderly care',
  CAR_CLEANER: 'Car cleaner',
  LAUNDRY: 'Laundry',
  TUTOR: 'Tutor',
  OTHER: 'Other',
};

/** The gate card / inside-now `label` arrives as the enum (`COOK`, `PLUMBER`): show its words. */
export const personLabel = (label: string): string =>
  (CATEGORY_LABEL as Record<string, string>)[label] ??
  (HELP_TYPE_LABEL as Record<string, string>)[label] ??
  label;
export const EMPLOYER_LABEL: Record<EmployerType, string> = { SOCIETY: 'Society', AGENCY: 'Agency' };
export const EXIT_REASON_LABEL: Record<ExitReason, string> = {
  RESIGNED: 'Resigned',
  TERMINATED: 'Terminated',
  AGENCY_REPLACED: 'Replaced by agency',
  CONTRACT_ENDED: 'Contract ended',
  DECEASED: 'Deceased',
  OTHER: 'Other',
};
export const LEAVE_TYPE_LABEL: Record<LeaveType, string> = {
  CASUAL: 'Casual',
  SICK: 'Sick',
  EARNED: 'Earned',
  UNPAID: 'Unpaid',
  COMP_OFF: 'Comp off',
  OTHER: 'Other',
  HELP_ABSENCE: 'Help away',
};
export const VERIFICATION_TYPE_LABEL: Record<VerificationType, string> = {
  POLICE: 'Police verification',
  ID_PROOF: 'ID proof',
  ADDRESS_PROOF: 'Address proof',
  MEDICAL_FITNESS: 'Medical fitness',
  AGENCY_LICENCE: 'Agency licence',
  OTHER: 'Other document',
};
export const ID_DOCUMENT_LABEL: Record<IdDocumentType, string> = {
  AADHAAR: 'Aadhaar',
  PAN: 'PAN',
  VOTER_ID: 'Voter ID',
  DRIVING_LICENCE: 'Driving licence',
  PASSPORT: 'Passport',
  OTHER: 'Other',
};
export const METHOD_LABEL: Record<VisitMethod, string> = {
  GUARD_QR: 'QR card',
  GUARD_PASSCODE: 'Passcode',
  GUARD_SEARCH: 'Guard search',
  SELF_QR: 'Self check-in',
  GUARD_SHIFT: 'Guard duty',
  MANUAL: 'Manual',
  AUTO_CLOSE: 'Auto-closed',
};
export const END_REASON_LABEL: Record<LinkEndReason, string> = {
  REMOVED_BY_RESIDENT: 'Removed by resident',
  REMOVED_BY_ADMIN: 'Removed by admin',
  ADDER_LEFT_UNIT: 'Resident moved out',
  UNIT_ARCHIVED: 'Flat archived',
  HELP_REJECTED: 'Help rejected',
  HELP_DELETED: 'Help deleted',
};
export const BLOCK_REASON_LABEL: Record<BlockReason, string> = {
  BLACKLISTED: 'Blocked: blacklisted',
  NOT_ACTIVE: 'Not active',
  NO_ACTIVE_UNITS: 'Not working for any flat',
  VERIFICATION_REQUIRED: 'Police verification needed',
};

// ---------------------------------------------------------------- chips for the state machines (section 6)

type ChipMap<K extends string> = Record<K, [string, Tone]>;

/** 6.1 */
export const STAFF_STATUS_CHIP: ChipMap<StaffStatus> = {
  ACTIVE: ['Active', 'ok'],
  SUSPENDED: ['Suspended', 'warn'],
  BLACKLISTED: ['Blacklisted', 'bad'],
  EXITED: ['Exited', 'neutral'],
};
/** 6.2 */
export const HELP_STATUS_CHIP: ChipMap<HelpStatus> = {
  PENDING_APPROVAL: ['Pending approval', 'gold'],
  ACTIVE: ['Active', 'ok'],
  INACTIVE: ['Inactive', 'neutral'],
  SUSPENDED: ['Suspended', 'warn'],
  BLACKLISTED: ['Blacklisted', 'bad'],
  REJECTED: ['Rejected', 'neutral'],
};
/** 6.3 */
export const LINK_STATUS_CHIP: ChipMap<LinkStatus> = {
  PENDING_APPROVAL: ['Pending approval', 'gold'],
  ACTIVE: ['Active', 'ok'],
  ENDED: ['Ended', 'neutral'],
  REJECTED: ['Rejected', 'bad'],
};
/** 6.4 */
export const SHIFT_STATUS_CHIP: ChipMap<ShiftStatus> = {
  DRAFT: ['Draft', 'neutral'],
  PUBLISHED: ['Published', 'info'],
  ON_LEAVE: ['On leave', 'gold'],
  CANCELLED: ['Cancelled', 'neutral'],
};
/** BR-20-44 roster chip colours (11.1 Roster). */
export const SHIFT_ATTENDANCE_CHIP: ChipMap<ShiftAttendance> = {
  PRESENT: ['Present', 'ok'],
  LATE: ['Late', 'warn'],
  ABSENT: ['Absent', 'bad'],
  ON_LEAVE: ['Leave', 'gold'],
  UPCOMING: ['Upcoming', 'info'],
};
/** 6.5 */
export const LEAVE_STATUS_CHIP: ChipMap<LeaveStatus> = {
  PENDING: ['Pending', 'gold'],
  APPROVED: ['Approved', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  CANCELLED: ['Cancelled', 'neutral'],
};
/** 6.6 */
export const VISIT_STATE_CHIP: ChipMap<VisitState> = {
  OPEN: ['Inside', 'info'],
  CLOSED: ['Closed', 'neutral'],
  VOID: ['Void', 'bad'],
};
export const visitState = (v: Pick<Visit, 'voided' | 'outAt'>): VisitState =>
  v.voided ? 'VOID' : v.outAt ? 'CLOSED' : 'OPEN';
/** 6.7 plus the person mirror's NOT_SUBMITTED (the "Police verification" chip and the gate badge). */
export const VERIFICATION_CHIP: ChipMap<PersonVerificationStatus> = {
  NOT_SUBMITTED: ['Not submitted', 'neutral'],
  SUBMITTED: ['Submitted', 'gold'],
  VERIFIED: ['Verified', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  EXPIRED: ['Expired', 'bad'],
};
/** 6.8 */
export const REVIEW_STATUS_CHIP: ChipMap<ReviewStatus> = {
  PENDING: ['Pending', 'gold'],
  PUBLISHED: ['Published', 'ok'],
  HIDDEN: ['Hidden', 'neutral'],
};
/** 8.19 today chip (11.2): "Left 09:41" takes the time from `lastOutAt`. */
export const TODAY_CHIP: ChipMap<TodayState> = {
  INSIDE: ['Inside', 'info'],
  LEFT: ['Left', 'neutral'],
  NOT_YET: ['Not yet', 'warn'],
  ON_LEAVE: ['On leave', 'gold'],
  OFF_TODAY: ['Off today', 'neutral'],
};
export const LOGIN_STATUS_CHIP: ChipMap<'ACTIVE' | 'SUSPENDED' | 'INVITED' | 'NONE'> = {
  ACTIVE: ['Login active', 'ok'],
  SUSPENDED: ['Login suspended', 'warn'],
  INVITED: ['Invited', 'gold'],
  NONE: ['No login', 'neutral'],
};

// ---------------------------------------------------------------- weekday masks (bit 0 = Sunday)

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
/** Mask → day indexes (0 = Sunday). */
export const maskToDays = (mask: number): number[] =>
  WEEKDAY_SHORT.map((_, i) => i).filter(i => (mask & (1 << i)) !== 0);
export const daysToMask = (days: number[]): number => days.reduce((m, d) => m | (1 << d), 0);
/** "Mon-Sat", "Every day", "Mon, Wed, Fri", "None". */
export function maskLabel(mask: number): string {
  const days = maskToDays(mask);
  if (days.length === 7) return 'Every day';
  if (!days.length) return 'None';
  // Show Monday-first ranges ("Mon-Sat") when the days are contiguous Monday-first.
  const order = [1, 2, 3, 4, 5, 6, 0];
  const pos = days.map(d => order.indexOf(d)).sort((a, b) => a - b);
  const contiguous = pos.length > 2 && pos.every((p, i) => i === 0 || p === pos[i - 1]! + 1);
  if (contiguous) return `${WEEKDAY_SHORT[order[pos[0]!]!]}-${WEEKDAY_SHORT[order[pos.at(-1)!]!]}`;
  return pos.map(p => WEEKDAY_SHORT[order[p]!]).join(', ');
}

// ---------------------------------------------------------------- time and numbers

/** "07:30" + "09:00" → "07:30-09:00"; an end at or before the start means the next day. */
export const slotLabel = (from: string | null, to: string | null) => (from && to ? `${from}-${to}` : '');
/** Minutes → "8h 36m" / "45m". */
export function minutesLabel(min: number | null | undefined): string {
  if (min == null) return '-';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}
/** "4.33" → "4.3"; null → "No ratings". */
export const ratingLabel = (avg: string | null, count = 0) =>
  avg == null || !count ? 'No ratings' : `${Number(avg).toFixed(1)} (${count})`;

// ---------------------------------------------------------------- errors (section 12)

export const STAFF_ERROR_TEXT: Record<string, string> = {
  NOT_A_STAFF_MEMBER: 'This login is not linked to a staff record of this society.',
  STAFF_NOT_FOUND: 'This staff member no longer exists.',
  HELP_NOT_FOUND: 'This help no longer exists.',
  HELP_LINK_NOT_FOUND: 'This help is not linked to your flat.',
  SHIFT_NOT_FOUND: 'This shift no longer exists.',
  ATTENDANCE_NOT_FOUND: 'This visit no longer exists.',
  LEAVE_NOT_FOUND: 'This leave no longer exists.',
  ABSENCE_NOT_FOUND: 'This absence no longer exists.',
  VERIFICATION_NOT_FOUND: 'This verification record no longer exists.',
  REVIEW_NOT_FOUND: 'There is no review to change.',
  CREDENTIAL_NOT_RECOGNISED: 'Card or passcode not recognised.',
  VENDOR_NOT_FOUND: 'The agency was not found.',
  UNIT_NOT_FOUND: 'The flat was not found.',
  LOCATION_NOT_FOUND: 'The post or gate was not found.',
  STAFF_MOBILE_EXISTS: 'Another staff member already uses this mobile number.',
  HELP_MOBILE_EXISTS: 'A help with this mobile number already exists. Look her up instead.',
  EMPLOYEE_CODE_EXISTS: 'This employee code is already used.',
  PERSON_HAS_RECORDS: 'This person has attendance or documents on record. Record an exit instead.',
  STAFF_HAS_LOGIN: 'This staff member already has a login.',
  STAFF_INVITATION_PENDING: 'An invitation is still pending for this staff member.',
  NO_STAFF_LOGIN: 'This staff member has no login.',
  HELP_ALREADY_LINKED: 'This help is already linked to the flat.',
  ALREADY_BLACKLISTED: 'Already blacklisted.',
  NOT_BLACKLISTED: 'Not blacklisted.',
  ALREADY_INSIDE: 'Already inside.',
  NOT_INSIDE: 'Not inside.',
  SHIFT_OVERLAP: 'This shift overlaps another shift of the same person.',
  STAFF_ON_LEAVE: 'The staff member is on approved leave that day.',
  LEAVE_OVERLAP: 'This overlaps another leave or absence.',
  VISIT_OVERLAP: 'This visit overlaps another visit.',
  VERIFICATION_ALREADY_CURRENT: 'A valid police verification is already on record.',
  INVALID_STATE: 'This is not allowed in the current state. Refresh and try again.',
  STALE_VERSION: 'Someone else changed this. Refresh and try again.',
  MAKER_CHECKER_VIOLATION: 'Someone else must approve this.',
  IDEMPOTENCY_KEY_REUSED: 'This request was already sent with different details.',
  REQUEST_IN_PROGRESS: 'The same request is still being processed.',
  INVITATION_ALREADY_PENDING: 'An invitation is already pending for this person.',
  ALREADY_MEMBER: 'This person is already a member of the society.',
  FILE_NOT_READY: 'The document is still being checked. Try again in a minute.',
  VENDOR_REQUIRED: 'Pick the agency for agency staff (and only for them).',
  VENDOR_NOT_ACTIVE: 'The agency is not active.',
  EXIT_DATE_INVALID: 'The exit date must be after joining and at most 30 days ahead.',
  LOGIN_ROLE_NOT_ALLOWED: 'Only security staff can get a guard console login.',
  NOT_RESIDING_IN_UNIT: 'You do not live in this flat.',
  HELP_NOT_ADDABLE: 'This help cannot be added right now.',
  HELP_UNIT_LIMIT_REACHED: 'This help already works for the most flats allowed.',
  UNIT_HELP_LIMIT_REACHED: 'This flat already has the most helps allowed.',
  SCHEDULE_INVALID: 'Check the days and time slots.',
  PERSON_BLACKLISTED: 'This person is blacklisted.',
  PERSON_NOT_ALLOWED: 'This person is not active.',
  HELP_NO_ACTIVE_UNITS: 'This help is not working for any flat.',
  VERIFICATION_REQUIRED: 'Police verification is required. Give a reason to override.',
  EVENT_TIME_INVALID: 'The entry time is not valid.',
  SELF_CHECKIN_DISABLED: 'Self check-in is turned off for this society.',
  CHECKIN_CODE_INVALID: 'This is not a valid check-in code. Scan the code on the guard console.',
  CHECKIN_CODE_EXPIRED: 'This code has expired. Scan the code shown now.',
  STAFF_NOT_ACTIVE: 'This staff member is not active.',
  SHIFT_DATE_OUT_OF_RANGE: 'Shifts can be planned from 7 days ago up to 92 days ahead.',
  SHIFT_TIME_INVALID: 'A shift lasts 1 to 16 hours. Check the start and end times.',
  ROSTER_RANGE_TOO_LONG:
    'Pick at most 31 days. A roster is generated from today onwards, and the staff app shows shifts of the last 31 days only.',
  LEAVE_RANGE_INVALID:
    'Check the leave dates: at most 60 days (30 for a help absence), a half day is a single date, and past dates go back 31 days at most.',
  VISIT_TIME_INVALID: 'Check the in and out times.',
  VISIT_RANGE_INVALID:
    'Pick a shorter date range: at most 31 days within the last 90 days for your help, or at most 62 days for the society register.',
  DOCUMENT_REQUIRED: 'Attach the document.',
  VERIFICATION_DATES_INVALID: 'Check the verification dates.',
  REVIEW_NOT_ELIGIBLE: 'You can rate this help after the waiting period.',
  REVIEW_TEXT_INVALID: 'Remove phone numbers, links or offensive words from the review.',
  FILE_NOT_LINKABLE: 'The file cannot be used. Upload it again.',
  SOCIETY_SUSPENDED: 'The society is suspended; changes are paused.',
  SOCIETY_CLOSED: 'The society is closed.',
  RATE_LIMITED: 'Too many tries. Wait a moment and try again.',
  PERMISSION_DENIED: 'You do not have permission to do this.',
  FEATURE_NOT_IN_PLAN: "Your society's plan does not include this. Ask the society admin to upgrade.",
  INTERNAL_ERROR: 'Something went wrong on our side. Try again in a minute.',
  NETWORK_ERROR: 'Cannot reach the server. Check your connection and try again.',
};

/** Plain names of request fields that 400 VALIDATION_FAILED names (e.g. `month` of the 8.17 summary). */
const FIELD_LABEL: Record<string, string> = {
  month: 'Month',
  fromDate: 'From date',
  toDate: 'To date',
  dutyDate: 'Duty date',
  inAt: 'In time',
  outAt: 'Out time',
  isHalfDay: 'Half day',
  slot1From: 'Slot start',
  slot1To: 'Slot end',
  slot2From: 'Second slot start',
  slot2To: 'Second slot end',
  workDaysMask: 'Work days',
};
/** `shifts.3.startTime` → "Row 4, start time"; `month` → "Month". */
export function fieldLabel(field: string): string {
  const parts = field.split('.');
  const last = parts.at(-1) ?? field;
  const row = parts.find(p => /^\d+$/.test(p));
  const words = last.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();
  const name = FIELD_LABEL[last] ?? words.charAt(0).toUpperCase() + words.slice(1);
  return row === undefined ? name : `Row ${Number(row) + 1}, ${name.toLowerCase()}`;
}
const sentence = (m: string) => (/[.!?]$/.test(m) ? m : `${m}.`);

export const staffError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors
      .map(x => sentence(x.field ? `${fieldLabel(x.field)}: ${x.message}` : x.message))
      .join(' ');
  return STAFF_ERROR_TEXT[e.code] ?? e.message;
};

/** The error as `ErrorState` shows it: readable, keeping the support reference. */
export const plainStaffError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, staffError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;

export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';

/** Field errors of a 400 or 422: `{ field: message }` (roster rows come as `shifts.3.startTime`). */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}
/** `errors[0].staffId` / `helpId` of STAFF_MOBILE_EXISTS / HELP_MOBILE_EXISTS (8.3, 8.10). */
export function clashId(e: unknown): number | null {
  if (!(e instanceof ApiError) || !e.errors?.length) return null;
  const x = e.errors[0] as unknown as Record<string, unknown>;
  const id = Number(x.staffId ?? x.helpId);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Spec 7.8 `STAFF_DOCUMENT`: PDF, PNG, JPEG or WebP, up to 10 MB. */
export const STAFF_DOC_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
export const STAFF_DOC_MAX_BYTES = 10 * 1024 * 1024;

/** The leave card's shift line: PENDING counts the shifts approval would move (B1), else the shifts on leave. */
export function affectedText(status: LeaveStatus, n: number): string {
  const shifts = `${n} ${n === 1 ? 'shift' : 'shifts'}`;
  if (status === 'PENDING') return n ? `Would move ${shifts}` : 'No shifts to move';
  return n ? `${shifts} affected` : 'No shifts affected';
}
