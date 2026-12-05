/**
 * Module 20 FE-B pure helpers: the Domestic help tab filters → 8.9 query, the add / edit help form → 8.10 / 8.12
 * body, the link schedule form → 8.11 body with the BR-20-18 checks, the 6.2 / 6.3 actions a state allows, and the
 * BR-20-37 absence range check. No React here, so the rules are unit-tested directly.
 */
import type {
  AbsenceInput,
  Gender,
  HelpDetail,
  HelpInput,
  HelpLink,
  HelpListQuery,
  HelpPatch,
  HelpStatus,
  HelpType,
  LinkInput,
  LinkStatus,
  PersonVerificationStatus,
} from '@/types/staff';
import { maskToDays, daysToMask } from '../format';

// ---------------------------------------------------------------- list filters (8.9, 11.1 segments)

export type HelpSegment = 'all' | 'pending' | 'active' | 'inactive' | 'blocked' | 'rejected';
/**
 * 11.1 segments: All (API default, all but REJECTED), Pending approval, Active, Inactive, Blocked, plus Rejected so a
 * rejected help can still be found (8.9 accepts `status=REJECTED`).
 */
export const SEGMENT_STATUSES: Record<HelpSegment, HelpStatus[]> = {
  all: [],
  pending: ['PENDING_APPROVAL'],
  active: ['ACTIVE'],
  inactive: ['INACTIVE'],
  blocked: ['SUSPENDED', 'BLACKLISTED'],
  rejected: ['REJECTED'],
};

export interface HelpFilters {
  segment: HelpSegment;
  q: string;
  helpType: HelpType | '';
  verificationStatus: PersonVerificationStatus | '';
  sortBy: 'name' | 'createdAt' | 'ratingAvg';
  page: number;
}
export const initialHelpFilters: HelpFilters = {
  segment: 'all',
  q: '',
  helpType: '',
  verificationStatus: '',
  sortBy: 'name',
  page: 1,
};

/** The 8.9 query: `q` only from 2 characters (2–60), rating sorts high first. */
export function helpListQuery(f: HelpFilters): HelpListQuery {
  const q = f.q.trim();
  const status = SEGMENT_STATUSES[f.segment];
  return {
    ...(status.length ? { status } : {}),
    ...(q.length >= 2 ? { q: q.slice(0, 60) } : {}),
    ...(f.helpType ? { helpType: [f.helpType] } : {}),
    ...(f.verificationStatus ? { verificationStatus: f.verificationStatus } : {}),
    ...(f.sortBy !== 'name' ? { sortBy: f.sortBy, sortOrder: 'desc' as const } : {}),
    page: f.page,
    limit: 20,
  };
}

// ---------------------------------------------------------------- dates

/** "10 Dec 2026" from `YYYY-MM-DD` (no time-zone shift). */
export function dayText(ymd: string | null | undefined): string {
  if (!ymd) return '-';
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}
/** `YYYY-MM-DD` + n days. */
export function addDays(ymd: string, n: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

// ---------------------------------------------------------------- people fields (BR-20-2)

const NAME_RE = /^[\p{L}][\p{L} .'-]*$/u;
/** Strips spaces, `+91` and a leading 0 (BR-20-2). */
export const normaliseMobile = (v: string) =>
  v
    .replace(/[\s-]/g, '')
    .replace(/^\+91/, '')
    .replace(/^0(?=\d{10}$)/, '');
export const mobileOk = (v: string) => /^[6-9]\d{9}$/.test(normaliseMobile(v));
export const nameOk = (v: string) => {
  const t = v.trim();
  return t.length >= 2 && t.length <= 120 && NAME_RE.test(t);
};

export interface HelpDraft {
  name: string;
  mobile: string;
  gender: Gender | '';
  helpType: HelpType | '';
  photoFileId: number | null;
  emergencyContactName: string;
  emergencyContactMobile: string;
  address: string;
}
export const emptyHelp: HelpDraft = {
  name: '',
  mobile: '',
  gender: '',
  helpType: '',
  photoFileId: null,
  emergencyContactName: '',
  emergencyContactMobile: '',
  address: '',
};
export function helpDraftOf(h: HelpDetail): HelpDraft {
  return {
    name: h.name,
    // A masked phone ("98XXXXX221") cannot be sent back; the field stays empty unless it was revealed.
    mobile: h.mobile && /^\d{10}$/.test(h.mobile) ? h.mobile : '',
    gender: h.gender ?? '',
    helpType: h.helpType,
    photoFileId: h.photoFileId,
    emergencyContactName: h.emergencyContactName ?? '',
    emergencyContactMobile:
      h.emergencyContactMobile && /^\d{10}$/.test(h.emergencyContactMobile) ? h.emergencyContactMobile : '',
    address: h.address ?? '',
  };
}

/** Field errors of the person part (BR-20-2, 8.3 / 8.10 limits). */
export function helpErrors(d: HelpDraft): Record<string, string> {
  const e: Record<string, string> = {};
  if (!nameOk(d.name)) e.name = 'Enter 2 to 120 letters.';
  if (d.mobile.trim() && !mobileOk(d.mobile)) e.mobile = 'Enter a 10-digit mobile number.';
  if (!d.helpType) e.helpType = 'Pick the type of help.';
  if (d.emergencyContactName.trim() && !nameOk(d.emergencyContactName))
    e.emergencyContactName = 'Enter 2 to 120 letters.';
  if (d.emergencyContactMobile.trim()) {
    if (!mobileOk(d.emergencyContactMobile)) e.emergencyContactMobile = 'Enter a 10-digit mobile number.';
    else if (d.mobile.trim() && normaliseMobile(d.mobile) === normaliseMobile(d.emergencyContactMobile))
      e.emergencyContactMobile = 'Use a number other than her own.';
  }
  if (d.address.length > 300) e.address = 'Use at most 300 characters.';
  return e;
}

/** The person fields of 8.10 (create): empty optional fields are left out. */
export function helpBody(d: HelpDraft, links: LinkDraft[] = []): HelpInput {
  return {
    name: d.name.trim(),
    helpType: d.helpType as HelpType,
    ...(d.mobile.trim() ? { mobile: normaliseMobile(d.mobile) } : {}),
    ...(d.gender ? { gender: d.gender } : {}),
    ...(d.photoFileId ? { photoFileId: d.photoFileId } : {}),
    ...(d.emergencyContactName.trim() ? { emergencyContactName: d.emergencyContactName.trim() } : {}),
    ...(d.emergencyContactMobile.trim()
      ? { emergencyContactMobile: normaliseMobile(d.emergencyContactMobile) }
      : {}),
    ...(d.address.trim() ? { address: d.address.trim() } : {}),
    ...(links.length ? { links: links.map(l => ({ ...linkBody(l), unitId: l.unitId! })) } : {}),
  };
}

/** 8.12 PATCH: only the changed fields (cleared optional fields become null), plus `version`. */
export function helpPatch(before: HelpDraft, d: HelpDraft, version: number): HelpPatch {
  const p: HelpPatch = { version };
  const txt = (v: string) => (v.trim() ? v.trim() : null);
  if (d.name.trim() !== before.name.trim()) p.name = d.name.trim();
  if (d.helpType && d.helpType !== before.helpType) p.helpType = d.helpType;
  if (d.gender !== before.gender) p.gender = d.gender || null;
  if (d.photoFileId !== before.photoFileId) p.photoFileId = d.photoFileId;
  // An untouched masked mobile is never sent; a typed one replaces it.
  if (d.mobile.trim() !== before.mobile.trim() && d.mobile.trim()) p.mobile = normaliseMobile(d.mobile);
  if (d.emergencyContactName.trim() !== before.emergencyContactName.trim())
    p.emergencyContactName = txt(d.emergencyContactName);
  if (
    d.emergencyContactMobile.trim() !== before.emergencyContactMobile.trim() &&
    d.emergencyContactMobile.trim()
  )
    p.emergencyContactMobile = normaliseMobile(d.emergencyContactMobile);
  if (d.address.trim() !== before.address.trim()) p.address = txt(d.address);
  return p;
}

// ---------------------------------------------------------------- link schedule (8.11, BR-20-18)

export interface LinkDraft {
  unitId: number | null;
  unitLabel: string;
  days: number[];
  slot1From: string;
  slot1To: string;
  secondSlot: boolean;
  slot2From: string;
  slot2To: string;
  notifyOnEntry: boolean;
  notifyOnExit: boolean;
  absenceAlert: boolean;
  /** '' = the society setting. */
  grace: string;
}
/** 8.11 defaults: every day, entry notification on, exit off, absence alert on. */
export const emptyLink = (): LinkDraft => ({
  unitId: null,
  unitLabel: '',
  days: [0, 1, 2, 3, 4, 5, 6],
  slot1From: '',
  slot1To: '',
  secondSlot: false,
  slot2From: '',
  slot2To: '',
  notifyOnEntry: true,
  notifyOnExit: false,
  absenceAlert: true,
  grace: '',
});
export const linkDraftOf = (l: HelpLink): LinkDraft => ({
  unitId: l.unitId,
  unitLabel: l.unitLabel,
  days: maskToDays(l.workDaysMask),
  slot1From: l.slot1From,
  slot1To: l.slot1To,
  secondSlot: !!(l.slot2From && l.slot2To),
  slot2From: l.slot2From ?? '',
  slot2To: l.slot2To ?? '',
  notifyOnEntry: l.notifyOnEntry,
  notifyOnExit: l.notifyOnExit,
  absenceAlert: l.absenceAlert,
  grace: l.absenceGraceMinutes == null ? '' : String(l.absenceGraceMinutes),
});

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** BR-20-18 on the form: `{ field: message }`, empty when the schedule is valid. `unit` checks the flat too. */
export function linkErrors(l: LinkDraft, unit = true): Record<string, string> {
  const e: Record<string, string> = {};
  if (unit && !l.unitId) e.unitId = 'Pick the flat.';
  if (!l.days.length) e.workDaysMask = 'Pick at least one day.';
  if (!TIME_RE.test(l.slot1From)) e.slot1From = 'Enter a time like 07:30.';
  if (!TIME_RE.test(l.slot1To)) e.slot1To = 'Enter a time like 09:00.';
  else if (TIME_RE.test(l.slot1From) && mins(l.slot1From) >= mins(l.slot1To))
    e.slot1To = 'The slot must end after it starts (same day).';
  if (l.secondSlot) {
    if (!TIME_RE.test(l.slot2From)) e.slot2From = 'Enter a time like 18:30.';
    else if (TIME_RE.test(l.slot1To) && mins(l.slot2From) < mins(l.slot1To))
      e.slot2From = 'The second slot must start after the first ends.';
    if (!TIME_RE.test(l.slot2To)) e.slot2To = 'Enter a time like 20:00.';
    else if (TIME_RE.test(l.slot2From) && mins(l.slot2From) >= mins(l.slot2To))
      e.slot2To = 'The slot must end after it starts (same day).';
  }
  if (l.grace.trim()) {
    const g = Number(l.grace);
    if (!Number.isInteger(g) || g < 10 || g > 240) e.absenceGraceMinutes = 'Use 10 to 240 minutes.';
  }
  return e;
}

/** The 8.11 schedule and switches (no `unitId`; create adds it). */
export function linkBody(l: LinkDraft): Omit<LinkInput, 'unitId'> & { slot1From: string; slot1To: string } {
  return {
    workDaysMask: daysToMask(l.days),
    slot1From: l.slot1From,
    slot1To: l.slot1To,
    slot2From: l.secondSlot ? l.slot2From : null,
    slot2To: l.secondSlot ? l.slot2To : null,
    notifyOnEntry: l.notifyOnEntry,
    notifyOnExit: l.notifyOnExit,
    absenceAlert: l.absenceAlert,
    absenceGraceMinutes: l.grace.trim() ? Number(l.grace) : null,
  };
}

/** A link may be edited or ended while PENDING_APPROVAL or ACTIVE (6.3). */
export const linkOpen = (s: LinkStatus) => s === 'PENDING_APPROVAL' || s === 'ACTIVE';

// ---------------------------------------------------------------- state actions (6.2)

export type HelpAction =
  | 'approve'
  | 'reject'
  | 'suspend'
  | 'reactivate'
  | 'blacklist'
  | 'unblacklist'
  | 'edit'
  | 'delete'
  | 'link'
  | 'credential'
  | 'absence';

/** The 6.2 transitions (and 8.7, 8.11, 8.12 guards) a help in `status` allows; permissions are checked apart. */
export function actionsFor(status: HelpStatus): HelpAction[] {
  switch (status) {
    case 'PENDING_APPROVAL':
      return ['approve', 'reject', 'blacklist', 'edit', 'delete', 'link', 'credential'];
    case 'ACTIVE':
    case 'INACTIVE':
      return ['suspend', 'blacklist', 'edit', 'delete', 'link', 'credential', 'absence'];
    case 'SUSPENDED':
      return ['reactivate', 'blacklist', 'edit', 'delete', 'credential'];
    case 'BLACKLISTED':
      return ['unblacklist', 'edit', 'delete', 'credential'];
    case 'REJECTED':
      return ['delete'];
  }
}

// ---------------------------------------------------------------- absence (BR-20-37)

export interface AbsenceDraft {
  fromDate: string;
  toDate: string;
  reason: string;
}
/** `fromDate` ≥ today, `toDate` ≤ today + 90, at most 30 days, reason 0–300. */
export function absenceErrors(a: AbsenceDraft, today: string): Record<string, string> {
  const e: Record<string, string> = {};
  const ymd = /^\d{4}-\d{2}-\d{2}$/;
  if (!ymd.test(a.fromDate)) e.fromDate = 'Pick the first day.';
  else if (a.fromDate < today) e.fromDate = 'The absence cannot start in the past.';
  if (!ymd.test(a.toDate)) e.toDate = 'Pick the last day.';
  else if (ymd.test(a.fromDate) && a.toDate < a.fromDate)
    e.toDate = 'The last day must be on or after the first.';
  else if (a.toDate > addDays(today, 90)) e.toDate = 'Pick a day within the next 90 days.';
  else if (ymd.test(a.fromDate) && daysBetween(a.fromDate, a.toDate) + 1 > 30)
    e.toDate = 'Use at most 30 days.';
  if (a.reason.length > 300) e.reason = 'Use at most 300 characters.';
  return e;
}
export const absenceBody = (a: AbsenceDraft): AbsenceInput => ({
  fromDate: a.fromDate,
  toDate: a.toDate,
  ...(a.reason.trim() ? { reason: a.reason.trim() } : {}),
});
