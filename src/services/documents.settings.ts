/**
 * Module 23 society settings (spec 2.2) through module 08 `GET` / `PATCH /society/settings`: namespaces `documents`,
 * `certificates`, `registers`, `rules`, `compliance`, each with its own view and edit permission (BE README D14).
 * Used by Certificates › Settings (FE-b, `certificates.config`) and Settings › Documents (FE-d).
 */
import { api } from '@/lib/apiClient';
import type { CertificatesConfig, DocumentsSettingNamespace } from '@/types/documents';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import { pick } from './documentsApi';
import { listOf, mapCertificatesConfig } from './documentsMappers';

const rows = (d: unknown): SettingItem[] => listOf(d) as SettingItem[];

export const documentsSettingsService = {
  /** Rows of one or more namespaces (one call each; a namespace the caller may not view fails alone). */
  get: async (namespaces: DocumentsSettingNamespace[]): Promise<SettingItem[]> =>
    (
      await Promise.all(
        namespaces.map(ns =>
          api<unknown>('/society/settings', { query: pick({ namespace: ns }) }).then(rows),
        ),
      )
    ).flat(),
  /** Each row version-checked; `reason` when a changed row `requiresReason` (BR-08-11). */
  save: async (changes: SettingChange[], reason?: string): Promise<SettingItem[]> =>
    rows(
      await api<unknown>('/society/settings', {
        method: 'PATCH',
        body: reason ? { changes, reason } : { changes },
      }),
    ),
};

/** `certificates.config` row → one config per type (defaults from the row's `default`). */
export function certificatesConfigOf(
  rowsIn: SettingItem[],
): { config: CertificatesConfig; version: number } | null {
  const row = rowsIn.find(r => r.key === 'certificates.config');
  if (!row) return null;
  return {
    config: mapCertificatesConfig(row.value, mapCertificatesConfig(row.default)),
    version: row.version,
  };
}
