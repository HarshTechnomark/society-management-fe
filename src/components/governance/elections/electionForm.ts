/**
 * Part C form logic of the election wizard (spec 8.7 body, BR-22-56 to BR-22-59, BR-22-68): form state, the
 * checks of each wizard step (the server decides; these only explain early), and the request bodies. Times are
 * typed in society time (IST) through `<input type="datetime-local">` and sent as ISO UTC instants.
 */
import type {
  ElectionDetail,
  ElectionInput,
  ElectionPatch,
  ElectionStatus,
  ElectionTimeline,
  SeatCategory,
  VoteBasis,
} from '@/types/governance';
import { ELECTION_STAGE_LABEL, TIMELINE_KEYS, seatsProblem, timelineProblem } from '../format';

export interface CategoryRow {
  key: string;
  label: string;
  seats: string;
}
export interface PickedPerson {
  userId: number;
  name: string;
  /** The flat of the picked roll row (election sponsor picker only). */
  unitId?: number | null;
  unitLabel?: string | null;
}
export interface ElectionForm {
  title: string;
  description: string;
  totalSeats: string;
  categories: CategoryRow[];
  officer: PickedPerson | null;
  audience: 'OWNERS' | 'RESIDENTS';
  voteBasis: VoteBasis;
  voterDuesCleared: boolean;
  voterMaxDues: string;
  ownersOnly: boolean;
  candidateDuesCleared: boolean;
  candidateMaxDues: string;
  minOwnershipMonths: string;
  onePerFlat: boolean;
  residingOnly: boolean;
  /** `datetime-local` values in IST. */
  timeline: Record<keyof ElectionTimeline, string>;
  termStartDate: string;
  termEndDate: string;
}
export type FormErrors = Record<string, string>;

/** Wizard steps of spec 11.1 "wizard (seats and categories, officer, rules, timeline)". */
export const STEPS = ['Seats', 'Officer and rules', 'Timeline and term'] as const;
export type Step = 0 | 1 | 2;

/** Statuses in which the election may still change (8.7 PATCH: DRAFT, or the timeline before NOMINATIONS_OPEN). */
export const EDITABLE: ElectionStatus[] = ['DRAFT', 'ANNOUNCED'];
/** Finished elections (BR-22-55): anything else blocks a new one (`409 ELECTION_ALREADY_ACTIVE`). */
export const FINISHED: ElectionStatus[] = ['RESULTS_DECLARED', 'CANCELLED'];
export const isFinished = (s: ElectionStatus) => FINISHED.includes(s);
export const ACTIVE_STATUSES: ElectionStatus[] = [
  'DRAFT',
  'ANNOUNCED',
  'NOMINATIONS_OPEN',
  'SCRUTINY',
  'WITHDRAWAL',
  'POLLING',
  'COUNTING',
];
export const electionHref = (id: number) => `/admin/governance/elections/${id}`;

// ---------------------------------------------------------------- IST <-> ISO

const IST_MS = 330 * 60_000;
/** `datetime-local` value in IST from an ISO instant. */
export function toIstInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 16);
}
/** ISO instant from a `datetime-local` value typed in IST. */
export function fromIstInput(local: string): string | null {
  if (!local) return null;
  const t = Date.parse(`${local}:00.000Z`) - IST_MS;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
/** "17 Jan 2027, 9:00 am" in society time. */
export function istDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
      });
}
/** The society-time date (`YYYY-MM-DD`) of an ISO instant. */
export const istDate = (iso: string) => new Date(Date.parse(iso) + IST_MS).toISOString().slice(0, 10);

const rupees = (paise: number) => (paise ? String(paise / 100) : '0');
const toPaise = (v: string) => Math.round(Number(v || '0') * 100);
const emptyTimeline = (): Record<keyof ElectionTimeline, string> =>
  Object.fromEntries(TIMELINE_KEYS.map(k => [k, ''])) as Record<keyof ElectionTimeline, string>;

export function emptyForm(): ElectionForm {
  return {
    title: '',
    description: '',
    totalSeats: '',
    categories: [{ key: 'GENERAL', label: 'General', seats: '' }],
    officer: null,
    audience: 'OWNERS',
    voteBasis: 'UNIT',
    voterDuesCleared: true,
    voterMaxDues: '0',
    ownersOnly: true,
    candidateDuesCleared: true,
    candidateMaxDues: '0',
    minOwnershipMonths: '0',
    onePerFlat: true,
    residingOnly: false,
    timeline: emptyTimeline(),
    termStartDate: '',
    termEndDate: '',
  };
}

export function formFromDetail(d: ElectionDetail): ElectionForm {
  return {
    title: d.title,
    description: d.description ?? '',
    totalSeats: String(d.totalSeats || ''),
    categories: d.seatCategories.map(c => ({ key: c.key, label: c.label, seats: String(c.seats) })),
    officer: d.returningOfficer ? { userId: d.returningOfficer.id, name: d.returningOfficer.name } : null,
    audience: d.voterRules.audience,
    voteBasis: d.voterRules.voteBasis ?? d.voteBasis,
    voterDuesCleared: d.voterRules.duesCleared,
    voterMaxDues: rupees(d.voterRules.maxDuesPaise),
    ownersOnly: d.candidateRules.ownersOnly,
    candidateDuesCleared: d.candidateRules.duesCleared,
    candidateMaxDues: rupees(d.candidateRules.maxDuesPaise),
    minOwnershipMonths: String(d.candidateRules.minOwnershipMonths),
    onePerFlat: d.candidateRules.onePerFlat,
    residingOnly: d.candidateRules.residingOnly,
    timeline: Object.fromEntries(TIMELINE_KEYS.map(k => [k, toIstInput(d[k])])) as Record<
      keyof ElectionTimeline,
      string
    >,
    termStartDate: d.termStartDate ?? '',
    termEndDate: d.termEndDate ?? '',
  };
}

export const seatCategoriesOf = (f: ElectionForm): SeatCategory[] =>
  f.categories.map(c => ({
    key: c.key.trim().toUpperCase(),
    label: c.label.trim(),
    seats: Number(c.seats) || 0,
  }));
export const timelineOf = (f: ElectionForm): Partial<ElectionTimeline> =>
  Object.fromEntries(
    TIMELINE_KEYS.map(k => [k, fromIstInput(f.timeline[k]) ?? '']),
  ) as Partial<ElectionTimeline>;

// ---------------------------------------------------------------- step checks

const isInt = (v: string, min: number, max: number) => /^\d+$/.test(v) && +v >= min && +v <= max;
const isMoney = (v: string) => /^\d{1,6}(\.\d{1,2})?$/.test(v.trim()) && toPaise(v) <= 10_000_000;

export function stepErrors(step: Step, f: ElectionForm, minStageHours = 24): FormErrors {
  const e: FormErrors = {};
  if (step === 0) {
    const t = f.title.trim();
    if (t.length < 3 || t.length > 200) e.title = 'Enter a title of 3 to 200 characters.';
    if (f.description.length > 2000) e.description = 'Use at most 2,000 characters.';
    if (!isInt(f.totalSeats, 3, 25)) e.totalSeats = 'Enter 3 to 25 seats.';
    f.categories.forEach((c, i) => {
      if (c.label.trim().length < 2 || c.label.trim().length > 60)
        e[`seatCategories.${i}.label`] = 'Enter a name of 2 to 60 characters.';
      if (!isInt(c.seats, 1, 25)) e[`seatCategories.${i}.seats`] = 'At least one seat.';
    });
    if (!e.totalSeats) {
      const p = seatsProblem(Number(f.totalSeats), seatCategoriesOf(f));
      if (p) e.seatCategories = p;
    }
  }
  if (step === 1) {
    if (!f.officer) e.returningOfficerUserId = 'Choose the returning officer.';
    if (!isMoney(f.voterMaxDues)) e.voterMaxDues = 'Enter an amount in rupees, up to 1,00,000.';
    if (!isMoney(f.candidateMaxDues)) e.candidateMaxDues = 'Enter an amount in rupees, up to 1,00,000.';
    if (!isInt(f.minOwnershipMonths, 0, 240)) e.minOwnershipMonths = 'Enter 0 to 240 months.';
  }
  if (step === 2) {
    const p = timelineProblem(timelineOf(f), minStageHours);
    if (p) e[p.field] = p.message;
    if (f.termStartDate && f.termEndDate && f.termEndDate <= f.termStartDate)
      e.termEndDate = 'The term must end after it starts.';
    const closes = fromIstInput(f.timeline.pollingClosesAt);
    if (f.termStartDate && closes && f.termStartDate <= istDate(closes))
      e.termStartDate = 'The new term must start after polling day.';
  }
  return e;
}
/** The first step with a problem, for the review of the whole form before saving. */
export function firstBadStep(f: ElectionForm, minStageHours = 24): Step | null {
  for (const s of [0, 1, 2] as Step[]) if (Object.keys(stepErrors(s, f, minStageHours)).length) return s;
  return null;
}
/** Which wizard step shows a server field error (`seatCategories.1.seats` → step 0). */
export function stepOfField(field: string): Step {
  if (/^(title|description|totalSeats|seatCategories)/.test(field)) return 0;
  if ((TIMELINE_KEYS as string[]).includes(field) || field.startsWith('term')) return 2;
  return 1;
}
export const stageLabel = (k: keyof ElectionTimeline) => ELECTION_STAGE_LABEL[k];

// ---------------------------------------------------------------- bodies

/**
 * POST `/elections`. Without the eligibility plan key (`governance.eligibility_rules`) the rules are left to the
 * server defaults (BR-22-58 / 59) except the audience and basis, which every plan may pick.
 */
export function toInput(f: ElectionForm, withRules: boolean): ElectionInput {
  const t = timelineOf(f) as ElectionTimeline;
  const body: ElectionInput = {
    title: f.title.trim(),
    totalSeats: Number(f.totalSeats),
    seatCategories: seatCategoriesOf(f),
    returningOfficerUserId: f.officer?.userId ?? 0,
    voterRules: withRules
      ? {
          audience: f.audience,
          voteBasis: f.voteBasis,
          duesCleared: f.voterDuesCleared,
          maxDuesPaise: toPaise(f.voterMaxDues),
        }
      : { audience: f.audience, voteBasis: f.voteBasis },
    ...t,
  };
  if (f.description.trim()) body.description = f.description.trim();
  if (withRules)
    body.candidateRules = {
      ownersOnly: f.ownersOnly,
      duesCleared: f.candidateDuesCleared,
      maxDuesPaise: toPaise(f.candidateMaxDues),
      minOwnershipMonths: Number(f.minOwnershipMonths),
      onePerFlat: f.onePerFlat,
      residingOnly: f.residingOnly,
    };
  if (f.termStartDate) body.termStartDate = f.termStartDate;
  if (f.termEndDate) body.termEndDate = f.termEndDate;
  return body;
}

/**
 * PATCH body: the whole input while DRAFT; once ANNOUNCED only the timeline (8.7) and the officer, which may
 * change until nominations open (BR-22-68).
 */
export function toPatch(f: ElectionForm, d: ElectionDetail, withRules: boolean): ElectionPatch {
  if (d.status === 'DRAFT') return { ...toInput(f, withRules), version: d.version };
  const patch: ElectionPatch = { ...(timelineOf(f) as ElectionTimeline), version: d.version };
  if (f.officer && f.officer.userId !== d.returningOfficer?.id)
    patch.returningOfficerUserId = f.officer.userId;
  return patch;
}

/** The `governance.electionMinStageHours` setting row, or the default 24. */
export function minStageHoursOf(rows: { key: string; value: unknown }[] | null | undefined): number {
  const row = rows?.find(
    r => r.key === 'governance.electionMinStageHours' || r.key === 'electionMinStageHours',
  );
  const n = Number(row?.value);
  return Number.isFinite(n) && n > 0 ? n : 24;
}
