/**
 * Module 23 shared screen helpers: plan keys and permissions (re-exported from `keys.ts`), labels and chip tones for
 * every state machine of spec section 6, small previews the screens show (BR-23-5 required fields, BR-23-43 nominee
 * total, BR-23-55 escalated fine, storage bar), readable error texts (section 12, keeps `requestId`) and upload
 * constants. The server decides every rule; the previews only explain.
 */
import type { Tone } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import {
  FY_REQUIRED_CATEGORIES,
  VALIDITY_REQUIRED_CATEGORIES,
  type AccessMode,
  type CertificateRequestStatus,
  type CertificateType,
  type CessationReason,
  type ComplianceCategory,
  type ComplianceItemStatus,
  type ComplianceItemType,
  type DocumentCategory,
  type DocumentStatus,
  type DuesPolicy,
  type DuplicateReason,
  type EscalationStep,
  type JobStatus,
  type MemberClass,
  type MemberEntryStatus,
  type NominationStatus,
  type NomineeRelationship,
  type OccurrenceStatus,
  type PdfStatus,
  type Recurrence,
  type RegisterKind,
  type Requesters,
  type RetentionClass,
  type RuleCategory,
  type RuleStatus,
  type ShareCertificateStatus,
  type ShareCertificateType,
  type VerifyCertificateStatus,
  type VerifyShareStatus,
  type ViolationDecision,
  type ViolationStatus,
} from '@/types/documents';

export * from './keys';

type Chip = readonly [string, Tone];

// ---------------------------------------------------------------- notes (11.4, BR-23-61)

/** Spec 11.4: every statutory register screen shows this. */
export const STATUTORY_NOTE = 'Rules vary by state. Confirm with your auditor or the Registrar.';
/** BR-23-61: compliance templates and source items. */
export const VERIFY_LOCALLY_TEXT =
  'Rules vary by state and building. Confirm the due date with your auditor, registrar or the licensing authority.';
/** Guidance worth showing: not the "verify locally" note again (items linked to a record carry it as guidance). */
export const guidanceText = (i: { guidance: string | null; verifyLocally: boolean }): string | null => {
  const g = i.guidance?.trim();
  return g && !(i.verifyLocally && g === VERIFY_LOCALLY_TEXT) ? g : null;
};
/** A validity span: "1 Apr 2026 to 31 Mar 2027", "Until 5 Jun 2027", "From 1 Apr 2026". */
export const validityText = (
  from: string | null,
  until: string | null,
  day: (d: string) => string,
): string =>
  from && until
    ? `${day(from)} to ${day(until)}`
    : until
      ? `Until ${day(until)}`
      : from
        ? `From ${day(from)}`
        : '';

// ---------------------------------------------------------------- library labels

export const CATEGORY_LABEL: Record<DocumentCategory, string> = {
  BYLAWS: 'Bye-laws',
  POLICY: 'Policy',
  MINUTES: 'Minutes',
  AUDIT_REPORT: 'Audit report',
  FINANCIAL: 'Financial',
  INSURANCE: 'Insurance',
  AMC: 'AMC',
  LICENCE: 'Licence',
  CONTRACT: 'Contract',
  NOTICE: 'Notice',
  CERTIFICATE: 'Certificate',
  REGISTER: 'Register',
  OTHER: 'Other',
};
export const ACCESS_MODE_LABEL: Record<AccessMode, string> = {
  COMMITTEE_ONLY: 'Committee only',
  ROLES: 'Chosen roles',
  ALL_MEMBERS: 'All residents',
  OWNERS_ONLY: 'Owners only',
};
export const RETENTION_LABEL: Record<RetentionClass, string> = {
  PERMANENT: 'Kept permanently',
  YEARS_8: 'Kept 8 years',
  YEARS_3: 'Kept 3 years',
  NONE: 'No retention rule',
};
export const DOCUMENT_STATUS_CHIP: Record<DocumentStatus, Chip> = {
  ACTIVE: ['Active', 'ok'],
  ARCHIVED: ['Archived', 'neutral'],
  PURGED: ['Purged', 'bad'],
};
export const JOB_STATUS_CHIP: Record<JobStatus, Chip> = {
  QUEUED: ['Queued', 'neutral'],
  RUNNING: ['Preparing', 'info'],
  READY: ['Ready', 'ok'],
  FAILED: ['Failed', 'bad'],
};
/** BR-23-5: the category needs a financial year. */
export const needsFinancialYear = (c: DocumentCategory) => FY_REQUIRED_CATEGORIES.includes(c);
/** BR-23-5: the category needs validity dates when `documents.expiry_tracking` is on. */
export const needsValidity = (c: DocumentCategory, expiryTracking: boolean) =>
  expiryTracking && VALIDITY_REQUIRED_CATEGORIES.includes(c);
/** `2026-27`: second part = first + 1 modulo 100. */
export const isFinancialYear = (v: string) => {
  const m = /^(\d{4})-(\d{2})$/.exec(v);
  return !!m && (Number(m[1]) + 1) % 100 === Number(m[2]);
};
/** "2026-27" for a starting year. */
export const fyLabel = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
/** 8.4 tag rule after trim and lower-case; duplicates removed. */
export const TAG_PATTERN = /^[a-z0-9][a-z0-9 _-]{0,29}$/;
export const normaliseTags = (raw: string[]) => [
  ...new Set(raw.map(t => t.trim().toLowerCase()).filter(t => TAG_PATTERN.test(t))),
];
/** `1536` → "1.5 KB". */
export function fileSize(bytes: number | null | undefined): string {
  if (bytes == null) return '-';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v >= 10 ? Math.round(v) : Math.round(v * 10) / 10} ${units[i]}`;
}
/** Storage bar tone: bad at 100 %, warn from the warning percent. */
export const storageTone = (percent: number | null, warnPercent: number): Tone =>
  percent == null ? 'info' : percent >= 100 ? 'bad' : percent >= warnPercent ? 'warn' : 'ok';
/** "Expires in 12 days" / "Expires today" / "Expired 3 days ago". */
export function expiryText(daysLeft: number): string {
  if (daysLeft === 0) return 'Expires today';
  if (daysLeft > 0) return `Expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const n = -daysLeft;
  return `Expired ${n} day${n === 1 ? '' : 's'} ago`;
}
export const expiryTone = (daysLeft: number): Tone =>
  daysLeft < 0 ? 'bad' : daysLeft <= 30 ? 'warn' : 'info';

// ---------------------------------------------------------------- certificates

export const CERTIFICATE_TYPE_LABEL: Record<CertificateType, string> = {
  NOC_SALE: 'No Objection Certificate (Sale)',
  NOC_RENT: 'No Objection Certificate (Leave and licence)',
  NOC_LOAN: 'No Objection Certificate (Loan)',
  ADDRESS_PROOF: 'Address Proof Certificate',
  NO_DUES: 'No Dues Certificate',
  MEMBERSHIP: 'Membership Certificate',
  SHARE_DUPLICATE: 'Duplicate share certificate',
};
export const DUES_POLICY_LABEL: Record<DuesPolicy, string> = {
  REQUIRE_CLEAR: 'Dues must be clear',
  MENTION: 'Dues are mentioned on the certificate',
  IGNORE: 'Dues are not checked',
};
export const REQUESTERS_LABEL: Record<Requesters, string> = {
  OWNER: 'Owners only',
  OWNER_OR_TENANT: 'Owners and tenants',
};
export const CERTIFICATE_STATUS_CHIP: Record<CertificateRequestStatus, Chip> = {
  AWAITING_FEE: ['Awaiting fee', 'warn'],
  PENDING_APPROVAL: ['Pending approval', 'info'],
  APPROVED: ['Approved', 'info'],
  ISSUED: ['Issued', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  CANCELLED: ['Cancelled', 'neutral'],
  EXPIRED: ['Expired', 'neutral'],
  REVOKED: ['Revoked', 'bad'],
};
export const PDF_STATUS_CHIP: Record<PdfStatus, Chip> = {
  NOT_APPLICABLE: ['No PDF', 'neutral'],
  PENDING: ['PDF on its way', 'info'],
  READY: ['PDF ready', 'ok'],
  FAILED: ['PDF failed', 'bad'],
};
/** Public page (11.3): green VALID, red REVOKED, amber EXPIRED; share statuses likewise. */
export const VERIFY_STATUS_CHIP: Record<VerifyCertificateStatus | VerifyShareStatus, Chip> = {
  VALID: ['Valid', 'ok'],
  REVOKED: ['Revoked', 'bad'],
  EXPIRED: ['Expired', 'warn'],
  CANCELLED: ['Cancelled', 'bad'],
  SUPERSEDED: ['Superseded', 'warn'],
  TRANSFERRED: ['Transferred', 'warn'],
};
/** `ResidentCertificateType.units[].reasonCode` → why a flat cannot request the type. */
export const CERTIFICATE_REASON_TEXT: Record<string, string> = {
  CERTIFICATE_TYPE_DISABLED: 'The society has switched this certificate off.',
  CERTIFICATE_NOT_ALLOWED: 'Only the owner of this flat can ask for it.',
  MEMBER_ENTRY_REQUIRED: 'This flat has no member in the register of members yet.',
  CERTIFICATE_REQUEST_OPEN: 'A request for this certificate is already open.',
  CERTIFICATE_BLOCKED_DUES: 'Clear the dues of this flat first.',
};
export const reasonText = (code: string | null) =>
  code ? (CERTIFICATE_REASON_TEXT[code] ?? DOCUMENTS_ERROR_TEXT[code] ?? 'Not available for this flat.') : '';

// ---------------------------------------------------------------- registers

export const MEMBER_CLASS_LABEL: Record<MemberClass, string> = {
  ORDINARY: 'Ordinary',
  JOINT: 'Joint',
  NOMINAL: 'Nominal',
};
export const MEMBER_STATUS_CHIP: Record<MemberEntryStatus, Chip> = {
  ACTIVE: ['Active', 'ok'],
  CEASED: ['Ceased', 'neutral'],
};
export const CESSATION_LABEL: Record<CessationReason, string> = {
  SOLD: 'Sold the flat',
  TRANSFERRED: 'Transferred',
  DECEASED: 'Deceased',
  RESIGNED: 'Resigned',
  EXPELLED: 'Expelled',
  DISQUALIFIED: 'Disqualified',
  CORRECTION: 'Correction of the register',
  OTHER: 'Other',
};
export const SHARE_TYPE_LABEL: Record<ShareCertificateType, string> = {
  ORIGINAL: 'Original',
  DUPLICATE: 'Duplicate',
  TRANSFER: 'On transfer',
};
export const SHARE_STATUS_CHIP: Record<ShareCertificateStatus, Chip> = {
  DRAFT: ['Draft', 'neutral'],
  PENDING_APPROVAL: ['Pending approval', 'info'],
  ISSUED: ['Issued', 'ok'],
  TRANSFERRED: ['Transferred', 'neutral'],
  SUPERSEDED: ['Superseded', 'neutral'],
  CANCELLED: ['Cancelled', 'bad'],
};
export const DUPLICATE_REASON_LABEL: Record<DuplicateReason, string> = {
  LOST: 'Lost',
  DAMAGED: 'Damaged',
  DEFACED: 'Defaced',
};
export const NOMINATION_STATUS_CHIP: Record<NominationStatus, Chip> = {
  ACTIVE: ['Active', 'ok'],
  SUPERSEDED: ['Superseded', 'neutral'],
  REVOKED: ['Revoked', 'bad'],
  EFFECTED: ['Effected', 'info'],
};
export const RELATIONSHIP_LABEL: Record<NomineeRelationship, string> = {
  SPOUSE: 'Spouse',
  SON: 'Son',
  DAUGHTER: 'Daughter',
  FATHER: 'Father',
  MOTHER: 'Mother',
  BROTHER: 'Brother',
  SISTER: 'Sister',
  OTHER: 'Other',
};
export const REGISTER_LABEL: Record<RegisterKind, string> = {
  MEMBERS: 'Register of members',
  SHARES: 'Share register',
  NOMINATIONS: 'Nomination register',
};
/** BR-23-43: nominee percentages (2 decimals) must add up to exactly 100.00; works in hundredths. */
export function nomineeTotal(percents: (number | string)[]): { total: string; ok: boolean } {
  const hundredths = percents.reduce<number>((s, p) => s + Math.round(Number(p || 0) * 100), 0);
  return { total: (hundredths / 100).toFixed(2), ok: hundredths === 10_000 };
}
/** BR-23-43: a nominee under 18 on the nomination date needs a guardian. */
export function isMinorOn(dateOfBirth: string | null | undefined, onDate: string): boolean {
  if (!dateOfBirth) return false;
  const [y, m, d] = dateOfBirth.split('-').map(Number);
  const [oy, om, od] = onDate.split('-').map(Number);
  const age = oy - y - (om < m || (om === m && od < d) ? 1 : 0);
  return age < 18;
}
/** "Shares 101 to 105". */
export const shareRange = (from: number | null, to: number | null) =>
  from == null || to == null ? '-' : from === to ? `Share ${from}` : `Shares ${from} to ${to}`;

// ---------------------------------------------------------------- rule book and violations

export const RULE_CATEGORY_LABEL: Record<RuleCategory, string> = {
  NOISE: 'Noise',
  PARKING: 'Parking',
  PETS: 'Pets',
  WASTE: 'Waste',
  COMMON_AREAS: 'Common areas',
  RENOVATION: 'Renovation',
  SAFETY: 'Safety',
  GENERAL: 'General',
};
export const RULE_STATUS_CHIP: Record<RuleStatus, Chip> = {
  DRAFT: ['Draft', 'neutral'],
  PUBLISHED: ['Published', 'ok'],
  SUPERSEDED: ['Superseded', 'neutral'],
  RETIRED: ['Retired', 'bad'],
};
export const VIOLATION_STATUS_CHIP: Record<ViolationStatus, Chip> = {
  REPORTED: ['Reported', 'neutral'],
  NOTICE_SENT: ['Notice sent', 'warn'],
  HEARING_SCHEDULED: ['Hearing scheduled', 'info'],
  WARNED: ['Warned', 'warn'],
  FINED: ['Fined', 'bad'],
  APPEAL_PENDING: ['Appeal pending', 'info'],
  WAIVED: ['Waived', 'ok'],
  DISMISSED: ['Dismissed', 'ok'],
  CLOSED: ['Closed', 'neutral'],
};
export const DECISION_LABEL: Record<ViolationDecision, string> = {
  WARN: 'Warning',
  FINE: 'Fine',
  DISMISS: 'Dismissed',
};
/** Step tracker of the violation detail (6.7): notice, response, hearing, decision, appeal, waiver. */
export const VIOLATION_STEPS = ['Reported', 'Notice', 'Response', 'Hearing', 'Decision', 'Appeal'] as const;
/** BR-23-55 preview: the multiplier of the highest escalation step at or below `offenceNo`. */
export function escalationPercent(steps: EscalationStep[], offenceNo: number): number {
  return (
    [...steps].filter(s => s.offenceNo <= offenceNo).sort((a, b) => b.offenceNo - a.offenceNo)[0]
      ?.multiplierPercent ?? 100
  );
}
/** BR-23-55 preview: base fine × multiplier, capped by the rule maximum and ₹10,000. */
export function escalatedFine(
  basePaise: number,
  steps: EscalationStep[],
  offenceNo: number,
  maxPaise: number,
) {
  const raw = Math.round((basePaise * escalationPercent(steps, offenceNo)) / 100);
  return Math.min(raw, maxPaise || 1_000_000, 1_000_000);
}

// ---------------------------------------------------------------- compliance

export const COMPLIANCE_CATEGORY_LABEL: Record<ComplianceCategory, string> = {
  LEGAL: 'Legal',
  FINANCIAL: 'Financial',
  SAFETY: 'Safety',
  INSURANCE: 'Insurance',
  OPERATIONS: 'Operations',
};
export const ITEM_TYPE_LABEL: Record<ComplianceItemType, string> = {
  AGM: 'Annual general meeting',
  STATUTORY_AUDIT: 'Statutory audit',
  ANNUAL_RETURN: 'Annual return',
  INCOME_TAX_RETURN: 'Income tax return',
  INSURANCE_RENEWAL: 'Insurance renewal',
  FIRE_NOC: 'Fire NOC',
  LIFT_LICENCE: 'Lift licence',
  PRESSURE_VESSEL: 'Pressure vessel',
  ELECTRICAL_INSPECTION: 'Electrical inspection',
  POLLUTION_CONSENT: 'Pollution consent',
  WATER_TANK_CLEANING: 'Water tank cleaning',
  PEST_CONTROL: 'Pest control',
  AMC_RENEWAL: 'AMC renewal',
  COMMITTEE_ELECTION: 'Committee election',
  OTHER: 'Other',
};
export const RECURRENCE_LABEL: Record<Recurrence, string> = {
  ONE_TIME: 'Once',
  MONTHLY: 'Every month',
  QUARTERLY: 'Every quarter',
  HALF_YEARLY: 'Every six months',
  YEARLY: 'Every year',
  FY_END_RELATIVE: 'After the financial year ends',
  SOURCE: 'From the linked record',
};
export const ITEM_STATUS_CHIP: Record<ComplianceItemStatus, Chip> = {
  ACTIVE: ['Active', 'ok'],
  PAUSED: ['Paused', 'warn'],
  CLOSED: ['Closed', 'neutral'],
};
/** Calendar colours (11.1): upcoming info, due amber, overdue red, completed green, not applicable grey. */
export const OCCURRENCE_STATUS_CHIP: Record<OccurrenceStatus, Chip> = {
  UPCOMING: ['Upcoming', 'info'],
  DUE: ['Due', 'warn'],
  OVERDUE: ['Overdue', 'bad'],
  COMPLETED: ['Completed', 'ok'],
  NOT_APPLICABLE: ['Not applicable', 'neutral'],
};
/** Escalation level 1 = Secretary told, 2 = Chairman told (BR-23-66). */
export const ESCALATION_LABEL: Record<number, string> = {
  0: '',
  1: 'Escalated to the Secretary',
  2: 'Escalated to the Chairman',
};
/** Health score tone (Premium tile). */
export const scoreTone = (score: number | null): Tone =>
  score == null ? 'neutral' : score >= 90 ? 'ok' : score >= 70 ? 'warn' : 'bad';

// ---------------------------------------------------------------- errors (section 12)

export const DOCUMENTS_ERROR_TEXT: Record<string, string> = {
  FOLDER_NOT_FOUND: 'This folder does not exist or you cannot see it.',
  DOCUMENT_NOT_FOUND: 'This document does not exist or you cannot see it.',
  CERTIFICATE_NOT_FOUND: 'No certificate matches this code.',
  RULE_NOT_FOUND: 'This rule has no published version.',
  NOT_FOUND: 'This record does not exist.',
  FOLDER_NAME_EXISTS: 'A folder with this name is already here.',
  FOLDER_NOT_EMPTY: 'Move or archive what is inside the folder first.',
  FOLDER_SYSTEM_PROTECTED: 'This is a standard folder: only who can see it can change.',
  LEGAL_HOLD_ACTIVE: 'A legal hold is on. Release it first.',
  DOCUMENT_SOURCE_MANAGED: 'This document is kept by another module and cannot be moved or archived here.',
  PACK_ALREADY_RUNNING: 'A pack is already being prepared. Wait for it to finish.',
  CERTIFICATE_REQUEST_OPEN: 'A request for this certificate and flat is already open.',
  ORDINARY_MEMBER_EXISTS: 'This flat already has an active ordinary member.',
  MEMBER_ALREADY_ACTIVE: 'This resident is already an active member for this flat.',
  SHARE_CERTIFICATE_EXISTS: 'This flat already has a live share certificate.',
  DUPLICATE_ALREADY_PENDING: 'A duplicate is already waiting for approval.',
  RULE_DRAFT_EXISTS: 'This rule already has a draft. Edit that one.',
  RULE_SYSTEM_PROTECTED: 'A standard rule cannot be retired or deleted.',
  APPEAL_ALREADY_FILED: 'An appeal has already been filed.',
  WAIVER_PENDING: 'A waiver is already waiting for approval.',
  DOCUMENT_PURGED: 'This document has been purged and can no longer be downloaded.',
  FOLDER_DEPTH_EXCEEDED: 'Folders go at most 4 levels deep.',
  FOLDER_CYCLE: 'A folder cannot move inside itself.',
  FOLDER_ROLES_INVALID: 'Pick roles of this society.',
  VERSION_LIMIT_REACHED: 'A document keeps at most 50 versions.',
  CERTIFICATE_TYPE_DISABLED: 'The society has switched this certificate off.',
  CERTIFICATE_NOT_ALLOWED: 'This person cannot ask for this certificate.',
  MEMBER_ENTRY_REQUIRED: 'This flat has no active ordinary member in the register.',
  CERTIFICATE_BLOCKED_DUES: 'The flat has dues to clear before this certificate.',
  INDEMNITY_REQUIRED: 'Attach the indemnity bond for a lost share certificate.',
  MEMBER_LINK_REQUIRED: 'The resident is not linked to this flat in the right way for this member class.',
  PRIMARY_MEMBER_REQUIRED: 'Choose which joint member becomes the ordinary member.',
  IMPORT_INVALID: 'Some rows are not valid. Nothing was imported.',
  NOMINATION_TOTAL_INVALID: 'The nominee shares must add up to 100 %.',
  NOMINEE_IS_MEMBER: 'A member cannot nominate themselves.',
  GUARDIAN_REQUIRED: 'A nominee under 18 needs a guardian.',
  FINE_AMOUNT_INVALID: 'The fine is outside the allowed amount.',
  RULE_NOT_FINEABLE: 'This rule does not allow fines.',
  NOTICE_REQUIRED: 'Send a show-cause notice before a fine.',
  NOTICE_PERIOD_RUNNING: 'Wait for the response or for the response date to pass.',
  HEARING_NOT_HELD: 'The hearing has not happened yet.',
  FIRST_OFFENCE_WARNING_ONLY: 'A first offence of this rule gets a warning, not a fine.',
  HEARING_DATE_INVALID: 'Pick a hearing time in the next 60 days.',
  APPEAL_WINDOW_CLOSED: 'The time to appeal has passed.',
  WAIVER_EXCEEDS_FINE: 'The waivers would come to more than the fine.',
  OWNER_NOT_ELIGIBLE: 'Pick an active staff member who can see the compliance calendar.',
  COMPLETION_DATE_INVALID:
    'The completion date cannot be in the future or more than a year before the due date.',
  EVIDENCE_REQUIRED: 'Attach the evidence (a certificate, receipt or report).',
  NO_BILL_TO: 'The flat has nobody to bill. Set the bill-to person first.',
  FILE_NOT_READY: 'The file is still being checked. Try again in a moment.',
  FILE_INFECTED: 'The file failed the virus check.',
  FILE_NOT_LINKABLE: 'This file cannot be used here. Upload it again.',
  USAGE_LIMIT_EXCEEDED: 'The storage in your plan is full.',
  MAKER_CHECKER_VIOLATION: 'Someone else has to approve this.',
  APPROVAL_ALREADY_PENDING: 'An approval is already pending.',
  STALE_VERSION: 'Someone else changed this. Reload and try again.',
  INVALID_STATE: 'This cannot be done in the current state.',
  RECURRENCE_INVALID:
    'This schedule needs a date: choose the first due date (or the months after the year end).',
  FEATURE_NOT_IN_PLAN: 'This is not part of your plan.',
  SOCIETY_SUSPENDED: 'The society is suspended. Changes are paused.',
  SOCIETY_CLOSED: 'The society is closed. Changes are not possible.',
  RATE_LIMITED: 'Too many tries. Wait a while and try again.',
};

/** `validUntil` / `nominees.1.sharePercent` → "Valid until" / "Nominee 2, share percent". */
export function fieldLabel(field: string): string {
  const parts = field.split(/[.[\]]+/).filter(Boolean);
  const last = parts.at(-1) ?? field;
  const rowAt = parts.findIndex(p => /^\d+$/.test(p));
  const w = last
    .replace(/(Paise|Ids?)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  const name = w.charAt(0).toUpperCase() + w.slice(1);
  if (rowAt < 0) return name;
  const list = parts[rowAt - 1] ?? 'row';
  const what =
    list === 'nominees' ? 'Nominee' : list === 'escalation' ? 'Step' : list === 'rows' ? 'Row' : 'Item';
  return `${what} ${Number(parts[rowAt]) + 1}, ${name.toLowerCase()}`;
}
const sentence = (m: string) => (/[.!?]$/.test(m) ? m : `${m}.`);
/** A free-text reason inside a sentence: trimmed and ending with a full stop. */
export const withStop = (m: string) => sentence(m.trim());
const rupees = (paise: number) => `₹${(paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export const documentsError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors
      .map(x => sentence(x.field ? `${fieldLabel(x.field)}: ${x.message}` : x.message))
      .join(' ');
  if (e.code === 'CERTIFICATE_BLOCKED_DUES') {
    // 8.5: errors[0].balancePaise
    const bal = Number((e.errors?.[0] as { balancePaise?: unknown } | undefined)?.balancePaise);
    if (Number.isFinite(bal) && bal > 0)
      return `${DOCUMENTS_ERROR_TEXT.CERTIFICATE_BLOCKED_DUES} Due now: ${rupees(bal)}.`;
  }
  // The stored file is gone (dev in-memory store after a restart): the server says why, so show its words.
  if (e.code === 'FILE_NOT_FOUND') return e.message || 'This file is no longer available.';
  return DOCUMENTS_ERROR_TEXT[e.code] ?? e.message;
};
/** The error as `ErrorState` shows it: readable, keeping the support reference (`requestId`, spec 11.4). */
export const plainDocumentsError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, documentsError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;
export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
export const isReauth = (e: unknown) => e instanceof ApiError && e.code === 'REAUTH_REQUIRED';
export const isNotFound = (e: unknown) => e instanceof ApiError && e.status === 404;
/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}

// ---------------------------------------------------------------- uploads (spec 2.4)

/** Purpose `DOCUMENT` (library, compliance evidence, indemnity bond, nomination form): any type, up to 50 MB. */
export const DOCUMENT_MAX_BYTES = 50 * 1024 * 1024;
/** Purpose `RULE_EVIDENCE`: photos, PDF or MP4 video, up to 25 MB, at most 5 per violation. */
export const RULE_EVIDENCE_ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,video/mp4';
export const RULE_EVIDENCE_MAX_BYTES = 25 * 1024 * 1024;
export const RULE_EVIDENCE_MAX_FILES = 5;
