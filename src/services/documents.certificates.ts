/**
 * Module 23 part FE-b calls (certificates, BE README 3.2, spec 8.5) and the public verification page. Revoke answers
 * `401 REAUTH_REQUIRED` first (step-up hook). The public call carries no session and never redirects to sign-in.
 */
import { api } from '@/lib/apiClient';
import type {
  BulkCertificateInput,
  CancelInput,
  CertificateRequestInput,
  CertificateRequestQuery,
  MyCertificateQuery,
} from '@/types/documents';
import { enc, list, post } from './documentsApi';
import {
  listOf,
  mapBulkResult,
  mapCertificateRequest,
  mapCertificateRequestDetail,
  mapCertificateType,
  mapDownloadUrl,
  mapResidentCertificateType,
  mapVerify,
} from './documentsMappers';

const c = (id: number) => `/certificate-requests/${id}`;
const m = (id: number) => `/me/certificate-requests/${id}`;

export const certificateTypesService = {
  /** The seven types with this society's `certificates.config`. */
  list: () => api<unknown>('/certificate-types').then(d => listOf(d).map(mapCertificateType)),
};

export const certificateRequestsService = {
  list: (q: CertificateRequestQuery = {}) => list('/certificate-requests', q, mapCertificateRequest),
  detail: (id: number) => api<unknown>(c(id)).then(mapCertificateRequestDetail),
  /** POST (Idem): raise on behalf of a resident (`requesterResidentId`). */
  create: (body: CertificateRequestInput) =>
    post<unknown>('/certificate-requests', body, true).then(mapCertificateRequestDetail),
  /** POST (Idem), `documents.bulk_certificate_generation`; each unit is its own transaction. */
  bulk: (body: BulkCertificateInput) =>
    post<unknown>('/certificate-requests/bulk', body, true).then(mapBulkResult),
  cancel: (id: number, body: CancelInput = {}) =>
    post<unknown>(`${c(id)}/cancel`, body).then(mapCertificateRequestDetail),
  /** Reason 5-300; `409 INVALID_STATE` once the invoice has a payment. */
  waiveFee: (id: number, body: { reason: string }) =>
    post<unknown>(`${c(id)}/waive-fee`, body).then(mapCertificateRequestDetail),
  /** Step-up; ISSUED only; reason 10-300. */
  revoke: (id: number, body: { reason: string }) =>
    post<unknown>(`${c(id)}/revoke`, body).then(mapCertificateRequestDetail),
  /** 202 `{ id, pdfStatus: 'PENDING' }`; only after a FAILED render. */
  regeneratePdf: (id: number) =>
    post<{ id: number; pdfStatus: string }>(`${c(id)}/regenerate-pdf`, {}).then(r => ({
      id: Number(r?.id ?? id),
      pdfStatus: (r?.pdfStatus ?? 'PENDING') as 'PENDING',
    })),
  downloadUrl: (id: number) => api<unknown>(`${c(id)}/download-url`).then(mapDownloadUrl),
};

export const meCertificatesService = {
  /** Types the resident may request, per unit (`allowed`, `reasonCode`). */
  types: () => api<unknown>('/me/certificate-types').then(d => listOf(d).map(mapResidentCertificateType)),
  /** Newest first; the BE query takes no sort keys (`myRequestList` is strict). */
  list: (q: MyCertificateQuery = {}) => list('/me/certificate-requests', q, mapCertificateRequest),
  detail: (id: number) => api<unknown>(m(id)).then(mapCertificateRequestDetail),
  /** POST (Idem); no `requesterResidentId`. 429 after 10 a day. */
  create: (body: Omit<CertificateRequestInput, 'requesterResidentId'>) =>
    post<unknown>('/me/certificate-requests', body, true).then(mapCertificateRequestDetail),
  cancel: (id: number, body: CancelInput = {}) =>
    post<unknown>(`${m(id)}/cancel`, body).then(mapCertificateRequestDetail),
  downloadUrl: (id: number) => api<unknown>(`${m(id)}/download-url`).then(mapDownloadUrl),
};

export const publicVerifyService = {
  /** No session (`recover: false`): unknown or malformed codes answer `404 CERTIFICATE_NOT_FOUND`. */
  verify: (code: string) =>
    api<unknown>(`/public/certificates/${enc(code)}/verify`, { recover: false, plan: false }).then(mapVerify),
};
