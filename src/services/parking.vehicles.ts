/**
 * Module 19 part B calls: vehicles (8.11, 8.12), stickers (8.13) and the guard lookup, search and cache (8.12, 8.23).
 * Field names follow the backend RESPONSE CONTRACT (`src/modules/parking/README.md`, `parking.types.ts`).
 */
import { api, apiBlob, apiList } from '@/lib/apiClient';
import { pick } from './visitors.service';
import { arr, bool, num, numOrNull, obj, paged, str, strOrNull } from './visitorsMappers';
import type { Paged } from '@/types/visitors';

export const VEHICLE_CLASSES = ['FOUR_WHEELER', 'TWO_WHEELER'] as const;
export type VehicleClass = (typeof VEHICLE_CLASSES)[number];
export const FUEL_TYPES = ['PETROL', 'DIESEL', 'CNG', 'LPG', 'EV', 'HYBRID', 'OTHER'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];
export const PLATE_FORMATS = ['STANDARD', 'BH_SERIES', 'OTHER'] as const;
export type PlateFormat = (typeof PLATE_FORMATS)[number];
export const VEHICLE_STATUSES = [
  'PENDING_VERIFICATION',
  'ACTIVE',
  'BLOCKED',
  'INACTIVE',
  'REJECTED',
] as const;
export type VehicleStatus = (typeof VEHICLE_STATUSES)[number];
export const DOC_TYPES = ['RC', 'INSURANCE', 'PUC'] as const;
export type DocType = (typeof DOC_TYPES)[number];
export type VehicleWarning = 'INSURANCE_EXPIRED' | 'PUC_EXPIRED' | 'OVER_LIMIT';
export const TAG_TYPES = ['STICKER', 'RFID_TAG', 'FASTAG_LINKED'] as const;
export type TagType = (typeof TAG_TYPES)[number];
export const STICKER_STATUSES = ['ISSUED', 'RETURNED', 'LOST', 'REVOKED', 'EXPIRED', 'REPLACED'] as const;
export type StickerStatus = (typeof STICKER_STATUSES)[number];
export type ReplaceReason = 'LOST' | 'DAMAGED' | 'OTHER';
export type DeactivateReason = 'ADMIN' | 'SOLD';

/** 8.11 `VehicleDto`. */
export interface Vehicle {
  id: number;
  unit: { id: number; label: string };
  owner: { residentId: number; name: string } | null;
  regNo: string | null;
  regNoDisplay: string;
  plateFormat: PlateFormat;
  vehicleClass: VehicleClass;
  fuelType: FuelType;
  make: string | null;
  model: string | null;
  colour: string | null;
  status: VehicleStatus;
  isOverLimit: boolean;
  insuranceValidTo: string | null;
  pucValidTo: string | null;
  documents: Record<DocType, boolean>;
  stickers: { id: number; stickerNo: string; tagType: TagType; status: StickerStatus }[];
  version: number;
}
/** POST / PATCH / state actions: the vehicle plus `warnings`. */
export interface VehicleWrite extends Vehicle {
  warnings: VehicleWarning[];
}
/** 8.13 `StickerDto`. */
export interface Sticker {
  id: number;
  vehicleId: number;
  regNo: string | null;
  unitLabel: string;
  tagType: TagType;
  stickerNo: string;
  rfidUid: string | null;
  fastagId: string | null;
  status: StickerStatus;
  issuedOn: string;
  validTo: string | null;
  feePaise: number;
  feeInvoiceId: number | null;
  version: number;
}
/** 8.12 `LookupResult` (never phones). */
export type LookupResult =
  | {
      kind: 'RESIDENT';
      regNo: string;
      vehicleClass: VehicleClass;
      make: string | null;
      model: string | null;
      colour: string | null;
      status: VehicleStatus;
      unitLabel: string;
      slots: string[];
      ownerFirstName: string | null;
      stickers: string[];
      vehicleId: number;
      unitId: number;
    }
  | {
      kind: 'GUEST';
      regNo: string;
      guestName: string | null;
      hostUnitLabel: string | null;
      slotCode: string;
      guestEndsAt: string;
      status: string;
    }
  | { kind: 'NONE'; regNo: string };
/** 8.23 `CacheItem`. */
export interface CacheItem {
  regNo: string | null;
  vehicleClass: VehicleClass;
  make: string | null;
  colour: string | null;
  unitLabel: string;
  slots: string[];
  ownerFirstName: string | null;
  status: VehicleStatus;
  deleted: boolean;
}
export interface CacheFeed {
  full: boolean;
  serverTime: string;
  items: CacheItem[];
}

export interface VehicleListQuery {
  status?: VehicleStatus[];
  unitId?: number;
  vehicleClass?: VehicleClass;
  fuelType?: FuelType;
  plateFormat?: PlateFormat;
  q?: string;
  insuranceExpiring?: 30;
  isOverLimit?: boolean;
  sortBy?: 'createdAt' | 'regNo' | 'unitLabel' | 'insuranceValidTo';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface VehicleInput {
  unitId: number;
  regNo: string;
  vehicleClass: VehicleClass;
  fuelType?: FuelType;
  make?: string | null;
  model?: string | null;
  colour?: string | null;
  ownerResidentId?: number | null;
  rcFileId?: number | null;
  insuranceFileId?: number | null;
  pucFileId?: number | null;
  insuranceValidTo?: string | null;
  pucValidTo?: string | null;
  overLimitReason?: string;
}
export type VehiclePatch = Partial<Omit<VehicleInput, 'unitId'>> & { version: number };
export interface StickerListQuery {
  status?: StickerStatus[];
  tagType?: TagType;
  vehicleId?: number;
  unitId?: number;
  expiringWithinDays?: number;
  q?: string;
  sortBy?: 'issuedOn' | 'stickerNo' | 'validTo';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}
export interface StickerIssueInput {
  vehicleId: number;
  tagType?: TagType;
  stickerNo?: string;
  rfidUid?: string;
  fastagId?: string;
  issuedOn?: string;
  feePaise?: number;
  note?: string;
}
export interface StickerReplaceInput {
  version: number;
  reason: ReplaceReason;
  stickerNo?: string;
  rfidUid?: string;
  fastagId?: string;
  feePaise?: number;
}

// ------------------------------------------------------------------ mappers
const oneOf = <T extends string>(values: readonly T[], v: unknown, d: T): T =>
  values.includes(v as T) ? (v as T) : d;
const strs = (v: unknown) =>
  arr(v)
    .map(x => str(x))
    .filter(Boolean);

export function mapVehicle(raw: unknown): Vehicle {
  const r = obj(raw);
  const u = obj(r.unit);
  const o = r.owner ? obj(r.owner) : null;
  const d = obj(r.documents);
  return {
    id: num(r.id),
    unit: { id: num(u.id), label: str(u.label) },
    owner: o ? { residentId: num(o.residentId), name: str(o.name) } : null,
    regNo: strOrNull(r.regNo),
    regNoDisplay: str(r.regNoDisplay, str(r.regNo)),
    plateFormat: oneOf(PLATE_FORMATS, r.plateFormat, 'STANDARD'),
    vehicleClass: oneOf(VEHICLE_CLASSES, r.vehicleClass, 'FOUR_WHEELER'),
    fuelType: oneOf(FUEL_TYPES, r.fuelType, 'PETROL'),
    make: strOrNull(r.make),
    model: strOrNull(r.model),
    colour: strOrNull(r.colour),
    status: oneOf(VEHICLE_STATUSES, r.status, 'PENDING_VERIFICATION'),
    isOverLimit: bool(r.isOverLimit),
    insuranceValidTo: strOrNull(r.insuranceValidTo),
    pucValidTo: strOrNull(r.pucValidTo),
    documents: { RC: bool(d.RC), INSURANCE: bool(d.INSURANCE), PUC: bool(d.PUC) },
    stickers: arr(r.stickers).map(x => {
      const s = obj(x);
      return {
        id: num(s.id),
        stickerNo: str(s.stickerNo),
        tagType: oneOf(TAG_TYPES, s.tagType, 'STICKER'),
        status: oneOf(STICKER_STATUSES, s.status, 'ISSUED'),
      };
    }),
    version: num(r.version, 1),
  };
}
export function mapVehicleWrite(raw: unknown): VehicleWrite {
  const warnings = arr(obj(raw).warnings).filter((w): w is VehicleWarning =>
    ['INSURANCE_EXPIRED', 'PUC_EXPIRED', 'OVER_LIMIT'].includes(String(w)),
  );
  return { ...mapVehicle(raw), warnings };
}
export function mapSticker(raw: unknown): Sticker {
  const r = obj(raw);
  return {
    id: num(r.id),
    vehicleId: num(r.vehicleId),
    regNo: strOrNull(r.regNo),
    unitLabel: str(r.unitLabel),
    tagType: oneOf(TAG_TYPES, r.tagType, 'STICKER'),
    stickerNo: str(r.stickerNo),
    rfidUid: strOrNull(r.rfidUid),
    fastagId: strOrNull(r.fastagId),
    status: oneOf(STICKER_STATUSES, r.status, 'ISSUED'),
    issuedOn: str(r.issuedOn),
    validTo: strOrNull(r.validTo),
    feePaise: num(r.feePaise),
    feeInvoiceId: numOrNull(r.feeInvoiceId),
    version: num(r.version, 1),
  };
}
/** A lookup answer; anything that is not RESIDENT or GUEST is NONE. Phone-like keys are never copied. */
export function mapLookup(raw: unknown): LookupResult {
  const r = obj(raw);
  const regNo = str(r.regNo);
  if (r.kind === 'RESIDENT')
    return {
      kind: 'RESIDENT',
      regNo,
      vehicleClass: oneOf(VEHICLE_CLASSES, r.vehicleClass, 'FOUR_WHEELER'),
      make: strOrNull(r.make),
      model: strOrNull(r.model),
      colour: strOrNull(r.colour),
      status: oneOf(VEHICLE_STATUSES, r.status, 'ACTIVE'),
      unitLabel: str(r.unitLabel),
      slots: strs(r.slots),
      ownerFirstName: strOrNull(r.ownerFirstName),
      stickers: strs(r.stickers),
      vehicleId: num(r.vehicleId),
      unitId: num(r.unitId),
    };
  if (r.kind === 'GUEST')
    return {
      kind: 'GUEST',
      regNo,
      guestName: strOrNull(r.guestName),
      hostUnitLabel: strOrNull(r.hostUnitLabel),
      slotCode: str(r.slotCode),
      guestEndsAt: str(r.guestEndsAt),
      status: str(r.status),
    };
  return { kind: 'NONE', regNo };
}
export function mapCacheItem(raw: unknown): CacheItem {
  const r = obj(raw);
  return {
    regNo: strOrNull(r.regNo),
    vehicleClass: oneOf(VEHICLE_CLASSES, r.vehicleClass, 'FOUR_WHEELER'),
    make: strOrNull(r.make),
    colour: strOrNull(r.colour),
    unitLabel: str(r.unitLabel),
    slots: strs(r.slots),
    ownerFirstName: strOrNull(r.ownerFirstName),
    status: oneOf(VEHICLE_STATUSES, r.status, 'ACTIVE'),
    deleted: bool(r.deleted),
  };
}
export function mapCacheFeed(raw: unknown): CacheFeed {
  const r = obj(raw);
  return { full: bool(r.full), serverTime: str(r.serverTime), items: arr(r.items).map(mapCacheItem) };
}

// ------------------------------------------------------------------ queries
const PAGING = ['page', 'limit'] as const;
/** 8.11 list filters (the export takes the same minus paging). */
export const VEHICLE_EXPORT_KEYS = [
  'status',
  'unitId',
  'vehicleClass',
  'fuelType',
  'plateFormat',
  'q',
  'insuranceExpiring',
  'isOverLimit',
  'sortBy',
  'sortOrder',
];
export const VEHICLE_LIST_KEYS = [...VEHICLE_EXPORT_KEYS, ...PAGING];
export const STICKER_LIST_KEYS = [
  'status',
  'tagType',
  'vehicleId',
  'unitId',
  'expiringWithinDays',
  'q',
  'sortBy',
  'sortOrder',
  ...PAGING,
];
/** `status` goes as one comma list (the backend `csvEnum`). */
const csv = <Q extends { status?: string[] }>(q: Q, keys: readonly string[]) =>
  pick({ ...q, status: q.status?.length ? q.status.join(',') : undefined }, keys);

/** Reads take `plan: false`: a 402 shows the upgrade card in the tab instead of the global prompt. */
const read = { plan: false } as const;
const post = (path: string, body: unknown, idempotent = false) =>
  api<unknown>(path, { method: 'POST', body, ...(idempotent ? { idempotent: true } : {}) });

export const parkingVehiclesService = {
  // ---------------------------------------------------------------- vehicles (8.11)
  /** GET /vehicles: default statuses PENDING_VERIFICATION, ACTIVE, BLOCKED. */
  list: async (q: VehicleListQuery = {}): Promise<Paged<Vehicle>> => {
    const r = await apiList<unknown>('/vehicles', { ...read, query: csv(q, VEHICLE_LIST_KEYS) });
    return paged(r.data, r.pagination, mapVehicle);
  },
  /** Number of vehicles waiting for verification (the banner). */
  pendingCount: async (): Promise<number> => {
    const r = await apiList<unknown>('/vehicles', {
      ...read,
      query: { status: 'PENDING_VERIFICATION', limit: 1 },
    });
    return num(r.pagination?.total, r.data.length);
  },
  get: (id: number): Promise<Vehicle> => api<unknown>(`/vehicles/${id}`, read).then(mapVehicle),
  /** POST /vehicles (Idempotency-Key). */
  create: (body: VehicleInput): Promise<VehicleWrite> => post('/vehicles', body, true).then(mapVehicleWrite),
  update: (id: number, body: VehiclePatch): Promise<VehicleWrite> =>
    api<unknown>(`/vehicles/${id}`, { method: 'PATCH', body }).then(mapVehicleWrite),
  verify: (
    id: number,
    body: { version: number; decision: 'APPROVE' | 'REJECT'; reason?: string },
  ): Promise<VehicleWrite> => post(`/vehicles/${id}/verify`, body).then(mapVehicleWrite),
  block: (id: number, body: { version: number; reason: string }): Promise<VehicleWrite> =>
    post(`/vehicles/${id}/block`, body).then(mapVehicleWrite),
  unblock: (id: number, version: number): Promise<VehicleWrite> =>
    post(`/vehicles/${id}/unblock`, { version }).then(mapVehicleWrite),
  deactivate: (
    id: number,
    body: { version: number; reason: DeactivateReason; note?: string },
  ): Promise<VehicleWrite> => post(`/vehicles/${id}/deactivate`, body).then(mapVehicleWrite),
  /** GET /vehicles/:id/documents/:docType/download-url → `{ url, expiresAt }`. */
  documentUrl: (id: number, docType: DocType): Promise<{ url: string; expiresAt: string }> =>
    api<unknown>(`/vehicles/${id}/documents/${docType}/download-url`).then(d => {
      const r = obj(d);
      return { url: str(r.url), expiresAt: str(r.expiresAt) };
    }),
  /** GET /vehicles/export: CSV; step-up (401 REAUTH_REQUIRED → the client's step-up prompt, then a retry). */
  exportCsv: (q: VehicleListQuery = {}): Promise<Blob> =>
    apiBlob('/vehicles/export', { query: csv(q, VEHICLE_EXPORT_KEYS) }),
  /** GET /vehicles/lookup?regNo= (admin lookup box). */
  lookup: (regNo: string): Promise<LookupResult> =>
    api<unknown>('/vehicles/lookup', { ...read, query: { regNo } }).then(mapLookup),

  // ---------------------------------------------------------------- stickers (8.13)
  /** GET /parking/stickers: default status ISSUED. */
  stickers: async (q: StickerListQuery = {}): Promise<Paged<Sticker>> => {
    const r = await apiList<unknown>('/parking/stickers', { ...read, query: csv(q, STICKER_LIST_KEYS) });
    return paged(r.data, r.pagination, mapSticker);
  },
  /** POST /parking/stickers (Idempotency-Key). */
  issueSticker: (body: StickerIssueInput): Promise<Sticker> =>
    post('/parking/stickers', body, true).then(mapSticker),
  returnSticker: (id: number, body: { version: number; returnedOn?: string }): Promise<Sticker> =>
    post(`/parking/stickers/${id}/return`, body).then(mapSticker),
  lostSticker: (
    id: number,
    body: { version: number; lostReportedOn?: string; note?: string },
  ): Promise<Sticker> => post(`/parking/stickers/${id}/lost`, body).then(mapSticker),
  revokeSticker: (id: number, body: { version: number; reason: string }): Promise<Sticker> =>
    post(`/parking/stickers/${id}/revoke`, body).then(mapSticker),
  /** POST /parking/stickers/:id/replace (Idempotency-Key): the NEW sticker. */
  replaceSticker: (id: number, body: StickerReplaceInput): Promise<Sticker> =>
    post(`/parking/stickers/${id}/replace`, body, true).then(mapSticker),
  /** POST /parking/stickers/:id/renew (Idempotency-Key). */
  renewSticker: (id: number, body: { version: number; feePaise?: number }): Promise<Sticker> =>
    post(`/parking/stickers/${id}/renew`, body, true).then(mapSticker),

  // ---------------------------------------------------------------- guard (8.12, 8.23)
  gateLookup: (regNo: string): Promise<LookupResult> =>
    api<unknown>('/gate/vehicles/lookup', { ...read, query: { regNo } }).then(mapLookup),
  /** Partial search: `q` 4–12 characters after normalisation; RESIDENT rows only. */
  gateSearch: (q: string): Promise<LookupResult[]> =>
    api<unknown>('/gate/vehicles/search', { ...read, query: { q } }).then(d => arr(d).map(mapLookup)),
  /** Device cache feed: a full snapshot without `since`, else the changes after it. */
  gateCache: (since?: string): Promise<CacheFeed> =>
    api<unknown>('/gate/vehicles/cache', {
      ...read,
      activity: false,
      query: since ? { since } : {},
    }).then(mapCacheFeed),
};
