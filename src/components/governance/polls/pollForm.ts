/**
 * Part B poll editor model: the form, its BR-22-41 to BR-22-44 client checks (field keys as the API names them, so
 * server field errors land on the same inputs), the 8.6 request body and the IST helpers for `datetime-local`.
 * The server decides every rule (BR-22-82); these checks only save a round trip.
 */
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import type {
  ChoiceType,
  PassRule,
  PollAudience,
  PollDetail,
  PollInput,
  PollKind,
  ResultVisibility,
  VoteBasis,
} from '@/types/governance';

// ---------------------------------------------------------------- society time (IST)

const IST_MS = 330 * 60_000;
/** `datetime-local` value in IST from an ISO instant. */
export function toIstInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  return Number.isNaN(t) ? '' : new Date(t + IST_MS).toISOString().slice(0, 16);
}
/** ISO instant from a `datetime-local` value typed in IST. */
export function fromIstInput(local: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return null;
  const t = Date.parse(`${local}:00.000Z`) - IST_MS;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}
/** "1 Dec 2026, 10:00 am" in society time. */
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

// ---------------------------------------------------------------- form

export interface OptionRow {
  key: string;
  label: string;
  isAbstain: boolean;
  isPassOption: boolean;
}
export interface PollForm {
  title: string;
  description: string;
  pollKind: PollKind;
  choiceType: ChoiceType;
  minChoices: string;
  maxChoices: string;
  options: OptionRow[];
  audience: PollAudience;
  /** Empty = every building. */
  buildingIds: number[];
  voteBasis: VoteBasis;
  isAnonymous: boolean;
  allowVoteChange: boolean;
  resultVisibility: ResultVisibility;
  passRule: PassRule;
  /** Percent, "50" or "33.33"; empty = no minimum. */
  minParticipation: string;
  duesCleared: boolean;
  /** Rupees. */
  maxDues: string;
  /** `datetime-local` in IST. */
  opensAt: string;
  closesAt: string;
  meetingId: number | null;
  agendaItemId: number | null;
}

let seq = 0;
export const optionRow = (label = '', over: Partial<OptionRow> = {}): OptionRow => ({
  key: `o${++seq}`,
  label,
  isAbstain: false,
  isPassOption: false,
  ...over,
});

/** A new poll opens tomorrow at 9 am and closes a week later at 9 pm (society time). */
export function emptyPollForm(now = new Date()): PollForm {
  const tomorrow = addDaysIST(todayIST(now), 1);
  return {
    title: '',
    description: '',
    pollKind: 'INFORMAL',
    choiceType: 'SINGLE',
    minChoices: '1',
    maxChoices: '2',
    options: [optionRow(), optionRow()],
    audience: 'OWNERS',
    buildingIds: [],
    voteBasis: 'UNIT',
    isAnonymous: false,
    allowVoteChange: false,
    resultVisibility: 'AFTER_CLOSE',
    passRule: 'NONE',
    minParticipation: '',
    duesCleared: false,
    maxDues: '0',
    opensAt: `${tomorrow}T09:00`,
    closesAt: `${addDaysIST(tomorrow, 7)}T21:00`,
    meetingId: null,
    agendaItemId: null,
  };
}

const rupees = (paise: number) => (paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2));
const percent = (bp: number | null) => (bp == null ? '' : String(Number((bp / 100).toFixed(2))));

/** The form of a saved draft. */
export function pollFormFrom(p: PollDetail): PollForm {
  const multiple = p.choiceType === 'MULTIPLE';
  return {
    title: p.title,
    description: p.description ?? '',
    pollKind: p.pollKind,
    choiceType: p.choiceType,
    minChoices: String(multiple ? p.minChoices : 1),
    maxChoices: String(multiple ? p.maxChoices : 2),
    options: p.options.map(o =>
      optionRow(o.label, { isAbstain: o.isAbstain, isPassOption: o.isPassOption && !o.isAbstain }),
    ),
    audience: p.audience,
    buildingIds: p.buildingIds,
    voteBasis: p.audience === 'COMMITTEE' ? 'MEMBER' : p.voteBasis,
    isAnonymous: p.isAnonymous,
    allowVoteChange: p.allowVoteChange,
    resultVisibility: p.resultVisibility,
    passRule: p.passRule,
    minParticipation: percent(p.minParticipationBp),
    duesCleared: !!p.eligibilityRules?.duesCleared,
    maxDues: rupees(p.eligibilityRules?.maxDuesPaise ?? 0),
    opensAt: toIstInput(p.opensAt),
    closesAt: toIstInput(p.closesAt),
    meetingId: p.meetingId,
    agendaItemId: p.agendaItemId,
  };
}

/** "50" → 5000; "" → null; anything outside 0.01-100 → NaN. */
export function bpOf(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const bp = Math.round(Number(s) * 100);
  return bp >= 1 && bp <= 10000 ? bp : Number.NaN;
}
/** "1500.50" → 150050; invalid or above ₹1,00,000 → NaN. */
export function duesPaiseOf(v: string): number {
  const s = v.trim().replace(/,/g, '');
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return Number.NaN;
  const p = Math.round(Number(s) * 100);
  return p <= 10_000_000 ? p : Number.NaN;
}

/** The rules a form must follow given the switches: what the editor locks (BR-22-43, BR-22-44, BR-22-50). */
export function normalise(f: PollForm): PollForm {
  const formal = f.pollKind === 'FORMAL';
  const committee = f.audience === 'COMMITTEE';
  return {
    ...f,
    voteBasis: committee ? 'MEMBER' : f.voteBasis,
    buildingIds: committee ? [] : f.buildingIds,
    allowVoteChange: f.allowVoteChange && !formal && !f.isAnonymous,
    resultVisibility: formal && f.resultVisibility === 'LIVE' ? 'AFTER_CLOSE' : f.resultVisibility,
    choiceType: f.passRule !== 'NONE' ? 'SINGLE' : f.choiceType,
    options: f.passRule === 'NONE' ? f.options.map(o => ({ ...o, isPassOption: false })) : f.options,
  };
}

export interface PollCheckContext {
  now?: number;
  /** `governance.tenantsMayVote` when the settings are readable; null = unknown (the server checks). */
  tenantsMayVote?: boolean | null;
}

/** BR-22-41 to BR-22-44 and the window rule BR-22-42; `{}` when the form may be sent. */
export function pollErrors(f: PollForm, ctx: PollCheckContext = {}): Record<string, string> {
  const e: Record<string, string> = {};
  const now = ctx.now ?? Date.now();
  const title = f.title.trim();
  if (title.length < 3 || title.length > 200) e.title = 'Enter 3 to 200 characters.';
  if (f.description.trim().length > 2000) e.description = 'Use at most 2,000 characters.';

  const n = f.options.length;
  if (n < 2 || n > 20) e.options = 'A poll has 2 to 20 options.';
  const seen = new Map<string, number>();
  f.options.forEach((o, i) => {
    const label = o.label.trim();
    const key = label.toLowerCase();
    if (!label || label.length > 200) e[`options.${i}.label`] = 'Enter 1 to 200 characters.';
    else if (seen.has(key)) e[`options.${i}.label`] = `Same as option ${seen.get(key)! + 1}.`;
    else seen.set(key, i);
  });
  if (f.options.filter(o => o.isAbstain).length > 1)
    e.options ??= 'Only one option can be the abstain option.';
  if (f.passRule !== 'NONE') {
    if (f.choiceType !== 'SINGLE') e.passRule = 'A pass rule needs a single choice poll.';
    const pass = f.options.filter(o => o.isPassOption);
    if (pass.length !== 1 || pass[0]!.isAbstain)
      e.options ??= 'Mark exactly one option, not the abstain option, as the pass option.';
  }
  if (f.choiceType === 'MULTIPLE') {
    const min = Number(f.minChoices);
    const max = Number(f.maxChoices);
    if (!Number.isInteger(min) || min < 1) e.minChoices = 'At least 1.';
    if (!Number.isInteger(max) || max < 2) e.maxChoices = 'At least 2 for a multiple choice poll.';
    else if (max > n) e.maxChoices = `At most the number of options (${n}).`;
    else if (Number.isInteger(min) && min > max) e.minChoices = 'Cannot be more than the maximum.';
  }

  if (f.pollKind === 'FORMAL' && f.resultVisibility === 'LIVE')
    e.resultVisibility = 'A formal poll shows results only after it closes.';
  if (f.allowVoteChange && (f.isAnonymous || f.pollKind === 'FORMAL'))
    e.allowVoteChange = 'Only a named informal poll allows a vote change.';
  if (f.audience === 'RESIDENTS' && ctx.tenantsMayVote === false)
    e.audience = 'Tenants may not vote in this society (Settings › Governance), so choose Owners.';
  if (f.audience === 'COMMITTEE' && f.buildingIds.length)
    e.buildingIds = 'A committee poll has no buildings.';
  if (f.buildingIds.length > 50) e.buildingIds = 'Pick at most 50 buildings.';

  if (Number.isNaN(bpOf(f.minParticipation))) e.minParticipationBp = 'Enter a percentage from 0.01 to 100.';
  if (f.duesCleared && Number.isNaN(duesPaiseOf(f.maxDues)))
    e.eligibilityRules = 'Enter an amount from ₹0 to ₹1,00,000.';

  const opens = fromIstInput(f.opensAt);
  const closes = fromIstInput(f.closesAt);
  if (!opens) e.opensAt = 'Pick when voting opens.';
  else if (Date.parse(opens) < now - 60_000) e.opensAt = 'Voting cannot open in the past.';
  if (!closes) e.closesAt = 'Pick when voting closes.';
  else if (opens) {
    const span = Date.parse(closes) - Date.parse(opens);
    if (span < 3_600_000) e.closesAt = 'Voting must stay open for at least 1 hour.';
    else if (span > 60 * 86_400_000) e.closesAt = 'Voting can stay open for at most 60 days.';
  }
  if ((f.meetingId == null) !== (f.agendaItemId == null))
    e.agendaItemId = 'Pick the agenda item of the meeting, or no meeting.';
  return e;
}

/** The 8.6 body. `withEligibility` = the plan has `governance.eligibility_rules`. */
export function pollBody(form: PollForm, opts: { withEligibility: boolean; editing?: boolean }): PollInput {
  const f = normalise(form);
  const single = f.choiceType === 'SINGLE';
  const bp = bpOf(f.minParticipation);
  const body: PollInput = {
    title: f.title.trim(),
    pollKind: f.pollKind,
    choiceType: f.choiceType,
    minChoices: single ? 1 : Number(f.minChoices),
    maxChoices: single ? 1 : Number(f.maxChoices),
    options: f.options.map(o => ({
      label: o.label.trim(),
      isAbstain: o.isAbstain,
      isPassOption: f.passRule !== 'NONE' && o.isPassOption && !o.isAbstain,
    })),
    audience: f.audience,
    voteBasis: f.voteBasis,
    isAnonymous: f.isAnonymous,
    allowVoteChange: f.allowVoteChange,
    resultVisibility: f.resultVisibility,
    passRule: f.passRule,
    opensAt: fromIstInput(f.opensAt) ?? '',
    closesAt: fromIstInput(f.closesAt) ?? '',
  };
  const description = f.description.trim();
  if (description || opts.editing) body.description = description;
  if (f.buildingIds.length) body.buildingIds = [...f.buildingIds].sort((a, b) => a - b);
  if (bp != null && !Number.isNaN(bp)) body.minParticipationBp = bp;
  // An emptied minimum turnout is cleared on PATCH with `null`.
  else if (opts.editing) body.minParticipationBp = null;
  if (opts.withEligibility && f.duesCleared)
    body.eligibilityRules = { duesCleared: true, maxDuesPaise: duesPaiseOf(f.maxDues) };
  else if (opts.editing) body.eligibilityRules = { duesCleared: false, maxDuesPaise: 0 };
  if (f.meetingId != null && f.agendaItemId != null) {
    body.meetingId = f.meetingId;
    body.agendaItemId = f.agendaItemId;
  }
  return body;
}
