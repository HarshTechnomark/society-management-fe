/** Module 21 part A calls: vendors, bank details, portal access (8.1) and contracts (8.2). */
import { api } from '@/lib/apiClient';
import type {
  BankDetailsInput,
  BankVerifyInput,
  ContractInput,
  ContractListQuery,
  ContractPatch,
  ContractRenewInput,
  ContractStatus,
  ContractTerminateInput,
  ReasonVer,
  Ver,
  VendorInput,
  VendorListQuery,
  VendorOptionsQuery,
  VendorPatch,
  VendorStatusInput,
} from '@/types/vendors';
import { del, items, list, patch, post, put } from './vendorsApi';
import {
  mapBankReveal,
  mapBankSummary,
  mapContract,
  mapContractDetail,
  mapPortalInvite,
  mapStatusResult,
  mapVendor,
  mapVendorDetail,
  mapVendorOption,
  mapVendorsMeta,
  mapVendorSaved,
  mapVendorStatusResult,
} from './vendorsMappers';

export const vendorsService = {
  /** GET /vendors (8.1.1): default all except INACTIVE, sorted by `legalName`. */
  list: (q: VendorListQuery = {}) => list('/vendors', q, mapVendor),
  detail: (id: number) => api<unknown>(`/vendors/${id}`).then(mapVendorDetail),
  /**
   * GET /vendors/options (D1): the picker list for PO, bill and contract editors. ACTIVE only unless
   * `includeInactive`. Allowed with vendor, PO or asset view, so Accountants can pick vendors.
   */
  options: (q: VendorOptionsQuery = {}) =>
    api<unknown>('/vendors/options', {
      query: q.includeInactive ? { includeInactive: 'true' } : undefined,
    }).then(d => items(d).map(mapVendorOption)),
  /** GET /vendors/meta (D2): society GST state code and the module client settings. */
  meta: () => api<unknown>('/vendors/meta').then(mapVendorsMeta),
  /** POST /vendors (8.1.2, Idem): `warnings[]` may carry `VENDOR_KYC_EXPIRED`. */
  create: (body: VendorInput) => post<unknown>('/vendors', body, true).then(mapVendorSaved),
  update: (id: number, body: VendorPatch) => patch<unknown>(`/vendors/${id}`, body).then(mapVendorSaved),
  /** DELETE /vendors/:id (8.1.4): `204`; `409 VENDOR_IN_USE` / `PORTAL_ACCESS_ACTIVE`. */
  remove: (id: number, body: Ver) => del(`/vendors/${id}`, body),
  /** POST /vendors/:id/status (8.1.5): BLACKLISTED needs step-up and `procurement.blacklisting`. */
  setStatus: (id: number, body: VendorStatusInput) =>
    post<unknown>(`/vendors/${id}/status`, body).then(mapVendorStatusResult),
  /** PUT /vendors/:id/bank-details (8.1.6, step-up): always goes to PENDING_VERIFICATION. */
  proposeBank: (id: number, body: BankDetailsInput) =>
    put<unknown>(`/vendors/${id}/bank-details`, body).then(mapBankSummary),
  /** POST …/bank-details/verify (8.1.7, step-up, Idem): checker ≠ maker, needs `finance.bank.view`. */
  verifyBank: (id: number, body: BankVerifyInput) =>
    post<unknown>(`/vendors/${id}/bank-details/verify`, body, true).then(mapBankSummary),
  /** POST …/bank-details/reveal (8.1.8, step-up, never under support access): the full verified number. */
  revealBank: (id: number) => post<unknown>(`/vendors/${id}/bank-details/reveal`, {}).then(mapBankReveal),
  /** 8.1.9 (Idem). */
  invitePortal: (id: number, body: Ver) =>
    post<unknown>(`/vendors/${id}/portal-invite`, body, true).then(mapPortalInvite),
  revokePortal: (id: number, body: ReasonVer) =>
    post<unknown>(`/vendors/${id}/portal-revoke`, body).then(mapPortalInvite),
};

export const contractsService = {
  /** GET /vendor-contracts (8.2.1): default sort `endDate` asc. */
  list: (q: ContractListQuery = {}) => list('/vendor-contracts', q, mapContract),
  detail: (id: number) => api<unknown>(`/vendor-contracts/${id}`).then(mapContractDetail),
  create: (body: ContractInput) => post<unknown>('/vendor-contracts', body, true).then(mapContractDetail),
  /** PATCH (8.2.2): all fields in DRAFT, a few in ACTIVE (`409 INVALID_STATE` otherwise). */
  update: (id: number, body: ContractPatch) =>
    patch<unknown>(`/vendor-contracts/${id}`, body).then(mapContractDetail),
  activate: (id: number, body: Ver) =>
    post<unknown>(`/vendor-contracts/${id}/activate`, body).then(mapStatusResult<ContractStatus>),
  terminate: (id: number, body: ContractTerminateInput) =>
    post<unknown>(`/vendor-contracts/${id}/terminate`, body).then(mapStatusResult<ContractStatus>),
  /** POST …/renew (8.2.3, Idem): a new DRAFT linked to this one; body `version` is the old contract's. */
  renew: (id: number, body: ContractRenewInput) =>
    post<unknown>(`/vendor-contracts/${id}/renew`, body, true).then(mapContractDetail),
  /** DRAFT only; `204`. */
  remove: (id: number, body: Ver) => del(`/vendor-contracts/${id}`, body),
};
