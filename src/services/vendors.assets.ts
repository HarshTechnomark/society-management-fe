/** Module 21 part C calls: assets and QR tags (8.5), maintenance schedules (8.6) and work orders (8.7). */
import { api } from '@/lib/apiClient';
import type {
  AssetInput,
  AssetListQuery,
  AssetPatch,
  AssetStatusInput,
  AssignInput,
  QrTagsInput,
  ReasonVer,
  ScheduleInput,
  ScheduleListQuery,
  SchedulePatch,
  ScheduleStatus,
  ScheduleStatusInput,
  Ver,
  VerifyInput,
  WorkOrderInput,
  WorkOrderListQuery,
  WorkOrderPatch,
  WorkOrderStatus,
  WorkStatusInput,
} from '@/types/vendors';
import { del, list, patch, post } from './vendorsApi';
import {
  mapAsset,
  mapAssetDetail,
  mapAssetSaved,
  mapAssetScan,
  mapAssetStatusResult,
  mapSchedule,
  mapSchedulePreview,
  mapScheduleSaved,
  mapStatusResult,
  mapWorkOrder,
  mapWorkOrderDetail,
  mapWorkOrderSaved,
  mapWorkStatusResult,
  mapDownloadUrl,
} from './vendorsMappers';
import { num, obj, strOrNull } from './visitorsMappers';

export const assetsService = {
  /** GET /assets (8.5.1): `locationNodeId` includes descendants; default `assetCode` asc. */
  list: (q: AssetListQuery = {}) => list('/assets', q, mapAsset),
  detail: (id: number) => api<unknown>(`/assets/${id}`).then(mapAssetDetail),
  create: (body: AssetInput) => post<unknown>('/assets', body, true).then(mapAssetSaved),
  update: (id: number, body: AssetPatch) => patch<unknown>(`/assets/${id}`, body).then(mapAssetSaved),
  remove: (id: number, body: Ver) => del(`/assets/${id}`, body),
  setStatus: (id: number, body: AssetStatusInput) =>
    post<unknown>(`/assets/${id}/status`, body).then(mapAssetStatusResult),
  /** POST /assets/qr-tags (8.5.4): `202 { jobId }`; the PDF is announced by `vendors.qr_sheet_ready`. */
  qrTags: (body: QrTagsInput) =>
    post<unknown>('/assets/qr-tags', body).then(d => ({ jobId: strOrNull(obj(d).jobId) })),
  /**
   * GET /assets/qr-tags/:jobId/pdf-url (README 3.5): `{ url, expiresAt }` (15 min); `409 PDF_NOT_READY` while the
   * sheet renders, `404 FILE_NOT_FOUND` when the job is unknown or older than 24 h.
   */
  qrSheetUrl: (jobId: string) =>
    api<unknown>(`/assets/qr-tags/${encodeURIComponent(jobId)}/pdf-url`).then(mapDownloadUrl),
  rotateQr: (id: number, body: Ver) =>
    post<unknown>(`/assets/${id}/qr-token/rotate`, body).then(d => ({
      qrUrl: strOrNull(obj(d).qrUrl),
      version: num(obj(d).version, 1),
    })),
  /** GET /assets/scan/:qrToken (8.5.4). */
  scan: (qrToken: string) => api<unknown>(`/assets/scan/${encodeURIComponent(qrToken)}`).then(mapAssetScan),
};

export const schedulesService = {
  /** GET /maintenance-schedules (8.6.1): default `nextDueDate` asc. */
  list: (q: ScheduleListQuery = {}) => list('/maintenance-schedules', q, mapSchedule),
  detail: (id: number) => api<unknown>(`/maintenance-schedules/${id}`).then(mapSchedule),
  /** The next 12 occurrences and the meter target. */
  preview: (id: number) => api<unknown>(`/maintenance-schedules/${id}/preview`).then(mapSchedulePreview),
  create: (body: ScheduleInput) => post<unknown>('/maintenance-schedules', body, true).then(mapScheduleSaved),
  update: (id: number, body: SchedulePatch) =>
    patch<unknown>(`/maintenance-schedules/${id}`, body).then(mapScheduleSaved),
  setStatus: (id: number, body: ScheduleStatusInput) =>
    post<unknown>(`/maintenance-schedules/${id}/status`, body).then(mapStatusResult<ScheduleStatus>),
};

export const workOrdersService = {
  /** GET /work-orders (8.7.1): default `dueAt` asc; the board asks for the open statuses. */
  list: (q: WorkOrderListQuery = {}) => list('/work-orders', q, mapWorkOrder),
  detail: (id: number) => api<unknown>(`/work-orders/${id}`).then(mapWorkOrderDetail),
  /** POST (8.7.2, Idem): ad hoc only. */
  create: (body: WorkOrderInput) => post<unknown>('/work-orders', body, true).then(mapWorkOrderSaved),
  update: (id: number, body: WorkOrderPatch) =>
    patch<unknown>(`/work-orders/${id}`, body).then(mapWorkOrderDetail),
  assign: (id: number, body: AssignInput) =>
    post<unknown>(`/work-orders/${id}/assign`, body).then(mapStatusResult<WorkOrderStatus>),
  /** 8.7.5: START, HOLD, RESUME, COMPLETE on behalf of the assignee. */
  act: (id: number, body: WorkStatusInput) =>
    post<unknown>(`/work-orders/${id}/status`, body).then(mapWorkStatusResult),
  /** 8.7.6: APPROVE (rating for vendor work) or REOPEN; verifier ≠ completer. */
  verify: (id: number, body: VerifyInput) =>
    post<unknown>(`/work-orders/${id}/verify`, body).then(mapStatusResult<WorkOrderStatus>),
  cancel: (id: number, body: ReasonVer) =>
    post<unknown>(`/work-orders/${id}/cancel`, body).then(mapStatusResult<WorkOrderStatus>),
};
