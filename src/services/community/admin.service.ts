/**
 * Module 26 config and admin calls: `GET /community/config` (8.2: what the caller may do), the admin summary (8.23)
 * and the `community` settings namespace of module 08 (7.11, `PATCH /society/settings`).
 */
import { api } from '@/lib/apiClient';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import { C, get } from './api';
import { mapConfig, mapSummary, settingsFromRows } from './mappers';
import { arr, obj } from '../visitorsMappers';

const rows = (d: unknown): SettingItem[] =>
  arr(Array.isArray(d) ? d : (obj(d).items ?? obj(d).settings)) as SettingItem[];

export const communityConfigService = {
  /** Flags, limits and the settings subset the app needs to draw buttons (no screen guesses). */
  get: () => get<unknown>(`${C}/config`).then(mapConfig),
};

export const communityAdminService = {
  /** Counts for the Today card and the Moderation header (`community.posts.view`). */
  summary: () => get<unknown>(`${C}/admin/summary`).then(mapSummary),
  /** Poll variant (30 s live badge, spec 11.8): does not bump the idle timer. */
  summaryQuiet: () => api<unknown>(`${C}/admin/summary`, { activity: false }).then(mapSummary),
};

/** Settings › Community (11.13): view `community.posts.view`, edit `community.posts.approve`. */
export const communitySettingsService = {
  rows: async (): Promise<SettingItem[]> =>
    rows(await api<unknown>('/society/settings', { query: { namespace: 'community' } })),
  get: async () => settingsFromRows(await communitySettingsService.rows()),
  /** Each row version-checked (module 08); `reason` when a changed row requires one. */
  save: async (changes: SettingChange[], reason?: string): Promise<SettingItem[]> =>
    rows(
      await api<unknown>('/society/settings', {
        method: 'PATCH',
        body: reason ? { changes, reason } : { changes },
      }),
    ),
};
