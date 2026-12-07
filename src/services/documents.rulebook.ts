/**
 * Module 23 part FE-d calls (rule book and violations, BE README 3.4, spec 8.8 / 8.9). Decision and appeal decision
 * answer `401 REAUTH_REQUIRED` first (step-up hook). Resident views never carry the reporter (BR-23-60).
 */
import { api } from '@/lib/apiClient';
import type {
  AppealDecisionInput,
  AppealInput,
  DecisionInput,
  HearingInput,
  NoticeInput,
  PageQuery,
  PublishRuleInput,
  ResponseInput,
  RetireInput,
  RuleInput,
  RuleListQuery,
  RulePatch,
  Ver,
  ViolationInput,
  ViolationListQuery,
  ViolationPatch,
  ViolationStatus,
  WaiveInput,
} from '@/types/documents';
import { del, list, patch, post } from './documentsApi';
import {
  mapAckSummary,
  mapDownloadUrl,
  mapMyRuleBook,
  mapResidentViolation,
  mapRule,
  mapRuleSummary,
  mapViolation,
} from './documentsMappers';

const ru = (id: number) => `/rules/${id}`;
const v = (id: number) => `/rule-violations/${id}`;
const mv = (id: number) => `/me/violations/${id}`;

export const rulesService = {
  /** One row per `ruleKey` with its published and draft versions. */
  list: (q: RuleListQuery = {}) => list('/rules', q, mapRuleSummary),
  detail: (id: number) => api<unknown>(ru(id)).then(mapRule),
  /** POST (Idem): DRAFT version 1. */
  create: (body: RuleInput) => post<unknown>('/rules', body, true).then(mapRule),
  update: (id: number, body: RulePatch) => patch<unknown>(ru(id), body).then(mapRule),
  /** DRAFT only. */
  remove: (id: number, body: Ver) => del(ru(id), body),
  /** Copies the latest version into a draft (`409 RULE_DRAFT_EXISTS`). */
  newVersion: (id: number) => post<unknown>(`${ru(id)}/new-version`, {}).then(mapRule),
  /** Maker-checker: the publisher is not the draft's creator. */
  publish: (id: number, body: PublishRuleInput) => post<unknown>(`${ru(id)}/publish`, body).then(mapRule),
  retire: (id: number, body: RetireInput) => post<unknown>(`${ru(id)}/retire`, body).then(mapRule),
  ackSummary: (id: number) => api<unknown>(`${ru(id)}/ack-summary`).then(mapAckSummary),
};

export const violationsService = {
  list: (q: ViolationListQuery = {}) => list('/rule-violations', q, mapViolation),
  detail: (id: number) => api<unknown>(v(id)).then(mapViolation),
  /** POST (Idem): REPORTED; `404 RULE_NOT_FOUND` without a published version. */
  create: (body: ViolationInput) => post<unknown>('/rule-violations', body, true).then(mapViolation),
  update: (id: number, body: ViolationPatch) => patch<unknown>(v(id), body).then(mapViolation),
  notice: (id: number, body: NoticeInput) => post<unknown>(`${v(id)}/notice`, body).then(mapViolation),
  response: (id: number, body: ResponseInput) => post<unknown>(`${v(id)}/response`, body).then(mapViolation),
  hearing: (id: number, body: HearingInput) => post<unknown>(`${v(id)}/hearing`, body).then(mapViolation),
  /** POST (Idem, step-up): WARN, FINE or DISMISS (dismiss is this route, BE README D11). */
  decide: (id: number, body: DecisionInput) =>
    post<unknown>(`${v(id)}/decision`, body, true).then(mapViolation),
  appeal: (id: number, body: AppealInput) => post<unknown>(`${v(id)}/appeal`, body).then(mapViolation),
  /** Step-up; the decider is not the original decider. */
  appealDecision: (id: number, body: AppealDecisionInput) =>
    post<unknown>(`${v(id)}/appeal-decision`, body).then(mapViolation),
  /** Creates a `FINE_WAIVER` approval. */
  waive: (id: number, body: WaiveInput) => post<unknown>(`${v(id)}/waive`, body).then(mapViolation),
  evidenceUrl: (id: number, fileId: number) =>
    api<unknown>(`${v(id)}/evidence/${fileId}/download-url`).then(mapDownloadUrl),
};

export const meRuleBookService = {
  /** Published rules with my acknowledgement; `bylaws` only with `documents.bylaws_library`. */
  get: () => api<unknown>('/me/rule-book').then(mapMyRuleBook),
};

export const meViolationsService = {
  list: (q: PageQuery & { status?: ViolationStatus | ViolationStatus[] } = {}) =>
    list('/me/violations', q, mapResidentViolation),
  detail: (id: number) => api<unknown>(mv(id)).then(mapResidentViolation),
  respond: (id: number, body: ResponseInput) =>
    post<unknown>(`${mv(id)}/response`, body).then(mapResidentViolation),
  appeal: (id: number, body: AppealInput) =>
    post<unknown>(`${mv(id)}/appeal`, body).then(mapResidentViolation),
  /** Evidence opens only after the notice is sent (BR-23-60). */
  evidenceUrl: (id: number, fileId: number) =>
    api<unknown>(`${mv(id)}/evidence/${fileId}/download-url`).then(mapDownloadUrl),
};
