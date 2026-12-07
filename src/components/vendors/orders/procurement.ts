/**
 * Part B pure helpers shared by the purchase order and bill screens: rupee text ↔ paise, the editable states of
 * 6.4 / 6.5 and the client copy of the BR-21-36 match (the server's answer wins on save).
 */
import type { BillStatus, MatchStatus, OrderType, PoStatus } from '@/types/vendors';

export const poHref = (id: number) => `/admin/vendors/purchase-orders/${id}`;
/** Deep link of a bill: the Bills tab opens its drawer (`?open=<id>`). */
export const billHref = (id: number) => `/admin/vendors?tab=bills&open=${id}`;
export const ORDER_TYPE_LABEL: Record<OrderType, string> = {
  GOODS: 'Goods',
  SERVICE: 'Service',
  WORKS: 'Works',
};

/** "4500" or "4,500.50" → paise; null when it is not a rupee amount ≥ 0 with at most 2 decimals. */
export function toPaise(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}
/** Like `toPaise` but allows a leading minus (round-off). */
export function toSignedPaise(text: string): number | null {
  const t = text.trim();
  if (t.startsWith('-')) {
    const p = toPaise(t.slice(1));
    return p == null ? null : -p;
  }
  return toPaise(t);
}
/** Paise → the plain rupee text an input shows: 450000 → "4500", 12345 → "123.45". */
export function paiseInput(paise: number | null | undefined): string {
  if (paise == null) return '';
  const neg = paise < 0;
  const a = Math.abs(paise);
  const whole = Math.floor(a / 100);
  const frac = a % 100;
  return `${neg ? '-' : ''}${whole}${frac ? `.${String(frac).padStart(2, '0')}` : ''}`;
}
/** Milli-units → input text: 4000 → "4", 1500 → "1.5". */
export function milliInput(milli: number | null | undefined): string {
  if (milli == null) return '';
  const whole = Math.floor(milli / 1000);
  const frac = milli % 1000;
  return frac ? `${whole}.${String(frac).padStart(3, '0').replace(/0+$/, '')}` : String(whole);
}

/** BR-21-23: a PO can be edited in these states (REJECTED goes back to DRAFT on save). */
export const PO_EDITABLE: PoStatus[] = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];
/** BR-21-39: a bill can be edited in these states. */
export const BILL_EDITABLE: BillStatus[] = ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'];
/** BR-21-36: a PO takes bills in these states. */
export const PO_BILLABLE: PoStatus[] = ['ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED'];

/** Spec 5.3 defaults (settings `vendors.quotationsRequiredAbovePaise`, `vendors.minQuotations`). */
export const QUOTATIONS_ABOVE_PAISE = 2_500_000;
export const MIN_QUOTATIONS = 3;
/** BR-21-36 defaults: tolerance 2 % of the billable value, capped at ₹500. */
const TOLERANCE_PCT4 = 20_000;
const TOLERANCE_CAP_PAISE = 50_000;

const half = (n: number, d: number) => Math.sign(n) * Math.floor((Math.abs(n) * 2 + d) / (2 * d));

/**
 * The match a bill of `taxable` against a PO is expected to get (BR-21-36, default settings). `billable` = received
 * value − taxable already billed on the PO (other bills).
 */
export function expectedMatch(
  taxable: number,
  billable: number,
): { status: MatchStatus; variance: number; tolerance: number } {
  const variance = taxable - billable;
  const tolerance = Math.min(half(billable * TOLERANCE_PCT4, 1_000_000), TOLERANCE_CAP_PAISE);
  return { status: variance <= tolerance ? 'MATCHED' : 'VARIANCE', variance, tolerance };
}
