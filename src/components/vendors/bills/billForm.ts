/**
 * S7 bill form state: fields, checks (spec 8.4.3, BR-21-32 … 39) and the request body. The server recomputes the
 * match and the TDS suggestion; the form previews both.
 */
import { addDaysIST } from '@/lib/indiaDate';
import type { BillInput, FileRef, PurchaseOrder, TdsSection, VendorBillDetail } from '@/types/vendors';
import { paiseInput, toPaise, toSignedPaise } from '../orders/procurement';

export interface BillForm {
  vendorId: number | null;
  vendorLabel: string;
  purchaseOrderId: number | null;
  /** The picked PO's header (received and billed values for the match preview). */
  po: PurchaseOrder | null;
  vendorInvoiceNo: string;
  billDate: string;
  dueDate: string;
  description: string;
  ledgerAccountCode: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  roundOff: string;
  itcEligible: boolean;
  /** '' = the vendor's default section. */
  tdsSection: TdsSection | '';
  /** '' = take the suggestion. */
  tds: string;
  tdsOverrideReason: string;
  varianceReason: string;
  /** Files already linked (existing bill) plus new uploads. */
  files: FileRef[];
}

export function emptyBillForm(): BillForm {
  return {
    vendorId: null,
    vendorLabel: '',
    purchaseOrderId: null,
    po: null,
    vendorInvoiceNo: '',
    billDate: '',
    dueDate: '',
    description: '',
    ledgerAccountCode: '',
    taxable: '',
    cgst: '',
    sgst: '',
    igst: '',
    roundOff: '',
    itcEligible: true,
    tdsSection: '',
    tds: '',
    tdsOverrideReason: '',
    varianceReason: '',
    files: [],
  };
}

const amt = (p: number) => (p ? paiseInput(p) : '');

export function billFormFrom(d: VendorBillDetail): BillForm {
  return {
    vendorId: d.vendor?.id ?? null,
    vendorLabel: d.vendor ? `${d.vendor.legalName} (${d.vendor.vendorCode})` : '',
    purchaseOrderId: d.purchaseOrderId,
    po: null,
    vendorInvoiceNo: d.vendorInvoiceNo,
    billDate: d.billDate,
    dueDate: d.dueDate,
    description: d.description ?? '',
    ledgerAccountCode: d.ledgerAccountCode,
    taxable: paiseInput(d.taxableValuePaise),
    cgst: amt(d.cgstPaise),
    sgst: amt(d.sgstPaise),
    igst: amt(d.igstPaise),
    roundOff: amt(d.roundOffPaise),
    itcEligible: d.itcEligible,
    tdsSection: d.tdsSection,
    tds: d.tdsPaise !== d.tdsSuggestedPaise ? paiseInput(d.tdsPaise) : '',
    tdsOverrideReason: d.tdsOverrideReason ?? '',
    varianceReason: d.varianceReason ?? '',
    files: d.files,
  };
}

/** Parsed amounts; a blank GST or round-off is 0. Null fields did not parse. */
export function billAmounts(f: BillForm) {
  const opt = (s: string) => (s.trim() ? toPaise(s) : 0);
  const taxable = toPaise(f.taxable);
  const cgst = opt(f.cgst);
  const sgst = opt(f.sgst);
  const igst = opt(f.igst);
  const roundOff = f.roundOff.trim() ? toSignedPaise(f.roundOff) : 0;
  const total =
    taxable != null && cgst != null && sgst != null && igst != null && roundOff != null
      ? taxable + cgst + sgst + igst + roundOff
      : null;
  const tds = f.tds.trim() ? toPaise(f.tds) : null;
  return { taxable, cgst, sgst, igst, roundOff, total, tds };
}

/** BR-21-33 invoice number characters. */
const INVOICE_RE = /^[A-Za-z0-9/\-_. ]+$/;
const len = (s: string, min: number, max: number) => s.trim().length >= min && s.trim().length <= max;

/** Field errors keyed like the API's `errors[].field`. `suggested` is the TDS suggestion when known. */
export function billErrors(f: BillForm, today: string, suggested: number | null): Record<string, string> {
  const e: Record<string, string> = {};
  const a = billAmounts(f);
  if (!f.vendorId) e.vendorId = 'Choose a vendor or a purchase order.';
  const inv = f.vendorInvoiceNo.trim();
  if (!inv || inv.length > 40 || !INVOICE_RE.test(inv))
    e.vendorInvoiceNo = 'Enter the invoice number (letters, digits, / - _ . and spaces, up to 40).';
  if (!f.billDate) e.billDate = 'Enter the invoice date.';
  else if (f.billDate > today) e.billDate = 'The invoice date cannot be in the future.';
  else if (f.billDate < addDaysIST(today, -365)) e.billDate = 'The invoice date cannot be older than a year.';
  if (f.dueDate && f.billDate && f.dueDate < f.billDate)
    e.dueDate = 'The due date cannot be before the invoice date.';
  if (f.description.length > 500) e.description = 'Use at most 500 characters.';
  if (f.ledgerAccountCode.trim() && !/^\d{4}$/.test(f.ledgerAccountCode.trim()))
    e.ledgerAccountCode = 'Enter a 4-digit ledger code such as 5330.';
  if (a.taxable == null || a.taxable < 1 || a.taxable > 10_000_000_000)
    e.taxableValuePaise = 'Enter the taxable value in rupees.';
  if (a.cgst == null) e.cgstPaise = 'Enter an amount in rupees.';
  if (a.sgst == null) e.sgstPaise = 'Enter an amount in rupees.';
  if (a.igst == null) e.igstPaise = 'Enter an amount in rupees.';
  if (a.cgst != null && a.sgst != null && a.igst != null) {
    if (a.igst > 0 && a.cgst + a.sgst > 0)
      e.igstPaise = 'Use CGST and SGST within the state, or IGST across states, not both.';
    else if (a.cgst !== a.sgst) e.sgstPaise = 'CGST and SGST must be equal.';
  }
  if (a.roundOff == null || a.roundOff < -99 || a.roundOff > 99)
    e.roundOffPaise = 'Round-off is between -₹0.99 and ₹0.99.';
  if (f.tds.trim()) {
    if (a.tds == null) e.tdsPaise = 'Enter TDS in rupees.';
    else if (a.taxable != null && a.tds > a.taxable)
      e.tdsPaise = 'TDS cannot be more than the taxable value.';
    else if (suggested != null && a.tds !== suggested && !len(f.tdsOverrideReason, 10, 500))
      e.tdsOverrideReason = 'Give a reason of 10 to 500 characters for changing the suggested TDS.';
  }
  if (f.varianceReason.trim() && !len(f.varianceReason, 10, 500))
    e.varianceReason = 'Write 10 to 500 characters.';
  return e;
}

const opt = (s: string) => (s.trim() ? s.trim() : null);

/** POST / PATCH body without `vendorId` (create only) and `version`. */
export function billBody(f: BillForm, suggested: number | null): Omit<BillInput, 'vendorId'> {
  const a = billAmounts(f);
  const overridden = a.tds != null && (suggested == null || a.tds !== suggested);
  return {
    purchaseOrderId: f.purchaseOrderId,
    vendorInvoiceNo: f.vendorInvoiceNo.trim().toUpperCase(),
    billDate: f.billDate,
    dueDate: opt(f.dueDate),
    description: opt(f.description),
    ledgerAccountCode: opt(f.ledgerAccountCode),
    taxableValuePaise: a.taxable ?? 0,
    cgstPaise: a.cgst ?? 0,
    sgstPaise: a.sgst ?? 0,
    igstPaise: a.igst ?? 0,
    roundOffPaise: a.roundOff ?? 0,
    totalPaise: a.total ?? undefined,
    itcEligible: f.itcEligible,
    ...(f.tdsSection ? { tdsSection: f.tdsSection } : {}),
    ...(a.tds != null ? { tdsPaise: a.tds } : {}),
    tdsOverrideReason: overridden ? opt(f.tdsOverrideReason) : null,
    varianceReason: opt(f.varianceReason),
    fileIds: f.files.map(x => x.id),
  };
}
