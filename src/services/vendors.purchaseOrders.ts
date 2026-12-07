/** Module 21 part B calls: purchase orders (8.3). The server computes every amount. */
import { api } from '@/lib/apiClient';
import type { PoInput, PoListQuery, PoPatch, PoStatus, ReasonVer, ReceiptInput, Ver } from '@/types/vendors';
import { del, list, patch, post } from './vendorsApi';
import {
  mapDownloadUrl,
  mapPoSubmit,
  mapPurchaseOrder,
  mapPurchaseOrderDetail,
  mapReceiptResult,
  mapStatusResult,
} from './vendorsMappers';

const result = mapStatusResult<PoStatus>;

export const purchaseOrdersService = {
  /** GET /purchase-orders (8.3.1): default `createdAt` desc; `awaitingBill` for the bill PO picker. */
  list: (q: PoListQuery = {}) => list('/purchase-orders', q, mapPurchaseOrder),
  detail: (id: number) => api<unknown>(`/purchase-orders/${id}`).then(mapPurchaseOrderDetail),
  /** POST (8.3.2, Idem): a DRAFT with computed lines, totals and `quotationSummary`. */
  create: (body: PoInput) => post<unknown>('/purchase-orders', body, true).then(mapPurchaseOrderDetail),
  /** PATCH (8.3.2): replaces every line; a REJECTED PO goes back to DRAFT. */
  update: (id: number, body: PoPatch) =>
    patch<unknown>(`/purchase-orders/${id}`, body).then(mapPurchaseOrderDetail),
  /** DRAFT or REJECTED without a number; `204`. */
  remove: (id: number, body: Ver) => del(`/purchase-orders/${id}`, body),
  /** 8.3.4 (Idem): PENDING_APPROVAL, or APPROVED with `poNumber` when module 14 auto-approves. */
  submit: (id: number, body: Ver) =>
    post<unknown>(`/purchase-orders/${id}/submit`, body, true).then(mapPoSubmit),
  withdraw: (id: number, body: ReasonVer) =>
    post<unknown>(`/purchase-orders/${id}/withdraw`, body).then(result),
  issue: (id: number, body: Ver) => post<unknown>(`/purchase-orders/${id}/issue`, body).then(result),
  /** Step-up. */
  cancel: (id: number, body: ReasonVer) => post<unknown>(`/purchase-orders/${id}/cancel`, body).then(result),
  close: (id: number, body: ReasonVer) => post<unknown>(`/purchase-orders/${id}/close`, body).then(result),
  /** 8.3.6 (Idem): absolute received quantities per line. */
  receive: (id: number, body: ReceiptInput) =>
    post<unknown>(`/purchase-orders/${id}/receipts`, body, true).then(mapReceiptResult),
  /** 8.3.7: `409 PDF_NOT_READY` while rendering (retry after 3 s). */
  pdfUrl: (id: number) => api<unknown>(`/purchase-orders/${id}/pdf-url`).then(mapDownloadUrl),
};
