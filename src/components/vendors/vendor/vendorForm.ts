/**
 * Add / edit vendor form (spec 21 8.1.2, 8.1.3; S2): form state, the client checks of BR-21-2 … 4, 11 and 8.1.2, and
 * the request bodies. The API is the final judge; these checks only catch the obvious before a round trip.
 */
import type {
  EntityType,
  GstRegistrationType,
  KycDocType,
  KycDocumentInput,
  TdsSection,
  VendorCategory,
  VendorDetail,
  VendorInput,
  VendorPatch,
} from '@/types/vendors';
import { checkGstin, gstStateName, isPan, panMatchesGstin } from '../format';

export interface KycRow {
  /** Stable key for the list (a new row has no file yet). */
  key: string;
  docType: KycDocType | '';
  fileId: number | null;
  /** File name shown for a document already on record. */
  fileName: string | null;
  validUntil: string;
}

export interface VendorForm {
  legalName: string;
  tradeName: string;
  entityType: EntityType | '';
  primaryCategory: VendorCategory | '';
  otherCategories: VendorCategory[];
  gstRegistrationType: GstRegistrationType;
  gstin: string;
  pan: string;
  msmeUdyamNo: string;
  contactName: string;
  mobile: string;
  altMobile: string;
  email: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  stateCode: string;
  pincode: string;
  defaultTdsSection: TdsSection;
  /** Percent as typed ("2", "1.5"); sent as `"2.0000"`. */
  defaultTdsRatePct: string;
  paymentTermsDays: string;
  kycDocuments: KycRow[];
  notes: string;
}

let rowSeq = 0;
export const newKycRow = (over: Partial<KycRow> = {}): KycRow => ({
  key: `kyc-${++rowSeq}`,
  docType: '',
  fileId: null,
  fileName: null,
  validUntil: '',
  ...over,
});

export const emptyVendorForm = (): VendorForm => ({
  legalName: '',
  tradeName: '',
  entityType: '',
  primaryCategory: '',
  otherCategories: [],
  gstRegistrationType: 'REGULAR',
  gstin: '',
  pan: '',
  msmeUdyamNo: '',
  contactName: '',
  mobile: '',
  altMobile: '',
  email: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  stateCode: '',
  pincode: '',
  defaultTdsSection: 'NONE',
  defaultTdsRatePct: '',
  paymentTermsDays: '30',
  kycDocuments: [],
  notes: '',
});

/** "2.0000" → "2"; null → "". */
const pctText = (v: string | null) => (v == null ? '' : String(Number(v)));

export const vendorFormOf = (v: VendorDetail): VendorForm => ({
  legalName: v.legalName,
  tradeName: v.tradeName ?? '',
  entityType: v.entityType,
  primaryCategory: v.primaryCategory,
  otherCategories: v.otherCategories,
  gstRegistrationType: v.gstRegistrationType,
  gstin: v.gstin ?? '',
  pan: v.pan ?? '',
  msmeUdyamNo: v.msmeUdyamNo ?? '',
  contactName: v.contactName,
  mobile: v.mobile,
  altMobile: v.altMobile ?? '',
  email: v.email ?? '',
  addressLine1: v.addressLine1 ?? '',
  addressLine2: v.addressLine2 ?? '',
  city: v.city ?? '',
  stateCode: v.stateCode,
  pincode: v.pincode ?? '',
  defaultTdsSection: v.defaultTdsSection,
  defaultTdsRatePct: pctText(v.defaultTdsRatePct),
  paymentTermsDays: String(v.paymentTermsDays),
  kycDocuments: v.kycDocuments.map(d =>
    newKycRow({
      docType: d.docType,
      fileId: d.fileId,
      fileName: d.file?.name ?? `File ${d.fileId}`,
      validUntil: d.validUntil ?? '',
    }),
  ),
  notes: v.notes ?? '',
});

const MOBILE_RE = /^[6-9]\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UDYAM_RE = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
const PIN_RE = /^[1-9]\d{5}$/;
const STATE_RE = /^(0[1-9]|[12]\d|3[0-8]|97)$/;
const RATE_RE = /^\d{1,2}(\.\d{1,4})?$/;
const up = (s: string) => s.trim().toUpperCase();

/** The live GSTIN line of S2: state name and PAN autofill, or why it is not valid. */
export function gstinHint(raw: string): { ok: boolean; text: string } | null {
  if (!raw.trim()) return null;
  const c = checkGstin(raw);
  if (c.ok) return { ok: true, text: `${c.stateName} (${c.stateCode}) · PAN ${c.pan}` };
  if (c.reason === 'FORMAT' && up(raw).length < 15) return null;
  return {
    ok: false,
    text:
      c.reason === 'STATE'
        ? 'The first two digits are not a GST state code.'
        : c.reason === 'CHECK'
          ? 'The last character does not match. Check the GSTIN for a typing mistake.'
          : 'A GSTIN has 15 characters, like 27AABCS1234F1ZR.',
  };
}

/** Client checks of 8.1.2 (BR-21-2 … 4, 11). Keys are the API field names. */
export function vendorFormErrors(f: VendorForm): Record<string, string> {
  const e: Record<string, string> = {};
  const name = f.legalName.trim();
  if (name.length < 2 || name.length > 200) e.legalName = 'Enter the legal name (2 to 200 characters).';
  if (f.tradeName.trim().length > 200) e.tradeName = 'Use at most 200 characters.';
  if (!f.entityType) e.entityType = 'Pick the entity type.';
  if (!f.primaryCategory) e.primaryCategory = 'Pick the main category.';
  if (f.otherCategories.length > 5) e.otherCategories = 'Pick at most 5 other categories.';
  if (f.primaryCategory && f.otherCategories.includes(f.primaryCategory))
    e.otherCategories = 'The main category cannot also be another category.';

  const gstin = up(f.gstin);
  if (f.gstRegistrationType === 'UNREGISTERED') {
    if (gstin) e.gstin = 'An unregistered vendor has no GSTIN. Clear it or change the registration.';
    if (!STATE_RE.test(f.stateCode)) e.stateCode = 'Pick the state.';
  } else if (!gstin) e.gstin = 'Enter the GSTIN of a registered vendor.';
  else if (!checkGstin(gstin).ok)
    e.gstin = 'The GSTIN is not valid. Check the state code and the last character.';
  const pan = up(f.pan);
  if (pan && !isPan(pan)) e.pan = 'The PAN is not valid (like AABCS1234F).';
  else if (pan && gstin && !e.gstin && !panMatchesGstin(pan, gstin))
    e.pan = 'The PAN does not match characters 3 to 12 of the GSTIN.';
  if (f.msmeUdyamNo.trim() && !UDYAM_RE.test(up(f.msmeUdyamNo)))
    e.msmeUdyamNo = 'Use the Udyam number format UDYAM-MH-01-0001234.';

  const contact = f.contactName.trim();
  if (contact.length < 2 || contact.length > 120)
    e.contactName = 'Enter the contact name (2 to 120 characters).';
  if (!MOBILE_RE.test(f.mobile.trim())) e.mobile = 'Enter a 10-digit mobile number starting with 6 to 9.';
  if (f.altMobile.trim()) {
    if (!MOBILE_RE.test(f.altMobile.trim())) e.altMobile = 'Enter a 10-digit mobile number.';
    else if (f.altMobile.trim() === f.mobile.trim()) e.altMobile = 'Use a different number from the mobile.';
  }
  if (f.email.trim() && (!EMAIL_RE.test(f.email.trim()) || f.email.trim().length > 254))
    e.email = 'Enter a valid email address.';
  if (f.addressLine1.trim().length > 200) e.addressLine1 = 'Use at most 200 characters.';
  if (f.addressLine2.trim().length > 200) e.addressLine2 = 'Use at most 200 characters.';
  if (f.city.trim().length > 80) e.city = 'Use at most 80 characters.';
  if (f.pincode.trim() && !PIN_RE.test(f.pincode.trim())) e.pincode = 'Enter a 6-digit PIN code.';

  if (f.defaultTdsRatePct.trim()) {
    const r = f.defaultTdsRatePct.trim();
    if (!RATE_RE.test(r) || Number(r) > 30) e.defaultTdsRatePct = 'Enter a rate from 0 to 30 %.';
  }
  const days = f.paymentTermsDays.trim();
  if (days && (!/^\d{1,3}$/.test(days) || Number(days) > 180)) e.paymentTermsDays = 'Enter 0 to 180 days.';

  if (f.kycDocuments.length > 15) e.kycDocuments = 'Add at most 15 documents.';
  f.kycDocuments.forEach((d, i) => {
    if (!d.docType) e[`kycDocuments.${i}.docType`] = 'Pick the document type.';
    if (!d.fileId) e[`kycDocuments.${i}.fileId`] = 'Upload the file.';
  });
  if (f.notes.trim().length > 1000) e.notes = 'Use at most 1000 characters.';
  return e;
}

const opt = (s: string) => (s.trim() ? s.trim() : null);
const kycOf = (rows: KycRow[]): KycDocumentInput[] =>
  rows
    .filter(r => r.docType && r.fileId)
    .map(r => ({ docType: r.docType as KycDocType, fileId: r.fileId!, validUntil: r.validUntil || null }));

/**
 * The 8.1.2 body. `stateCode` is sent only without a GSTIN (BR-21-4 takes it from the GSTIN); PAN is filled from the
 * GSTIN when left empty (BR-21-3, the API does the same). `withKyc` false (no KYC plan key) leaves the documents out.
 */
export function vendorBody(f: VendorForm, withKyc: boolean): VendorInput {
  const gstin = f.gstRegistrationType === 'UNREGISTERED' ? null : up(f.gstin) || null;
  const pan = up(f.pan) || (gstin ? gstin.slice(2, 12) : '') || null;
  const rate = f.defaultTdsRatePct.trim();
  return {
    legalName: f.legalName.trim(),
    tradeName: opt(f.tradeName),
    entityType: f.entityType as EntityType,
    primaryCategory: f.primaryCategory as VendorCategory,
    otherCategories: f.otherCategories,
    gstRegistrationType: f.gstRegistrationType,
    gstin,
    pan,
    msmeUdyamNo: opt(up(f.msmeUdyamNo)),
    contactName: f.contactName.trim(),
    mobile: f.mobile.trim(),
    altMobile: opt(f.altMobile),
    email: opt(f.email),
    addressLine1: opt(f.addressLine1),
    addressLine2: opt(f.addressLine2),
    city: opt(f.city),
    ...(gstin ? {} : { stateCode: f.stateCode }),
    pincode: opt(f.pincode),
    defaultTdsSection: f.defaultTdsSection,
    // Empty = no override of the rule rate (7.1 column NULL); left out of the body.
    ...(rate ? { defaultTdsRatePct: Number(rate).toFixed(4) } : {}),
    paymentTermsDays: f.paymentTermsDays.trim() ? Number(f.paymentTermsDays.trim()) : 30,
    ...(withKyc ? { kycDocuments: kycOf(f.kycDocuments) } : {}),
    notes: opt(f.notes),
  };
}

/** 8.1.3: only the fields that changed, plus `version` (a sent `kycDocuments` replaces the list). */
export function vendorPatch(
  initial: VendorForm,
  f: VendorForm,
  version: number,
  withKyc: boolean,
): VendorPatch {
  const a = vendorBody(initial, withKyc) as unknown as Record<string, unknown>;
  const b = vendorBody(f, withKyc) as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) out[k] = b[k];
  // A cleared rate override goes back to NULL (7.1 `defaultTdsRatePct`).
  if (a.defaultTdsRatePct !== undefined && b.defaultTdsRatePct === undefined) out.defaultTdsRatePct = null;
  // A GSTIN change re-derives the state; a removed GSTIN must send the picked state (BR-21-4).
  if (!b.gstin && (out.gstin !== undefined || out.gstRegistrationType !== undefined))
    out.stateCode = f.stateCode;
  return { ...(out as Partial<VendorInput>), version };
}

/** "Maharashtra (27)" for a state code. */
export const stateLabel = (code: string | null | undefined) => {
  const n = gstStateName(code);
  return n ? `${n} (${code})` : (code ?? '-');
};
