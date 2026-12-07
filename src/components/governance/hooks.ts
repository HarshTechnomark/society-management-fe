'use client';
/**
 * Module 22 shared hooks: what the member may do (permissions + plan, spec 2) and `useLoad` readers for every list
 * and detail the screens show. Readers re-run when their query changes and expose `reload()` for after a write.
 * The FE has no realtime client yet, so live views (quorum meter, turnout) poll with `useEvery`.
 */
import { useEffect, useRef } from 'react';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { useAnyPermission, usePermission } from '@/hooks/usePermission';
import { useReadableFeature } from '@/lib/entitlements';
import { electionsService } from '@/services/governance.elections';
import {
  meElectionsService,
  meGovernanceService,
  meMeetingsService,
  mePollsService,
} from '@/services/governance.me';
import {
  actionItemsService,
  agendaService,
  attendeesService,
  governanceSettingsService,
  meetingsService,
  minutesService,
  resolutionsService,
} from '@/services/governance.meetings';
import { pollsService } from '@/services/governance.polls';
import type {
  ActionItemListQuery,
  AttendeeListQuery,
  ElectionListQuery,
  MeetingListQuery,
  PollListQuery,
  ResolutionListQuery,
  RollQuery,
} from '@/types/governance';
import { GOVERNANCE_FEATURE as F, GOVERNANCE_PERMS as K } from './keys';

/**
 * Every capability flag the module 22 screens need. `read` = the page or list may show (feature in plan or kept
 * read-only after a downgrade); action flags need the permission and the feature in the plan. The API decides.
 * Returning officer actions need the assignment (`ElectionDetail.isOfficer`), not a key (BR-22-69).
 */
export function useGovernanceCaps() {
  const mView = usePermission(K.meetingsView);
  const mCreate = usePermission(K.meetingsCreate);
  const mEdit = usePermission(K.meetingsEdit);
  const mApprove = usePermission(K.meetingsApprove);
  const pView = usePermission(K.pollsView);
  const pCreate = usePermission(K.pollsCreate);
  const pEdit = usePermission(K.pollsEdit);
  const pApprove = usePermission(K.pollsApprove);
  const eView = usePermission(K.electionsView);
  const eCreate = usePermission(K.electionsCreate);
  const eEdit = usePermission(K.electionsEdit);
  const eApprove = usePermission(K.electionsApprove);
  const rView = usePermission(K.residentView);
  const rAct = usePermission(K.residentAct);
  const officerView = useAnyPermission(K.electionsView, K.residentView);

  const scheduler = useFeature(F.meetingScheduler);
  const schedulerRead = useReadableFeature(F.meetingScheduler);
  const notice = useFeature(F.noticePeriodEngine);
  const agenda = useFeature(F.agendaBuilder);
  const agendaRead = useReadableFeature(F.agendaBuilder);
  const qr = useFeature(F.qrAttendance);
  const quorum = useReadableFeature(F.quorumMeter);
  const minutes = useFeature(F.minutes);
  const minutesRead = useReadableFeature(F.minutes);
  const actions = useFeature(F.actionItems);
  const actionsRead = useReadableFeature(F.actionItems);
  const resolutions = useFeature(F.resolutions);
  const resolutionsRead = useReadableFeature(F.resolutions);
  const polls = useFeature(F.polls);
  const pollsRead = useReadableFeature(F.polls);
  const eligibility = useFeature(F.eligibilityRules);
  const formal = useFeature(F.formalVoting);
  const elections = useFeature(F.elections);
  const electionsRead = useReadableFeature(F.elections);
  const proxy = useFeature(F.proxyVoting);
  const agmEVoting = useFeature(F.agmEVoting);
  const timeline = useReadableFeature(F.timeline);

  return {
    /** Any admin governance page in the plan (read mode). */
    inPlan: schedulerRead || pollsRead || electionsRead || resolutionsRead || actionsRead,
    meetings: {
      read: mView && schedulerRead,
      create: mCreate && scheduler,
      edit: mEdit && scheduler,
      delete: mEdit && scheduler,
      /** Issue the notice (step 1 of 6.1). */
      publish: mApprove && notice,
      cancel: mApprove && scheduler,
      run: mEdit && scheduler,
      invitees: mEdit && scheduler,
      attendance: mEdit && scheduler,
      qr: mEdit && qr,
      quorum: mView && quorum,
      proxyVerify: mEdit && proxy,
    },
    agenda: {
      read: mView && agendaRead,
      create: mCreate && agenda,
      edit: mEdit && agenda,
      applyTemplate: mEdit && agenda,
    },
    resolutions: {
      read: mView && resolutionsRead,
      record: mEdit && resolutions,
      edit: mEdit && resolutions,
      link: mEdit && resolutions,
      /** `voteSource = 'POLL'` on an AGM item. */
      fromPoll: mEdit && resolutions && agmEVoting,
    },
    minutes: {
      read: mView && minutesRead,
      draft: mCreate && minutes,
      submit: mCreate && minutes,
      erratum: mApprove && minutes,
    },
    actionItems: {
      read: mView && actionsRead,
      create: mCreate && actions,
      /** Edit, cancel, reopen anyone's item; the owner completes their own (service check). */
      edit: mEdit && actions,
    },
    settings: { read: mView, edit: mApprove },
    polls: {
      read: pView && pollsRead,
      create: pCreate && polls,
      edit: pEdit && polls,
      delete: pEdit && polls,
      publish: pApprove && polls,
      close: pEdit && polls,
      cancel: pEdit && polls,
      publishResults: pApprove && pollsRead,
      exportNamed: pApprove && pollsRead,
      proxyVerify: pEdit && proxy,
      formal,
      eligibility,
      /** Attach to an AGM / SGM agenda item. */
      agenda: agmEVoting,
    },
    elections: {
      read: eView && electionsRead,
      create: eCreate && elections,
      edit: eEdit && elections,
      delete: eEdit && elections,
      announce: eApprove && elections,
      cancel: eApprove && elections,
      paperNomination: eEdit && elections,
      /** The officer desk route opens for `elections.view` or `resident.polls.view`; the service checks the assignment. */
      officerDesk: officerView && electionsRead,
      eligibility,
      proxy,
    },
    me: {
      meetings: rView && schedulerRead,
      act: rAct && scheduler,
      qr: rAct && qr,
      proxy: rAct && proxy,
      polls: rView && pollsRead,
      /** Casting needs only `resident.polls.view`; the roll decides (BR-22-58). */
      vote: rView && polls,
      elections: rView && electionsRead,
      nominate: rAct && elections,
      voteElection: rView && elections,
      home: rView && timeline,
      actionItems: rView && actionsRead,
    },
  };
}
export type GovernanceCaps = ReturnType<typeof useGovernanceCaps>;

/** Calls `fn` every `ms` while `on` (live quorum meter BR-22-16, turnout); stops when hidden or unmounted. */
export function useEvery(fn: () => void, ms: number, on = true) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!on || ms <= 0) return;
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') ref.current();
    }, ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

const k = (q: unknown) => JSON.stringify(q ?? null);
/** Loads `fn(id)`; a null id loads nothing (a closed drawer). */
function useById<T>(fn: (id: number) => Promise<T>, id: number | null) {
  return useLoad(() => (id ? fn(id) : Promise.resolve(null)), id);
}

// part A: meetings, agenda, attendance, resolutions, minutes, action items, settings
export const useMeetingList = (q: MeetingListQuery) => useLoad(() => meetingsService.list(q), k(q));
export const useMeetingDetail = (id: number | null) => useById(meetingsService.detail, id);
export const useAgenda = (meetingId: number | null) => useById(agendaService.get, meetingId);
export const useAttendees = (meetingId: number | null, q: AttendeeListQuery = {}) =>
  useLoad(
    () => (meetingId ? attendeesService.list(meetingId, q) : Promise.resolve(null)),
    `${meetingId}-${k(q)}`,
  );
/** Live quorum: polls every `ms` (spec: the meter turns within 3 seconds) while `live`. */
export function useQuorum(meetingId: number | null, live = false, ms = 3000) {
  const load = useById(attendeesService.quorum, meetingId);
  useEvery(load.reload, ms, live && !!meetingId);
  return load;
}
export const useMeetingResolutions = (meetingId: number | null) =>
  useById(resolutionsService.ofMeeting, meetingId);
export const useResolutionList = (q: ResolutionListQuery) => useLoad(() => resolutionsService.list(q), k(q));
export const useMinutes = (meetingId: number | null) => useById(minutesService.get, meetingId);
export const useActionItemList = (q: ActionItemListQuery) => useLoad(() => actionItemsService.list(q), k(q));
/** Settings › Governance rows; `on = false` loads nothing. */
export const useGovernanceSettings = (on = true) =>
  useLoad(() => (on ? governanceSettingsService.get() : Promise.resolve(null)), `gov-settings-${on}`);
// part B: polls
export const usePollList = (q: PollListQuery) => useLoad(() => pollsService.list(q), k(q));
export const usePollDetail = (id: number | null) => useById(pollsService.detail, id);
export const usePollRoll = (id: number | null, q: RollQuery = {}) =>
  useLoad(() => (id ? pollsService.roll(id, q) : Promise.resolve(null)), `${id}-${k(q)}`);
/** `403 POLL_RESULTS_HIDDEN` arrives as `error`; screens show "Results are not available yet". */
export const usePollResults = (id: number | null) => useById(pollsService.results, id);
// part C: elections
export const useElectionList = (q: ElectionListQuery) => useLoad(() => electionsService.list(q), k(q));
export const useElectionDetail = (id: number | null) => useById(electionsService.detail, id);
export const useElectionRoll = (id: number | null, q: RollQuery = {}) =>
  useLoad(() => (id ? electionsService.roll(id, q) : Promise.resolve(null)), `${id}-${k(q)}`);
export const useCandidates = (id: number | null) => useById(electionsService.candidates, id);
export const useElectionResults = (id: number | null) => useById(electionsService.results, id);
// part D: resident
export const useGovernanceHome = () => useLoad(() => meGovernanceService.home(), 'gov-home');
export const useMyMeetings = (q: { page?: number; limit?: number; status?: string } = {}) =>
  useLoad(() => meMeetingsService.list(q), k(q));
export const useMyMeeting = (id: number | null) => useById(meMeetingsService.detail, id);
export const useMyPolls = (q: { page?: number; limit?: number; status?: string } = {}) =>
  useLoad(() => mePollsService.list(q), k(q));
export const useMyPoll = (id: number | null) => useById(mePollsService.detail, id);
export const useMyElections = (q: { page?: number; limit?: number } = {}) =>
  useLoad(() => meElectionsService.list(q), k(q));
export const useMyElection = (id: number | null) => useById(meElectionsService.detail, id);
export const useMyActionItems = (q: { status?: ActionItemListQuery['status']; page?: number } = {}) =>
  useLoad(() => meGovernanceService.actionItems(q), k(q));
