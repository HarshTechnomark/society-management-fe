/**
 * S5 purchase order editor state: what the form holds, its checks (spec 8.3.2 field rules, BR-21-21, BR-21-24) and
 * the request body. The server computes every amount; `liveTotals` only previews them (BR-21-21 arithmetic).
 */
import type { GstRate, LineItemType, OrderType, PoInput, PurchaseOrderDetail, Uom } from '@/types/vendors';
import { lineAmounts, toMilli } from '../format';
import { MIN_QUOTATIONS, QUOTATIONS_ABOVE_PAISE, milliInput, paiseInput, toPaise } from './procurement';

export interface LineRow {
  key: string;
  itemType: LineItemType;
  description: string;
  hsnSac: string;
  uom: Uom;
  qty: string;
  rate: string;
  gstRatePct: GstRate;
  assetId: number | null;
}
export interface QuoteRow {
  key: string;
  vendorId: number | null;
  vendorName: string;
  amount: string;
  validUntil: string;
  fileId: number | null;
  note: string;
}
export interface PoForm {
  vendorId: number | null;
  vendorLabel: string;
  /** The picked vendor cannot charge GST (UNREGISTERED or COMPOSITION, BR-21-22). The editor fills it in for a loaded draft. */
  noGstin: boolean;
  vendorContractId: number | null;
  title: string;
  description: string;
  orderType: OrderType;
  expectedDeliveryDate: string;
  deliveryLocationNodeId: number | null;
  ledgerAccountCode: string;
  terms: string;
  lines: LineRow[];
  quotations: QuoteRow[];
  selectedQuotationNo: number | null;
  quotationJustification: string;
}

let seq = 0;
const nextKey = () => `k${++seq}`;

export const emptyLine = (gst: GstRate = '18.0000'): LineRow => ({
  key: nextKey(),
  itemType: 'GOODS',
  description: '',
  hsnSac: '',
  uom: 'NOS',
  qty: '1',
  rate: '',
  gstRatePct: gst,
  assetId: null,
});
export const emptyQuote = (): QuoteRow => ({
  key: nextKey(),
  vendorId: null,
  vendorName: '',
  amount: '',
  validUntil: '',
  fileId: null,
  note: '',
});

export function emptyPoForm(): PoForm {
  return {
    vendorId: null,
    vendorLabel: '',
    noGstin: false,
    vendorContractId: null,
    title: '',
    description: '',
    orderType: 'GOODS',
    expectedDeliveryDate: '',
    deliveryLocationNodeId: null,
    ledgerAccountCode: '',
    terms: '',
    lines: [emptyLine()],
    quotations: [],
    selectedQuotationNo: null,
    quotationJustification: '',
  };
}

export function poFormFrom(d: PurchaseOrderDetail): PoForm {
  return {
    vendorId: d.vendor?.id ?? null,
    vendorLabel: d.vendor ? `${d.vendor.legalName} (${d.vendor.vendorCode})` : '',
    noGstin: false,
    vendorContractId: d.vendorContractId,
    title: d.title,
    description: d.description ?? '',
    orderType: d.orderType,
    expectedDeliveryDate: d.expectedDeliveryDate ?? '',
    deliveryLocationNodeId: d.deliveryLocationNodeId,
    ledgerAccountCode: d.ledgerAccountCode ?? '',
    terms: d.terms ?? '',
    lines: d.lines.map(l => ({
      key: nextKey(),
      itemType: l.itemType,
      description: l.description,
      hsnSac: l.hsnSac ?? '',
      uom: l.uom,
      qty: milliInput(l.quantityMilli),
      rate: paiseInput(l.ratePaise),
      gstRatePct: l.gstRatePct as GstRate,
      assetId: l.assetId,
    })),
    quotations: d.quotations.map(q => ({
      key: nextKey(),
      vendorId: q.vendorId,
      vendorName: q.vendorName,
      amount: paiseInput(q.amountPaise),
      validUntil: q.validUntil ?? '',
      fileId: q.fileId,
      note: q.note ?? '',
    })),
    selectedQuotationNo: d.selectedQuotationNo,
    quotationJustification: d.quotationJustification ?? '',
  };
}

/** Live BR-21-21 totals of the lines that parse; `interState` decides CGST + SGST or IGST. */
export function liveTotals(lines: LineRow[], interState: boolean) {
  const rows = lines.map(l => {
    const q = toMilli(l.qty);
    const r = toPaise(l.rate);
    return q == null || r == null
      ? null
      : lineAmounts({ quantityMilli: q, ratePaise: r, gstRatePct: l.gstRatePct }, interState);
  });
  const sum = (k: 'taxable' | 'cgst' | 'sgst' | 'igst' | 'total') =>
    rows.reduce((s, r) => s + (r ? r[k] : 0), 0);
  return {
    rows,
    subtotal: sum('taxable'),
    cgst: sum('cgst'),
    sgst: sum('sgst'),
    igst: sum('igst'),
    total: sum('total'),
  };
}

/** 1-based number of the lowest quotation (first of a tie), null without valid amounts. */
export function lowestQuoteNo(quotes: QuoteRow[]): number | null {
  let best: number | null = null;
  let no: number | null = null;
  quotes.forEach((q, i) => {
    const a = toPaise(q.amount);
    if (a != null && (best == null || a < best)) {
      best = a;
      no = i + 1;
    }
  });
  return no;
}

/** BR-21-24: is a justification needed (selected quote not the lowest, or too few quotations for the total)? */
export interface QuoteRules {
  minQuotations: number;
  quotationsRequiredAbovePaise: number;
}
/** Spec defaults; the screen passes the society's settings from `GET /vendors/meta` once loaded. */
export const DEFAULT_QUOTE_RULES: QuoteRules = {
  minQuotations: MIN_QUOTATIONS,
  quotationsRequiredAbovePaise: QUOTATIONS_ABOVE_PAISE,
};

export function justificationNeeded(
  f: PoForm,
  totalPaise: number,
  rules: QuoteRules = DEFAULT_QUOTE_RULES,
): 'NOT_LOWEST' | 'TOO_FEW' | null {
  if (f.quotations.length && f.selectedQuotationNo) {
    const sel = toPaise(f.quotations[f.selectedQuotationNo - 1]?.amount ?? '');
    const lowestNo = lowestQuoteNo(f.quotations);
    const low = lowestNo ? toPaise(f.quotations[lowestNo - 1]!.amount) : null;
    if (sel != null && low != null && sel > low) return 'NOT_LOWEST';
  }
  if (totalPaise >= rules.quotationsRequiredAbovePaise && f.quotations.length < rules.minQuotations)
    return 'TOO_FEW';
  return null;
}

const len = (s: string, min: number, max: number) => s.trim().length >= min && s.trim().length <= max;

/** Field errors keyed like the API's `errors[].field` (`lines.0.quantityMilli`). */
export function poErrors(f: PoForm, withQuotes: boolean, today: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.vendorId) e.vendorId = 'Choose a vendor.';
  if (!len(f.title, 3, 150)) e.title = 'Enter a title of 3 to 150 characters.';
  if (f.description.length > 2000) e.description = 'Use at most 2,000 characters.';
  if (f.terms.length > 2000) e.terms = 'Use at most 2,000 characters.';
  if (f.expectedDeliveryDate && f.expectedDeliveryDate < today)
    e.expectedDeliveryDate = 'The delivery date cannot be in the past.';
  if (f.ledgerAccountCode && !/^\d{4}$/.test(f.ledgerAccountCode.trim()))
    e.ledgerAccountCode = 'Enter a 4-digit ledger code such as 5320.';
  if (f.lines.length < 1) e.lines = 'Add at least one line.';
  if (f.lines.length > 50) e.lines = 'A purchase order has at most 50 lines.';
  f.lines.forEach((l, i) => {
    if (!len(l.description, 2, 300)) e[`lines.${i}.description`] = 'Enter 2 to 300 characters.';
    if (l.hsnSac.trim() && !/^\d{4,8}$/.test(l.hsnSac.trim())) e[`lines.${i}.hsnSac`] = 'Use 4 to 8 digits.';
    const q = toMilli(l.qty);
    if (q == null || q < 1 || q > 1_000_000_000) e[`lines.${i}.quantityMilli`] = 'Enter a quantity above 0.';
    const r = toPaise(l.rate);
    if (r == null || r > 10_000_000_000) e[`lines.${i}.ratePaise`] = 'Enter the rate in rupees.';
    if (f.noGstin && Number(l.gstRatePct) > 0)
      e[`lines.${i}.gstRatePct`] = 'This vendor cannot charge GST. Set GST to 0 %.';
  });
  if (withQuotes && f.quotations.length) {
    if (f.quotations.length > 5) e.quotations = 'Attach at most 5 quotations.';
    f.quotations.forEach((q, i) => {
      if (!len(q.vendorName, 2, 150))
        e[`quotations.${i}.vendorName`] = 'Enter the quoting firm (2 to 150 characters).';
      const a = toPaise(q.amount);
      if (a == null || a < 1 || a > 10_000_000_000)
        e[`quotations.${i}.amountPaise`] = 'Enter the quoted amount.';
      if (q.note.length > 300) e[`quotations.${i}.note`] = 'Use at most 300 characters.';
    });
    if (!f.selectedQuotationNo || f.selectedQuotationNo > f.quotations.length)
      e.selectedQuotationNo = 'Pick the quotation you are going with.';
  }
  const j = f.quotationJustification.trim();
  if (j && !len(j, 10, 1000)) e.quotationJustification = 'Write 10 to 1,000 characters.';
  return e;
}

/** Extra checks before "Submit for approval" (BR-21-24); the server checks again with the society's settings. */
export function submitErrors(
  f: PoForm,
  totalPaise: number,
  withQuotes: boolean,
  rules: QuoteRules = DEFAULT_QUOTE_RULES,
): Record<string, string> {
  const need = withQuotes ? justificationNeeded(f, totalPaise, rules) : null;
  if (need && f.quotationJustification.trim().length < 10)
    return {
      quotationJustification:
        need === 'NOT_LOWEST'
          ? 'Explain why a quotation other than the lowest was selected.'
          : `Attach ${rules.minQuotations} quotations or explain why.`,
    };
  return {};
}

const opt = (s: string) => (s.trim() ? s.trim() : null);

/** The POST / PATCH body (without `version`). Quotations are sent only with the comparison sheet in the plan. */
export function poBody(f: PoForm, withQuotes: boolean): PoInput {
  const body: PoInput = {
    vendorId: f.vendorId!,
    vendorContractId: f.vendorContractId,
    title: f.title.trim(),
    description: opt(f.description),
    orderType: f.orderType,
    expectedDeliveryDate: opt(f.expectedDeliveryDate),
    deliveryLocationNodeId: f.deliveryLocationNodeId,
    ledgerAccountCode: opt(f.ledgerAccountCode),
    terms: opt(f.terms),
    lines: f.lines.map(l => ({
      itemType: l.itemType,
      description: l.description.trim(),
      hsnSac: opt(l.hsnSac),
      uom: l.uom,
      quantityMilli: toMilli(l.qty) ?? 0,
      ratePaise: toPaise(l.rate) ?? 0,
      gstRatePct: l.gstRatePct,
      assetId: l.assetId,
    })),
  };
  if (withQuotes) {
    body.quotations = f.quotations.map(q => ({
      vendorId: q.vendorId,
      vendorName: q.vendorName.trim(),
      amountPaise: toPaise(q.amount) ?? 0,
      validUntil: opt(q.validUntil),
      fileId: q.fileId,
      note: opt(q.note),
    }));
    body.selectedQuotationNo = f.quotations.length ? f.selectedQuotationNo : null;
    body.quotationJustification = opt(f.quotationJustification);
  }
  return body;
}
