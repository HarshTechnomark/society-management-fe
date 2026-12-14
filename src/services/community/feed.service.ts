/**
 * Module 26 feed and moderation calls (spec 8.3-8.12): posts, comments, reactions, reports, blocks, the moderation
 * queue, moderation actions and sanctions. Writes marked "Idempotency-Key" in spec 8.1 send one.
 */
import type {
  CommentInput,
  CommentListQuery,
  DismissInput,
  ModerationAction,
  ModerationActionInput,
  ModerationPathType,
  ModerationReportsQuery,
  PendingQuery,
  PostInput,
  PostListQuery,
  PostPatch,
  Reaction,
  ReportInput,
  SanctionInput,
  SanctionQuery,
} from '@/types/community';
import { C, cursor, cursorQuiet, del, enc, get, idem, page, patch, post, put } from './api';
import {
  mapBlocked,
  mapComment,
  mapDismiss,
  mapModerationResult,
  mapPending,
  mapPost,
  mapReaction,
  mapReportGroup,
  mapReportResult,
  mapSanction,
  mapItems,
  mapUserHistory,
} from './mappers';
import { obj } from '../visitorsMappers';

const p = (id: number) => `${C}/posts/${enc(id)}`;

export const postsService = {
  /** Feed (`scope` FEED), a group (`GROUP` + `groupId`), mine; cursor pages, pinned first on page 1. */
  list: (q: PostListQuery = {}) => cursor(`${C}/posts`, q, mapPost),
  /** Same, for the 30 s poll of an open feed (does not keep the session awake). */
  poll: (q: PostListQuery = {}) => cursorQuiet(`${C}/posts`, q, mapPost),
  get: (id: number) => get<unknown>(p(id)).then(mapPost),
  /** Write (Idem); `held: true` when it went to review. */
  create: (body: PostInput) => idem<unknown>(`${C}/posts`, body).then(mapPost),
  /** Author only, 24 h window (except `notifyOnComments`). */
  update: (id: number, body: PostPatch) => patch<unknown>(p(id), body).then(mapPost),
  remove: (id: number) => del(p(id)).then(() => undefined),
  react: (id: number, reaction: Reaction) =>
    put<unknown>(`${p(id)}/reaction`, { reaction }).then(mapReaction),
  unreact: (id: number) => del<unknown>(`${p(id)}/reaction`).then(mapReaction),
};

export const commentsService = {
  /** Parents oldest first with up to 3 `replies`; `parentId` lists all replies of one parent. */
  list: (postId: number, q: CommentListQuery = {}) => cursor(`${p(postId)}/comments`, q, mapComment),
  /** Write (Idem). */
  create: (postId: number, body: CommentInput) =>
    idem<unknown>(`${p(postId)}/comments`, body).then(mapComment),
  remove: (id: number) => del(`${C}/comments/${enc(id)}`).then(() => undefined),
  react: (id: number, reaction: Reaction) =>
    put<unknown>(`${C}/comments/${enc(id)}/reaction`, { reaction }).then(mapReaction),
  unreact: (id: number) => del<unknown>(`${C}/comments/${enc(id)}/reaction`).then(mapReaction),
};

export const safetyService = {
  /** Report content or a user (Idem); `409 COMMUNITY_ALREADY_REPORTED`, `422 COMMUNITY_SELF_ACTION`. */
  report: (body: ReportInput) => idem<unknown>(`${C}/reports`, body).then(mapReportResult),
  /** My ACTIVE blocks (max 200, `{ items }`). */
  blocks: () => get<unknown>(`${C}/blocks`).then(d => mapItems(d, mapBlocked)),
  block: (userId: number) =>
    put<unknown>(`${C}/blocks/${enc(userId)}`).then(d => ({ blocked: obj(d).blocked !== false })),
  unblock: (userId: number) =>
    del<unknown>(`${C}/blocks/${enc(userId)}`).then(d => ({ blocked: obj(d).blocked === true })),
};

const M = `${C}/moderation`;
export const moderationService = {
  reports: (q: ModerationReportsQuery = {}) => page(`${M}/reports`, q, mapReportGroup),
  pending: (q: PendingQuery = {}) => page(`${M}/pending`, q, mapPending),
  /**
   * `POST /moderation/:targetType/:id/:action` (8.11). `note` is required for remove and reject (5-300). Pin, unpin
   * and lock / unlock exist for posts only; other combinations answer `404`.
   */
  act: (type: ModerationPathType, id: number, action: ModerationAction, body: ModerationActionInput = {}) =>
    post<unknown>(`${M}/${type}/${enc(id)}/${action}`, body).then(mapModerationResult),
  dismiss: (body: DismissInput) => post<unknown>(`${M}/reports/dismiss`, body).then(mapDismiss),
  sanctions: (q: SanctionQuery = {}) => page(`${M}/sanctions`, q, mapSanction),
  /** Warn (`community.posts.edit`) or ban (`community.posts.approve`); Idem. */
  sanction: (body: SanctionInput) => idem<unknown>(`${M}/sanctions`, body).then(mapSanction),
  lift: (id: number, note: string) =>
    post<unknown>(`${M}/sanctions/${enc(id)}/lift`, { note }).then(mapSanction),
  user: (userId: number) => get<unknown>(`${M}/users/${enc(userId)}`).then(mapUserHistory),
};
