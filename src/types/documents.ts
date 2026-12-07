/**
 * Module 23 (documents, registers and compliance) shapes. Enums are the `const` arrays of spec 23 section 7 and BE
 * `documents.constants.ts`; response shapes follow the BE RESPONSE CONTRACT (`society-management-be`
 * `src/modules/documents/README.md` section 3, `documents.types.ts`); request bodies follow spec section 8.
 * Instants are ISO 8601 UTC strings, dates `YYYY-MM-DD` (society local), money integer paise, percentages strings
 * with 2 decimals (`"60.00"`). Every detail carries `version`; PATCH and state actions send it back.
 */

// ---------------------------------------------------------------- shared

export interface Person {
  id: number;
  name: string;
}
export interface DownloadUrl {
  url: string;
  expiresAt: string | null;
  fileName: string | null;
  versionNo: number | null;
}
export interface Paged<T> {
  items: T[];
  pagination?: { page: number; limit: number; total: number; totalPages: number };
}
export type Ver = { version: number };
export type SortOrder = 'asc' | 'desc';
export interface PageQuery {
  page?: number;
  limit?: number;
  sortOrder?: SortOrder;
}

// ---------------------------------------------------------------- library enums (7.1-7.3)

export const ACCESS_MODES = ['COMMITTEE_ONLY', 'ROLES', 'ALL_MEMBERS', 'OWNERS_ONLY'] as const;
export type AccessMode = (typeof ACCESS_MODES)[number];
export const SYSTEM_FOLDER_KEYS = [
  'BYLAWS',
  'MEETINGS',
  'MINUTES_GENERAL',
  'MINUTES_COMMITTEE',
  'FINANCE',
  'AUDIT_REPORTS',
  'INSURANCE',
  'CONTRACTS',
  'LICENCES',
  'NOTICES',
  'COMPLIANCE',
  'GENERAL',
] as const;
export type SystemFolderKey = (typeof SYSTEM_FOLDER_KEYS)[number];
export const DOCUMENT_CATEGORIES = [
  'BYLAWS',
  'POLICY',
  'MINUTES',
  'AUDIT_REPORT',
  'FINANCIAL',
  'INSURANCE',
  'AMC',
  'LICENCE',
  'CONTRACT',
  'NOTICE',
  'CERTIFICATE',
  'REGISTER',
  'OTHER',
] as const;
export type DocumentCategory = (typeof DOCUMENT_CATEGORIES)[number];
export const DOCUMENT_STATUSES = ['ACTIVE', 'ARCHIVED', 'PURGED'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];
export const RETENTION_CLASSES = ['PERMANENT', 'YEARS_8', 'YEARS_3', 'NONE'] as const;
export type RetentionClass = (typeof RETENTION_CLASSES)[number];
/** BR-23-5: categories that need a financial year; categories that need validity dates with `documents.expiry_tracking`. */
export const FY_REQUIRED_CATEGORIES: readonly DocumentCategory[] = ['FINANCIAL', 'AUDIT_REPORT'];
export const VALIDITY_REQUIRED_CATEGORIES: readonly DocumentCategory[] = ['INSURANCE', 'LICENCE'];
export const VIEWER_CLASSES = ['STAFF', 'RESIDENT'] as const;
export type ViewerClass = (typeof VIEWER_CLASSES)[number];
export const PACK_KINDS = ['HANDOVER', 'AUDIT'] as const;
export type PackKind = (typeof PACK_KINDS)[number];
export const JOB_STATUSES = ['QUEUED', 'RUNNING', 'READY', 'FAILED'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

// ---------------------------------------------------------------- certificate enums (7.12, 7.14)

export const CERTIFICATE_TYPES = [
  'NOC_SALE',
  'NOC_RENT',
  'NOC_LOAN',
  'ADDRESS_PROOF',
  'NO_DUES',
  'MEMBERSHIP',
  'SHARE_DUPLICATE',
] as const;
export type CertificateType = (typeof CERTIFICATE_TYPES)[number];
/** BR-23-31: types allowed in bulk. */
export const BULK_CERTIFICATE_TYPES = ['NO_DUES', 'MEMBERSHIP', 'ADDRESS_PROOF'] as const;
export type BulkCertificateType = (typeof BULK_CERTIFICATE_TYPES)[number];
/** BR-23-17: owner-only types (`requesters` stays OWNER). */
export const OWNER_ONLY_CERTIFICATE_TYPES: readonly CertificateType[] = [
  'MEMBERSHIP',
  'SHARE_DUPLICATE',
  'NOC_SALE',
  'NOC_LOAN',
  'NOC_RENT',
];
export const DUES_POLICIES = ['REQUIRE_CLEAR', 'MENTION', 'IGNORE'] as const;
export type DuesPolicy = (typeof DUES_POLICIES)[number];
export const REQUESTERS = ['OWNER', 'OWNER_OR_TENANT'] as const;
export type Requesters = (typeof REQUESTERS)[number];
export type RequesterRole = 'OWNER' | 'TENANT';
export type RaisedBy = 'RESIDENT' | 'ADMIN';
export const CERTIFICATE_REQUEST_STATUSES = [
  'AWAITING_FEE',
  'PENDING_APPROVAL',
  'APPROVED',
  'ISSUED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
  'REVOKED',
] as const;
export type CertificateRequestStatus = (typeof CERTIFICATE_REQUEST_STATUSES)[number];
export const OPEN_REQUEST_STATUSES: readonly CertificateRequestStatus[] = [
  'AWAITING_FEE',
  'PENDING_APPROVAL',
];
export const PDF_STATUSES = ['NOT_APPLICABLE', 'PENDING', 'READY', 'FAILED'] as const;
export type PdfStatus = (typeof PDF_STATUSES)[number];

// ---------------------------------------------------------------- register enums (7.4-7.6)

export const MEMBER_CLASSES = ['ORDINARY', 'JOINT', 'NOMINAL'] as const;
export type MemberClass = (typeof MEMBER_CLASSES)[number];
export const MEMBER_ENTRY_STATUSES = ['ACTIVE', 'CEASED'] as const;
export type MemberEntryStatus = (typeof MEMBER_ENTRY_STATUSES)[number];
export const CESSATION_REASONS = [
  'SOLD',
  'TRANSFERRED',
  'DECEASED',
  'RESIGNED',
  'EXPELLED',
  'DISQUALIFIED',
  'CORRECTION',
  'OTHER',
] as const;
export type CessationReason = (typeof CESSATION_REASONS)[number];
export const MEMBER_ENTRY_SOURCES = ['MANUAL', 'IMPORT', 'TRANSFER'] as const;
export type MemberEntrySource = (typeof MEMBER_ENTRY_SOURCES)[number];
export const SHARE_CERTIFICATE_TYPES = ['ORIGINAL', 'DUPLICATE', 'TRANSFER'] as const;
export type ShareCertificateType = (typeof SHARE_CERTIFICATE_TYPES)[number];
export const SHARE_CERTIFICATE_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'ISSUED',
  'TRANSFERRED',
  'SUPERSEDED',
  'CANCELLED',
] as const;
export type ShareCertificateStatus = (typeof SHARE_CERTIFICATE_STATUSES)[number];
export const DUPLICATE_REASONS = ['LOST', 'DAMAGED', 'DEFACED'] as const;
export type DuplicateReason = (typeof DUPLICATE_REASONS)[number];
export const SHARE_ACTIONS = ['ISSUE', 'DUPLICATE', 'CANCEL'] as const;
export type ShareAction = (typeof SHARE_ACTIONS)[number];
export const NOMINEE_RELATIONSHIPS = [
  'SPOUSE',
  'SON',
  'DAUGHTER',
  'FATHER',
  'MOTHER',
  'BROTHER',
  'SISTER',
  'OTHER',
] as const;
export type NomineeRelationship = (typeof NOMINEE_RELATIONSHIPS)[number];
export const NOMINATION_STATUSES = ['ACTIVE', 'SUPERSEDED', 'REVOKED', 'EFFECTED'] as const;
export type NominationStatus = (typeof NOMINATION_STATUSES)[number];
export const REGISTER_KINDS = ['MEMBERS', 'SHARES', 'NOMINATIONS'] as const;
export type RegisterKind = (typeof REGISTER_KINDS)[number];
export const EXPORT_FORMATS = ['CSV', 'XLSX', 'PDF'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

// ---------------------------------------------------------------- rule book enums (7.10, 7.11)

export const RULE_CATEGORIES = [
  'NOISE',
  'PARKING',
  'PETS',
  'WASTE',
  'COMMON_AREAS',
  'RENOVATION',
  'SAFETY',
  'GENERAL',
] as const;
export type RuleCategory = (typeof RULE_CATEGORIES)[number];
export const RULE_STATUSES = ['DRAFT', 'PUBLISHED', 'SUPERSEDED', 'RETIRED'] as const;
export type RuleStatus = (typeof RULE_STATUSES)[number];
export const VIOLATION_SOURCES = ['ADMIN', 'SYSTEM'] as const;
export type ViolationSource = (typeof VIOLATION_SOURCES)[number];
export const VIOLATION_STATUSES = [
  'REPORTED',
  'NOTICE_SENT',
  'HEARING_SCHEDULED',
  'WARNED',
  'FINED',
  'APPEAL_PENDING',
  'WAIVED',
  'DISMISSED',
  'CLOSED',
] as const;
export type ViolationStatus = (typeof VIOLATION_STATUSES)[number];
export const OPEN_VIOLATION_STATUSES: readonly ViolationStatus[] = [
  'REPORTED',
  'NOTICE_SENT',
  'HEARING_SCHEDULED',
];
export const VIOLATION_DECISIONS = ['WARN', 'FINE', 'DISMISS'] as const;
export type ViolationDecision = (typeof VIOLATION_DECISIONS)[number];
/** Stored outcome of an appeal (response) … */
export const APPEAL_OUTCOMES = ['REJECTED', 'ALLOWED'] as const;
export type AppealOutcome = (typeof APPEAL_OUTCOMES)[number];
/** … and the verb the appeal-decision body sends (8.9). */
export type AppealVerdict = 'REJECT' | 'ALLOW';

// ---------------------------------------------------------------- compliance enums (7.7-7.9)

export const COMPLIANCE_CATEGORIES = ['LEGAL', 'FINANCIAL', 'SAFETY', 'INSURANCE', 'OPERATIONS'] as const;
export type ComplianceCategory = (typeof COMPLIANCE_CATEGORIES)[number];
export const COMPLIANCE_ITEM_TYPES = [
  'AGM',
  'STATUTORY_AUDIT',
  'ANNUAL_RETURN',
  'INCOME_TAX_RETURN',
  'INSURANCE_RENEWAL',
  'FIRE_NOC',
  'LIFT_LICENCE',
  'PRESSURE_VESSEL',
  'ELECTRICAL_INSPECTION',
  'POLLUTION_CONSENT',
  'WATER_TANK_CLEANING',
  'PEST_CONTROL',
  'AMC_RENEWAL',
  'COMMITTEE_ELECTION',
  'OTHER',
] as const;
export type ComplianceItemType = (typeof COMPLIANCE_ITEM_TYPES)[number];
export const RECURRENCES = [
  'ONE_TIME',
  'MONTHLY',
  'QUARTERLY',
  'HALF_YEARLY',
  'YEARLY',
  'FY_END_RELATIVE',
  'SOURCE',
] as const;
export type Recurrence = (typeof RECURRENCES)[number];
/** Recurrences a person may choose (`SOURCE` is set only by other modules). */
export const USER_RECURRENCES = RECURRENCES.filter(r => r !== 'SOURCE') as Exclude<Recurrence, 'SOURCE'>[];
export const COMPLIANCE_ITEM_STATUSES = ['ACTIVE', 'PAUSED', 'CLOSED'] as const;
export type ComplianceItemStatus = (typeof COMPLIANCE_ITEM_STATUSES)[number];
export const OCCURRENCE_STATUSES = ['UPCOMING', 'DUE', 'OVERDUE', 'COMPLETED', 'NOT_APPLICABLE'] as const;
export type OccurrenceStatus = (typeof OCCURRENCE_STATUSES)[number];
export const OPEN_OCCURRENCE_STATUSES: readonly OccurrenceStatus[] = ['UPCOMING', 'DUE', 'OVERDUE'];

// ---------------------------------------------------------------- 3.1 library

export interface FolderNode {
  id: number;
  parentId: number | null;
  name: string;
  description: string | null;
  systemKey: SystemFolderKey | null;
  accessMode: AccessMode;
  roleKeys: string[] | null;
  depth: number;
  sortOrder: number;
  legalHold: boolean;
  legalHoldReason: string | null;
  legalHoldAt: string | null;
  documentCount: number;
  canManage: boolean;
  version: number;
  children: FolderNode[];
}
export interface CurrentVersionBrief {
  versionNo: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}
export interface DocumentListItem {
  id: number;
  folderId: number;
  folderName: string;
  title: string;
  category: DocumentCategory;
  tags: string[];
  documentNo: string | null;
  financialYear: string | null;
  validFrom: string | null;
  validUntil: string | null;
  status: DocumentStatus;
  versionCount: number;
  currentVersion: CurrentVersionBrief | null;
  legalHold: boolean;
  retentionClass: RetentionClass;
  sourceManaged: boolean;
  createdAt: string;
  updatedAt: string;
  version: number;
}
export interface DocumentVersionView {
  versionNo: number;
  fileId: number;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string | null;
  changeNote: string | null;
  restoredFromVersionNo: number | null;
  isCurrent: boolean;
  purged: boolean;
  createdAt: string;
  createdBy: Person | null;
}
export interface DocumentDetail extends DocumentListItem {
  description: string | null;
  archivedAt: string | null;
  archiveReason: string | null;
  purgedAt: string | null;
  retainUntil: string | null;
  legalHoldReason: string | null;
  legalHoldAt: string | null;
  legalHoldBy: Person | null;
  heldByFolder: { id: number; name: string } | null;
  source: { module: string; type: string; id: number } | null;
  createdBy: Person | null;
  versions: DocumentVersionView[];
}
export interface AccessLogRow {
  at: string;
  userId: number | null;
  userName: string | null;
  viewerClass: ViewerClass;
  versionNo: number;
}
export interface StorageView {
  usedBytes: number;
  limitBytes: number | null;
  percent: number | null;
  warnPercent: number;
  byPurpose: { purpose: string; bytes: number }[];
  byCategory: { category: DocumentCategory; bytes: number }[];
}
export type ExpiringDocument = DocumentListItem & { daysLeft: number };
export interface PackView {
  id: number;
  kind: PackKind;
  status: JobStatus;
  financialYears: string[] | null;
  documentCount: number | null;
  fileId: number | null;
  url: string | null;
  expiresAt: string | null;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
}
export interface ResidentDocumentItem {
  id: number;
  title: string;
  category: DocumentCategory;
  financialYear: string | null;
  folderId: number;
  folderName: string;
  versionNo: number;
  versionDate: string;
  updatedAt: string;
}

// library requests (8.3, 8.4)
export interface FolderInput {
  parentId?: number | null;
  name: string;
  description?: string;
  accessMode?: AccessMode;
  roleKeys?: string[];
}
export interface FolderPatch extends Partial<FolderInput> {
  version: number;
  sortOrder?: number;
}
export interface HoldInput {
  reason: string;
}
export type DocumentSortBy = 'createdAt' | 'title' | 'validUntil' | 'financialYear';
export interface DocumentListQuery extends PageQuery {
  folderId?: number;
  category?: DocumentCategory;
  status?: DocumentStatus;
  financialYear?: string;
  expiringInDays?: number;
  tag?: string;
  q?: string;
  sortBy?: DocumentSortBy;
}
export interface DocumentInput {
  folderId: number;
  title: string;
  category: DocumentCategory;
  description?: string;
  tags?: string[];
  documentNo?: string;
  financialYear?: string;
  validFrom?: string;
  validUntil?: string;
  fileId: number;
  changeNote?: string;
}
export interface DocumentPatch {
  version: number;
  title?: string;
  category?: DocumentCategory;
  description?: string | null;
  tags?: string[];
  documentNo?: string | null;
  financialYear?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  folderId?: number;
}
export interface VersionInput {
  version: number;
  fileId: number;
  changeNote?: string;
  validFrom?: string;
  validUntil?: string;
}
export interface RestoreInput {
  version: number;
  changeNote?: string;
}
export interface ArchiveInput {
  version: number;
  reason: string;
}
export interface DownloadQuery {
  versionNo?: number;
  disposition?: 'inline' | 'attachment';
}
export interface PackInput {
  kind: PackKind;
  financialYears?: string[];
}
export interface ResidentDocumentQuery {
  folderId?: number;
  q?: string;
  page?: number;
  limit?: number;
}

// ---------------------------------------------------------------- 3.2 certificates

export interface CertificateTypeView {
  certificateType: CertificateType;
  label: string;
  enabled: boolean;
  feePaise: number;
  duesPolicy: DuesPolicy;
  requesters: Requesters;
  validityDays: number | null;
  templateVersion: number;
  needsRegisters: boolean;
}
export interface ResidentCertificateUnit {
  unitId: number;
  unitLabel: string;
  allowed: boolean;
  reasonCode: string | null;
}
export interface ResidentCertificateType {
  certificateType: CertificateType;
  label: string;
  feePaise: number;
  validityDays: number | null;
  blocksOnDues: boolean;
  units: ResidentCertificateUnit[];
}
export interface CertificateRequestItem {
  id: number;
  unitId: number;
  unitLabel: string;
  certificateType: CertificateType;
  typeLabel: string;
  status: CertificateRequestStatus;
  /** Admin only (null on `/me`). */
  requesterResidentId: number | null;
  requesterName: string;
  requesterRole: RequesterRole;
  raisedBy: RaisedBy;
  purposeText: string | null;
  details: Record<string, unknown>;
  duesPolicy: DuesPolicy;
  /** Admin only (null on `/me`). */
  duesBalancePaise: number | null;
  feePaise: number;
  feeInvoiceId: number | null;
  feeInvoiceNo: string | null;
  /** Status of the fee invoice (`PAID` before the fee-sync job moves the request on); absent from older APIs. */
  feeInvoiceStatus?: string | null;
  feePaidAt: string | null;
  certificateNo: string | null;
  issuedOn: string | null;
  validUntil: string | null;
  pdfStatus: PdfStatus;
  /** Admin only (null on `/me`). */
  verifyCode: string | null;
  shareCertificateId: number | null;
  revokedAt: string | null;
  createdAt: string;
  version: number;
}
export interface CertificateTimelineEvent {
  at: string;
  status: string;
  note: string | null;
}
export interface CertificateRequestDetail extends CertificateRequestItem {
  decisionNote: string | null;
  revokeReason: string | null;
  feeWaiveReason: string | null;
  cancelledAt: string | null;
  approval: { id: number; status: string } | null;
  timeline: CertificateTimelineEvent[];
  canCancel: boolean;
  canDownload: boolean;
}
export interface BulkCertificateResult {
  created: { unitId: number; id: number }[];
  failed: { unitId: number; code: string; message: string }[];
}
export type VerifyCertificateStatus = 'VALID' | 'REVOKED' | 'EXPIRED';
export type VerifyShareStatus = 'VALID' | 'CANCELLED' | 'SUPERSEDED' | 'TRANSFERRED';
export type VerifyResult =
  | {
      kind: 'CERTIFICATE';
      societyName: string;
      certificateNo: string;
      certificateType: CertificateType;
      typeLabel: string;
      unitLabel: string;
      holderNameMasked: string;
      issuedOn: string;
      validUntil: string | null;
      status: VerifyCertificateStatus;
      revokedOn: string | null;
      pdfSha256: string | null;
    }
  | {
      kind: 'SHARE';
      societyName: string;
      certificateNo: string;
      shareCount: number;
      unitLabel: string;
      holderNameMasked: string;
      issuedOn: string;
      status: VerifyShareStatus;
      pdfSha256: string | null;
    };

/** 8.5 `details` by type (BR-23-18); keys exactly as the spec. */
export interface CertificateDetailsByType {
  NOC_SALE: { buyerName: string; expectedSaleDate?: string; remarks?: string };
  NOC_RENT: {
    tenantName: string;
    tenantMobile?: string;
    startDate: string;
    endDate: string;
    remarks?: string;
  };
  NOC_LOAN: { lenderName: string; loanAmountPaise: number; loanPurpose?: string };
  ADDRESS_PROOF: { addressUse: string };
  NO_DUES: { asOnDate?: string };
  MEMBERSHIP: { membershipUse?: string };
  SHARE_DUPLICATE: { shareCertificateId?: number; reason: DuplicateReason; indemnityFileId?: number };
}
export type CertificateDetails = CertificateDetailsByType[CertificateType];
export interface CertificateRequestInput {
  unitId: number;
  certificateType: CertificateType;
  /** Admin (on behalf) only. */
  requesterResidentId?: number;
  purposeText?: string;
  details: CertificateDetails | Record<string, unknown>;
}
export type CertificateSortBy = 'createdAt' | 'issuedOn' | 'certificateNo';
export interface CertificateRequestQuery extends PageQuery {
  status?: CertificateRequestStatus | CertificateRequestStatus[];
  certificateType?: CertificateType;
  unitId?: number;
  from?: string;
  to?: string;
  q?: string;
  sortBy?: CertificateSortBy;
}
/** `GET /me/certificate-requests`: page, limit and filters only (no sort keys). */
export interface MyCertificateQuery {
  status?: CertificateRequestStatus | CertificateRequestStatus[];
  unitId?: number;
  page?: number;
  limit?: number;
}
export interface CancelInput {
  version?: number;
  reason?: string;
}
export interface BulkCertificateInput {
  certificateType: BulkCertificateType;
  unitIds: number[];
  purposeText?: string;
}
/** One row of setting `certificates.config` (7.14, BR-23-17). */
export interface CertificateTypeConfig {
  enabled: boolean;
  feePaise: number;
  duesPolicy: DuesPolicy;
  requesters: Requesters;
  validityDays: number | null;
}
export type CertificatesConfig = Record<CertificateType, CertificateTypeConfig>;

// ---------------------------------------------------------------- 3.3 registers and share certificates

export interface MemberEntryView {
  id: number;
  registerNo: number;
  unitId: number;
  unitLabel: string;
  residentId: number;
  memberName: string;
  fatherOrSpouseName: string | null;
  address: string;
  occupation: string | null;
  memberClass: MemberClass;
  admissionDate: string;
  entryDate: string;
  admissionResolutionNo: string | null;
  entranceFeePaise: number;
  sharesHeld: number;
  shareNoFrom: number | null;
  shareNoTo: number | null;
  amountPaidPaise: number;
  shareCertificate: { id: number; certificateNo: string | null; status: ShareCertificateStatus } | null;
  status: MemberEntryStatus;
  ceasedOn: string | null;
  cessationReason: CessationReason | null;
  sourceType: MemberEntrySource;
  ownershipTransferId: number | null;
  notes: string | null;
  nomineeNames: string[];
  createdAt: string;
  version: number;
}
export interface NomineeView {
  id: number;
  seqNo: number;
  nomineeName: string;
  relationship: NomineeRelationship;
  nomineeDateOfBirth: string | null;
  nomineeAddress: string;
  /** Masked (`******3210`) without `residents.contacts.view` (BR-23-45). */
  nomineeMobile: string | null;
  sharePercent: string;
  guardianName: string | null;
}
export interface NominationSetView {
  setNo: number;
  status: NominationStatus;
  nominationDate: string;
  witnessName: string | null;
  formFileId: number | null;
  revokedOn: string | null;
  revokeReason: string | null;
  effectedOn: string | null;
  nominees: NomineeView[];
}
export interface MemberEntryDetail extends MemberEntryView {
  nominationSets: NominationSetView[];
}
export interface CeaseResult {
  ceased: MemberEntryView;
  promoted: MemberEntryView | null;
}
export interface ImportRowError {
  row: number;
  field: string;
  code: string;
  message: string;
}
export type ImportResult =
  | { dryRun: true; valid: number; invalid: number; errors: ImportRowError[] }
  | { dryRun: false; imported: number; entryIds: number[] };
export interface RegisterExportView {
  id: number;
  register: RegisterKind;
  format: ExportFormat;
  asOn: string | null;
  status: JobStatus;
  url: string | null;
  expiresAt: string | null;
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
}
export interface ShareHolderView {
  registerEntryId: number;
  residentId: number;
  name: string;
  memberClass: MemberClass;
}
export interface ShareCertificateView {
  id: number;
  unitId: number;
  unitLabel: string;
  certificateType: ShareCertificateType;
  certificateNo: string | null;
  status: ShareCertificateStatus;
  holders: ShareHolderView[];
  holderNames: string;
  sharesCount: number;
  shareNoFrom: number;
  shareNoTo: number;
  faceValuePaise: number;
  totalValuePaise: number;
  paidUpPaise: number;
  issueDate: string | null;
  pendingAction: ShareAction | null;
  pdfStatus: PdfStatus;
  createdAt: string;
  version: number;
}
export type CertRef = { id: number; certificateNo: string | null } | null;
export interface ShareCertificateDetail extends ShareCertificateView {
  duplicateOf: CertRef;
  previousCertificate: CertRef;
  supersededBy: CertRef;
  duplicateReason: DuplicateReason | null;
  indemnityFileId: number | null;
  supersededOn: string | null;
  transferredOn: string | null;
  endorsementText: string | null;
  cancelledOn: string | null;
  cancelReason: string | null;
  approvalRequestId: number | null;
  decisionNote: string | null;
  verifyCode: string | null;
  ownershipTransferId: number | null;
}
export interface MyMembershipUnit {
  unitId: number;
  unitLabel: string;
  entry: {
    id: number;
    registerNo: number;
    memberName: string;
    memberClass: MemberClass;
    admissionDate: string;
    sharesHeld: number;
    shareNoFrom: number | null;
    shareNoTo: number | null;
    status: MemberEntryStatus;
  } | null;
  shareCertificate: {
    id: number;
    certificateNo: string | null;
    certificateType: ShareCertificateType;
    holderNames: string;
    sharesCount: number;
    shareNoFrom: number;
    shareNoTo: number;
    issueDate: string | null;
    pdfReady: boolean;
  } | null;
  nominationsCount: number;
  activeNominationSetNo: number | null;
}
export interface MyMembershipView {
  units: MyMembershipUnit[];
}

// register requests (8.6, 8.7)
export type MemberSortBy = 'registerNo' | 'memberName' | 'admissionDate';
export interface MemberListQuery extends PageQuery {
  unitId?: number;
  status?: MemberEntryStatus;
  memberClass?: MemberClass;
  asOn?: string;
  q?: string;
  sortBy?: MemberSortBy;
}
export interface MemberInput {
  unitId: number;
  residentId: number;
  memberClass: MemberClass;
  fatherOrSpouseName?: string;
  address?: string;
  occupation?: string;
  admissionDate: string;
  entryDate?: string;
  admissionResolutionNo?: string;
  entranceFeePaise?: number;
  sharesHeld?: number;
  shareNoFrom?: number;
  shareNoTo?: number;
  amountPaidPaise?: number;
  notes?: string;
}
/** BR-23-33: only these fields can be corrected. */
export interface MemberPatch {
  version: number;
  fatherOrSpouseName?: string | null;
  occupation?: string | null;
  address?: string;
  notes?: string | null;
  entranceFeePaise?: number;
  admissionResolutionNo?: string | null;
}
export interface CeaseInput {
  version: number;
  ceasedOn: string;
  cessationReason: CessationReason;
  promoteEntryId?: number;
  notes?: string;
}
export interface MemberImportRow {
  unitId?: number;
  unitLabel?: string;
  residentId?: number;
  residentName?: string;
  memberClass: MemberClass;
  admissionDate: string;
  registerNo?: number;
  [field: string]: unknown;
}
export interface MemberImportInput {
  dryRun: boolean;
  rows: MemberImportRow[];
}
export interface NomineeInput {
  nomineeName: string;
  relationship: NomineeRelationship;
  nomineeDateOfBirth?: string;
  nomineeAddress: string;
  nomineeMobile?: string;
  sharePercent: number;
  guardianName?: string;
}
export interface NominationInput {
  nominationDate: string;
  nominees: NomineeInput[];
  witnessName?: string;
  formFileId?: number;
}
export interface RegisterExportInput {
  register: RegisterKind;
  format: ExportFormat;
  asOn?: string;
}
export type ShareSortBy = 'shareNoFrom' | 'issueDate' | 'certificateNo';
export interface ShareListQuery extends PageQuery {
  status?: ShareCertificateStatus | ShareCertificateStatus[];
  unitId?: number;
  certificateType?: ShareCertificateType;
  q?: string;
  sortBy?: ShareSortBy;
}
export interface ShareInput {
  unitId: number;
  holders?: number[];
  sharesCount?: number;
  faceValuePaise?: number;
  paidUpPaise?: number;
  issueDate?: string;
}
export interface SharePatch {
  version: number;
  holders?: number[];
  sharesCount?: number;
  paidUpPaise?: number;
  issueDate?: string;
}
export interface DuplicateInput {
  reason: DuplicateReason;
  indemnityFileId?: number;
}
export interface ShareCancelInput {
  version: number;
  reason: string;
}

// ---------------------------------------------------------------- 3.4 rule book and violations

export interface EscalationStep {
  offenceNo: number;
  multiplierPercent: number;
}
export interface RuleSummary {
  ruleKey: string;
  title: string;
  category: RuleCategory;
  isSystem: boolean;
  latestVersionNo: number;
  latestStatus: RuleStatus;
  published: { id: number; versionNo: number; effectiveFrom: string; version: number } | null;
  draft: { id: number; versionNo: number; version: number } | null;
  openViolations: number;
}
export interface RuleHistoryRow {
  id: number;
  versionNo: number;
  status: RuleStatus;
  effectiveFrom: string | null;
  publishedAt: string | null;
  retiredAt: string | null;
}
export interface RuleView {
  id: number;
  ruleKey: string;
  versionNo: number;
  title: string;
  category: RuleCategory;
  body: string;
  status: RuleStatus;
  effectiveFrom: string | null;
  publishedAt: string | null;
  publishedBy: Person | null;
  retiredAt: string | null;
  retireReason: string | null;
  isFineable: boolean;
  defaultFinePaise: number;
  maxFinePaise: number;
  firstOffenceWarning: boolean;
  escalation: EscalationStep[];
  requiresAck: boolean;
  ackNoticeId: number | null;
  bylawRef: string | null;
  resolutionRef: string | null;
  isSystem: boolean;
  createdBy: Person | null;
  createdAt: string;
  updatedAt: string;
  version: number;
  history: RuleHistoryRow[];
}
export interface AckSummary {
  noticeId: number | null;
  audience: number;
  acknowledged: number;
  percent: string;
}
export interface MyRule {
  id: number;
  ruleKey: string;
  versionNo: number;
  title: string;
  category: RuleCategory;
  body: string;
  effectiveFrom: string | null;
  isFineable: boolean;
  defaultFinePaise: number;
  requiresAck: boolean;
  noticeId: number | null;
  acknowledgedAt: string | null;
}
export interface MyRuleBook {
  rules: MyRule[];
  /** Only with `documents.bylaws_library`. */
  bylaws: { folderId: number; documents: { id: number; title: string; versionDate: string }[] } | null;
}
export interface EvidenceFile {
  fileId: number;
  name: string;
  contentType: string;
}
export interface ViolationRuleRef {
  id: number;
  ruleKey: string;
  versionNo: number;
  title: string;
  isFineable: boolean;
  maxFinePaise: number;
}
/** Admin view. List rows leave `noticeMessage`, `responseText`, `appealText` and `evidence` out (null / []). */
export interface ViolationView {
  id: number;
  unitId: number;
  unitLabel: string;
  offenderResidentId: number | null;
  offenderName: string | null;
  rule: ViolationRuleRef;
  source: ViolationSource;
  refType: string | null;
  refId: number | null;
  status: ViolationStatus;
  occurredOn: string;
  description: string;
  location: string | null;
  reportedBy: Person | null;
  reportedAt: string;
  evidence: EvidenceFile[];
  noticeIssuedAt: string | null;
  noticeMessage: string | null;
  responseDueOn: string | null;
  responseText: string | null;
  respondedAt: string | null;
  hearingAt: string | null;
  hearingVenue: string | null;
  offenceNo: number | null;
  /** The offence number a decision would record now (sent while undecided; absent from older APIs). */
  suggestedOffenceNo?: number;
  /** Null when the rule is not fineable or the first offence gets a warning. */
  suggestedFinePaise: number | null;
  isRepeatOffender: boolean;
  decision: ViolationDecision | null;
  decidedOn: string | null;
  decidedBy: Person | null;
  decisionNote: string | null;
  baseFinePaise: number | null;
  multiplierPercent: number | null;
  finePaise: number | null;
  waivedPaise: number;
  waivedPercent: string | null;
  invoiceId: number | null;
  invoiceNo: string | null;
  fineDueOn: string | null;
  appealUntil: string | null;
  appealFiledAt: string | null;
  appealText: string | null;
  appealOutcome: AppealOutcome | null;
  appealDecidedAt: string | null;
  approval: { id: number; status: string } | null;
  closedAt: string | null;
  createdAt: string;
  version: number;
}
/** BR-23-60: never the reporter, the decider, the source record or the suggested fine. */
export type ResidentViolationView = Omit<
  ViolationView,
  'reportedBy' | 'decidedBy' | 'refType' | 'refId' | 'suggestedFinePaise' | 'suggestedOffenceNo' | 'approval'
> & { canRespond: boolean; canAppeal: boolean };

// rule book requests (8.8, 8.9)
export interface RuleInput {
  ruleKey: string;
  title: string;
  category: RuleCategory;
  body: string;
  isFineable: boolean;
  defaultFinePaise?: number;
  maxFinePaise?: number;
  firstOffenceWarning?: boolean;
  escalation?: EscalationStep[];
  requiresAck?: boolean;
  bylawRef?: string;
  resolutionRef?: string;
}
export type RulePatch = Partial<Omit<RuleInput, 'ruleKey'>> & { version: number };
export interface RuleListQuery extends PageQuery {
  status?: RuleStatus;
  category?: RuleCategory;
  ruleKey?: string;
  q?: string;
}
export interface PublishRuleInput {
  version: number;
  effectiveFrom?: string;
}
export interface RetireInput {
  reason: string;
}
export type ViolationSortBy = 'reportedAt' | 'occurredOn' | 'status';
export interface ViolationListQuery extends PageQuery {
  status?: ViolationStatus | ViolationStatus[];
  unitId?: number;
  ruleKey?: string;
  from?: string;
  to?: string;
  isRepeatOffender?: boolean;
  sortBy?: ViolationSortBy;
}
export interface ViolationInput {
  unitId: number;
  ruleKey: string;
  occurredOn: string;
  description: string;
  location?: string;
  offenderResidentId?: number;
  evidenceFileIds?: number[];
}
export interface ViolationPatch {
  version: number;
  occurredOn?: string;
  description?: string;
  location?: string | null;
  offenderResidentId?: number | null;
  evidenceFileIds?: number[];
}
export interface NoticeInput {
  message: string;
  responseDueOn?: string;
}
export interface ResponseInput {
  text: string;
}
export interface HearingInput {
  hearingAt: string;
  hearingVenue?: string;
}
export interface DecisionInput {
  version: number;
  decision: ViolationDecision;
  finePaise?: number;
  decisionNote?: string;
}
export interface AppealInput {
  text: string;
}
export interface AppealDecisionInput {
  version: number;
  outcome: AppealVerdict;
  waivePercent?: number;
  note?: string;
}
export interface WaiveInput {
  waivePercent: number;
  reason: string;
}

// ---------------------------------------------------------------- 3.5 compliance

export interface ComplianceTemplateView {
  templateKey: string;
  title: string;
  itemType: ComplianceItemType;
  category: ComplianceCategory;
  recurrence: Recurrence;
  relativeMonths: number | null;
  relativeDays: number | null;
  leadDays: number;
  reminderDays: number[];
  evidenceRequired: boolean;
  needsAnchor: boolean;
  guidance: string;
  verifyLocally: boolean;
  disclaimer: string;
}
export interface NextOccurrenceBrief {
  id: number;
  dueDate: string;
  status: OccurrenceStatus;
  periodLabel: string;
}
export interface ComplianceItemView {
  id: number;
  templateKey: string | null;
  title: string;
  category: ComplianceCategory;
  itemType: ComplianceItemType;
  recurrence: Recurrence;
  anchorDate: string | null;
  relativeMonths: number | null;
  relativeDays: number | null;
  leadDays: number;
  reminderDays: number[];
  evidenceRequired: boolean;
  owner: Person | null;
  backup: Person | null;
  guidance: string | null;
  verifyLocally: boolean;
  source: { module: string; type: string; id: number; reference: string | null } | null;
  status: ComplianceItemStatus;
  closedAt: string | null;
  nextOccurrence: NextOccurrenceBrief | null;
  openCount: number;
  /** Custom item (no template, no source) that is not CLOSED (BE 23.5 C3). */
  canClose: boolean;
  createdAt: string;
  version: number;
}
export interface OccurrenceView {
  id: number;
  itemId: number;
  itemTitle: string;
  itemType: ComplianceItemType;
  category: ComplianceCategory;
  dueDate: string;
  periodLabel: string;
  status: OccurrenceStatus;
  daysLeft: number;
  completedOn: string | null;
  completedBy: Person | null;
  completionNote: string | null;
  certificateNo: string | null;
  validUntil: string | null;
  evidenceDocumentId: number | null;
  notApplicableReason: string | null;
  closedBySource: boolean;
  escalationLevel: number;
  owner: Person | null;
  /** The item needs evidence files to complete (BE 23.5 C4). */
  evidenceRequired: boolean;
  canComplete: boolean;
  createdAt: string;
  version: number;
}
export interface ComplianceItemDetail extends ComplianceItemView {
  occurrences: OccurrenceView[];
}
export interface ComplianceSummary {
  upcoming: number;
  due: number;
  overdue: number;
  completedLast365: number;
  /** Null without `documents.compliance_health_score`. */
  score: number | null;
  scoreBreakdown: { eligible: number; onTime: number; late: number } | null;
  nextDue: OccurrenceView[];
}

// compliance requests (8.10)
export interface ComplianceItemInput {
  templateKey?: string;
  title: string;
  category: ComplianceCategory;
  itemType: ComplianceItemType;
  recurrence: Exclude<Recurrence, 'SOURCE'>;
  anchorDate?: string;
  relativeMonths?: number;
  relativeDays?: number;
  leadDays?: number;
  reminderDays?: number[];
  evidenceRequired?: boolean;
  ownerUserId?: number | null;
  backupUserId?: number | null;
  guidance?: string;
}
export type ComplianceItemPatch = Partial<ComplianceItemInput> & { version: number };
export interface ItemStateInput {
  version: number;
  reason?: string;
}
export interface ComplianceItemQuery extends PageQuery {
  status?: ComplianceItemStatus;
  category?: ComplianceCategory;
  itemType?: ComplianceItemType;
  q?: string;
}
export interface OccurrenceQuery extends PageQuery {
  status?: OccurrenceStatus | OccurrenceStatus[];
  category?: ComplianceCategory;
  itemId?: number;
  from?: string;
  to?: string;
  ownerUserId?: number;
  sortBy?: 'dueDate';
}
export interface CompleteInput {
  version: number;
  completedOn: string;
  evidenceFileIds?: number[];
  certificateNo?: string;
  validUntil?: string;
  note?: string;
}
export interface NotApplicableInput {
  version: number;
  reason: string;
}

// ---------------------------------------------------------------- settings (2.2, module 08 namespaces)

export const DOCUMENTS_SETTING_NAMESPACES = [
  'documents',
  'certificates',
  'registers',
  'rules',
  'compliance',
] as const;
export type DocumentsSettingNamespace = (typeof DOCUMENTS_SETTING_NAMESPACES)[number];
/** Section 2.2 keys (module 08 registry). */
export const DOCUMENTS_SETTING_KEYS = {
  expiryReminderDays: 'documents.expiryReminderDays',
  quotaWarnPercent: 'documents.quotaWarnPercent',
  certificatesConfig: 'certificates.config',
  feePayWithinDays: 'certificates.feePayWithinDays',
  sharesPerUnit: 'registers.sharesPerUnit',
  shareFaceValuePaise: 'registers.shareFaceValuePaise',
  formLabelMembers: 'registers.formLabelMembers',
  formLabelShares: 'registers.formLabelShares',
  repeatWindowDays: 'rules.repeatWindowDays',
  requireNoticeBeforeFine: 'rules.requireNoticeBeforeFine',
  noticeResponseDays: 'rules.noticeResponseDays',
  appealDays: 'rules.appealDays',
  fineDueDays: 'rules.fineDueDays',
  escalateAtOffence: 'rules.escalateAtOffence',
  escalateSecretaryDays: 'compliance.escalateSecretaryDays',
  escalateChairmanDays: 'compliance.escalateChairmanDays',
} as const;
