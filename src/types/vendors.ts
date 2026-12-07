/**
 * Module 21 (Vendors, purchase orders, assets and maintenance) shapes: vendors and bank details (8.1), contracts (8.2),
 * purchase orders (8.3), vendor bills (8.4), assets (8.5), maintenance schedules (8.6), work orders (8.7), utility
 * meters (8.8), utility readings (8.9) and the resident consumption view (8.9.6). Field names follow spec 21 section 8
 * (and the BE RESPONSE CONTRACT in `src/modules/vendors/README.md` on `tmp/21-prep-be` once it exists).
 * Money is integer paise, quantities and meter values integer milli-units, rates decimal strings (`"18.0000"`).
 */

// ---------------------------------------------------------------- enumerations (spec 7.0-7.10)

export const VENDOR_CATEGORIES = [
  'LIFT',
  'PLUMBING',
  'ELECTRICAL',
  'HOUSEKEEPING',
  'SECURITY_AGENCY',
  'PEST_CONTROL',
  'GARDENING',
  'CIVIL',
  'PAINTING',
  'WATER_TANKER',
  'DG_SERVICE',
  'FIRE_SAFETY',
  'CCTV_SYSTEMS',
  'STP_WTP',
  'IT_SOFTWARE',
  'LEGAL_PROFESSIONAL',
  'AUDIT_ACCOUNTING',
  'STATIONERY',
  'OTHER',
] as const;
export type VendorCategory = (typeof VENDOR_CATEGORIES)[number];

export const ENTITY_TYPES = [
  'INDIVIDUAL',
  'HUF',
  'PROPRIETORSHIP',
  'PARTNERSHIP',
  'LLP',
  'PRIVATE_LIMITED',
  'PUBLIC_LIMITED',
  'TRUST_SOCIETY',
  'GOVERNMENT',
  'OTHER',
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const GST_REGISTRATION_TYPES = ['REGULAR', 'COMPOSITION', 'UNREGISTERED'] as const;
export type GstRegistrationType = (typeof GST_REGISTRATION_TYPES)[number];

export const TDS_SECTIONS = ['NONE', '194C', '194J'] as const;
export type TdsSection = (typeof TDS_SECTIONS)[number];

export const VENDOR_STATUSES = ['ACTIVE', 'SUSPENDED', 'BLACKLISTED', 'INACTIVE'] as const;
export type VendorStatus = (typeof VENDOR_STATUSES)[number];

export const BANK_STATUSES = ['NONE', 'PENDING_VERIFICATION', 'VERIFIED'] as const;
export type BankStatus = (typeof BANK_STATUSES)[number];

export const PORTAL_STATUSES = ['NONE', 'ENABLED', 'REVOKED'] as const;
export type PortalStatus = (typeof PORTAL_STATUSES)[number];
/** Module 03 membership of the vendor's portal user (8.1.1 detail). */
export type PortalMembership = 'INVITED' | 'ACTIVE' | 'SUSPENDED' | 'ENDED';

export const KYC_DOC_TYPES = [
  'GST_CERTIFICATE',
  'PAN_COPY',
  'CANCELLED_CHEQUE',
  'TRADE_LICENCE',
  'PSARA_LICENCE',
  'LABOUR_LICENCE',
  'INSURANCE',
  'MSME_CERTIFICATE',
  'AGREEMENT',
  'OTHER',
] as const;
export type KycDocType = (typeof KYC_DOC_TYPES)[number];

export const CONTRACT_TYPES = ['AMC', 'CAMC', 'SERVICE', 'MANPOWER', 'RATE', 'OTHER'] as const;
export type ContractType = (typeof CONTRACT_TYPES)[number];

export const BILLING_CYCLES = [
  'MONTHLY',
  'QUARTERLY',
  'HALF_YEARLY',
  'ANNUAL',
  'ONE_TIME',
  'ON_CALL',
] as const;
export type BillingCycle = (typeof BILLING_CYCLES)[number];

export const CONTRACT_STATUSES = ['DRAFT', 'ACTIVE', 'EXPIRED', 'TERMINATED', 'RENEWED'] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export const ORDER_TYPES = ['GOODS', 'SERVICE', 'WORKS'] as const;
export type OrderType = (typeof ORDER_TYPES)[number];

export const LINE_ITEM_TYPES = ['GOODS', 'SERVICE'] as const;
export type LineItemType = (typeof LINE_ITEM_TYPES)[number];

export const UOMS = [
  'NOS',
  'KG',
  'LTR',
  'MTR',
  'SQFT',
  'SQM',
  'HOUR',
  'DAY',
  'MONTH',
  'JOB',
  'SET',
  'BOX',
] as const;
export type Uom = (typeof UOMS)[number];

/** 7.4 `gstRatePct` values as the API sends them (12 and 28 kept for older bills, spec 17). */
export const GST_RATES = [
  '0.0000',
  '0.2500',
  '3.0000',
  '5.0000',
  '12.0000',
  '18.0000',
  '28.0000',
  '40.0000',
] as const;
export type GstRate = (typeof GST_RATES)[number];

export const PO_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'CHANGES_REQUESTED',
  'REJECTED',
  'APPROVED',
  'ISSUED',
  'PARTIALLY_RECEIVED',
  'RECEIVED',
  'CLOSED',
  'CANCELLED',
] as const;
export type PoStatus = (typeof PO_STATUSES)[number];

export const BILL_STATUSES = [
  'DRAFT',
  'PENDING_APPROVAL',
  'CHANGES_REQUESTED',
  'REJECTED',
  'APPROVED',
  'PARTIALLY_PAID',
  'PAID',
  'CANCELLED',
] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

export const MATCH_STATUSES = ['NOT_APPLICABLE', 'MATCHED', 'VARIANCE'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export type ThresholdCrossed = 'NONE' | 'SINGLE' | 'AGGREGATE';

/** 7.0 `ASSET_CATEGORIES` with their code prefixes. */
export const ASSET_CATEGORIES = [
  'LIFT',
  'DG_SET',
  'PUMP',
  'CCTV',
  'FIRE_SYSTEM',
  'STP',
  'WTP',
  'TRANSFORMER',
  'SOLAR',
  'ELECTRICAL_PANEL',
  'GYM_EQUIPMENT',
  'INTERCOM',
  'ACCESS_CONTROL',
  'BOOM_BARRIER',
  'WATER_TANK',
  'HVAC',
  'FURNITURE',
  'IT_EQUIPMENT',
  'OTHER',
] as const;
export type AssetCategory = (typeof ASSET_CATEGORIES)[number];

export const ASSET_STATUSES = [
  'ACTIVE',
  'UNDER_MAINTENANCE',
  'BREAKDOWN',
  'STANDBY',
  'RETIRED',
  'DISPOSED',
] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];

export const DEPRECIATION_METHODS = ['NONE', 'SLM', 'WDV'] as const;
export type DepreciationMethod = (typeof DEPRECIATION_METHODS)[number];

export const STATUTORY_TYPES = [
  'NONE',
  'LIFT_LICENCE',
  'FIRE_NOC',
  'PRESSURE_VESSEL',
  'ELECTRICAL_INSPECTION',
  'POLLUTION_CONSENT',
  'OTHER',
] as const;
export type StatutoryType = (typeof STATUTORY_TYPES)[number];

/** 8.5.1 `amcStatus` filter. */
export const AMC_FILTERS = ['ACTIVE', 'EXPIRED', 'TERMINATED', 'NONE'] as const;
export type AmcFilter = (typeof AMC_FILTERS)[number];

export const QR_LAYOUTS = ['A4_24', 'A4_8'] as const;
export type QrLayout = (typeof QR_LAYOUTS)[number];

export const PRIORITIES = ['P1', 'P2', 'P3', 'P4'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SCHEDULE_WORK_TYPES = ['PREVENTIVE', 'INSPECTION'] as const;
export type ScheduleWorkType = (typeof SCHEDULE_WORK_TYPES)[number];

export const TRIGGER_TYPES = ['CALENDAR', 'METER', 'CALENDAR_OR_METER'] as const;
export type TriggerType = (typeof TRIGGER_TYPES)[number];

export const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'YEARLY'] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const ASSIGNEE_TYPES = ['UNASSIGNED', 'STAFF', 'VENDOR'] as const;
export type AssigneeType = (typeof ASSIGNEE_TYPES)[number];

export const SCHEDULE_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

export const WORK_ORDER_SOURCES = ['SCHEDULE', 'TICKET', 'ADHOC'] as const;
export type WorkOrderSource = (typeof WORK_ORDER_SOURCES)[number];

export const WORK_TYPES = [
  'PREVENTIVE',
  'CORRECTIVE',
  'BREAKDOWN',
  'INSPECTION',
  'INSTALLATION',
  'OTHER',
] as const;
export type WorkType = (typeof WORK_TYPES)[number];

export const WORK_ORDER_STATUSES = [
  'OPEN',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
  'COMPLETED',
  'VERIFIED',
  'CANCELLED',
] as const;
export type WorkOrderStatus = (typeof WORK_ORDER_STATUSES)[number];

export const WORK_ACTIONS = ['START', 'HOLD', 'RESUME', 'COMPLETE'] as const;
export type WorkAction = (typeof WORK_ACTIONS)[number];

export const CHECKLIST_RESULTS = ['PASS', 'FAIL', 'PARTIAL'] as const;
export type ChecklistResult = (typeof CHECKLIST_RESULTS)[number];

export const METER_TYPES = [
  'WATER',
  'ELECTRICITY',
  'GAS',
  'DG_RUN_HOURS',
  'SOLAR_GENERATION',
  'OTHER',
] as const;
export type MeterType = (typeof METER_TYPES)[number];

export const METER_SCOPES = ['SOCIETY_MAIN', 'COMMON', 'UNIT', 'ASSET'] as const;
export type MeterScope = (typeof METER_SCOPES)[number];

export const METER_UOMS = ['KL', 'KWH', 'SCM', 'HOURS', 'UNITS'] as const;
export type MeterUom = (typeof METER_UOMS)[number];

export const METER_STATUSES = ['ACTIVE', 'FAULTY', 'REPLACED', 'REMOVED'] as const;
export type MeterStatus = (typeof METER_STATUSES)[number];

export const READING_TYPES = ['NORMAL', 'RESET', 'ESTIMATED'] as const;
export type ReadingType = (typeof READING_TYPES)[number];

export const READING_SOURCES = ['MANUAL', 'IMPORT', 'WORK_ORDER'] as const;
export type ReadingSource = (typeof READING_SOURCES)[number];

export const READING_FLAGS = ['NONE', 'HIGH', 'ZERO'] as const;
export type ReadingFlag = (typeof READING_FLAGS)[number];

export const READING_STATUSES = ['RECORDED', 'APPROVED', 'REJECTED', 'VOID'] as const;
export type ReadingStatus = (typeof READING_STATUSES)[number];

/** Resident consumption (8.9.6) meter types. */
export const CONSUMPTION_TYPES = ['WATER', 'ELECTRICITY', 'GAS'] as const;
export type ConsumptionType = (typeof CONSUMPTION_TYPES)[number];

// ---------------------------------------------------------------- shared pieces

export interface IdName {
  id: number;
  name: string;
}
export interface VendorRef {
  id: number;
  vendorCode: string;
  legalName: string;
  tradeName?: string | null;
}
export interface FileRef {
  id: number;
  name: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  /** Signed inline URL (15 min, README 3.9); null when the file is not CLEAN or the row has none. */
  url?: string | null;
  expiresAt?: string | null;
}
export interface DownloadUrl {
  url: string;
  expiresAt: string | null;
}
/** `data.warnings[]` (spec 12): `BANK_ACCOUNT_SHARED` (+ `vendorCode`), `VENDOR_KYC_EXPIRED`. */
export interface Warning {
  code: string;
  vendorCode?: string;
  message?: string;
}
/** Module 14 `approvals.publicStatus` as embedded in a PO or bill detail. */
export interface ApprovalStatus {
  requestId: number | null;
  status: string;
  currentStep: string | null;
  decidedAt: string | null;
}
/** Optimistic locking body (Ver). */
export interface Ver {
  version: number;
}
export interface ReasonVer extends Ver {
  reason: string;
}

// ---------------------------------------------------------------- vendors (8.1)

export interface VendorListQuery {
  q?: string;
  status?: VendorStatus[];
  category?: VendorCategory;
  bankStatus?: BankStatus;
  kycExpiring?: boolean;
  portalStatus?: PortalStatus;
  sortBy?: 'legalName' | 'vendorCode' | 'createdAt' | 'ratingAvg';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

/** 8.1.1 list item. */
export interface Vendor {
  id: number;
  vendorCode: string;
  legalName: string;
  tradeName: string | null;
  primaryCategory: VendorCategory;
  status: VendorStatus;
  gstin: string | null;
  mobile: string;
  bankStatus: BankStatus;
  /** `XXXXXX4821`, null without verified details. */
  bankMasked: string | null;
  kycHasExpired: boolean;
  kycNextExpiryOn: string | null;
  /** Decimal string with 2 decimals (`"4.50"`), null without ratings. */
  ratingAvg: string | null;
  ratingCount: number;
  portalStatus: PortalStatus;
  /** README 3.1 list additions (coordinator item 4). */
  stateCode?: string;
  gstRegistrationType?: GstRegistrationType;
}

/** D1 `GET /vendors/options`: the picker list (no bank numbers, PAN, mobile or KYC); PO / asset viewers may read it. */
export interface VendorOption {
  id: number;
  vendorCode: string;
  legalName: string;
  tradeName: string | null;
  status: VendorStatus;
  stateCode: string | null;
  gstRegistrationType: GstRegistrationType;
  defaultTdsSection: TdsSection;
  defaultTdsRatePct: string | null;
  paymentTermsDays: number;
  bankStatus: BankStatus;
}
export interface VendorOptionsQuery {
  includeInactive?: boolean;
}
/** D2 `GET /vendors/meta`: the society GST state and the module client settings. */
export interface VendorsMeta {
  /** First 2 digits of the society GSTIN, else the GST code of the society state; null when neither is known. */
  societyStateCode: string | null;
  societyGstin: string | null;
  settings: {
    minQuotations: number;
    quotationsRequiredAbovePaise: number;
    billVarianceTolerancePct: string;
    billVarianceToleranceMaxPaise: number;
    workOrderSignOffRequired: boolean;
    readingPhotoRequired: boolean;
    highConsumptionFactor: string;
    kycBlockOnExpiry: boolean;
    gstInputClaimable: boolean;
  };
}

export interface KycDocument {
  docType: KycDocType;
  fileId: number;
  validUntil: string | null;
  file: FileRef | null;
}

export interface PendingBank {
  holder: string;
  ifsc: string;
  masked: string;
  requestedBy: IdName | null;
  requestedAt: string | null;
  /** BR-21-8 warning: another vendor of the society has the same account. */
  sharedWithVendorCode: string | null;
}

export interface VendorCounts {
  openPurchaseOrders: number;
  unpaidBills: number;
  outstandingPaise: number;
  activeContracts: number;
  openWorkOrders: number;
  assetsSupplied: number;
}

/** 8.1.1 detail: every column except the encrypted ones. */
export interface VendorDetail extends Vendor {
  entityType: EntityType;
  otherCategories: VendorCategory[];
  gstRegistrationType: GstRegistrationType;
  pan: string | null;
  msmeUdyamNo: string | null;
  contactName: string;
  altMobile: string | null;
  email: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  stateCode: string;
  pincode: string | null;
  defaultTdsSection: TdsSection;
  defaultTdsRatePct: string | null;
  paymentTermsDays: number;
  statusReason: string | null;
  statusChangedAt: string | null;
  blacklistedUntil: string | null;
  kycDocuments: KycDocument[];
  bankAccountHolder: string | null;
  bankIfsc: string | null;
  bankVerifiedBy: IdName | null;
  bankVerifiedAt: string | null;
  pendingBank: PendingBank | null;
  portalMembership: PortalMembership | null;
  /** README 3.1 (21.1): the vendor portal login, null without one. */
  portalUserId: number | null;
  notes: string | null;
  counts: VendorCounts;
  createdBy: IdName | null;
  createdAt: string | null;
  updatedAt: string | null;
  version: number;
}

/** 8.1.2 `201` and the 8.1.3 answer. */
export interface VendorSaved {
  id: number;
  vendorCode: string;
  legalName: string;
  gstin: string | null;
  pan: string | null;
  stateCode: string;
  status: VendorStatus;
  bankStatus: BankStatus;
  version: number;
  warnings: Warning[];
}

export interface KycDocumentInput {
  docType: KycDocType;
  fileId: number;
  validUntil: string | null;
}

export interface VendorInput {
  legalName: string;
  tradeName?: string | null;
  entityType: EntityType;
  primaryCategory: VendorCategory;
  otherCategories?: VendorCategory[];
  gstRegistrationType: GstRegistrationType;
  gstin?: string | null;
  pan?: string | null;
  msmeUdyamNo?: string | null;
  contactName: string;
  mobile: string;
  altMobile?: string | null;
  email?: string | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  city?: string | null;
  stateCode?: string;
  pincode?: string | null;
  defaultTdsSection?: TdsSection;
  defaultTdsRatePct?: string | null;
  paymentTermsDays?: number;
  kycDocuments?: KycDocumentInput[];
  notes?: string | null;
}
export type VendorPatch = Partial<VendorInput> & Ver;

export interface VendorStatusInput extends ReasonVer {
  status: VendorStatus;
  blacklistedUntil?: string | null;
}
export interface OpenItem {
  id: number;
  label: string | null;
  status: string;
}
/** 8.1.5 answer. */
export interface VendorStatusResult {
  id: number;
  status: VendorStatus;
  statusReason: string | null;
  blacklistedUntil: string | null;
  portalStatus: PortalStatus;
  version: number;
  warnings?: Warning[];
  openItems: { purchaseOrders: OpenItem[]; workOrders: OpenItem[]; contracts: OpenItem[] };
}

export interface BankDetailsInput extends Ver {
  accountHolder: string;
  ifsc: string;
  accountNumber: string;
  confirmAccountNumber: string;
  cancelledChequeFileId?: number;
}
/** 8.1.6 / 8.1.7 answer: the bank summary. */
export interface BankSummary {
  id: number;
  bankStatus: BankStatus;
  bankMasked: string | null;
  bankAccountHolder: string | null;
  bankIfsc: string | null;
  pendingBank: Pick<PendingBank, 'masked' | 'ifsc' | 'holder'> | null;
  warnings: Warning[];
  version: number;
}
export interface BankVerifyInput extends Ver {
  decision: 'APPROVE' | 'REJECT';
  reason?: string;
}
/** 8.1.8 (step-up, `no-store`). */
export interface BankReveal {
  accountNumber: string;
  ifsc: string;
  accountHolder: string;
}
export interface PortalInviteResult {
  vendorId: number;
  invitationId: number | null;
  portalStatus: PortalStatus;
  version: number;
}

// ---------------------------------------------------------------- contracts (8.2)

export interface ContractListQuery {
  vendorId?: number;
  status?: ContractStatus[];
  contractType?: ContractType;
  expiringWithinDays?: number;
  sortBy?: 'endDate' | 'startDate' | 'valuePaise' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface Contract {
  id: number;
  vendor: VendorRef | null;
  title: string;
  contractType: ContractType;
  startDate: string;
  endDate: string;
  valuePaise: number;
  billingCycle: BillingCycle;
  status: ContractStatus;
  /** Negative once ended. */
  daysToExpiry: number | null;
  coveredAssetCount: number;
}
export interface ContractLink {
  id: number;
  title: string;
  status: ContractStatus;
  startDate: string | null;
  endDate: string | null;
}
export interface CoveredAsset {
  id: number;
  assetCode: string;
  name: string;
  status: AssetStatus | null;
}
export interface ContractDetail extends Contract {
  contractRef: string | null;
  scope: string | null;
  gstIncluded: boolean;
  installmentPaise: number | null;
  slaResponseHours: number | null;
  slaResolutionHours: number | null;
  visitsPerYear: number | null;
  penaltyTerms: string | null;
  reminderDays: number[];
  activatedAt: string | null;
  activatedBy: IdName | null;
  terminatedOn: string | null;
  terminationReason: string | null;
  documents: FileRef[];
  coveredAssets: CoveredAsset[];
  previous: ContractLink | null;
  renewal: ContractLink | null;
  createdBy: IdName | null;
  createdAt: string | null;
  updatedAt: string | null;
  version: number;
}
export interface ContractInput {
  vendorId: number;
  contractRef?: string | null;
  title: string;
  contractType: ContractType;
  scope?: string | null;
  startDate: string;
  endDate: string;
  valuePaise: number;
  gstIncluded?: boolean;
  billingCycle: BillingCycle;
  installmentPaise?: number | null;
  slaResponseHours?: number | null;
  slaResolutionHours?: number | null;
  visitsPerYear?: number | null;
  penaltyTerms?: string | null;
  reminderDays?: number[];
  assetIds?: number[];
  fileIds?: number[];
}
export type ContractPatch = Partial<Omit<ContractInput, 'vendorId'>> & Ver;
export interface ContractTerminateInput extends ReasonVer {
  terminatedOn: string;
}
export interface ContractRenewInput extends Ver {
  startDate: string;
  endDate: string;
  valuePaise: number;
  installmentPaise?: number | null;
  title?: string;
}

// ---------------------------------------------------------------- purchase orders (8.3)

export interface PoListQuery {
  status?: PoStatus[];
  vendorId?: number;
  from?: string;
  to?: string;
  q?: string;
  awaitingBill?: boolean;
  sortBy?: 'createdAt' | 'orderDate' | 'totalPaise' | 'poNumber';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}

export interface PoLine {
  id: number | null;
  lineNo: number;
  itemType: LineItemType;
  description: string;
  hsnSac: string | null;
  uom: Uom;
  quantityMilli: number;
  ratePaise: number;
  gstRatePct: string;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  lineTotalPaise: number;
  receivedQtyMilli: number;
  assetId: number | null;
  asset?: AssetRef | null;
}
export interface Quotation {
  vendorId: number | null;
  vendorName: string;
  amountPaise: number;
  validUntil: string | null;
  fileId: number | null;
  note: string | null;
  isLowest: boolean;
  no?: number | null;
  file?: FileRef | null;
  isSelected?: boolean;
}
export interface QuotationSummary {
  count: number;
  lowestNo: number | null;
  selectedIsLowest: boolean;
}
export interface PoBillRef {
  id: number;
  billNo: string | null;
  vendorInvoiceNo: string;
  status: BillStatus;
  taxableValuePaise: number;
}

/** 8.3.1 list item (header columns). */
export interface PurchaseOrder {
  id: number;
  poNumber: string | null;
  vendor: VendorRef | null;
  vendorContractId: number | null;
  title: string;
  orderType: OrderType;
  status: PoStatus;
  isInterState: boolean;
  orderDate: string | null;
  expectedDeliveryDate: string | null;
  subtotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalPaise: number;
  receivedValuePaise: number;
  billedTaxablePaise: number;
  createdAt: string | null;
  version: number;
  /** README 3.3: `pdfFileId != null`. */
  pdfReady?: boolean;
}
export interface PurchaseOrderDetail extends PurchaseOrder {
  description: string | null;
  deliveryLocationNodeId: number | null;
  deliveryLocationLabel: string | null;
  ledgerAccountCode: string | null;
  terms: string | null;
  lines: PoLine[];
  quotations: Quotation[];
  selectedQuotationNo: number | null;
  quotationJustification: string | null;
  quotationSummary: QuotationSummary | null;
  approvalRequestId: number | null;
  approval: ApprovalStatus | null;
  decisionReason: string | null;
  approvedAt: string | null;
  issuedAt: string | null;
  lastReceivedOn: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  closedAt: string | null;
  closeReason: string | null;
  bills: PoBillRef[];
  receiptFiles: FileRef[];
  pdfReady: boolean;
  warnings: Warning[];
  vendorGstin?: string | null;
  vendorStateCode?: string | null;
  societyStateCode?: string | null;
  contract?: { id: number; title: string } | null;
  createdBy?: IdName | null;
}
export interface PoLineInput {
  itemType: LineItemType;
  description: string;
  hsnSac?: string | null;
  uom: Uom;
  quantityMilli: number;
  ratePaise: number;
  gstRatePct: string;
  assetId?: number | null;
}
export interface QuotationInput {
  vendorId?: number | null;
  vendorName: string;
  amountPaise: number;
  validUntil?: string | null;
  fileId?: number | null;
  note?: string | null;
}
export interface PoInput {
  vendorId: number;
  vendorContractId?: number | null;
  title: string;
  description?: string | null;
  orderType: OrderType;
  expectedDeliveryDate?: string | null;
  deliveryLocationNodeId?: number | null;
  ledgerAccountCode?: string | null;
  terms?: string | null;
  lines: PoLineInput[];
  quotations?: QuotationInput[];
  selectedQuotationNo?: number | null;
  quotationJustification?: string | null;
}
export type PoPatch = Partial<PoInput> & Ver;
/** 8.3.4 answer. */
export interface PoSubmitResult {
  id: number;
  status: PoStatus;
  poNumber: string | null;
  approvalRequestId: number | null;
  /** README 3.3 (21.2) addition. */
  version: number;
  warnings: Warning[];
}
export interface StatusResult<S extends string = string> {
  id: number;
  status: S;
  version: number;
  /** README 3.2: e.g. `VENDOR_KYC_EXPIRED` on contract activation; empty when none. */
  warnings: Warning[];
}
export interface ReceiptInput extends Ver {
  receivedOn: string;
  lines: { lineId: number; receivedQtyMilli: number }[];
  reason?: string;
  fileIds?: number[];
  note?: string;
}
export interface ReceiptResult {
  id: number;
  status: PoStatus;
  receivedValuePaise: number;
  lines: { lineId: number; receivedQtyMilli: number }[];
  version: number;
}

// ---------------------------------------------------------------- vendor bills (8.4)

export interface BillListQuery {
  status?: BillStatus[];
  vendorId?: number;
  purchaseOrderId?: number;
  matchStatus?: MatchStatus;
  financialYear?: string;
  dueBefore?: string;
  q?: string;
  sortBy?: 'billDate' | 'dueDate' | 'totalPaise' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface TdsPreviewQuery {
  vendorId: number;
  taxableValuePaise: number;
  billDate?: string;
  tdsSection?: TdsSection;
  excludeBillId?: number;
}
export interface TdsPreview {
  section: TdsSection;
  ratePct: string;
  priorTaxablePaise: number;
  priorTdsPaise: number;
  thresholdCrossed: ThresholdCrossed;
  suggestedTdsPaise: number;
}
export interface BillPayment {
  expenseId: number;
  amountPaise: number;
  at: string;
}

export interface VendorBill {
  id: number;
  billNo: string | null;
  vendor: VendorRef | null;
  purchaseOrderId: number | null;
  poNumber: string | null;
  vendorContractId: number | null;
  vendorInvoiceNo: string;
  billDate: string;
  financialYear: string;
  dueDate: string;
  status: BillStatus;
  matchStatus: MatchStatus;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundOffPaise: number;
  totalPaise: number;
  tdsSection: TdsSection;
  tdsRatePct: string;
  tdsSuggestedPaise: number;
  tdsPaise: number;
  netPayablePaise: number;
  paidPaise: number;
  outstandingPaise: number;
  createdAt: string | null;
  version: number;
}
export interface VendorBillDetail extends VendorBill {
  description: string | null;
  ledgerAccountCode: string;
  isInterState: boolean;
  itcEligible: boolean;
  claimedGstPaise: number;
  tdsOverrideReason: string | null;
  billableTaxablePaise: number | null;
  varianceReason: string | null;
  approvalRequestId: number | null;
  approval: ApprovalStatus | null;
  decisionReason: string | null;
  postedOn: string | null;
  journal: { voucherNo: string } | null;
  approvedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: IdName | null;
  cancelReason: string | null;
  payments: BillPayment[];
  files: FileRef[];
  /** README 3.4 (21.3): the contract the bill is charged to, with its status. */
  contract: { id: number; title: string; status: ContractStatus } | null;
  /** README 3.4 (21.3): the server's match on create / patch (null without a PO, and on GET). */
  match: BillMatch | null;
  warnings: Warning[];
  tdsBreakdown: {
    section: TdsSection;
    ratePct: string;
    priorTaxablePaise: number;
    priorTdsPaise: number;
    thresholdCrossed: ThresholdCrossed;
  } | null;
  createdBy: IdName | null;
}
/** README 3.4: the three-way match the server computed on the last create / patch. */
export interface BillMatch {
  billableTaxablePaise: number;
  variancePaise: number;
  tolerancePaise: number;
}
export interface BillInput {
  vendorId: number;
  purchaseOrderId?: number | null;
  vendorContractId?: number | null;
  vendorInvoiceNo: string;
  billDate: string;
  dueDate?: string | null;
  description?: string | null;
  ledgerAccountCode?: string | null;
  taxableValuePaise: number;
  cgstPaise?: number;
  sgstPaise?: number;
  igstPaise?: number;
  roundOffPaise?: number;
  totalPaise?: number;
  itcEligible?: boolean;
  tdsSection?: TdsSection;
  tdsPaise?: number;
  tdsOverrideReason?: string | null;
  varianceReason?: string | null;
  fileIds?: number[];
}
export type BillPatch = Partial<Omit<BillInput, 'vendorId'>> & Ver;
export interface BillSubmitResult {
  id: number;
  status: BillStatus;
  billNo: string | null;
  matchStatus: MatchStatus;
  approvalRequestId: number | null;
  /** README 3.4 (21.3) addition. */
  version: number;
  warnings?: Warning[];
}
export interface BillCancelResult {
  id: number;
  status: BillStatus;
  reversalVoucherNo: string | null;
  version: number;
}

// ---------------------------------------------------------------- assets (8.5)

export interface AssetListQuery {
  q?: string;
  category?: AssetCategory;
  status?: AssetStatus[];
  locationNodeId?: number;
  isCritical?: boolean;
  amcStatus?: AmcFilter;
  warrantyExpiringWithinDays?: number;
  statutoryDueWithinDays?: number;
  sortBy?: 'assetCode' | 'name' | 'status' | 'warrantyUntil' | 'statutoryValidUntil' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface AssetAmc {
  contractId: number;
  vendorName: string | null;
  endDate: string | null;
  status: ContractStatus;
}
export interface AssetStatutory {
  type: StatutoryType;
  validUntil: string | null;
  daysLeft: number | null;
  complianceItemId: number | null;
}
export interface Asset {
  id: number;
  assetCode: string;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  locationLabel: string | null;
  isCritical: boolean;
  amc: AssetAmc | null;
  warrantyUntil: string | null;
  statutory: AssetStatutory | null;
  openWorkOrders: number;
}
export interface AssetSpec {
  label: string;
  value: string;
}
export interface AssetRef {
  id: number;
  assetCode: string;
  name: string;
  status: AssetStatus | null;
}
export interface AssetDetail extends Asset {
  description: string | null;
  locationNodeId: number | null;
  locationText: string | null;
  parentAssetId: number | null;
  parent: AssetRef | null;
  make: string | null;
  model: string | null;
  serialNo: string | null;
  capacityText: string | null;
  specs: AssetSpec[];
  installDate: string | null;
  purchaseDate: string | null;
  purchaseCostPaise: number | null;
  supplierVendorId: number | null;
  supplier: VendorRef | null;
  purchaseOrderId: number | null;
  purchaseOrder?: { id: number; poNumber: string | null } | null;
  amcContractId: number | null;
  statusChangedAt: string | null;
  breakdownSince: string | null;
  totalDowntimeMinutes: number;
  costToDatePaise: number;
  depreciationMethod: DepreciationMethod;
  usefulLifeYears: number | null;
  salvageValuePaise: number | null;
  wdvRatePct: string | null;
  bookValuePaise: number | null;
  statutoryCertificateNo: string | null;
  statutoryAuthority: string | null;
  retiredAt: string | null;
  retireReason: string | null;
  disposalValuePaise: number | null;
  components: AssetRef[];
  schedules: Schedule[];
  recentWorkOrders: AssetWorkOrder[];
  meters: AssetMeter[];
  media: FileRef[];
  qrUrl: string | null;
  version: number;
}
/** README 3.5 `recentWorkOrders[]` row: `{ id, workOrderNo, title, status, completedAt }` (no due time or priority). */
export interface AssetWorkOrder {
  id: number;
  workOrderNo: string;
  title: string;
  status: WorkOrderStatus;
  completedAt: string | null;
  dueAt: string | null;
  priority: Priority | null;
}
/** README 3.5 `meters[]` row: `{ id, meterCode, meterType }`; the other fields only when the API sends them. */
export interface AssetMeter {
  id: number;
  meterCode: string;
  meterType: MeterType;
  status: MeterStatus | null;
  uom: MeterUom | null;
  lastReadingMilli: number | null;
  lastReadingDate: string | null;
}
export interface AssetInput {
  category: AssetCategory;
  name: string;
  description?: string | null;
  locationNodeId?: number | null;
  locationText?: string | null;
  parentAssetId?: number | null;
  make?: string | null;
  model?: string | null;
  serialNo?: string | null;
  capacityText?: string | null;
  specs?: AssetSpec[];
  installDate?: string | null;
  purchaseDate?: string | null;
  purchaseCostPaise?: number | null;
  supplierVendorId?: number | null;
  purchaseOrderId?: number | null;
  warrantyUntil?: string | null;
  amcContractId?: number | null;
  isCritical?: boolean;
  depreciationMethod?: DepreciationMethod;
  usefulLifeYears?: number | null;
  salvageValuePaise?: number | null;
  wdvRatePct?: string | null;
  statutoryType?: StatutoryType;
  statutoryCertificateNo?: string | null;
  statutoryAuthority?: string | null;
  statutoryValidUntil?: string | null;
  fileIds?: number[];
}
export type AssetPatch = Partial<Omit<AssetInput, 'category'>> & Ver;
/** 8.5.2 `201` (a short summary; the screens reload the detail). */
export interface AssetSaved {
  id: number;
  assetCode: string;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  locationLabel: string | null;
  isCritical: boolean;
  qrUrl: string | null;
  statutory: AssetStatutory | null;
  version: number;
}
export interface AssetStatusInput extends Ver {
  status: AssetStatus;
  reason?: string;
  disposalValuePaise?: number;
}
export interface AssetStatusResult {
  id: number;
  status: AssetStatus;
  totalDowntimeMinutes: number;
  version: number;
}
export interface QrTagsInput {
  assetIds: number[];
  layout: QrLayout;
}
/** 8.5.4 scan answer. */
export interface AssetScan {
  id: number;
  assetCode: string;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  locationLabel: string | null;
  isCritical: boolean;
  amc: AssetAmc | null;
  openWorkOrders: WorkOrder[];
  lastService: { workOrderNo: string; completedAt: string } | null;
}

// ---------------------------------------------------------------- maintenance schedules (8.6)

export interface ScheduleListQuery {
  assetId?: number;
  status?: ScheduleStatus[];
  triggerType?: TriggerType;
  assigneeVendorId?: number;
  dueWithinDays?: number;
  sortBy?: 'nextDueDate' | 'title' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface Assignee {
  type: AssigneeType;
  id: number | null;
  name: string | null;
}
export interface Schedule {
  id: number;
  title: string;
  assetId: number | null;
  asset: AssetRef | null;
  locationNodeId: number | null;
  locationLabel: string | null;
  workType: ScheduleWorkType;
  triggerType: TriggerType;
  frequency: Frequency | null;
  intervalCount: number;
  weekday: number | null;
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  leadDays: number;
  graceDays: number;
  meterId: number | null;
  meterIntervalMilli: number | null;
  earlyWarningMilli: number | null;
  lastServiceMeterMilli: number | null;
  checklistTemplateId: number | null;
  assigneeType: AssigneeType;
  assigneeStaffId: number | null;
  assigneeVendorId: number | null;
  assignee: Assignee | null;
  vendorContractId: number | null;
  priority: Priority;
  estimatedCostPaise: number | null;
  photoRequired: boolean;
  instructions: string | null;
  nextDueDate: string | null;
  lastGeneratedKey: string | null;
  lastCompletedOn: string | null;
  status: ScheduleStatus;
  statusReason: string | null;
  version: number;
}
export interface SchedulePreview {
  occurrences: string[];
  meterTarget: { targetMilli: number; warnAtMilli: number; lastReadingMilli: number | null } | null;
}
export interface ScheduleInput {
  title: string;
  assetId?: number | null;
  locationNodeId?: number | null;
  workType?: ScheduleWorkType;
  triggerType: TriggerType;
  frequency?: Frequency | null;
  intervalCount?: number;
  weekday?: number | null;
  dayOfMonth?: number | null;
  startDate: string;
  endDate?: string | null;
  leadDays?: number;
  graceDays?: number;
  meterId?: number | null;
  meterIntervalMilli?: number | null;
  earlyWarningMilli?: number | null;
  lastServiceMeterMilli?: number | null;
  checklistTemplateId?: number | null;
  assigneeType?: AssigneeType;
  assigneeStaffId?: number | null;
  assigneeVendorId?: number | null;
  vendorContractId?: number | null;
  priority?: Priority;
  estimatedCostPaise?: number | null;
  photoRequired?: boolean;
  instructions?: string | null;
}
export type SchedulePatch = Partial<ScheduleInput> & Ver;
/** 8.6.2 `201`. */
export interface ScheduleSaved {
  id: number;
  title: string;
  nextDueDate: string | null;
  preview: string[];
  version: number;
}
export interface ScheduleStatusInput extends Ver {
  status: ScheduleStatus;
  reason?: string;
}

// ---------------------------------------------------------------- work orders (8.7)

export interface WorkOrderListQuery {
  status?: WorkOrderStatus[];
  source?: WorkOrderSource;
  workType?: WorkType;
  priority?: Priority;
  assetId?: number;
  assigneeType?: AssigneeType;
  assigneeVendorId?: number;
  assigneeStaffId?: number;
  ticketId?: number;
  overdue?: boolean;
  from?: string;
  to?: string;
  q?: string;
  sortBy?: 'dueAt' | 'priority' | 'createdAt' | 'workOrderNo';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface WorkOrder {
  id: number;
  workOrderNo: string;
  title: string;
  source: WorkOrderSource;
  workType: WorkType;
  priority: Priority;
  status: WorkOrderStatus;
  isOverdue: boolean;
  dueAt: string;
  asset: AssetRef | null;
  locationLabel: string | null;
  /** README 3.6 list item: `{ type, id, name }` (the staff or vendor id). */
  assignee: { type: AssigneeType; id: number | null; name: string | null } | null;
  slaBreached: boolean;
}
export interface TimelineRow {
  action: string;
  at: string;
  actor: IdName | null;
  note: string | null;
}
export interface WorkOrderDetail extends WorkOrder {
  scheduleId: number | null;
  schedule: { id: number; title: string; triggerType?: TriggerType | null } | null;
  /** README 3.6: COMPLETE needs `meterReadingMilli` (METER / CALENDAR_OR_METER schedule, BR-21-56). */
  meterReadingRequired?: boolean;
  occurrenceKey: string | null;
  ticketId: number | null;
  ticket: { id: number; title: string | null } | null;
  assetId: number | null;
  locationNodeId: number | null;
  unitId: number | null;
  unitLabel: string | null;
  description: string | null;
  assigneeType: AssigneeType;
  assigneeStaffId: number | null;
  assigneeVendorId: number | null;
  assigneeUserId: number | null;
  vendorContractId: number | null;
  purchaseOrderId: number | null;
  responseDueAt: string | null;
  holdReason: string | null;
  assignedAt: string | null;
  acceptedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  completedBy: IdName | null;
  completionNote: string | null;
  verifiedAt: string | null;
  verifiedBy: IdName | null;
  signOffNote: string | null;
  reopenCount: number;
  rating: number | null;
  labourCostPaise: number;
  materialCostPaise: number;
  otherCostPaise: number;
  totalCostPaise: number;
  meterReadingMilli: number | null;
  downtimeMinutes: number | null;
  checklist: { templateId: number | null; runId: number | null; result: ChecklistResult | null };
  photoRequired: boolean;
  photos: FileRef[];
  cancelledAt: string | null;
  cancelReason: string | null;
  timeline: TimelineRow[];
  createdAt: string | null;
  version: number;
}
export interface WorkOrderInput {
  title: string;
  description?: string | null;
  workType: WorkType;
  priority?: Priority;
  assetId?: number | null;
  locationNodeId?: number | null;
  unitId?: number | null;
  dueAt: string;
  assigneeType?: AssigneeType;
  assigneeStaffId?: number | null;
  assigneeVendorId?: number | null;
  vendorContractId?: number | null;
  purchaseOrderId?: number | null;
  checklistTemplateId?: number | null;
  photoRequired?: boolean;
  fileIds?: number[];
}
export interface WorkOrderPatch extends Ver {
  title?: string;
  description?: string | null;
  priority?: Priority;
  dueAt?: string;
  checklistTemplateId?: number | null;
  photoRequired?: boolean;
  labourCostPaise?: number;
  materialCostPaise?: number;
  otherCostPaise?: number;
  purchaseOrderId?: number | null;
  fileIds?: number[];
}
/** 8.7.2 `201`. */
export interface WorkOrderSaved {
  id: number;
  workOrderNo: string;
  status: WorkOrderStatus;
  source: WorkOrderSource;
  assetId: number | null;
  priority: Priority;
  dueAt: string;
  responseDueAt: string | null;
  assignee: { type: AssigneeType; name: string | null } | null;
  version: number;
}
export interface AssignInput extends Ver {
  assigneeType: AssigneeType;
  assigneeStaffId?: number | null;
  assigneeVendorId?: number | null;
  vendorContractId?: number | null;
  note?: string;
}
export interface WorkStatusInput extends Ver {
  action: WorkAction;
  holdReason?: string;
  completionNote?: string;
  labourCostPaise?: number;
  materialCostPaise?: number;
  otherCostPaise?: number;
  meterReadingMilli?: number;
  fileIds?: number[];
}
export interface WorkStatusResult {
  id: number;
  status: WorkOrderStatus;
  startedAt: string | null;
  completedAt: string | null;
  slaBreached: boolean;
  version: number;
}
export interface VerifyInput extends Ver {
  decision: 'APPROVE' | 'REOPEN';
  signOffNote?: string;
  rating?: number;
}

// ---------------------------------------------------------------- utility meters (8.8)

export interface MeterListQuery {
  /** README 3.7 addition (schedule meter picker). */
  assetId?: number;
  meterType?: MeterType;
  scope?: MeterScope;
  status?: MeterStatus[];
  unitId?: number;
  buildingId?: number;
  isBillable?: boolean;
  q?: string;
  sortBy?: 'meterCode' | 'lastReadingDate' | 'createdAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface Meter {
  id: number;
  meterCode: string;
  meterType: MeterType;
  scope: MeterScope;
  unit: { id: number; label: string } | null;
  asset: { id: number; assetCode: string } | null;
  uom: MeterUom;
  isBillable: boolean;
  status: MeterStatus;
  lastReadingMilli: number | null;
  lastReadingDate: string | null;
  /** README 3.7 list additions. */
  multiplier?: string;
  serialNo?: string | null;
}
export interface MeterDetail extends Meter {
  locationNodeId: number | null;
  multiplier: string;
  serialNo: string | null;
  installedOn: string | null;
  initialReadingMilli: number;
  statusChangedAt: string | null;
  replacedByMeterId: number | null;
  replacedBy: { id: number; meterCode: string } | null;
  notes: string | null;
  recentReadings: Reading[];
  version: number;
}
export interface MeterInput {
  meterCode: string;
  meterType: MeterType;
  scope: MeterScope;
  unitId?: number | null;
  assetId?: number | null;
  locationNodeId?: number | null;
  multiplier?: string;
  isBillable?: boolean;
  serialNo?: string | null;
  installedOn?: string | null;
  initialReadingMilli?: number;
  notes?: string | null;
}
export interface MeterPatch extends Ver {
  unitId?: number | null;
  assetId?: number | null;
  locationNodeId?: number | null;
  multiplier?: string;
  isBillable?: boolean;
  serialNo?: string | null;
  installedOn?: string | null;
  initialReadingMilli?: number;
  status?: Extract<MeterStatus, 'ACTIVE' | 'FAULTY' | 'REMOVED'>;
  notes?: string | null;
}
export interface MeterReplaceInput extends Ver {
  replacedOn: string;
  finalReadingMilli?: number;
  newMeterCode: string;
  newSerialNo?: string;
  newInitialReadingMilli: number;
}

// ---------------------------------------------------------------- utility readings (8.9)

export interface ReadingListQuery {
  meterId?: number;
  meterType?: MeterType;
  scope?: MeterScope;
  buildingId?: number;
  status?: ReadingStatus[];
  /** One flag or a comma list (`flag=HIGH,ZERO`, the "Flagged" segment). */
  flag?: ReadingFlag | ReadingFlag[];
  from?: string;
  to?: string;
  route?: boolean;
  sortBy?: 'readingDate' | 'meterCode' | 'consumptionMilli';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface ReadingMeterRef {
  id: number;
  meterCode: string;
  unitLabel: string | null;
  uom: MeterUom;
}
export interface Reading {
  id: number;
  meter: ReadingMeterRef | null;
  readingDate: string;
  readingMilli: number;
  consumptionMilli: number;
  readingType: ReadingType;
  source: ReadingSource;
  flag: ReadingFlag;
  status: ReadingStatus;
  hasPhoto: boolean;
  recordedBy: IdName | null;
  billedAt: string | null;
  previousReadingMilli?: number | null;
  note: string | null;
  version: number;
}
/** `route=true` row: one per ACTIVE meter with its last reading and an empty slot. */
export interface RouteRow {
  meter: ReadingMeterRef & {
    meterType: MeterType | null;
    scope?: MeterScope | null;
    /** Decimal string, `"1.0000"` when absent (README 3.7). */
    multiplier?: string;
    isBillable?: boolean;
  };
  lastReadingMilli: number | null;
  lastReadingDate: string | null;
  /** Mean of the last 3 APPROVED NORMAL readings (BR-21-65); null with fewer than 3. */
  averageConsumptionMilli?: number | null;
  /** `vendors.readingPhotoRequired` AND billable meter. */
  photoRequired?: boolean;
}
export interface ReadingInput {
  meterId: number;
  readingDate: string;
  readAt?: string;
  readingMilli: number;
  readingType?: ReadingType;
  consumptionMilli?: number;
  resetReason?: string;
  photoFileId?: number | null;
  note?: string;
}
/** 8.9.2 answer row. */
export interface ReadingSaved {
  id: number;
  meterId: number;
  readingDate: string;
  readingMilli: number;
  previousReadingMilli: number | null;
  consumptionMilli: number;
  flag: ReadingFlag;
  status: ReadingStatus;
  version: number;
}
export interface ReadingPatch extends Ver {
  readingMilli?: number;
  readingType?: ReadingType;
  consumptionMilli?: number;
  resetReason?: string;
  photoFileId?: number | null;
  note?: string;
}
export type ApproveInput = (
  | { readingIds: number[]; filter?: never }
  | {
      readingIds?: never;
      filter: { meterType?: MeterType; buildingId?: number; from: string; to: string };
    }
) & { includeFlagged?: boolean };
export interface ApproveResult {
  approved: number;
  skippedFlagged: number;
  skippedPreviousPending: number;
  failed: { id: number; code: string }[];
}
export interface ImportResult {
  rows: number;
  valid: number;
  errors: { row: number; code: string; message: string }[];
  saved: number;
}

/** 8.9.6 resident consumption. */
export interface ConsumptionQuery {
  unitId: number;
  meterType?: ConsumptionType;
  months?: number;
}
export interface Consumption {
  unit: { id: number; label: string };
  meterType: ConsumptionType;
  uom: MeterUom;
  /** The flat has a billable flat meter of this type; S14 is hidden when false (true when the API does not say). */
  hasBillableMeter: boolean;
  months: { month: string; consumptionMilli: number; isEstimated: boolean }[];
  societyMedianMilli: number | null;
}
