/**
 * Module 22 part A calls: meetings (8.2), agenda and attendance (8.3), resolutions (8.4), minutes and action items
 * (8.5) and the `governance` settings namespace of module 08 (7.11).
 */
import { api, type Pagination } from '@/lib/apiClient';
import type {
  ActionItemInput,
  ActionItemListQuery,
  ActionItemPatch,
  AdjournInput,
  AdminPeopleQuery,
  AgendaItemInput,
  AgendaItemPatch,
  AttendanceMark,
  AttendeeListQuery,
  AttendeesInput,
  CompleteInput,
  MeetingInput,
  MeetingListQuery,
  MeetingPatch,
  MeetingStatus,
  MinutesSaveInput,
  ProxyDecisionInput,
  PublishInput,
  ReasonOnly,
  ReasonVer,
  ResolutionInput,
  ResolutionLinkInput,
  ResolutionListQuery,
  ResolutionPatch,
  ResolutionStatus,
  Ver,
} from '@/types/governance';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import { del, list, patch, pick, post, put } from './governanceApi';
import {
  listOf,
  mapActionItem,
  mapAdminPersonPick,
  mapAdjourn,
  mapAgenda,
  mapAgendaItem,
  mapAttendanceResult,
  mapAttendee,
  mapAttendeesAdd,
  mapDownloadUrl,
  mapMeetingCreated,
  mapMeeting,
  mapMeetingDetail,
  mapMinutes,
  mapQuorum,
  mapResolution,
  mapStatusResult,
  mapVenueQr,
} from './governanceMappers';

const m = (id: number) => `/meetings/${id}`;
const status = mapStatusResult<MeetingStatus>;

export const meetingsService = {
  /** GET /meetings: default `scheduledStartAt`; `status` and `meetingType` as comma lists. */
  list: (q: MeetingListQuery = {}) => list('/meetings', q, mapMeeting),
  detail: (id: number) => api<unknown>(m(id)).then(mapMeetingDetail),
  /** POST (Idem): `201 { id, meetingNo: null, status: 'DRAFT', … }`. */
  create: (body: MeetingInput) => post<unknown>('/meetings', body, true).then(mapMeetingCreated),
  /** PATCH `{ version, …fields }`; after publish a new start re-runs the notice rule (BR-22-8). */
  update: (id: number, body: MeetingPatch) => patch<unknown>(m(id), body).then(mapMeetingDetail),
  /** DRAFT only. */
  remove: (id: number, body?: Ver) => del(m(id), body),
  /** Issues the notice: `422 NOTICE_PERIOD_TOO_SHORT` carries `errors[0].earliestDate` (see `earliestDateOf`). */
  publish: (id: number, body: PublishInput) => post<unknown>(`${m(id)}/publish`, body).then(mapMeetingDetail),
  /** Step-up. */
  cancel: (id: number, body: ReasonVer) => post<unknown>(`${m(id)}/cancel`, body).then(status),
  /** From 30 minutes before the start (`422 MEETING_TOO_EARLY`). */
  start: (id: number, body: Ver) => post<unknown>(`${m(id)}/start`, body).then(mapMeetingDetail),
  /** Creates the DRAFT continuation (`childMeetingId`). */
  adjourn: (id: number, body: AdjournInput) => post<unknown>(`${m(id)}/adjourn`, body).then(mapAdjourn),
  close: (id: number, body: Ver) => post<unknown>(`${m(id)}/close`, body).then(mapMeetingDetail),
};

export const agendaService = {
  /** Agenda items in `seq` order plus the action items of the meeting. */
  get: (meetingId: number) => api<unknown>(`${m(meetingId)}/agenda`).then(mapAgenda),
  /** Idem; at most 60 items (`422 AGENDA_LIMIT_REACHED`). */
  add: (meetingId: number, body: AgendaItemInput) =>
    post<unknown>(`${m(meetingId)}/agenda`, body, true).then(mapAgendaItem),
  /** Includes `notes` and `outcome` during the meeting. */
  update: (meetingId: number, itemId: number, body: AgendaItemPatch) =>
    patch<unknown>(`${m(meetingId)}/agenda/${itemId}`, body).then(mapAgendaItem),
  remove: (meetingId: number, itemId: number, body?: Ver) => del(`${m(meetingId)}/agenda/${itemId}`, body),
  /** Every live item exactly once. */
  reorder: (meetingId: number, itemIds: number[]) =>
    post<unknown>(`${m(meetingId)}/agenda/reorder`, { itemIds }).then(mapAgenda),
  /** AGM only: replaces an empty agenda with the standard one (BR-22-24). */
  applyTemplate: (meetingId: number) =>
    post<unknown>(`${m(meetingId)}/agenda/apply-template`, {}).then(mapAgenda),
};

export const attendeesService = {
  /**
   * `AttendeeView[]` without paging or filters (README 3.1): `rsvp`, `attendance`, `q` (name or flat) and the page
   * are applied here so the screens keep their paged tables.
   */
  list: async (meetingId: number, q: AttendeeListQuery = {}) => {
    const text = q.q?.trim().toLowerCase();
    const all = listOf(await api<unknown>(`${m(meetingId)}/attendees`))
      .map(mapAttendee)
      .filter(
        a =>
          (!q.rsvp || a.rsvp === q.rsvp) &&
          (!q.attendance || a.attendance === q.attendance) &&
          (!text || `${a.personName} ${a.unitLabel ?? ''}`.toLowerCase().includes(text)),
      );
    const limit = q.limit ?? 50;
    const page = q.page ?? 1;
    const pagination: Pagination = {
      page,
      limit,
      total: all.length,
      totalPages: Math.ceil(all.length / limit),
    };
    return { items: all.slice((page - 1) * limit, page * limit), pagination };
  },
  /** Idem; custom invitees (`hasVote` false): `{ added, skipped }` (ALREADY_INVITED / NOT_A_MEMBER). */
  add: (meetingId: number, body: AttendeesInput) =>
    post<unknown>(`${m(meetingId)}/attendees`, body, true).then(mapAttendeesAdd),
  remove: (meetingId: number, attendeeId: number) => del(`${m(meetingId)}/attendees/${attendeeId}`),
  /** 1-300 marks, no version; `409 MINUTES_LOCKED` after approval. */
  mark: (meetingId: number, marks: AttendanceMark[]) =>
    post<unknown>(`${m(meetingId)}/attendance`, { marks }).then(mapAttendanceResult),
  /** Live quorum; pushed on `meeting:<id>` as `governance.quorum.changed`. */
  quorum: (meetingId: number) => api<unknown>(`${m(meetingId)}/quorum`).then(mapQuorum),
  /** Current venue QR token (IN_PROGRESS only); never stored, refresh before `validUntil`. */
  qr: (meetingId: number) => api<unknown>(`${m(meetingId)}/qr`).then(mapVenueQr),
  verifyProxy: (meetingId: number, attendeeId: number, body: ProxyDecisionInput) =>
    post<unknown>(`${m(meetingId)}/attendees/${attendeeId}/proxy/verify`, body).then(mapAttendee),
};

/** Admin people picker (22.1, README 3.1 / D25): replaces `GET /members` in the governance screens. */
export const governancePeopleService = {
  /**
   * `GET /governance/people` paged. MEETING_INVITEE needs `governance.meetings.create|edit`; ELECTION_SPONSOR needs
   * `governance.elections.edit` or being the officer, and `404 ELECTION_NOT_FOUND` for a DRAFT election.
   */
  search: (q: AdminPeopleQuery) => list('/governance/people', q, mapAdminPersonPick),
};

const rStatus = mapStatusResult<ResolutionStatus>;
export const resolutionsService = {
  /** The register across meetings (default `decidedAt` desc). */
  list: (q: ResolutionListQuery = {}) => list('/resolutions', q, mapResolution),
  /** 22.2 addition: one resolution for `?open=<id>` links (`404 RESOLUTION_NOT_FOUND`). */
  detail: (id: number) => api<unknown>(`/resolutions/${id}`).then(mapResolution),
  ofMeeting: (meetingId: number) =>
    api<unknown>(`${m(meetingId)}/resolutions`).then(d => listOf(d).map(mapResolution)),
  /** Idem; IN_PROGRESS and quorum present (`422 QUORUM_NOT_REACHED`); the server sets status and number. */
  record: (meetingId: number, body: ResolutionInput) =>
    post<unknown>(`${m(meetingId)}/resolutions`, body, true).then(mapResolution),
  /** Until the lock (`409 RESOLUTION_LOCKED`). */
  update: (id: number, body: ResolutionPatch) =>
    patch<unknown>(`/resolutions/${id}`, body).then(mapResolution),
  withdraw: (id: number, body: ReasonVer) => post<unknown>(`/resolutions/${id}/withdraw`, body).then(rStatus),
  /** PASSED only. */
  link: (id: number, body: ResolutionLinkInput) =>
    post<unknown>(`/resolutions/${id}/link`, body).then(mapResolution),
};

export const minutesService = {
  get: (meetingId: number) => api<unknown>(`${m(meetingId)}/minutes`).then(mapMinutes),
  /** An existing text is replaced only with `replace: true`. */
  generateDraft: (meetingId: number, replace = false) =>
    post<unknown>(`${m(meetingId)}/minutes/generate-draft`, replace ? { replace } : {}).then(mapMinutes),
  save: (meetingId: number, body: MinutesSaveInput) =>
    put<unknown>(`${m(meetingId)}/minutes`, body).then(mapMinutes),
  /** Creates the module 14 `MINUTES` request (`422 MINUTES_EMPTY`). */
  submit: (meetingId: number, body: Ver) =>
    post<unknown>(`${m(meetingId)}/minutes/submit`, body).then(mapMinutes),
  /** After approval; at most 50 (`422 ERRATA_LIMIT_REACHED`). */
  addErratum: (meetingId: number, text: string) =>
    post<unknown>(`${m(meetingId)}/minutes/errata`, { text }).then(mapMinutes),
  downloadUrl: (meetingId: number) =>
    api<unknown>(`${m(meetingId)}/minutes/download-url`).then(mapDownloadUrl),
};

export const actionItemsService = {
  /** Default `dueDate` asc; `overdue=true` for the overdue chip. */
  list: (q: ActionItemListQuery = {}) => list('/action-items', q, x => mapActionItem(x)),
  /** Idem; owner an active member (`422 ACTION_OWNER_INVALID`), due from today (`422 ACTION_DUE_PAST`). */
  create: (meetingId: number, body: ActionItemInput) =>
    post<unknown>(`${m(meetingId)}/action-items`, body, true).then(x => mapActionItem(x)),
  update: (id: number, body: ActionItemPatch) =>
    patch<unknown>(`/action-items/${id}`, body).then(x => mapActionItem(x)),
  /** The owner or an editor. */
  complete: (id: number, body: CompleteInput) =>
    post<unknown>(`/action-items/${id}/complete`, body).then(x => mapActionItem(x)),
  cancel: (id: number, body: ReasonOnly) =>
    post<unknown>(`/action-items/${id}/cancel`, body).then(x => mapActionItem(x)),
  reopen: (id: number, body: Partial<Ver> = {}) =>
    post<unknown>(`/action-items/${id}/reopen`, body).then(x => mapActionItem(x)),
};

const settingRows = (d: unknown): SettingItem[] => listOf(d) as SettingItem[];
/** Settings › Governance (7.11): module 08 namespace `governance`; change needs `governance.meetings.approve`. */
export const governanceSettingsService = {
  get: async (): Promise<SettingItem[]> =>
    settingRows(await api<unknown>('/society/settings', { query: pick({ namespace: 'governance' }) })),
  /** Each row version-checked; `reason` (5-500) when a changed row is `requiresReason` (BR-08-11). */
  save: async (changes: SettingChange[], reason?: string): Promise<SettingItem[]> =>
    settingRows(
      await api<unknown>('/society/settings', {
        method: 'PATCH',
        body: reason ? { changes, reason } : { changes },
      }),
    ),
};
