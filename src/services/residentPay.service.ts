/** Module 25 part b: the receipt detail of the Pay tab (module 12 `GET /me/payments/:id`, spec 8.5). */
import { api } from '@/lib/apiClient';
import { mapPayment } from './paymentsResidentMappers';
import type { DeclareInput, ResidentPayment } from '@/types/paymentsResident';

export interface PaymentAllocation {
  id: number;
  targetType: string;
  invoiceId: number | null;
  invoiceNo: string | null;
  collectionTitle: string | null;
  amountPaise: number;
  reversal: boolean;
}

export interface PaymentRefund {
  id: number;
  amountPaise: number;
  status: string;
  createdAt: string | null;
}

export interface PaymentDetail extends ResidentPayment {
  referenceNo: string | null;
  capturedAt: string | null;
  convenienceFeeGstPaise: number;
  refundedPaise: number;
  allocations: PaymentAllocation[];
  refunds: PaymentRefund[];
  cheque: {
    bankName: string | null;
    chequeNo: string | null;
    clearedOn: string | null;
    bouncedOn: string | null;
  } | null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown): number => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : 0;
};
const sOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));

export function mapPaymentDetail(raw: unknown): PaymentDetail {
  const r = obj(raw);
  const c = r.cheque ? obj(r.cheque) : null;
  return {
    ...mapPayment(raw),
    referenceNo: sOrNull(r.referenceNo),
    capturedAt: sOrNull(r.capturedAt),
    convenienceFeeGstPaise: num(r.convenienceFeeGstPaise),
    refundedPaise: num(r.refundedPaise),
    allocations: arr(r.allocations).map(a => {
      const x = obj(a);
      return {
        id: num(x.id),
        targetType: String(x.targetType ?? ''),
        invoiceId: x.invoiceId == null ? null : num(x.invoiceId),
        invoiceNo: sOrNull(x.invoiceNo),
        collectionTitle: sOrNull(x.collectionTitle),
        amountPaise: num(x.amountPaise),
        reversal: x.reversalOfId != null,
      };
    }),
    refunds: arr(r.refunds).map(f => {
      const x = obj(f);
      return {
        id: num(x.id),
        amountPaise: num(x.amountPaise),
        status: String(x.status ?? ''),
        createdAt: sOrNull(x.createdAt),
      };
    }),
    cheque: c
      ? {
          bankName: sOrNull(c.bankName),
          chequeNo: sOrNull(c.chequeNo),
          clearedOn: sOrNull(c.clearedOn),
          bouncedOn: sOrNull(c.bouncedOn),
        }
      : null,
  };
}

export const residentPayService = {
  /** GET /me/payments/:id (404 PAYMENT_NOT_FOUND for a payment I may not see). */
  payment: (id: number): Promise<PaymentDetail> => api<unknown>(`/me/payments/${id}`).then(mapPaymentDetail),
  /** POST /me/payments/declared with the key of this intent (reused on retry, BR-25-21). */
  declare: (input: DeclareInput, idempotencyKey: string) =>
    api<unknown>('/me/payments/declared', { method: 'POST', body: input, idempotencyKey }),
};
