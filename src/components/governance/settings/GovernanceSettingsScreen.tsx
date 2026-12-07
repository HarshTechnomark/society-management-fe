'use client';
import { useMemo, useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import {
  draftProblem,
  friendlyError,
  isNumberList,
  labelOf,
  ruleText,
} from '@/components/setup/SettingsScreen';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { governanceSettingsService } from '@/services/governance.meetings';
import { MEETING_TYPES, type MeetingType } from '@/types/governance';
import type { SettingItem } from '@/types/societySetup';
import { MEETING_TYPE_SHORT, governanceError, isStale } from '../format';
import { useGovernanceCaps, useGovernanceSettings } from '../hooks';
import { GovLoad, StaleBanner } from '../meetings/parts';

const G = (k: string) => `governance.${k}`;

/** Spec 7.11 keys in plain words. */
export const GOVERNANCE_SETTING_LABEL: Record<string, string> = {
  [G('noticeDaysAgm')]: 'AGM notice (clear days)',
  [G('noticeDaysSgm')]: 'SGM notice (clear days)',
  [G('noticeDaysCommittee')]: 'Committee meeting notice (clear days)',
  [G('noticeDaysSubCommittee')]: 'Sub-committee meeting notice (clear days)',
  [G('noticeDaysAdjourned')]: 'Adjourned general meeting notice (clear days)',
  [G('shortNoticeCommittee')]: 'Allow short notice for committee meetings',
  [G('agmDueMonths')]: 'AGM due within (months after the year ends)',
  [G('tenantsMayVote')]: 'Tenants may vote at general meetings',
  [G('quorumRules')]: 'Quorum rules',
  [G('quorumWaitMinutes')]: 'Wait for quorum before adjourning (minutes)',
  [G('specialMajority')]: 'Special resolution majority',
  [G('chairCastingVote')]: 'Chair has a casting vote on a committee tie',
  [G('proxyMeetings')]: 'Allow proxies at meetings',
  [G('proxyElections')]: 'Allow proxies in elections',
  [G('proxyDeadlineHours')]: 'Proxy deadline before the start (hours)',
  [G('proxyCountsForQuorum')]: 'Verified proxies count for quorum',
  [G('qrTokenSeconds')]: 'Check-in QR changes every (seconds)',
  [G('meetingReminderHours')]: 'Meeting reminders (hours before)',
  [G('minutesApprovalDays')]: 'Minutes to be approved within (days)',
  [G('minutesVisibleToMembers')]: 'Members can read approved minutes',
  [G('actionReminderDays')]: 'Remind owners before an action is due (days)',
  [G('actionEscalationDays')]: 'Escalate overdue actions after (days)',
  [G('anonymousMinBallots')]: 'Fewest ballots before anonymous results show',
  [G('formalVoteReauth')]: 'Ask voters to confirm it is them on formal votes',
  [G('maxDuesPaise')]: 'Dues a voter may owe and still vote (in paise)',
  [G('electionMinStageHours')]: 'Shortest election stage (hours)',
  // BE README D5: keys beyond the 7.11 table.
  [G('defaultVoteBasis')]: 'General meeting votes counted',
  [G('adjournedQuorum')]: 'Quorum at an adjourned meeting',
  [G('proxyMaxPerHolder')]: 'Most proxies one person may hold',
};
/** Option words of the select settings. */
const OPTION_LABEL: Record<string, string> = {
  TWO_THIRDS: 'Two-thirds of votes cast',
  THREE_QUARTERS: 'Three-quarters of votes cast',
  UNIT: 'One vote per flat',
  MEMBER: 'One vote per member',
  SAME: 'The same quorum rule',
  NONE: 'No quorum needed',
};
const OPTIONS: Record<string, string[]> = {
  [G('specialMajority')]: ['TWO_THIRDS', 'THREE_QUARTERS'],
  [G('defaultVoteBasis')]: ['UNIT', 'MEMBER'],
  [G('adjournedQuorum')]: ['SAME', 'NONE'],
};

const GROUPS: { title: string; keys: string[] }[] = [
  {
    title: 'Notice',
    keys: [
      'noticeDaysAgm',
      'noticeDaysSgm',
      'noticeDaysCommittee',
      'noticeDaysSubCommittee',
      'noticeDaysAdjourned',
      'shortNoticeCommittee',
      'agmDueMonths',
    ].map(G),
  },
  {
    title: 'Quorum and majority',
    keys: [
      'quorumRules',
      'quorumWaitMinutes',
      'specialMajority',
      'chairCastingVote',
      'tenantsMayVote',
      'defaultVoteBasis',
      'adjournedQuorum',
    ].map(G),
  },
  {
    title: 'Proxies',
    keys: [
      'proxyMeetings',
      'proxyElections',
      'proxyDeadlineHours',
      'proxyCountsForQuorum',
      'proxyMaxPerHolder',
    ].map(G),
  },
  { title: 'Attendance and reminders', keys: ['qrTokenSeconds', 'meetingReminderHours'].map(G) },
  {
    title: 'Minutes and action items',
    keys: [
      'minutesApprovalDays',
      'minutesVisibleToMembers',
      'actionReminderDays',
      'actionEscalationDays',
    ].map(G),
  },
  {
    title: 'Polls and elections',
    keys: ['anonymousMinBallots', 'formalVoteReauth', 'maxDuesPaise', 'electionMinStageHours'].map(G),
  },
];

const nameOf = (i: SettingItem) => GOVERNANCE_SETTING_LABEL[i.key] ?? labelOf(i);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------- quorum rules (7.11 JSON)

const RULES = ['MAJORITY', 'FRACTION', 'FIXED', 'LOWER_OF', 'HIGHER_OF'] as const;
type Rule = (typeof RULES)[number];
const RULE_LABEL: Record<Rule, string> = {
  MAJORITY: 'More than half',
  FRACTION: 'A share of those who can vote',
  FIXED: 'A fixed number',
  LOWER_OF: 'The lower of a share or a number',
  HIGHER_OF: 'The higher of a share or a number',
};
interface RuleRow {
  rule: Rule;
  fractionBp?: number;
  fixed?: number;
}
type Rules = Partial<Record<MeetingType, RuleRow>>;
const usesShare = (r: Rule) => r !== 'MAJORITY' && r !== 'FIXED';
const usesFixed = (r: Rule) => r === 'FIXED' || r === 'LOWER_OF' || r === 'HIGHER_OF';

/** 7.11: each type `{ rule, fractionBp? (1-10000), fixed? (1-10000) }` with the parts its rule needs. */
export function quorumRulesProblem(v: unknown): string | null {
  if (!v || typeof v !== 'object') return 'Set a rule for every meeting type.';
  const rules = v as Rules;
  for (const t of MEETING_TYPES) {
    const r = rules[t];
    if (!r || !RULES.includes(r.rule)) return `Choose the quorum rule for ${MEETING_TYPE_SHORT[t]}.`;
    if (
      usesShare(r.rule) &&
      !(Number.isInteger(r.fractionBp) && r.fractionBp! >= 1 && r.fractionBp! <= 10000)
    )
      return `${MEETING_TYPE_SHORT[t]}: the share must be between 0.01 % and 100 %.`;
    if (usesFixed(r.rule) && !(Number.isInteger(r.fixed) && r.fixed! >= 1 && r.fixed! <= 10000))
      return `${MEETING_TYPE_SHORT[t]}: the number must be 1 to 10,000.`;
  }
  return null;
}

function QuorumRulesField({
  value,
  onChange,
  disabled,
  error,
}: {
  value: unknown;
  onChange: (v: Rules) => void;
  disabled: boolean;
  error?: string;
}) {
  const rules = (value && typeof value === 'object' ? value : {}) as Rules;
  const put = (t: MeetingType, row: RuleRow) => {
    const clean: RuleRow = { rule: row.rule };
    if (usesShare(row.rule)) clean.fractionBp = row.fractionBp;
    if (usesFixed(row.rule)) clean.fixed = row.fixed;
    onChange({ ...rules, [t]: clean });
  };
  return (
    <fieldset className="mb-4 rounded-[14px] bg-white/50 p-3" aria-label="Quorum rules">
      <legend className="px-1 text-[14px] font-semibold">Quorum rules</legend>
      <p className="mb-2 text-[12.5px] text-muted">
        The quorum is never more than those who can vote and never below 1. Check these against your bye-laws.
      </p>
      {MEETING_TYPES.map(t => {
        const r = rules[t] ?? { rule: 'MAJORITY' as Rule };
        return (
          <div key={t} className="grid gap-x-3 sm:grid-cols-[1.4fr_1fr_1fr]">
            <Select
              label={`${MEETING_TYPE_SHORT[t]} rule`}
              disabled={disabled}
              value={r.rule}
              onChange={e => put(t, { ...r, rule: e.target.value as Rule })}
              options={RULES.map(x => ({ value: x, label: RULE_LABEL[x] }))}
            />
            {usesShare(r.rule) ? (
              <Input
                label={`${MEETING_TYPE_SHORT[t]} share (%)`}
                type="number"
                step="0.01"
                min={0.01}
                max={100}
                disabled={disabled}
                value={r.fractionBp != null ? String(r.fractionBp / 100) : ''}
                onChange={e =>
                  put(t, {
                    ...r,
                    fractionBp: e.target.value === '' ? undefined : Math.round(Number(e.target.value) * 100),
                  })
                }
              />
            ) : (
              <span />
            )}
            {usesFixed(r.rule) ? (
              <Input
                label={`${MEETING_TYPE_SHORT[t]} number`}
                type="number"
                min={1}
                max={10000}
                disabled={disabled}
                value={r.fixed != null ? String(r.fixed) : ''}
                onChange={e =>
                  put(t, { ...r, fixed: e.target.value === '' ? undefined : Number(e.target.value) })
                }
              />
            ) : (
              <span />
            )}
          </div>
        );
      })}
      {error && (
        <p role="alert" className="text-[12.5px] font-medium text-bad">
          {error}
        </p>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------- one setting

function Field({
  item,
  value,
  text,
  error,
  disabled,
  onChange,
  onText,
}: {
  item: SettingItem;
  value: unknown;
  text?: string;
  error?: string;
  disabled: boolean;
  onChange: (v: unknown) => void;
  onText: (t: string) => void;
}) {
  const label = nameOf(item);
  const hint = [
    item.description,
    item.key.endsWith('Paise') && Number.isFinite(Number(value)) ? `That is ${inr(Number(value))}.` : null,
    item.requiresReason ? 'A reason is asked when you save this.' : null,
    item.requiresStepUp ? 'You may be asked for a fresh code.' : null,
  ]
    .filter(Boolean)
    .join(' ');
  if (item.key === G('quorumRules'))
    return <QuorumRulesField value={value} onChange={onChange} disabled={disabled} error={error} />;
  if (item.type === 'BOOL')
    return (
      <div className="mb-4 flex items-start justify-between gap-3 rounded-[14px] bg-white/50 p-3">
        <div>
          <p className="text-[14px] font-semibold">{label}</p>
          {hint && <p className="text-[12.5px] text-muted">{hint}</p>}
          {error && <p className="text-[12.5px] font-medium text-bad">{error}</p>}
        </div>
        <Switch label={label} checked={value === true} onChange={onChange} disabled={disabled} />
      </div>
    );
  const choices = item.rules?.oneOf ?? OPTIONS[item.key];
  if (choices)
    return (
      <Select
        label={label}
        hint={hint || undefined}
        error={error}
        disabled={disabled}
        value={String(value ?? '')}
        onChange={e => onChange(e.target.value)}
        options={choices.map(o => ({ value: String(o), label: OPTION_LABEL[String(o)] ?? String(o) }))}
      />
    );
  if (isNumberList(item) || item.key === G('meetingReminderHours'))
    return (
      <Input
        label={label}
        hint={[hint, ruleText(item) ?? 'Up to 3 whole numbers of hours, largest first, separated by commas.']
          .filter(Boolean)
          .join(' ')}
        error={error}
        disabled={disabled}
        inputMode="numeric"
        value={text ?? (Array.isArray(value) ? value.join(', ') : String(value ?? ''))}
        onChange={e => onText(e.target.value)}
      />
    );
  return (
    <Input
      label={label}
      hint={[hint, ruleText(item)].filter(Boolean).join(' ') || undefined}
      error={error}
      disabled={disabled}
      type={item.type === 'INT' || item.type === 'DEC' ? 'number' : 'text'}
      min={typeof item.rules?.min === 'number' ? item.rules.min : undefined}
      max={typeof item.rules?.max === 'number' ? item.rules.max : undefined}
      value={value === null || value === undefined ? '' : String(value)}
      onChange={e => {
        const raw = e.target.value;
        onChange(item.type === 'INT' || item.type === 'DEC' ? (raw === '' ? '' : Number(raw)) : raw);
      }}
    />
  );
}

/** Reminder hours as typed: "24, 1" → [24, 1]; anything else stays text so the check can name it. */
export function hoursList(t: string): number[] | string {
  const parts = t
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  return parts.length && parts.every(p => /^\d+$/.test(p)) ? parts.map(Number) : t;
}
/** 7.11 `meetingReminderHours`: 1-3 distinct whole numbers 1-336, largest first. */
export function reminderHoursProblem(v: unknown): string | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 3) return 'Enter 1 to 3 whole numbers of hours.';
  if (v.some(n => !Number.isInteger(n) || n < 1 || n > 336)) return 'Each value must be 1 to 336 hours.';
  if (new Set(v).size !== v.length) return 'Use different values.';
  if (v.some((n, i) => i > 0 && n >= v[i - 1])) return 'Put the largest first.';
  return null;
}

function Editor({
  initial,
  canEdit,
  reload,
}: {
  initial: SettingItem[];
  canEdit: boolean;
  reload: () => void;
}) {
  const toast = useToast();
  const [items, setItems] = useState(initial);
  const [drafts, setDrafts] = useState<Record<string, unknown>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const groups = useMemo(() => {
    const known = new Set(GROUPS.flatMap(g => g.keys));
    const other = items.filter(i => !known.has(i.key)).map(i => i.key);
    return [...GROUPS, ...(other.length ? [{ title: 'Other', keys: other }] : [])]
      .map(g => ({
        title: g.title,
        items: g.keys.map(k => items.find(i => i.key === k)).filter((i): i is SettingItem => !!i),
      }))
      .filter(g => g.items.length > 0);
  }, [items]);
  const valueOf = (i: SettingItem) => (i.key in drafts ? drafts[i.key] : i.value);
  const dirty = items.filter(i => i.key in drafts && !same(drafts[i.key], i.value));
  /** Rows the registry marks `requiresReason` need a reason in the PATCH (BR-08-11); step-up runs in the API client. */
  const needsReason = dirty.some(i => i.requiresReason);
  const set = (i: SettingItem, v: unknown) => setDrafts(d => ({ ...d, [i.key]: v }));

  const problem = (i: SettingItem, v: unknown) =>
    i.key === G('quorumRules')
      ? quorumRulesProblem(v)
      : i.key === G('meetingReminderHours')
        ? reminderHoursProblem(v)
        : draftProblem(i, v);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const bad: Record<string, string> = {};
    for (const i of dirty) {
      const p = problem(i, drafts[i.key]);
      if (p) bad[i.key] = p;
    }
    setErrors(bad);
    setFormError(null);
    if (Object.keys(bad).length) return;
    if (needsReason) setAsking(true);
    else void save();
  };

  const save = async (reason?: string) => {
    setBusy(true);
    try {
      const saved = await governanceSettingsService.save(
        dirty.map(i => ({ key: i.key, value: drafts[i.key], version: i.version })),
        reason,
      );
      setItems(list => list.map(i => saved.find(s => s.key === i.key) ?? i));
      setDrafts({});
      setTexts({});
      toast.show('Governance settings saved.');
      setAsking(false);
    } catch (e) {
      if (isStale(e)) setStale(true);
      const err = e as { errors?: { field: string; message: string }[] };
      setErrors(
        Object.fromEntries(
          (err.errors ?? []).map(x => [
            x.field,
            friendlyError(
              items.find(i => i.key === x.field),
              x.message,
            ),
          ]),
        ),
      );
      setFormError(governanceError(e));
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Governance settings">
      {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
      {formError && !stale && (
        <div className="mb-3">
          <Alert tone="bad">{formError}</Alert>
        </div>
      )}
      {!canEdit && (
        <div className="mb-3">
          <Alert tone="info">You can look at these settings but not change them.</Alert>
        </div>
      )}
      <div className="flex flex-col gap-4">
        {groups.map(g => (
          <Card key={g.title} title={g.title}>
            {g.items.map(i => (
              <Field
                key={i.key}
                item={i}
                value={valueOf(i)}
                text={texts[i.key]}
                error={errors[i.key]}
                disabled={!canEdit || !i.canEdit}
                onChange={v => set(i, v)}
                onText={t => {
                  setTexts(x => ({ ...x, [i.key]: t }));
                  set(i, hoursList(t));
                }}
              />
            ))}
          </Card>
        ))}
      </div>
      {canEdit && (
        <div className="sticky bottom-0 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-white/80 p-3">
          <span className="text-[13px] text-muted">
            {dirty.length
              ? `${dirty.length} unsaved ${dirty.length === 1 ? 'change' : 'changes'}`
              : 'No changes yet'}
          </span>
          <Button type="submit" loading={busy && !asking} disabled={!dirty.length}>
            Save changes
          </Button>
        </div>
      )}
      <ConfirmReason
        open={asking}
        title="Why are you changing this?"
        description="The reason is kept in the audit trail. You may be asked for a fresh code."
        confirmLabel="Save changes"
        variant="primary"
        maxLength={500}
        onCancel={() => setAsking(false)}
        onConfirm={save}
      />
    </form>
  );
}

/**
 * Settings › Governance (spec 11.1, 7.11): notice days, quorum rules, majority, proxy options, reminder hours, the
 * QR window and the poll and election limits of module 08 namespace `governance`. Members with
 * `governance.meetings.view` read them; `governance.meetings.approve` changes them (each row version-checked).
 */
export function GovernanceSettingsScreen() {
  const caps = useGovernanceCaps();
  const load = useGovernanceSettings(caps.settings.read);
  return (
    <Page>
      <PageHead
        title="Governance settings"
        sub="Notice periods, quorum, majorities, proxies and reminders for meetings, polls and elections. Check them against your registered bye-laws."
      />
      <GovLoad
        load={load}
        feature="Governance settings"
        rows={5}
        isEmpty={d => d.length === 0}
        empty={{ title: 'No governance settings yet' }}
      >
        {rows => <Editor initial={rows} canEdit={caps.settings.edit} reload={load.reload} />}
      </GovLoad>
    </Page>
  );
}
