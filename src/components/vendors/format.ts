/**
 * Module 21 shared screen helpers: plan keys (spec 2), permission groups (2), labels and chip tones for every state
 * machine of section 6, GSTIN / PAN checks for the live form check (BR-21-2, 3), milli-unit and GST helpers and
 * readable error texts (section 12).
 */
import type { Tone } from '@/components/ui/Chip';
import { STATE_CODES } from '@/components/platformOps/settings/fields';
import { ApiError } from '@/lib/apiClient';
import type {
  AssetCategory,
  AssetStatus,
  BankStatus,
  BillStatus,
  BillingCycle,
  ContractStatus,
  ContractType,
  EntityType,
  Frequency,
  KycDocType,
  MatchStatus,
  MeterScope,
  MeterStatus,
  MeterType,
  MeterUom,
  PoStatus,
  PortalStatus,
  Priority,
  ReadingFlag,
  ReadingStatus,
  ScheduleStatus,
  StatutoryType,
  Uom,
  VendorCategory,
  VendorStatus,
  WorkOrderSource,
  WorkOrderStatus,
  WorkType,
} from '@/types/vendors';

export { QR_TOKEN, VENDORS_FEATURE, VENDORS_PERMS } from './keys';

// ---------------------------------------------------------------- labels

const words = (k: string) => {
  const s = k.replace(/_/g, ' ').toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const VENDOR_CATEGORY_LABEL: Record<VendorCategory, string> = {
  LIFT: 'Lift',
  PLUMBING: 'Plumbing',
  ELECTRICAL: 'Electrical',
  HOUSEKEEPING: 'Housekeeping',
  SECURITY_AGENCY: 'Security agency',
  PEST_CONTROL: 'Pest control',
  GARDENING: 'Gardening',
  CIVIL: 'Civil',
  PAINTING: 'Painting',
  WATER_TANKER: 'Water tanker',
  DG_SERVICE: 'DG service',
  FIRE_SAFETY: 'Fire safety',
  CCTV_SYSTEMS: 'CCTV systems',
  STP_WTP: 'STP / WTP',
  IT_SOFTWARE: 'IT and software',
  LEGAL_PROFESSIONAL: 'Legal and professional',
  AUDIT_ACCOUNTING: 'Audit and accounting',
  STATIONERY: 'Stationery',
  OTHER: 'Other',
};
export const ENTITY_TYPE_LABEL: Record<EntityType, string> = {
  INDIVIDUAL: 'Individual',
  HUF: 'HUF',
  PROPRIETORSHIP: 'Proprietorship',
  PARTNERSHIP: 'Partnership',
  LLP: 'LLP',
  PRIVATE_LIMITED: 'Private limited',
  PUBLIC_LIMITED: 'Public limited',
  TRUST_SOCIETY: 'Trust or society',
  GOVERNMENT: 'Government',
  OTHER: 'Other',
};
export const KYC_DOC_LABEL: Record<KycDocType, string> = {
  GST_CERTIFICATE: 'GST certificate',
  PAN_COPY: 'PAN copy',
  CANCELLED_CHEQUE: 'Cancelled cheque',
  TRADE_LICENCE: 'Trade licence',
  PSARA_LICENCE: 'PSARA licence',
  LABOUR_LICENCE: 'Labour licence',
  INSURANCE: 'Insurance',
  MSME_CERTIFICATE: 'MSME certificate',
  AGREEMENT: 'Agreement',
  OTHER: 'Other',
};
export const CONTRACT_TYPE_LABEL: Record<ContractType, string> = {
  AMC: 'AMC',
  CAMC: 'Comprehensive AMC',
  SERVICE: 'Service',
  MANPOWER: 'Manpower',
  RATE: 'Rate contract',
  OTHER: 'Other',
};
export const BILLING_CYCLE_LABEL: Record<BillingCycle, string> = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  HALF_YEARLY: 'Half-yearly',
  ANNUAL: 'Annual',
  ONE_TIME: 'One time',
  ON_CALL: 'On call',
};
export const UOM_LABEL: Record<Uom, string> = {
  NOS: 'Nos',
  KG: 'kg',
  LTR: 'litre',
  MTR: 'metre',
  SQFT: 'sq ft',
  SQM: 'sq m',
  HOUR: 'hour',
  DAY: 'day',
  MONTH: 'month',
  JOB: 'job',
  SET: 'set',
  BOX: 'box',
};
export const ASSET_CATEGORY_LABEL: Record<AssetCategory, string> = {
  LIFT: 'Lift',
  DG_SET: 'DG set',
  PUMP: 'Pump',
  CCTV: 'CCTV',
  FIRE_SYSTEM: 'Fire system',
  STP: 'STP',
  WTP: 'WTP',
  TRANSFORMER: 'Transformer',
  SOLAR: 'Solar',
  ELECTRICAL_PANEL: 'Electrical panel',
  GYM_EQUIPMENT: 'Gym equipment',
  INTERCOM: 'Intercom',
  ACCESS_CONTROL: 'Access control',
  BOOM_BARRIER: 'Boom barrier',
  WATER_TANK: 'Water tank',
  HVAC: 'HVAC',
  FURNITURE: 'Furniture',
  IT_EQUIPMENT: 'IT equipment',
  OTHER: 'Other',
};
/** 7.0 code prefixes (`LIFT-001`). */
export const ASSET_CODE_PREFIX: Record<AssetCategory, string> = {
  LIFT: 'LIFT',
  DG_SET: 'DG',
  PUMP: 'PUMP',
  CCTV: 'CCTV',
  FIRE_SYSTEM: 'FIRE',
  STP: 'STP',
  WTP: 'WTP',
  TRANSFORMER: 'TRF',
  SOLAR: 'SOLAR',
  ELECTRICAL_PANEL: 'PANEL',
  GYM_EQUIPMENT: 'GYM',
  INTERCOM: 'ICOM',
  ACCESS_CONTROL: 'ACS',
  BOOM_BARRIER: 'BOOM',
  WATER_TANK: 'TANK',
  HVAC: 'HVAC',
  FURNITURE: 'FURN',
  IT_EQUIPMENT: 'IT',
  OTHER: 'AST',
};
/** 7.6 `isCritical` defaults to true for these categories. */
export const CRITICAL_BY_DEFAULT: AssetCategory[] = [
  'LIFT',
  'DG_SET',
  'PUMP',
  'FIRE_SYSTEM',
  'TRANSFORMER',
  'STP',
];
export const STATUTORY_LABEL: Record<StatutoryType, string> = {
  NONE: 'None',
  LIFT_LICENCE: 'Lift licence',
  FIRE_NOC: 'Fire NOC',
  PRESSURE_VESSEL: 'Pressure vessel',
  ELECTRICAL_INSPECTION: 'Electrical inspection',
  POLLUTION_CONSENT: 'Pollution consent',
  OTHER: 'Other',
};
export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: 'P1 · Urgent',
  P2: 'P2 · High',
  P3: 'P3 · Normal',
  P4: 'P4 · Low',
};
export const WORK_TYPE_LABEL: Record<WorkType, string> = {
  PREVENTIVE: 'Preventive',
  CORRECTIVE: 'Corrective',
  BREAKDOWN: 'Breakdown',
  INSPECTION: 'Inspection',
  INSTALLATION: 'Installation',
  OTHER: 'Other',
};
export const SOURCE_LABEL: Record<WorkOrderSource, string> = {
  SCHEDULE: 'Schedule',
  TICKET: 'Ticket',
  ADHOC: 'Ad hoc',
};
export const FREQUENCY_LABEL: Record<Frequency, [one: string, many: string]> = {
  DAILY: ['day', 'days'],
  WEEKLY: ['week', 'weeks'],
  MONTHLY: ['month', 'months'],
  QUARTERLY: ['quarter', 'quarters'],
  HALF_YEARLY: ['half year', 'half years'],
  YEARLY: ['year', 'years'],
};
const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** S10 recurrence builder line: "Every 1 month on day 5", "Every 2 weeks on Monday". Weekday 1 = Monday. */
export function recurrenceLabel(s: {
  frequency: Frequency | null;
  intervalCount: number;
  weekday?: number | null;
  dayOfMonth?: number | null;
}): string {
  if (!s.frequency) return 'By meter reading';
  const [one, many] = FREQUENCY_LABEL[s.frequency];
  let out = `Every ${s.intervalCount} ${s.intervalCount === 1 ? one : many}`;
  if (s.frequency === 'WEEKLY' && s.weekday) out += ` on ${WEEKDAY[s.weekday - 1]}`;
  else if (s.frequency !== 'DAILY' && s.frequency !== 'WEEKLY' && s.dayOfMonth)
    out += ` on day ${s.dayOfMonth}`;
  return out;
}
export const METER_TYPE_LABEL: Record<MeterType, string> = {
  WATER: 'Water',
  ELECTRICITY: 'Electricity',
  GAS: 'Gas',
  DG_RUN_HOURS: 'DG run hours',
  SOLAR_GENERATION: 'Solar generation',
  OTHER: 'Other',
};
export const METER_SCOPE_LABEL: Record<MeterScope, string> = {
  SOCIETY_MAIN: 'Society main',
  COMMON: 'Common area',
  UNIT: 'Flat',
  ASSET: 'Asset',
};
export const METER_UOM_LABEL: Record<MeterUom, string> = {
  KL: 'kL',
  KWH: 'kWh',
  SCM: 'SCM',
  HOURS: 'h',
  UNITS: 'units',
};
/** BR-21-62: `uom` is fixed by the meter type. */
export const UOM_OF_METER: Record<MeterType, MeterUom> = {
  WATER: 'KL',
  ELECTRICITY: 'KWH',
  SOLAR_GENERATION: 'KWH',
  GAS: 'SCM',
  DG_RUN_HOURS: 'HOURS',
  OTHER: 'UNITS',
};
/** BR-21-62: billable only for flat meters of these types. */
export const BILLABLE_METER_TYPES: MeterType[] = ['WATER', 'ELECTRICITY', 'GAS'];
export const labelOf = words;

// ---------------------------------------------------------------- chips for the state machines (section 6)

type ChipMap<K extends string> = Record<K, [string, Tone]>;

/** 6.1 */
export const VENDOR_STATUS_CHIP: ChipMap<VendorStatus> = {
  ACTIVE: ['Active', 'ok'],
  SUSPENDED: ['Suspended', 'warn'],
  BLACKLISTED: ['Blacklisted', 'bad'],
  INACTIVE: ['Inactive', 'neutral'],
};
/** 6.2 (S1 "Bank" column). */
export const BANK_STATUS_CHIP: ChipMap<BankStatus> = {
  VERIFIED: ['Verified', 'ok'],
  PENDING_VERIFICATION: ['Pending', 'warn'],
  NONE: ['None', 'neutral'],
};
export const PORTAL_STATUS_CHIP: ChipMap<PortalStatus> = {
  ENABLED: ['Work app on', 'ok'],
  REVOKED: ['Revoked', 'neutral'],
  NONE: ['No login', 'neutral'],
};
/** 6.3 */
export const CONTRACT_STATUS_CHIP: ChipMap<ContractStatus> = {
  DRAFT: ['Draft', 'neutral'],
  ACTIVE: ['Active', 'ok'],
  EXPIRED: ['Expired', 'bad'],
  TERMINATED: ['Terminated', 'bad'],
  RENEWED: ['Renewed', 'info'],
};
/** 6.4 */
export const PO_STATUS_CHIP: ChipMap<PoStatus> = {
  DRAFT: ['Draft', 'neutral'],
  PENDING_APPROVAL: ['Pending approval', 'warn'],
  CHANGES_REQUESTED: ['Changes requested', 'warn'],
  REJECTED: ['Rejected', 'bad'],
  APPROVED: ['Approved', 'info'],
  ISSUED: ['Issued', 'info'],
  PARTIALLY_RECEIVED: ['Partly received', 'gold'],
  RECEIVED: ['Received', 'ok'],
  CLOSED: ['Closed', 'neutral'],
  CANCELLED: ['Cancelled', 'neutral'],
};
/** S6 status timeline steps. */
export const PO_TIMELINE: PoStatus[] = ['DRAFT', 'APPROVED', 'ISSUED', 'RECEIVED', 'CLOSED'];
/** 6.5 */
export const BILL_STATUS_CHIP: ChipMap<BillStatus> = {
  DRAFT: ['Draft', 'neutral'],
  PENDING_APPROVAL: ['Pending approval', 'warn'],
  CHANGES_REQUESTED: ['Changes requested', 'warn'],
  REJECTED: ['Rejected', 'bad'],
  APPROVED: ['Approved · unpaid', 'info'],
  PARTIALLY_PAID: ['Partly paid', 'gold'],
  PAID: ['Paid', 'ok'],
  CANCELLED: ['Cancelled', 'neutral'],
};
export const MATCH_STATUS_CHIP: ChipMap<MatchStatus> = {
  NOT_APPLICABLE: ['No PO', 'neutral'],
  MATCHED: ['Matched', 'ok'],
  VARIANCE: ['Variance', 'warn'],
};
/** 6.6 */
export const ASSET_STATUS_CHIP: ChipMap<AssetStatus> = {
  ACTIVE: ['Active', 'ok'],
  UNDER_MAINTENANCE: ['Under maintenance', 'warn'],
  BREAKDOWN: ['Breakdown', 'bad'],
  STANDBY: ['Standby', 'info'],
  RETIRED: ['Retired', 'neutral'],
  DISPOSED: ['Disposed', 'neutral'],
};
/** 6.7 */
export const SCHEDULE_STATUS_CHIP: ChipMap<ScheduleStatus> = {
  ACTIVE: ['Active', 'ok'],
  PAUSED: ['Paused', 'warn'],
  ARCHIVED: ['Archived', 'neutral'],
};
/** 6.8 */
export const WORK_ORDER_STATUS_CHIP: ChipMap<WorkOrderStatus> = {
  OPEN: ['Open', 'warn'],
  ASSIGNED: ['Assigned', 'info'],
  IN_PROGRESS: ['In progress', 'info'],
  ON_HOLD: ['On hold', 'gold'],
  COMPLETED: ['Awaiting sign-off', 'warn'],
  VERIFIED: ['Verified', 'ok'],
  CANCELLED: ['Cancelled', 'neutral'],
};
/** S11 board columns, in order. */
export const BOARD_COLUMNS: WorkOrderStatus[] = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED'];
export const PRIORITY_CHIP: ChipMap<Priority> = {
  P1: ['P1', 'bad'],
  P2: ['P2', 'warn'],
  P3: ['P3', 'info'],
  P4: ['P4', 'neutral'],
};
export const METER_STATUS_CHIP: ChipMap<MeterStatus> = {
  ACTIVE: ['Active', 'ok'],
  FAULTY: ['Faulty', 'warn'],
  REPLACED: ['Replaced', 'neutral'],
  REMOVED: ['Removed', 'neutral'],
};
/** 6.9 */
export const READING_STATUS_CHIP: ChipMap<ReadingStatus> = {
  RECORDED: ['Recorded', 'warn'],
  APPROVED: ['Approved', 'ok'],
  REJECTED: ['Rejected', 'bad'],
  VOID: ['Void', 'neutral'],
};
export const READING_FLAG_CHIP: ChipMap<ReadingFlag> = {
  NONE: ['', 'neutral'],
  HIGH: ['High', 'bad'],
  ZERO: ['Zero', 'warn'],
};
/** S8 statutory badge: red under 30 days (and once due). */
export const statutoryTone = (daysLeft: number | null): Tone =>
  daysLeft == null ? 'neutral' : daysLeft < 30 ? 'bad' : daysLeft < 60 ? 'warn' : 'ok';

// ---------------------------------------------------------------- GSTIN and PAN (BR-21-2, BR-21-3)

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const STATE_NAME = new Map<string, string>([...STATE_CODES, ['97', 'Other territory']]);

/** The 15th character the first 14 call for (BR-21-2). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]!) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36]!;
}
/** GST state name of a 2-digit code, or null when the code is not a GST state. */
export const gstStateName = (code: string | null | undefined): string | null =>
  (code && STATE_NAME.get(code)) || null;
/**
 * S2 live GSTIN check: `{ ok, stateCode, stateName, pan }` when valid; otherwise `{ ok: false, reason }` with the
 * same reasons the API would give (`INVALID_GSTIN`).
 */
export function checkGstin(
  raw: string,
):
  | { ok: true; gstin: string; stateCode: string; stateName: string; pan: string }
  | { ok: false; reason: 'FORMAT' | 'STATE' | 'CHECK' } {
  const g = raw.trim().toUpperCase();
  if (!GSTIN_RE.test(g)) return { ok: false, reason: 'FORMAT' };
  const stateName = gstStateName(g.slice(0, 2));
  if (!stateName) return { ok: false, reason: 'STATE' };
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return { ok: false, reason: 'CHECK' };
  return { ok: true, gstin: g, stateCode: g.slice(0, 2), stateName, pan: g.slice(2, 12) };
}
export const isPan = (raw: string) => PAN_RE.test(raw.trim().toUpperCase());
/** BR-21-3: GSTIN characters 3-12 must equal the PAN. */
export const panMatchesGstin = (pan: string, gstin: string) =>
  gstin.trim().toUpperCase().slice(2, 12) === pan.trim().toUpperCase();
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;

// ---------------------------------------------------------------- numbers

/** Milli-units → a plain number string with up to 3 decimals: 1252960 → "1,252.96". */
export function milliText(milli: number | null | undefined, digits = 3): string {
  if (milli == null) return '-';
  return (milli / 1000).toLocaleString('en-IN', { maximumFractionDigits: digits });
}
/** Milli-units with the meter unit: (18400, 'KL') → "18.4 kL". */
export const milliWithUom = (milli: number | null | undefined, uom: MeterUom) =>
  milli == null ? '-' : `${milliText(milli)} ${METER_UOM_LABEL[uom]}`;
/** Water consumption in litres (1 milli-kL = 1 litre): 18400 → "18,400 L". */
export const litresText = (milli: number) => `${milli.toLocaleString('en-IN')} L`;
/** "12.5" (user text) → 12500 milli; null when it is not a number ≥ 0 with ≤ 3 decimals. */
export function toMilli(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,3})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return Number(w) * 1000 + Number(f.padEnd(3, '0'));
}
/** "18.0000" → "18 %"; "0.2500" → "0.25 %". */
export const pctLabel = (rate: string | null) => (rate == null ? '-' : `${Number(rate)} %`);
/** BR-21-21 integer half-up rounding of `a × b ÷ d`. */
export function roundDiv(a: number, b: number, d: number): number {
  const zero = BigInt(0);
  const n = BigInt(a) * BigInt(b);
  const big = BigInt(d);
  const q = n / big;
  const r = n % big;
  const away = BigInt(2) * (r < zero ? -r : r) >= big;
  return Number(away ? q + BigInt(n < zero ? -1 : 1) : q);
}
/**
 * S5 live line amounts (BR-21-21; the server's numbers win on save): taxable = qty × rate ÷ 1000; intra-state CGST =
 * SGST = taxable × rate4 ÷ 2,000,000; inter-state IGST = taxable × rate4 ÷ 1,000,000.
 */
export function lineAmounts(
  l: { quantityMilli: number; ratePaise: number; gstRatePct: string },
  interState: boolean,
) {
  const taxable = roundDiv(l.quantityMilli, l.ratePaise, 1000);
  const rate4 = Math.round(Number(l.gstRatePct) * 10000);
  const half = interState ? 0 : roundDiv(taxable, rate4, 2_000_000);
  const igst = interState ? roundDiv(taxable, rate4, 1_000_000) : 0;
  return { taxable, cgst: half, sgst: half, igst, total: taxable + 2 * half + igst };
}
/** "4.50" → "4.5 (6)"; null → "No ratings". */
export const ratingLabel = (avg: string | null, count = 0) =>
  avg == null || !count ? 'No ratings' : `${Number(avg).toFixed(1)} (${count})`;
/** Minutes → "2h 30m". */
export function minutesLabel(min: number | null | undefined): string {
  if (min == null) return '-';
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

// ---------------------------------------------------------------- errors (section 12)

export const VENDORS_ERROR_TEXT: Record<string, string> = {
  INVALID_GSTIN: 'The GSTIN is not valid. Check the state code and the last character.',
  INVALID_PAN: 'The PAN is not valid.',
  GSTIN_PAN_MISMATCH: 'The PAN does not match characters 3 to 12 of the GSTIN.',
  INVALID_IFSC: 'The IFSC is not valid.',
  NOT_THE_REQUESTER: 'Only the person who raised it can resubmit.',
  VENDOR_NOT_FOUND: 'This vendor no longer exists.',
  CONTRACT_NOT_FOUND: 'This contract no longer exists.',
  PURCHASE_ORDER_NOT_FOUND: 'This purchase order no longer exists.',
  VENDOR_BILL_NOT_FOUND: 'This bill no longer exists.',
  ASSET_NOT_FOUND: 'This asset was not found.',
  SCHEDULE_NOT_FOUND: 'This schedule no longer exists.',
  WORK_ORDER_NOT_FOUND: 'This work order no longer exists.',
  METER_NOT_FOUND: 'This meter no longer exists.',
  READING_NOT_FOUND: 'This reading no longer exists.',
  LOCATION_NOT_FOUND: 'The location was not found or is archived.',
  UNIT_NOT_FOUND: 'The flat was not found.',
  STAFF_NOT_FOUND: 'The staff member was not found.',
  CHECKLIST_TEMPLATE_NOT_FOUND: 'The checklist template was not found or is inactive.',
  FILE_NOT_FOUND: 'The file was not found.',
  STALE_VERSION: 'Someone else changed this just now. Reload and try again.',
  INVALID_STATE: 'This action is not allowed in the current status.',
  MAKER_CHECKER_VIOLATION: 'Someone other than the person who made the change must decide.',
  VENDOR_GSTIN_EXISTS: 'Another vendor already has this GSTIN.',
  VENDOR_IN_USE: 'This vendor has open records and cannot be deleted.',
  PORTAL_ACCESS_ACTIVE: 'Revoke the vendor login before deleting.',
  PORTAL_ALREADY_ENABLED: 'The vendor login is already on.',
  PORTAL_USER_IN_USE: 'This login already belongs to another vendor.',
  ALREADY_MEMBER: 'This mobile number already has another role in the society.',
  BANK_DETAILS_UNCHANGED: 'These are the same bank details as the verified ones.',
  ALREADY_RENEWED: 'This contract has already been renewed.',
  APPROVAL_ALREADY_PENDING: 'An approval request is already open for this.',
  PO_HAS_ACTIVITY: 'This purchase order has receipts or bills.',
  PDF_NOT_READY: 'The PDF is still being prepared. Try again in a few seconds.',
  DUPLICATE_VENDOR_INVOICE: 'This vendor invoice number is already used this financial year.',
  BILL_HAS_PAYMENTS: 'This bill has payments and cannot be cancelled.',
  PERIOD_LOCKED: 'The accounting period of this date is locked.',
  ASSET_IN_USE: 'This asset has open records and cannot be deleted.',
  WORK_ORDER_EXISTS_FOR_TICKET: 'This ticket already has an open work order.',
  METER_CODE_EXISTS: 'Another meter already uses this code.',
  BILLABLE_METER_EXISTS: 'This flat already has an active billable meter of this type.',
  READING_OUT_OF_ORDER: 'The reading date must be after the latest reading of this meter.',
  READING_NOT_LATEST: 'Only the latest reading of a meter can be changed.',
  PREVIOUS_READING_NOT_APPROVED: 'Approve the earlier reading of this meter first.',
  READING_BILLED: 'This reading is already billed.',
  FILE_NOT_READY: 'The file is still being scanned. Try again shortly.',
  VENDOR_NOT_ACTIVE: 'This vendor is not active.',
  VENDOR_BLACKLISTED: 'This vendor is blacklisted.',
  VENDOR_KYC_EXPIRED: 'A KYC document of this vendor has expired.',
  INVALID_CONTRACT_DATES: 'The contract dates are not valid.',
  CONTRACT_NOT_ACTIVE: 'The contract is not active or belongs to another vendor.',
  GST_NOT_ALLOWED: 'This vendor is not registered for GST, so GST cannot be charged.',
  GST_SPLIT_INVALID: 'Use CGST and SGST within the state, IGST across states.',
  QUOTATIONS_REQUIRED: 'Attach more quotations or explain why.',
  QUOTATION_JUSTIFICATION_REQUIRED: 'Explain why a quotation other than the lowest was selected.',
  QUOTATION_VENDOR_MISMATCH: 'The selected quotation belongs to another vendor.',
  INVALID_LEDGER_ACCOUNT: 'This ledger head cannot be used here.',
  RECEIPT_EXCEEDS_ORDER: 'The received quantity is more than ordered.',
  RECEIPT_BELOW_BILLED: 'The received value would fall below what is already billed.',
  COMPLETION_EVIDENCE_REQUIRED: 'Add a photo or file as proof.',
  PO_NOT_BILLABLE: 'This purchase order cannot take bills now.',
  PO_VENDOR_MISMATCH: 'The purchase order belongs to another vendor.',
  BILL_TOTAL_MISMATCH: 'The total does not add up. Check the amounts.',
  BILL_COPY_REQUIRED: 'Upload a copy of the bill.',
  BILL_VARIANCE_REASON_REQUIRED: 'The bill differs from the received value. Give a reason.',
  TDS_REASON_REQUIRED: 'Give a reason for changing the suggested TDS.',
  TDS_INVALID: 'TDS cannot be more than the taxable value.',
  DATE_OUT_OF_RANGE: 'The bill date cannot be in the future or older than a year.',
  JOURNAL_NOT_BALANCED: 'The bill could not be posted. Contact support.',
  FILE_NOT_LINKABLE: 'A file could not be attached. Upload it again.',
  INVALID_PARENT_ASSET: 'The parent asset is not valid.',
  ASSET_NOT_ACTIVE: 'The asset is retired or disposed.',
  SCHEDULE_TARGET_REQUIRED: 'Choose an asset or a location.',
  WORK_TARGET_REQUIRED: 'Choose an asset, a location or a flat.',
  INVALID_RECURRENCE: 'The repeat settings do not fit together.',
  METER_TYPE_MISMATCH: 'This meter cannot drive the schedule.',
  ASSIGNEE_NOT_ELIGIBLE: 'The chosen staff member or vendor is not active.',
  CHECKLIST_PENDING: 'Finish the checklist first.',
  METER_READING_REQUIRED: 'Enter the meter reading at completion.',
  REOPEN_LIMIT_REACHED: 'This work order has been reopened 5 times.',
  READING_DECREASED: 'The reading is below the previous one. Use a meter reset if the meter rolled over.',
  READING_PHOTO_REQUIRED: 'Add a photo of the meter.',
  IMPORT_INVALID: 'Some rows have errors. Nothing was saved.',
  IMPORT_TOO_LARGE: 'The file has more than 2,000 rows.',
  IMPORT_HEADER_INVALID: 'The header must be meterCode,readingDate,readingValue,note.',
  RATE_LIMITED: 'Too many tries. Wait a while and try again.',
};
/** `data.warnings[]` texts (spec 12). */
export function warningText(w: { code: string; vendorCode?: string }): string {
  if (w.code === 'BANK_ACCOUNT_SHARED')
    return `Another vendor${w.vendorCode ? ` (${w.vendorCode})` : ''} has the same bank account. Check before verifying.`;
  if (w.code === 'VENDOR_KYC_EXPIRED') return 'A KYC document of this vendor has expired.';
  return VENDORS_ERROR_TEXT[w.code] ?? words(w.code);
}

/** `lines.3.quantityMilli` / `readings[3].readingMilli` → "Row 4, quantity milli". */
export function fieldLabel(field: string): string {
  const parts = field.split(/[.[\]]+/).filter(Boolean);
  const last = parts.at(-1) ?? field;
  const row = parts.find(p => /^\d+$/.test(p));
  const w = last
    .replace(/(Paise|Milli)$/, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase();
  const name = w.charAt(0).toUpperCase() + w.slice(1);
  return row === undefined ? name : `Row ${Number(row) + 1}, ${name.toLowerCase()}`;
}
const sentence = (m: string) => (/[.!?]$/.test(m) ? m : `${m}.`);

export const vendorsError = (e: unknown): string => {
  if (!(e instanceof ApiError)) return e instanceof Error ? e.message : 'Something went wrong. Try again.';
  if (e.code === 'VALIDATION_FAILED' && e.errors?.length)
    return e.errors
      .map(x => sentence(x.field ? `${fieldLabel(x.field)}: ${x.message}` : x.message))
      .join(' ');
  return VENDORS_ERROR_TEXT[e.code] ?? e.message;
};
/** The error as `ErrorState` shows it: readable, keeping the support reference. */
export const plainVendorsError = (e: unknown): unknown =>
  e instanceof ApiError
    ? new ApiError(e.status, e.code, vendorsError(e), e.errors, e.requestId, e.retryAfterSeconds)
    : e;
export const isPlanError = (e: unknown) =>
  e instanceof ApiError && e.status === 402 && e.code === 'FEATURE_NOT_IN_PLAN';
export const isStale = (e: unknown) => e instanceof ApiError && e.code === 'STALE_VERSION';
/** Field errors of a 400 or 422: `{ field: message }`. */
export function fieldErrorsOf(e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.errors) return {};
  return Object.fromEntries(e.errors.filter(x => x.field).map(x => [x.field, x.message]));
}
/** `errors[0].vendorId` of `409 VENDOR_GSTIN_EXISTS` (8.1.2). */
export function existingVendorId(e: unknown): number | null {
  if (!(e instanceof ApiError) || !e.errors?.length) return null;
  const id = Number((e.errors[0] as unknown as Record<string, unknown>).vendorId);
  return Number.isFinite(id) && id > 0 ? id : null;
}

// ---------------------------------------------------------------- uploads (spec 13 purposes)

/** `VENDOR_DOCUMENT` (KYC, contracts, quotations): PDF, PNG or JPEG, up to 10 MB. */
export const VENDOR_DOC_ACCEPT = 'application/pdf,image/png,image/jpeg';
export const VENDOR_DOC_MAX_BYTES = 10 * 1024 * 1024;
/** `VENDOR_INVOICE` (bill copies): PDF, PNG, JPEG or WebP, up to 10 MB. */
export const VENDOR_INVOICE_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
export const VENDOR_INVOICE_MAX_BYTES = 10 * 1024 * 1024;
/** `ASSET_MEDIA` (photos, manuals): PDF, PNG, JPEG or WebP, up to 25 MB. */
export const ASSET_MEDIA_ACCEPT = 'application/pdf,image/png,image/jpeg,image/webp';
/** `WORK_PHOTO` (work, receipt and meter photos): PNG, JPEG, WebP or MP4, up to 25 MB. */
export const WORK_PHOTO_ACCEPT = 'image/png,image/jpeg,image/webp,video/mp4';
export const MEDIA_MAX_BYTES = 25 * 1024 * 1024;
