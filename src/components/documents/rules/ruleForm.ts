/**
 * Rule editor form (spec 8.8, BR-23-46): the typed values as text, the checks the API also runs (with API field
 * keys so server errors land on the same fields) and the request bodies. Money is typed in rupees, sent in paise.
 */
import {
  RULE_CATEGORIES,
  type EscalationStep,
  type RuleCategory,
  type RuleInput,
  type RulePatch,
  type RuleView,
} from '@/types/documents';
import { paiseToRupees, rupeesToPaise } from './parts';

export const RULE_KEY_PATTERN = /^[A-Z][A-Z0-9_]{1,39}$/;
export const FINE_CEILING_PAISE = 1_000_000;

export interface EscalationRow {
  offenceNo: string;
  multiplierPercent: string;
}
export interface RuleForm {
  ruleKey: string;
  title: string;
  category: RuleCategory;
  body: string;
  isFineable: boolean;
  defaultFine: string;
  maxFine: string;
  firstOffenceWarning: boolean;
  escalation: EscalationRow[];
  requiresAck: boolean;
  bylawRef: string;
  resolutionRef: string;
}

export const emptyRuleForm = (): RuleForm => ({
  ruleKey: '',
  title: '',
  category: 'GENERAL',
  body: '',
  isFineable: false,
  defaultFine: '',
  maxFine: '',
  firstOffenceWarning: false,
  escalation: [],
  requiresAck: false,
  bylawRef: '',
  resolutionRef: '',
});

export const ruleFormOf = (r: RuleView): RuleForm => ({
  ruleKey: r.ruleKey,
  title: r.title,
  category: RULE_CATEGORIES.includes(r.category) ? r.category : 'GENERAL',
  body: r.body,
  isFineable: r.isFineable,
  defaultFine: r.isFineable ? paiseToRupees(r.defaultFinePaise) : '',
  maxFine: r.isFineable ? paiseToRupees(r.maxFinePaise) : '',
  firstOffenceWarning: r.firstOffenceWarning,
  escalation: r.escalation
    .slice()
    .sort((a, b) => a.offenceNo - b.offenceNo)
    .map(s => ({ offenceNo: String(s.offenceNo), multiplierPercent: String(s.multiplierPercent) })),
  requiresAck: r.requiresAck,
  bylawRef: r.bylawRef ?? '',
  resolutionRef: r.resolutionRef ?? '',
});

/** Rupees as typed → paise for previews (empty or bad → 0). */
export const rupeesOrZero = (v: string) => rupeesToPaise(v) ?? 0;

/** Steps as numbers (rows that do not parse are left out; `ruleErrors` names them). */
export const escalationOf = (rows: EscalationRow[]): EscalationStep[] =>
  rows
    .map(r => ({ offenceNo: Number(r.offenceNo), multiplierPercent: Number(r.multiplierPercent) }))
    .filter(s => Number.isInteger(s.offenceNo) && Number.isInteger(s.multiplierPercent));

/** BR-23-46 checks with API field keys (`escalation.1.offenceNo`). `isNew` checks the key too. */
export function ruleErrors(f: RuleForm, isNew: boolean): Record<string, string> {
  const e: Record<string, string> = {};
  if (isNew && !RULE_KEY_PATTERN.test(f.ruleKey.trim()))
    e.ruleKey = 'Use 2 to 40 capital letters, digits or _, starting with a letter (for example PETS_LEASH).';
  const title = f.title.trim();
  if (title.length < 3 || title.length > 150) e.title = 'Use 3 to 150 characters.';
  const body = f.body.trim();
  if (body.length < 10 || body.length > 20000) e.body = 'Write the rule in 10 to 20,000 characters.';
  else if (/<[a-z/!][^>]*>/i.test(body)) e.body = 'Plain text only, no HTML.';
  if (f.isFineable) {
    const def = f.defaultFine.trim() === '' ? 0 : rupeesToPaise(f.defaultFine);
    const max = f.maxFine.trim() === '' ? null : rupeesToPaise(f.maxFine);
    if (def === null || def > FINE_CEILING_PAISE) e.defaultFinePaise = 'Enter an amount from ₹0 to ₹10,000.';
    if (f.maxFine.trim() === '') e.maxFinePaise = 'Enter the largest fine allowed.';
    else if (max === null || max > FINE_CEILING_PAISE) e.maxFinePaise = 'Enter an amount up to ₹10,000.';
    else if (def !== null && max < def)
      e.maxFinePaise = 'The largest fine cannot be less than the usual fine.';
    let prev = 1;
    const seen = new Set<number>();
    f.escalation.forEach((r, i) => {
      const n = Number(r.offenceNo);
      const m = Number(r.multiplierPercent);
      if (!/^\d+$/.test(r.offenceNo.trim()) || n < 2 || n > 20)
        e[`escalation.${i}.offenceNo`] = 'Use an offence number from 2 to 20.';
      else if (seen.has(n)) e[`escalation.${i}.offenceNo`] = 'Each offence number once.';
      else if (n <= prev) e[`escalation.${i}.offenceNo`] = 'Put the steps in rising order.';
      if (!/^\d+$/.test(r.multiplierPercent.trim()) || m < 100 || m > 1000)
        e[`escalation.${i}.multiplierPercent`] = 'Use 100 % to 1000 %.';
      seen.add(n);
      if (Number.isInteger(n)) prev = Math.max(prev, n);
    });
  }
  if (f.bylawRef.trim().length > 100) e.bylawRef = 'Use at most 100 characters.';
  if (f.resolutionRef.trim().length > 100) e.resolutionRef = 'Use at most 100 characters.';
  return e;
}

/** Fields shared by create and update; a rule that is not fineable sends zero fines and no steps. */
function common(f: RuleForm): Omit<RuleInput, 'ruleKey'> {
  const fine = f.isFineable;
  return {
    title: f.title.trim(),
    category: f.category,
    body: f.body.trim(),
    isFineable: fine,
    defaultFinePaise: fine ? (f.defaultFine.trim() === '' ? 0 : (rupeesToPaise(f.defaultFine) ?? 0)) : 0,
    maxFinePaise: fine ? (rupeesToPaise(f.maxFine) ?? 0) : 0,
    firstOffenceWarning: fine && f.firstOffenceWarning,
    escalation: fine ? escalationOf(f.escalation) : [],
    requiresAck: f.requiresAck,
    bylawRef: f.bylawRef.trim(),
    resolutionRef: f.resolutionRef.trim(),
  };
}
export const createBody = (f: RuleForm): RuleInput => ({ ruleKey: f.ruleKey.trim(), ...common(f) });
export const patchBody = (f: RuleForm, version: number): RulePatch => ({ ...common(f), version });
