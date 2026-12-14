/** Module 26 interest groups calls (spec 8.21): directory, create, edit, archive, join / leave and members. */
import type { GroupInput, GroupListQuery, GroupMemberQuery, GroupPatch, MemberRole } from '@/types/community';
import { C, enc, get, idem, page, patch, post } from './api';
import { mapGroup, mapJoin, mapMember } from './mappers';

const g = (id: number) => `${C}/groups/${enc(id)}`;
const m = (id: number, memberId: number) => `${g(id)}/members/${enc(memberId)}`;

export const groupsService = {
  list: (q: GroupListQuery = {}) => page(`${C}/groups`, q, mapGroup),
  get: (id: number) => get<unknown>(g(id)).then(mapGroup),
  /** Idem; APPROVAL mode creates PENDING_REVIEW. */
  create: (body: GroupInput) => idem<unknown>(`${C}/groups`, body).then(mapGroup),
  update: (id: number, body: GroupPatch) => patch<unknown>(g(id), body).then(mapGroup),
  archive: (id: number, version: number) => post<unknown>(`${g(id)}/archive`, { version }).then(mapGroup),
  restore: (id: number, version: number) => post<unknown>(`${g(id)}/restore`, { version }).then(mapGroup),
  /** OPEN gives ACTIVE, CLOSED gives PENDING. */
  join: (id: number, body: { message?: string; unitId?: number } = {}) =>
    post<unknown>(`${g(id)}/join`, body).then(mapJoin),
  /** Leave, or cancel a pending request (`membership.status` LEFT); `409 GROUP_LAST_ADMIN`. */
  leave: (id: number) => post<unknown>(`${g(id)}/leave`).then(mapJoin),
  members: (id: number, q: GroupMemberQuery = {}) => page(`${g(id)}/members`, q, mapMember),
  /** Approve / reject / remove take the member row's `version` (D12). */
  approveMember: (id: number, memberId: number, version: number) =>
    post<unknown>(`${m(id, memberId)}/approve`, { version }).then(mapMember),
  rejectMember: (id: number, memberId: number, version: number, note?: string) =>
    post<unknown>(`${m(id, memberId)}/reject`, note ? { version, note } : { version }).then(mapMember),
  removeMember: (id: number, memberId: number, version: number, reason: string) =>
    post<unknown>(`${m(id, memberId)}/remove`, { version, reason }).then(mapMember),
  /** One body, one purpose: a role change (group admin / moderator) ... */
  setRole: (id: number, memberId: number, version: number, role: MemberRole) =>
    patch<unknown>(m(id, memberId), { version, role }).then(mapMember),
  /** ... or my own mute switch. */
  setMuted: (id: number, memberId: number, version: number, notifyMuted: boolean) =>
    patch<unknown>(m(id, memberId), { version, notifyMuted }).then(mapMember),
};
