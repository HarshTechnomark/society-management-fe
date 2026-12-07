/** Module 21 part B calls: vendor bills and the TDS preview (8.4). Payment happens in module 13. */
import { api } from '@/lib/apiClient';
import type {
  BillInput,
  BillListQuery,
  BillPatch,
  BillStatus,
  ReasonVer,
  TdsPreviewQuery,
  Ver,
} from '@/types/vendors';
import { del, list, patch, pick, post } from './vendorsApi';
import {
  mapBillCancel,
  mapBillSubmit,
  mapStatusResult,
  mapTdsPreview,
  mapVendorBill,
  mapVendorBillDetail,
} from './vendorsMappers';

export const vendorBillsService = {
  /** GET /vendor-bills (8.4.1): default `billDate` desc; `dueBefore` for "Due soon". */
  list: (q: BillListQuery = {}) => list('/vendor-bills', q, mapVendorBill),
  detail: (id: number) => api<unknown>(`/vendor-bills/${id}`).then(mapVendorBillDetail),
  /** GET /vendor-bills/tds-preview (8.4.2): needs `vendors.purchase_orders.create`. */
  tdsPreview: (q: TdsPreviewQuery) =>
    api<unknown>('/vendor-bills/tds-preview', { query: pick(q) }).then(mapTdsPreview),
  create: (body: BillInput) => post<unknown>('/vendor-bills', body, true).then(mapVendorBillDetail),
  update: (id: number, body: BillPatch) =>
    patch<unknown>(`/vendor-bills/${id}`, body).then(mapVendorBillDetail),
  /** DRAFT or REJECTED without a number; `204`. */
  remove: (id: number, body: Ver) => del(`/vendor-bills/${id}`, body),
  /** 8.4.5 (Idem): `billNo` is set when auto-approved. */
  submit: (id: number, body: Ver) =>
    post<unknown>(`/vendor-bills/${id}/submit`, body, true).then(mapBillSubmit),
  withdraw: (id: number, body: ReasonVer) =>
    post<unknown>(`/vendor-bills/${id}/withdraw`, body).then(mapStatusResult<BillStatus>),
  /** 8.4.6 (step-up, Idem, `vendors.purchase_orders.approve`): reverses the journal. */
  cancel: (id: number, body: ReasonVer) =>
    post<unknown>(`/vendor-bills/${id}/cancel`, body, true).then(mapBillCancel),
};
