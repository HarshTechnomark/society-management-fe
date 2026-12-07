/** Module 21 part D calls: utility meters (8.8) and readings (8.9); gated by BR-21-60 (either plan key). */
import { api } from '@/lib/apiClient';
import type {
  ApproveInput,
  MeterInput,
  MeterListQuery,
  MeterPatch,
  MeterReplaceInput,
  ReadingInput,
  ReadingListQuery,
  ReadingPatch,
  ReadingStatus,
  Ver,
} from '@/types/vendors';
import { del, items, list, patch, post } from './vendorsApi';
import {
  mapApproveResult,
  mapImportResult,
  mapMeter,
  mapMeterDetail,
  mapMeterReplace,
  mapReading,
  mapReadingSaved,
  mapRouteRow,
  mapStatusResult,
} from './vendorsMappers';
import { obj } from './visitorsMappers';

export const metersService = {
  /** GET /utility-meters (8.8.1): default `meterCode` asc. */
  list: (q: MeterListQuery = {}) => list('/utility-meters', q, mapMeter),
  detail: (id: number) => api<unknown>(`/utility-meters/${id}`).then(mapMeterDetail),
  create: (body: MeterInput) => post<unknown>('/utility-meters', body, true).then(mapMeterDetail),
  /** PATCH (8.8.2): also status FAULTY / REMOVED / ACTIVE. */
  update: (id: number, body: MeterPatch) =>
    patch<unknown>(`/utility-meters/${id}`, body).then(mapMeterDetail),
  /** 8.8.3 (Idem): `{ oldMeterId, newMeterId }`. */
  replace: (id: number, body: MeterReplaceInput) =>
    post<unknown>(`/utility-meters/${id}/replace`, body, true).then(mapMeterReplace),
};

export const readingsService = {
  /** GET /utility-readings (8.9.1): default `readingDate` desc. */
  list: (q: Omit<ReadingListQuery, 'route'> = {}) => list('/utility-readings', q, mapReading),
  /** `route=true` (8.9.1): one row per ACTIVE meter with its last reading, for the entry grid. */
  route: (q: Omit<ReadingListQuery, 'route'> = {}) =>
    list('/utility-readings', { ...q, route: true }, mapRouteRow),
  /** POST (8.9.2, Idem): 1-500 readings, all or nothing; errors point at `readings[i].field`. */
  record: (readings: ReadingInput[]) =>
    post<unknown>('/utility-readings', { readings }, true).then(d =>
      items(obj(d).readings ?? d).map(mapReadingSaved),
    ),
  update: (id: number, body: ReadingPatch) =>
    patch<unknown>(`/utility-readings/${id}`, body).then(mapReading),
  remove: (id: number, body: Ver) => del(`/utility-readings/${id}`, body),
  /** 8.9.4: exactly one of `readingIds` or `filter`; flagged readings need `includeFlagged`. */
  approve: (body: ApproveInput) => post<unknown>('/utility-readings/approve', body).then(mapApproveResult),
  reject: (id: number, body: { reason: string; version: number }) =>
    post<unknown>(`/utility-readings/${id}/reject`, body).then(mapStatusResult<ReadingStatus>),
  /** Step-up. */
  void: (id: number, body: { reason: string; version: number }) =>
    post<unknown>(`/utility-readings/${id}/void`, body).then(mapStatusResult<ReadingStatus>),
  /** 8.9.5 (Idem): `dryRun` first, then save; header `meterCode,readingDate,readingValue,note`. */
  import: (body: { fileId: number; dryRun: boolean }) =>
    post<unknown>('/utility-readings/import', body, true).then(mapImportResult),
};
