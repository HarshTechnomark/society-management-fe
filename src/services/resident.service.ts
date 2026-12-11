/**
 * Module 25 resident BFF (spec 25 section 8). User-level routes (`app-config`, `preferences`, `data-export`) work without
 * an active society; the rest run behind the society guard. Unit-scoped calls send `unitId` (BR-25-7).
 */
import { api, type Options } from '@/lib/apiClient';
import type { HomeQuery, PreferencesPatch, SearchQuery } from '@/types/resident';
import {
  mapActiveUnit,
  mapAppConfig,
  mapDataExport,
  mapDataExportDownload,
  mapHome,
  mapPreferences,
  mapSearch,
  mapUnits,
} from './residentMappers';
import { pick } from './staffApi';

export const residentService = {
  /**
   * 8.2. Always revalidated (`cache: 'no-cache'`, the server answers `private, no-cache` + ETag, so an unchanged config
   * is a 304): a browser copy of another user's or society's config must never be used (module 25 browser test, the
   * "no society after accepting an invitation" bug).
   */
  appConfig: (opts: Pick<Options, 'fresh' | 'signal'> = {}) =>
    api<unknown>('/me/app-config', { activity: false, ...opts, fresh: true }).then(mapAppConfig),

  /** 8.3 creates the row lazily. */
  preferences: () => api<unknown>('/me/preferences', { activity: false }).then(mapPreferences),
  /** 8.4 only the fields sent change; 409 STALE_VERSION on a version mismatch. */
  updatePreferences: (version: number, patch: PreferencesPatch) =>
    api<unknown>('/me/preferences', { method: 'PATCH', body: { version, ...patch } }).then(mapPreferences),

  /** 8.5 my flats in the active society, BR-25-8 order. */
  units: () => api<unknown>('/me/units', { activity: false }).then(mapUnits),
  /** 8.6 stores the default flat of the active society (fire and forget from the switcher). */
  setActiveUnit: (unitId: number) =>
    api<unknown>('/me/active-unit', { method: 'PUT', body: { unitId } }).then(mapActiveUnit),

  /** 8.1 the whole Home screen; `cards` refetches some cards only, `touch` marks a foreground load. */
  home: (q: HomeQuery = {}, opts: Pick<Options, 'signal' | 'activity'> = {}) =>
    api<unknown>('/me/home', {
      ...opts,
      // Home shows its own 402 line (11.13): the global "Not available in your plan" dialog stays quiet
      plan: false,
      query: pick({
        unitId: q.unitId ?? undefined,
        cards: q.cards,
        touch: q.touch ? 1 : undefined,
      }),
    }).then(mapHome),

  /** 8.7 rate limited (30 a minute); `q` 2-60 characters. */
  search: (q: SearchQuery, opts: Pick<Options, 'signal'> = {}) =>
    api<unknown>('/me/search', {
      ...opts,
      query: pick({ q: q.q.trim(), types: q.types, unitId: q.unitId ?? undefined, limit: q.limit }),
    }).then(mapSearch),

  /** 8.8 202 QUEUED; step-up (401 REAUTH_REQUIRED) is handled by the API client; one Idempotency-Key per request. */
  requestDataExport: () =>
    api<unknown>('/me/data-export', { method: 'POST', body: {}, idempotent: true }).then(mapDataExport),
  /** 8.9 */
  dataExport: () => api<unknown>('/me/data-export').then(mapDataExport),
  /** 8.10 a 5-minute URL; 404 EXPORT_NOT_FOUND, 409 EXPORT_NOT_READY. */
  dataExportDownloadUrl: () => api<unknown>('/me/data-export/download-url').then(mapDataExportDownload),
};
