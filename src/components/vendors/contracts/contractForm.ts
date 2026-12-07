/**
 * Contract form (spec 21 8.2.2; S4 drawer): form state, client checks of BR-21-15, 17 and 8.2.2, and the request
 * bodies. In ACTIVE only `ACTIVE_FIELDS` may change (`409 INVALID_STATE` otherwise).
 */
import type {
  BillingCycle,
  ContractDetail,
  ContractInput,
  ContractPatch,
  ContractRenewInput,
  ContractType,
  CoveredAsset,
  FileRef,
} from '@/types/vendors';

export interface ContractForm {
  vendorId: number | null;
  vendorLabel: string;
  contractRef: string;
  title: string;
  contractType: ContractType | '';
  scope: string;
  startDate: string;
  endDate: string;
  /** Rupees as typed. */
  value: string;
  gstIncluded: boolean;
  billingCycle: BillingCycle | '';
  installment: string;
  slaResponseHours: string;
  slaResolutionHours: string;
  visitsPerYear: string;
  penaltyTerms: string;
  /** "60, 30, 7". */
  reminderDays: string;
  assets: CoveredAsset[];
  /** Documents already on record plus new uploads. */
  files: FileRef[];
}

/** 8.2.2: the only fields PATCH accepts while the contract is ACTIVE. */
export const ACTIVE_FIELDS = [
  'contractRef',
  'scope',
  'slaResponseHours',
  'slaResolutionHours',
  'visitsPerYear',
  'penaltyTerms',
  'reminderDays',
  'assetIds',
  'fileIds',
] as const;

export const emptyContractForm = (vendor?: { id: number; label: string }): ContractForm => ({
  vendorId: vendor?.id ?? null,
  vendorLabel: vendor?.label ?? '',
  contractRef: '',
  title: '',
  contractType: '',
  scope: '',
  startDate: '',
  endDate: '',
  value: '',
  gstIncluded: false,
  billingCycle: '',
  installment: '',
  slaResponseHours: '',
  slaResolutionHours: '',
  visitsPerYear: '',
  penaltyTerms: '',
  reminderDays: '60, 30, 7',
  assets: [],
  files: [],
});

const rupees = (paise: number | null) => (paise == null ? '' : String(paise / 100));
const n = (v: number | null) => (v == null ? '' : String(v));

export const contractFormOf = (c: ContractDetail): ContractForm => ({
  vendorId: c.vendor?.id ?? null,
  vendorLabel: c.vendor ? `${c.vendor.legalName} (${c.vendor.vendorCode})` : '',
  contractRef: c.contractRef ?? '',
  title: c.title,
  contractType: c.contractType,
  scope: c.scope ?? '',
  startDate: c.startDate,
  endDate: c.endDate,
  value: rupees(c.valuePaise),
  gstIncluded: c.gstIncluded,
  billingCycle: c.billingCycle,
  installment: rupees(c.installmentPaise),
  slaResponseHours: n(c.slaResponseHours),
  slaResolutionHours: n(c.slaResolutionHours),
  visitsPerYear: n(c.visitsPerYear),
  penaltyTerms: c.penaltyTerms ?? '',
  reminderDays: c.reminderDays.join(', '),
  assets: c.coveredAssets,
  files: c.documents,
});

const MONEY_RE = /^\d+(\.\d{1,2})?$/;
/** "64,000.50" → 6400050 paise; null when not money. */
export function toPaise(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (!MONEY_RE.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}
/** "60, 30, 7" → [60, 30, 7] (descending, BR-21-17); null when not 1-3 distinct whole numbers 1-180. */
export function parseReminderDays(text: string): number[] | null {
  const parts = text
    .split(/[,\s]+/)
    .map(s => s.trim())
    .filter(Boolean);
  if (!parts.length || parts.length > 3 || parts.some(p => !/^\d{1,3}$/.test(p))) return null;
  const days = parts.map(Number);
  if (days.some(d => d < 1 || d > 180) || new Set(days).size !== days.length) return null;
  return days.sort((a, b) => b - a);
}
const intIn = (text: string, min: number, max: number) =>
  /^\d{1,4}$/.test(text.trim()) && Number(text) >= min && Number(text) <= max;
/** `end` is at most 10 years after `start` (BR-21-15). */
const withinTenYears = (start: string, end: string) => {
  const [y, m, d] = start.split('-').map(Number);
  const limit = `${String(y! + 10).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return end <= limit;
};

/** Client checks of 8.2.2 and BR-21-15, 17. */
export function contractFormErrors(f: ContractForm): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.vendorId) e.vendorId = 'Pick the vendor.';
  const title = f.title.trim();
  if (title.length < 3 || title.length > 150) e.title = 'Enter a title of 3 to 150 characters.';
  if (!f.contractType) e.contractType = 'Pick the contract type.';
  if (f.contractRef.trim().length > 40) e.contractRef = 'Use at most 40 characters.';
  if (f.scope.trim().length > 2000) e.scope = 'Use at most 2000 characters.';
  if (!f.startDate) e.startDate = 'Pick the start date.';
  if (!f.endDate) e.endDate = 'Pick the end date.';
  else if (f.startDate && f.endDate < f.startDate)
    e.endDate = 'The end date must be on or after the start date.';
  else if (f.startDate && !withinTenYears(f.startDate, f.endDate))
    e.endDate = 'A contract can run for at most 10 years.';
  const value = toPaise(f.value);
  if (value == null || value > 10_000_000_000) e.value = 'Enter the contract value in rupees.';
  if (!f.billingCycle) e.billingCycle = 'Pick the billing cycle.';
  if (f.installment.trim()) {
    const inst = toPaise(f.installment);
    if (inst == null) e.installment = 'Enter the instalment in rupees.';
    else if (value != null && inst > value) e.installment = 'The instalment cannot be more than the value.';
  }
  if (f.slaResponseHours.trim() && !intIn(f.slaResponseHours, 1, 720))
    e.slaResponseHours = 'Enter 1 to 720 hours.';
  if (f.slaResolutionHours.trim()) {
    if (!intIn(f.slaResolutionHours, 1, 2160)) e.slaResolutionHours = 'Enter 1 to 2160 hours.';
    else if (f.slaResponseHours.trim() && Number(f.slaResolutionHours) < Number(f.slaResponseHours))
      e.slaResolutionHours = 'Resolution cannot be quicker than the response.';
  }
  if (f.visitsPerYear.trim() && !intIn(f.visitsPerYear, 0, 365)) e.visitsPerYear = 'Enter 0 to 365 visits.';
  if (f.penaltyTerms.trim().length > 1000) e.penaltyTerms = 'Use at most 1000 characters.';
  if (f.reminderDays.trim() && !parseReminderDays(f.reminderDays))
    e.reminderDays = 'Enter 1 to 3 different numbers of days from 1 to 180, like 60, 30, 7.';
  if (f.assets.length > 100) e.assetIds = 'Pick at most 100 assets.';
  if (f.files.length > 10) e.fileIds = 'Attach at most 10 documents.';
  return e;
}

const opt = (s: string) => (s.trim() ? s.trim() : null);
const optInt = (s: string) => (s.trim() ? Number(s.trim()) : null);

/** The 8.2.2 create body. Empty reminder days are left out (the society default applies). */
export function contractBody(f: ContractForm): ContractInput {
  const reminder = f.reminderDays.trim() ? parseReminderDays(f.reminderDays) : null;
  return {
    vendorId: f.vendorId!,
    contractRef: opt(f.contractRef),
    title: f.title.trim(),
    contractType: f.contractType as ContractType,
    scope: opt(f.scope),
    startDate: f.startDate,
    endDate: f.endDate,
    valuePaise: toPaise(f.value) ?? 0,
    gstIncluded: f.gstIncluded,
    billingCycle: f.billingCycle as BillingCycle,
    installmentPaise: f.installment.trim() ? toPaise(f.installment) : null,
    slaResponseHours: optInt(f.slaResponseHours),
    slaResolutionHours: optInt(f.slaResolutionHours),
    visitsPerYear: optInt(f.visitsPerYear),
    penaltyTerms: opt(f.penaltyTerms),
    ...(reminder ? { reminderDays: reminder } : {}),
    assetIds: f.assets.map(a => a.id),
    fileIds: f.files.map(x => x.id),
  };
}

/** 8.2.2 PATCH: changed fields only (only `ACTIVE_FIELDS` while ACTIVE), plus `version`. */
export function contractPatch(
  initial: ContractForm,
  f: ContractForm,
  version: number,
  active: boolean,
): ContractPatch {
  const a = contractBody(initial) as unknown as Record<string, unknown>;
  const b = contractBody(f) as unknown as Record<string, unknown>;
  const allowed: readonly string[] = ACTIVE_FIELDS;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b)) {
    if (k === 'vendorId' || (active && !allowed.includes(k))) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
  }
  return { ...(out as Partial<ContractPatch>), version };
}

/**
 * Renewal defaults (BR-21-19): the next period of the same length, same value. A period of whole months (1 Apr to
 * 31 Mar) stays whole months; any other length keeps its number of days.
 */
export function renewalDefaults(c: ContractDetail): { startDate: string; endDate: string; value: string } {
  const shift = (iso: string, months: number, days = 0) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() + months);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };
  const startDate = shift(c.endDate, 0, 1);
  const [sy, sm] = c.startDate.split('-').map(Number);
  const [ny, nm] = startDate.split('-').map(Number);
  const months = (ny! - sy!) * 12 + (nm! - sm!);
  if (months > 0 && shift(c.startDate, months) === startDate)
    return { startDate, endDate: shift(startDate, months, -1), value: rupees(c.valuePaise) };
  const days = Math.round((Date.parse(c.endDate) - Date.parse(c.startDate)) / 86_400_000);
  return { startDate, endDate: shift(startDate, 0, days), value: rupees(c.valuePaise) };
}

/**
 * Suggested title of a renewal, so the two contracts are told apart in pickers: the years in the title move by
 * the years between the two start dates ("Lift AMC 2026-27" -> "Lift AMC 2027-28", "Pest control 2026" ->
 * "Pest control 2027"). Empty when the title has no year or the start year does not change.
 */
export function renewalTitle(c: Pick<ContractDetail, 'title' | 'startDate'>, newStart: string): string {
  const years = Number(newStart.slice(0, 4)) - Number(c.startDate.slice(0, 4));
  if (!years) return '';
  let moved = false;
  const title = c.title.replace(
    /\b(\d{4})(?:([-/])(\d{2}|\d{4}))?\b/g,
    (_m, y: string, sep?: string, end?: string) => {
      moved = true;
      const from = Number(y) + years;
      if (!sep || !end) return String(from);
      const to = Number(end.length === 2 ? `${y.slice(0, 2)}${end}` : end) + years;
      return `${from}${sep}${end.length === 2 ? String(to).slice(-2) : to}`;
    },
  );
  return moved && title.length <= 150 ? title : '';
}

/** The 8.2.3 renew body; null with errors when the input is not valid. */
export function renewBody(
  c: ContractDetail,
  f: { startDate: string; endDate: string; value: string; installment: string; title: string },
): { body: ContractRenewInput | null; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  if (!f.startDate) e.startDate = 'Pick the start date.';
  else if (f.startDate <= c.startDate)
    e.startDate = 'The renewal must start after the current contract started.';
  if (!f.endDate || (f.startDate && f.endDate < f.startDate))
    e.endDate = 'The end date must be on or after the start date.';
  else if (f.startDate && !withinTenYears(f.startDate, f.endDate))
    e.endDate = 'A contract can run for at most 10 years.';
  const value = toPaise(f.value);
  if (value == null || value > 10_000_000_000) e.value = 'Enter the value in rupees.';
  const inst = f.installment.trim() ? toPaise(f.installment) : null;
  if (f.installment.trim() && (inst == null || (value != null && inst > value)))
    e.installment = 'The instalment must be money and not more than the value.';
  const title = f.title.trim();
  if (title && (title.length < 3 || title.length > 150)) e.title = 'Enter a title of 3 to 150 characters.';
  if (Object.keys(e).length) return { body: null, errors: e };
  return {
    body: {
      startDate: f.startDate,
      endDate: f.endDate,
      valuePaise: value!,
      ...(inst != null ? { installmentPaise: inst } : {}),
      ...(title ? { title } : {}),
      version: c.version,
    },
    errors: {},
  };
}
