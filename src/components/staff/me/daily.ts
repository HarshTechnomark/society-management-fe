/**
 * Module 20 FE-D resident helpers (spec 8.19-8.22, 11.2): the paths, what the member may do on the Daily help pages,
 * schedule form checks (BR-20-18), the today chip text, the visit range (BR-20-56), the absence range (BR-20-37) and
 * the review text check (BR-20-51). The API decides in the end; these only give an early, readable answer.
 */
import { useFeature } from '@/hooks/useFeature';
import { usePermission } from '@/hooks/usePermission';
import { useReadableFeature } from '@/lib/entitlements';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import type { LinkInput, MyHelpLink, Schedule, TodayState } from '@/types/staff';
import { clockIST } from '@/components/amenities/resident/format';
import { STAFF_FEATURE as F, STAFF_PERMS as K, TODAY_CHIP } from '../format';

export const DAILY_HELP_PATH = '/resident/daily-help';
export const helpPath = (linkId: number) => `${DAILY_HELP_PATH}/${linkId}`;

/**
 * What the resident may do. Family members hold only `resident.household.view` (BR-20-17), so they see the list and
 * the detail without the edit actions. Premium parts (ratings, absences, the absence alert switch) need their keys.
 */
export function useMyHelpCaps() {
  const create = usePermission(K.residentCreate);
  const edit = usePermission(K.residentEdit);
  const remove = usePermission(K.residentDelete);
  const linking = useFeature(F.multiFlatLinking);
  const reviewsRead = useReadableFeature(F.reviews);
  const reviews = useFeature(F.reviews);
  const absences = useFeature(F.absences);
  const noShow = useFeature(F.noShowAlert);
  const visits = useReadableFeature(F.residentVisibility);
  const card = useReadableFeature(F.workerMaster);
  const police = useFeature(F.policeVerification);
  return {
    add: create && linking,
    edit: edit && linking,
    remove: remove && linking,
    /** Ratings are shown (read mode after a downgrade). */
    ratings: reviewsRead,
    review: edit && reviews,
    absences: edit && absences,
    absencesRead: absences,
    absenceAlert: noShow,
    visits,
    card,
    police: edit && police,
  };
}
export type MyHelpCaps = ReturnType<typeof useMyHelpCaps>;

// ---------------------------------------------------------------- today chip (8.19)

/** "Inside", "Left 09:41", "Not yet", "On leave", "Off today". */
export function todayText(today: MyHelpLink['today']): { text: string; state: TodayState } | null {
  if (!today) return null;
  const [label] = TODAY_CHIP[today.state] ?? [today.state];
  if (today.state === 'LEFT' && today.lastOutAt)
    return { text: `${label} ${clockIST(today.lastOutAt)}`, state: 'LEFT' };
  if (today.state === 'INSIDE' && today.lastInAt)
    return { text: `${label} since ${clockIST(today.lastInAt)}`, state: 'INSIDE' };
  return { text: label, state: today.state };
}

// ---------------------------------------------------------------- schedule (BR-20-18)

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface ScheduleForm {
  days: number[];
  slot1From: string;
  slot1To: string;
  twoSlots: boolean;
  slot2From: string;
  slot2To: string;
  notifyOnEntry: boolean;
  notifyOnExit: boolean;
  absenceAlert: boolean;
  /** Blank = the society default. */
  grace: string;
}
export type ScheduleErrors = Partial<Record<'days' | 'slot1' | 'slot2' | 'grace', string>>;

/** Monday to Saturday, 07:30-09:00, entry alerts on (the 11.2 starting point). */
export const DEFAULT_SCHEDULE: ScheduleForm = {
  days: [1, 2, 3, 4, 5, 6],
  slot1From: '07:30',
  slot1To: '09:00',
  twoSlots: false,
  slot2From: '',
  slot2To: '',
  notifyOnEntry: true,
  notifyOnExit: false,
  absenceAlert: false,
  grace: '',
};

export function scheduleFormOf(
  l: Pick<MyHelpLink, 'schedule' | 'notifyOnEntry' | 'notifyOnExit' | 'absenceAlert' | 'absenceGraceMinutes'>,
): ScheduleForm {
  const s: Schedule = l.schedule;
  const days = [0, 1, 2, 3, 4, 5, 6].filter(d => (s.workDaysMask & (1 << d)) !== 0);
  return {
    days,
    slot1From: s.slot1From,
    slot1To: s.slot1To,
    twoSlots: !!(s.slot2From && s.slot2To),
    slot2From: s.slot2From ?? '',
    slot2To: s.slot2To ?? '',
    notifyOnEntry: l.notifyOnEntry,
    notifyOnExit: l.notifyOnExit,
    absenceAlert: l.absenceAlert,
    grace: l.absenceGraceMinutes == null ? '' : String(l.absenceGraceMinutes),
  };
}

export function scheduleErrors(f: ScheduleForm): ScheduleErrors {
  const e: ScheduleErrors = {};
  if (!f.days.length) e.days = 'Pick at least one day.';
  if (!TIME.test(f.slot1From) || !TIME.test(f.slot1To)) e.slot1 = 'Enter both times.';
  else if (f.slot1From >= f.slot1To) e.slot1 = 'The end must be after the start, on the same day.';
  if (f.twoSlots) {
    if (!TIME.test(f.slot2From) || !TIME.test(f.slot2To))
      e.slot2 = 'Enter both times, or remove the second slot.';
    else if (f.slot2From >= f.slot2To) e.slot2 = 'The end must be after the start, on the same day.';
    else if (!e.slot1 && f.slot2From < f.slot1To)
      e.slot2 = 'The second slot must start after the first one ends.';
  }
  if (f.grace.trim()) {
    const g = Number(f.grace);
    if (!Number.isInteger(g) || g < 10 || g > 240) e.grace = 'Use 10 to 240 minutes, or leave it blank.';
  }
  return e;
}

/** The 8.11 link fields (without `unitId`). The absence alert fields go only when the plan has the alert. */
export function scheduleBody(f: ScheduleForm, withAlert: boolean): Omit<LinkInput, 'unitId'> {
  const body: Omit<LinkInput, 'unitId'> = {
    workDaysMask: f.days.reduce((m, d) => m | (1 << d), 0),
    slot1From: f.slot1From,
    slot1To: f.slot1To,
    slot2From: f.twoSlots ? f.slot2From : null,
    slot2To: f.twoSlots ? f.slot2To : null,
    notifyOnEntry: f.notifyOnEntry,
    notifyOnExit: f.notifyOnExit,
  };
  if (withAlert) {
    body.absenceAlert = f.absenceAlert;
    body.absenceGraceMinutes = f.grace.trim() ? Number(f.grace) : null;
  }
  return body;
}

// ---------------------------------------------------------------- visits (BR-20-56) and absences (BR-20-37)

/** The 30-day window the detail calendar asks for: ends today (or at `endDate` of an ENDED link), never before today − 90. */
export function visitRange(
  link: Pick<MyHelpLink, 'status' | 'endDate'>,
  today = todayIST(),
): { fromDate: string; toDate: string } | null {
  const floor = addDaysIST(today, -90);
  let toDate = today;
  if (link.status === 'ENDED' && link.endDate && link.endDate < today) toDate = link.endDate;
  if (toDate < floor) return null;
  const from = addDaysIST(toDate, -29);
  return { fromDate: from < floor ? floor : from, toDate };
}

/** Days of the window, newest first. */
export function daysOf(range: { fromDate: string; toDate: string }): string[] {
  const out: string[] = [];
  for (let d = range.toDate; d >= range.fromDate; d = addDaysIST(d, -1)) out.push(d);
  return out;
}

/** Client check of BR-20-37: from today, at most 90 days ahead, at most 30 days long. */
export function absenceRangeError(fromDate: string, toDate: string, today = todayIST()): string | null {
  if (!fromDate || !toDate) return 'Pick both dates.';
  if (fromDate < today) return 'The first day cannot be in the past.';
  if (toDate < fromDate) return 'The last day must be on or after the first day.';
  if (toDate > addDaysIST(today, 90)) return 'Pick dates within the next 90 days.';
  if (toDate > addDaysIST(fromDate, 29)) return 'An absence can be at most 30 days long.';
  return null;
}

/** BR-20-51 review text: no phone numbers (7+ digits), links or email addresses. */
export function reviewTextError(text: string): string | null {
  const t = text.trim();
  if (t.length > 500) return 'Keep the review within 500 characters.';
  if (/\d{7,}/.test(t.replace(/[\s-]/g, ''))) return 'Remove phone numbers from the review.';
  if (/https?:\/\/|www\./i.test(t)) return 'Remove links from the review.';
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(t)) return 'Remove email addresses from the review.';
  return null;
}

/** 10 digits starting 6-9, after dropping spaces, dashes and a +91 / 0 prefix. */
export function normaliseMobile(v: string): string | null {
  let d = v.replace(/[\s-]/g, '');
  if (d.startsWith('+91')) d = d.slice(3);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}
