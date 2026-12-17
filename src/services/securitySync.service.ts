/**
 * Admin Security › Sync health and Console settings (spec 27 8.7, 8.8, 11.3, 2.3; gate-console README 3.5, 3.6, 11.4,
 * 11.5). Sync batches are module 27 routes; the `console.*` settings go through module 08 (`/society/settings`).
 */
import { api, apiList } from '@/lib/apiClient';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import type { BatchStatus } from '@/types/gate';

export interface SyncBatchRow {
  id: number;
  deviceId: number;
  deviceName: string | null;
  clientBatchId: string;
  status: BatchStatus;
  attemptCount: number;
  appVersion: string | null;
  eventCount: number;
  appliedCount: number;
  duplicateCount: number;
  conflictCount: number;
  rejectedCount: number;
  oldestEventAt: string | null;
  newestEventAt: string | null;
  receivedAt: string;
  completedAt: string | null;
  recoveredFromQuarantine: boolean;
  senderName: string | null;
}
export interface SyncSummary {
  batches: number;
  events: number;
  rejected: number;
  conflicts: number;
  oldestPendingAgeHours: number | null;
}
/** D25: every ACTIVE device of the society, whatever the filters. */
export interface SyncDeviceHealth {
  deviceId: number;
  deviceName: string;
  appVersion: string | null;
  lastSeenAt: string | null;
  pendingQueueSize: number | null;
  lastBatchAt: string | null;
  lastSyncedAt: string | null;
  notSynced: boolean;
}
export interface SyncResultRow {
  i: number;
  clientEventId: string;
  type: string;
  status: string;
  entityType: string | null;
  entityId: number | null;
  code: string | null;
}
/** 3.6: the list item plus processing facts and per-event results; never a payload, name, mobile or code. */
export interface SyncBatchDetail extends SyncBatchRow {
  schemaVersion: number | null;
  firstSeq: number | null;
  lastSeq: number | null;
  deviceSentAt: string | null;
  clockOffsetMs: number | null;
  processingStartedAt: string | null;
  resultSummary: SyncResultRow[];
}
export interface SyncBatchQuery {
  deviceId?: number;
  status?: BatchStatus;
  from?: string;
  to?: string;
  hasRejected?: boolean;
  page?: number;
  limit?: number;
  sortBy?: 'receivedAt' | 'eventCount' | 'rejectedCount';
  sortOrder?: 'asc' | 'desc';
}
export interface SyncBatchPage {
  items: SyncBatchRow[];
  summary: SyncSummary;
  devices: SyncDeviceHealth[];
  page: number;
  totalPages: number;
  total: number;
}

const EMPTY_SUMMARY: SyncSummary = {
  batches: 0,
  events: 0,
  rejected: 0,
  conflicts: 0,
  oldestPendingAgeHours: null,
};

/** Drops empty values so the query string stays clean. */
function clean(q: SyncBatchQuery): Record<string, string | number | boolean> {
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== '') out[k] = v;
  return out;
}

const settingRows = (d: unknown): SettingItem[] =>
  Array.isArray(d)
    ? (d as SettingItem[])
    : d && typeof d === 'object' && Array.isArray((d as { items?: unknown }).items)
      ? (d as { items: SettingItem[] }).items
      : [];

export const securitySyncService = {
  /** `GET /security/sync-batches`: `data { items, summary, devices }` + top-level `pagination`. */
  list: async (q: SyncBatchQuery = {}): Promise<SyncBatchPage> => {
    const r = await apiList<unknown>('/security/sync-batches', { query: clean(q) });
    const d = (r.data ?? {}) as unknown as Partial<Pick<SyncBatchPage, 'items' | 'summary' | 'devices'>>;
    return {
      items: d.items ?? [],
      summary: d.summary ?? EMPTY_SUMMARY,
      devices: d.devices ?? [],
      page: r.pagination?.page ?? q.page ?? 1,
      totalPages: r.pagination?.totalPages ?? 1,
      total: r.pagination?.total ?? d.items?.length ?? 0,
    };
  },
  /** `GET /security/sync-batches/:id` (404 `NOT_FOUND` for an unknown or foreign id). */
  detail: (id: number) => api<SyncBatchDetail>(`/security/sync-batches/${id}`),
};

export const CONSOLE_SETTING_KEYS = {
  idleLockSeconds: 'console.idleLockSeconds',
  offlineMaxHours: 'console.offlineMaxHours',
  requireFullscreen: 'console.requireFullscreen',
  emergencyContacts: 'console.emergencyContacts',
} as const;

export const consoleSettingsService = {
  /** `GET /society/settings?namespace=console` → the four `console.*` rows with `version` and `canEdit`. */
  get: async (): Promise<SettingItem[]> =>
    settingRows(await api<unknown>('/society/settings', { query: { namespace: 'console' } })),
  /** `PATCH /society/settings { changes }`: 400 `SETTING_VALUE_INVALID` (field = key), 409 `STALE_VERSION`. */
  save: async (changes: SettingChange[]): Promise<SettingItem[]> =>
    settingRows(await api<unknown>('/society/settings', { method: 'PATCH', body: { changes } })),
};
