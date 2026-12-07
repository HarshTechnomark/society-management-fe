/** Module 23 part FE-a calls (compliance calendar, BE README 3.5, spec 8.10). */
import { api } from '@/lib/apiClient';
import type {
  CompleteInput,
  ComplianceItemInput,
  ComplianceItemPatch,
  ComplianceItemQuery,
  ItemStateInput,
  NotApplicableInput,
  OccurrenceQuery,
} from '@/types/documents';
import { list, patch, post } from './documentsApi';
import {
  listOf,
  mapComplianceItem,
  mapComplianceItemDetail,
  mapComplianceSummary,
  mapComplianceTemplate,
  mapOccurrence,
} from './documentsMappers';

const i = (id: number) => `/compliance/items/${id}`;
const o = (id: number) => `/compliance/occurrences/${id}`;

export const complianceService = {
  /** Seeded templates (7.13), `documents.compliance_templates`. */
  templates: () => api<unknown>('/compliance/templates').then(d => listOf(d).map(mapComplianceTemplate)),
  items: (q: ComplianceItemQuery = {}) => list('/compliance/items', q, mapComplianceItem),
  item: (id: number) => api<unknown>(i(id)).then(mapComplianceItemDetail),
  /** POST (Idem): from a template or custom; occurrences are generated at once (BR-23-63). */
  createItem: (body: ComplianceItemInput) =>
    post<unknown>('/compliance/items', body, true).then(mapComplianceItemDetail),
  updateItem: (id: number, body: ComplianceItemPatch) =>
    patch<unknown>(i(id), body).then(mapComplianceItemDetail),
  pause: (id: number, body: ItemStateInput) =>
    post<unknown>(`${i(id)}/pause`, body).then(mapComplianceItemDetail),
  resume: (id: number, body: ItemStateInput) =>
    post<unknown>(`${i(id)}/resume`, body).then(mapComplianceItemDetail),
  /** Custom items only. */
  close: (id: number, body: ItemStateInput) =>
    post<unknown>(`${i(id)}/close`, body).then(mapComplianceItemDetail),
  occurrences: (q: OccurrenceQuery = {}) => list('/compliance/occurrences', q, r => mapOccurrence(r)),
  occurrence: (id: number) => api<unknown>(o(id)).then(r => mapOccurrence(r)),
  /** POST (Idem): evidence files (`DOCUMENT`) become a document in the COMPLIANCE folder (BR-23-67). */
  complete: (id: number, body: CompleteInput) =>
    post<unknown>(`${o(id)}/complete`, body, true).then(r => mapOccurrence(r)),
  notApplicable: (id: number, body: NotApplicableInput) =>
    post<unknown>(`${o(id)}/not-applicable`, body).then(r => mapOccurrence(r)),
  /** Counts and health score (`score` null without `documents.compliance_health_score`). */
  summary: () => api<unknown>('/compliance/summary').then(mapComplianceSummary),
};
