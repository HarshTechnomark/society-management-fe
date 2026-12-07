/**
 * Resolution helpers of part A: the vote count checks (BR-22-22), when a casting vote may be given (BR-22-28),
 * rupee entry for the sanctioned amount and the `governance` settings the previews read.
 */
import type { SettingItem } from '@/types/societySetup';
import type { MeetingType, ResolutionKind } from '@/types/governance';

/** A whole count ≥ 0 from a text field; '' → 0; anything else → null. */
export function count(v: string): number | null {
  const t = v.trim();
  if (!t) return 0;
  return /^\d{1,6}$/.test(t) ? Number(t) : null;
}

/** BR-22-22: for + against + abstain must not exceed the voting members present. */
export function votesProblem(f: number, a: number, ab: number, present: number | null): string | null {
  if (present != null && f + a + ab > present)
    return `The counts add up to ${f + a + ab}, but only ${present} can vote.`;
  return null;
}

/** BR-22-28: a casting vote only on an ordinary tie in a committee or sub-committee meeting, when the setting allows. */
export const castingAllowed = (
  type: MeetingType,
  kind: ResolutionKind,
  votesFor: number,
  votesAgainst: number,
  chairCastingVote: boolean,
) =>
  chairCastingVote &&
  (type === 'COMMITTEE' || type === 'SUB_COMMITTEE') &&
  kind === 'ORDINARY' &&
  votesFor === votesAgainst;

/** Rupees text → paise (0 to ₹100,000,000,000); '' → undefined; bad → null. */
export function rupeesToPaise(v: string): number | null | undefined {
  const t = v.replace(/,/g, '').trim();
  if (!t) return undefined;
  if (!/^\d{1,11}(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** The value of a `governance.*` setting, or the fallback when it is missing. */
export function settingOf<T>(rows: SettingItem[] | null | undefined, key: string, fallback: T): T {
  const row = rows?.find(r => r.key === key || r.key === `governance.${key}`);
  return row ? (row.value as T) : fallback;
}
