/**
 * Spec 8.5 `details` per certificate type (BR-23-18): the form fields the wizard and "raise on behalf" show, and a
 * check that mirrors the server's Zod union so most mistakes show next to the field. The server still decides; only
 * keys of the chosen type are sent (unknown keys answer `400 VALIDATION_FAILED`).
 */
import { DUPLICATE_REASONS, type CertificateType } from '@/types/documents';

export type DetailValues = Record<string, string>;

export interface DetailField {
  key: string;
  label: string;
  kind: 'text' | 'date' | 'money' | 'mobile' | 'reason' | 'file' | 'number';
  required?: boolean;
  hint?: string;
  max?: number;
}

export const DETAIL_FIELDS: Record<CertificateType, DetailField[]> = {
  NOC_SALE: [
    { key: 'buyerName', label: 'Buyer name', kind: 'text', required: true, max: 150 },
    { key: 'expectedSaleDate', label: 'Expected sale date (optional)', kind: 'date' },
    { key: 'remarks', label: 'Remarks (optional)', kind: 'text', max: 200 },
  ],
  NOC_RENT: [
    { key: 'tenantName', label: 'Tenant name', kind: 'text', required: true, max: 150 },
    { key: 'tenantMobile', label: 'Tenant mobile (optional)', kind: 'mobile', max: 10 },
    { key: 'startDate', label: 'Licence from', kind: 'date', required: true },
    {
      key: 'endDate',
      label: 'Licence until',
      kind: 'date',
      required: true,
      hint: 'At most 36 months after the start.',
    },
    { key: 'remarks', label: 'Remarks (optional)', kind: 'text', max: 200 },
  ],
  NOC_LOAN: [
    { key: 'lenderName', label: 'Bank or lender', kind: 'text', required: true, max: 150 },
    { key: 'loanAmountPaise', label: 'Loan amount (₹)', kind: 'money', required: true },
    { key: 'loanPurpose', label: 'Loan purpose (optional)', kind: 'text', max: 100 },
  ],
  ADDRESS_PROOF: [
    {
      key: 'addressUse',
      label: 'Needed for',
      kind: 'text',
      required: true,
      max: 100,
      hint: 'For example "Bank KYC" or "Passport".',
    },
  ],
  NO_DUES: [
    {
      key: 'asOnDate',
      label: 'Dues as on (optional)',
      kind: 'date',
      hint: 'Today if left empty; at most 31 days back.',
    },
  ],
  MEMBERSHIP: [{ key: 'membershipUse', label: 'Needed for (optional)', kind: 'text', max: 100 }],
  SHARE_DUPLICATE: [
    {
      key: 'shareCertificateId',
      label: 'Share certificate id (optional)',
      kind: 'number',
      hint: 'Leave empty for the flat’s current certificate.',
    },
    { key: 'reason', label: 'Why a duplicate', kind: 'reason', required: true },
    {
      key: 'indemnityFileId',
      label: 'Indemnity bond (needed when lost)',
      kind: 'file',
      hint: 'A signed indemnity bond as a PDF or a photo.',
    },
  ],
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MOBILE = /^[6-9]\d{9}$/;
const dayDiff = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
/** `date` plus `months` calendar months (`YYYY-MM-DD`, end of month kept inside the month). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first.toISOString().slice(0, 10);
}
/** "2,50,000" or "250000.50" → paise; null when not a positive amount with at most 2 decimals. */
export function rupeesToPaise(v: string): number | null {
  const t = v.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/**
 * Checks the values of one type and builds the `details` body (only filled keys of that type). `today` is the
 * society date (`YYYY-MM-DD`).
 */
export function buildDetails(
  type: CertificateType,
  values: DetailValues,
  today: string,
): { details: Record<string, unknown>; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const details: Record<string, unknown> = {};
  const v = (k: string) => (values[k] ?? '').trim();
  const text = (k: string, min: number, max: number, required: boolean) => {
    const s = v(k);
    if (!s) {
      if (required) errors[k] = 'This is needed.';
      return;
    }
    if (s.length < min || s.length > max) errors[k] = `Enter ${min} to ${max} characters.`;
    else details[k] = s;
  };
  const date = (k: string, required: boolean) => {
    const s = v(k);
    if (!s) {
      if (required) errors[k] = 'Pick a date.';
      return null;
    }
    if (!DATE.test(s)) {
      errors[k] = 'Pick a date.';
      return null;
    }
    details[k] = s;
    return s;
  };
  switch (type) {
    case 'NOC_SALE': {
      text('buyerName', 2, 150, true);
      const d = date('expectedSaleDate', false);
      if (d && d < today) errors.expectedSaleDate = 'Pick today or a later date.';
      text('remarks', 0, 200, false);
      break;
    }
    case 'NOC_RENT': {
      text('tenantName', 2, 150, true);
      const m = v('tenantMobile');
      if (m) {
        if (MOBILE.test(m)) details.tenantMobile = m;
        else errors.tenantMobile = 'Enter a 10-digit Indian mobile number.';
      }
      const s = date('startDate', true);
      const e = date('endDate', true);
      if (s && e) {
        if (e <= s) errors.endDate = 'The end must be after the start.';
        else if (e > addMonths(s, 36)) errors.endDate = 'At most 36 months after the start.';
      }
      text('remarks', 0, 200, false);
      break;
    }
    case 'NOC_LOAN': {
      text('lenderName', 2, 150, true);
      const raw = v('loanAmountPaise');
      const p = raw ? rupeesToPaise(raw) : null;
      if (!raw) errors.loanAmountPaise = 'Enter the loan amount.';
      else if (p == null || p < 100 || p > 100_000_000_000)
        errors.loanAmountPaise = 'Enter an amount from ₹1 to ₹100 crore.';
      else details.loanAmountPaise = p;
      text('loanPurpose', 0, 100, false);
      break;
    }
    case 'ADDRESS_PROOF':
      text('addressUse', 3, 100, true);
      break;
    case 'NO_DUES': {
      const d = date('asOnDate', false);
      if (d && d > today) errors.asOnDate = 'The date cannot be in the future.';
      else if (d && dayDiff(d, today) > 31) errors.asOnDate = 'Pick a date in the last 31 days.';
      break;
    }
    case 'MEMBERSHIP':
      text('membershipUse', 0, 100, false);
      break;
    case 'SHARE_DUPLICATE': {
      const id = v('shareCertificateId');
      if (id) {
        if (/^[1-9]\d{0,15}$/.test(id)) details.shareCertificateId = Number(id);
        else errors.shareCertificateId = 'Enter the certificate number (id) or leave it empty.';
      }
      const reason = v('reason');
      if (!(DUPLICATE_REASONS as readonly string[]).includes(reason)) errors.reason = 'Pick a reason.';
      else details.reason = reason;
      const file = v('indemnityFileId');
      if (file) details.indemnityFileId = Number(file);
      else if (reason === 'LOST')
        errors.indemnityFileId = 'Attach the indemnity bond for a lost certificate.';
      break;
    }
  }
  return { details, errors };
}
