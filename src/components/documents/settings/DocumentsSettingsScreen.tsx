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
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { documentsSettingsService } from '@/services/documents.settings';
import { DOCUMENTS_SETTING_KEYS as K, type DocumentsSettingNamespace } from '@/types/documents';
import type { SettingItem } from '@/types/societySetup';
import { documentsError, isStale, withStop } from '../format';
import { useDocumentsCaps, useDocumentsSettings } from '../hooks';
import { RuleLoad, StaleBanner } from '../rules/parts';

/** Spec 2.2 keys of this screen in plain words (`certificates.*` live in Certificates › Settings). */
export const DOCUMENTS_SETTING_LABEL: Record<string, string> = {
  [K.expiryReminderDays]: 'Remind before a document expires (days)',
  [K.quotaWarnPercent]: 'Warn when storage use reaches (%)',
  [K.sharesPerUnit]: 'Shares per flat',
  [K.shareFaceValuePaise]: 'Face value of one share (in paise)',
  [K.formLabelMembers]: 'Name of the register of members',
  [K.formLabelShares]: 'Name of the share register',
  [K.repeatWindowDays]: 'Count repeat offences within (days)',
  [K.requireNoticeBeforeFine]: 'Send a show-cause notice before any fine',
  [K.noticeResponseDays]: 'Days to reply to a notice',
  [K.appealDays]: 'Days to appeal a fine',
  [K.fineDueDays]: 'Days to pay a fine',
  [K.escalateAtOffence]: 'Alert the committee from offence number',
  [K.escalateSecretaryDays]: 'Escalate an overdue item to the Secretary after (days)',
  [K.escalateChairmanDays]: 'Escalate an overdue item to the Chairman after (days)',
};

/** The namespaces of this screen (`certificates` has its own). */
type Ns = Exclude<DocumentsSettingNamespace, 'certificates'>;
const GROUPS: { ns: Ns; title: string; sub: string }[] = [
  { ns: 'documents', title: 'Documents', sub: 'Expiry reminders and the storage warning.' },
  { ns: 'registers', title: 'Registers', sub: 'Share defaults and the names printed on the registers.' },
  { ns: 'rules', title: 'Rule book and fines', sub: 'Notice, appeal and payment periods for violations.' },
  { ns: 'compliance', title: 'Compliance calendar', sub: 'Who hears about overdue items, and when.' },
];

const nameOf = (i: SettingItem) => DOCUMENTS_SETTING_LABEL[i.key] ?? labelOf(i);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const nsOf = (i: SettingItem) => i.namespace || i.key.split('.')[0];

/** "60, 30, 7" → [60, 30, 7]; anything else stays text so the check can name it. */
export function daysList(t: string): number[] | string {
  const parts = t
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  return parts.length && parts.every(p => /^\d+$/.test(p)) ? parts.map(Number) : t;
}
/** 2.2 `documents.expiryReminderDays`: 1-5 distinct whole numbers 1-365, largest first. */
export function reminderDaysProblem(v: unknown): string | null {
  if (!Array.isArray(v) || v.length < 1 || v.length > 5) return 'Enter 1 to 5 whole numbers of days.';
  if (v.some(n => !Number.isInteger(n) || n < 1 || n > 365)) return 'Each value must be 1 to 365 days.';
  if (new Set(v).size !== v.length) return 'Use different values.';
  if (v.some((n, i) => i > 0 && n >= v[i - 1])) return 'Put the largest first.';
  return null;
}
/** BE README D14: the Chairman hears after the Secretary. */
export function escalationProblem(secretary: unknown, chairman: unknown): string | null {
  const s = Number(secretary);
  const c = Number(chairman);
  if (!Number.isFinite(s) || !Number.isFinite(c)) return null;
  return c > s ? null : 'Must be more days than the Secretary escalation.';
}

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
    item.description ? withStop(item.description) : null,
    item.key.endsWith('Paise') && Number.isFinite(Number(value)) ? `That is ${inr(Number(value))}.` : null,
    item.requiresReason ? 'A reason is asked when you save this.' : null,
  ]
    .filter(Boolean)
    .join(' ');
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
  if (isNumberList(item) || item.key === K.expiryReminderDays)
    return (
      <Input
        label={label}
        hint={[hint, 'Up to 5 whole numbers of days, largest first, separated by commas.']
          .filter(Boolean)
          .join(' ')}
        error={error}
        disabled={disabled}
        inputMode="numeric"
        value={text ?? (Array.isArray(value) ? value.join(', ') : String(value ?? ''))}
        onChange={e => onText(e.target.value)}
      />
    );
  const numeric = item.type === 'INT' || item.type === 'DEC';
  return (
    <Input
      label={label}
      hint={
        [hint, ruleText(item)]
          .filter((x): x is string => !!x)
          .map(withStop)
          .join(' ') || undefined
      }
      error={error}
      disabled={disabled}
      type={numeric ? 'number' : 'text'}
      min={typeof item.rules?.min === 'number' ? item.rules.min : undefined}
      max={typeof item.rules?.max === 'number' ? item.rules.max : undefined}
      value={value === null || value === undefined ? '' : String(value)}
      onChange={e => {
        const raw = e.target.value;
        onChange(numeric ? (raw === '' ? '' : Number(raw)) : raw);
      }}
    />
  );
}

function Editor({
  initial,
  canEdit,
  reload,
}: {
  initial: SettingItem[];
  canEdit: (ns: Ns) => boolean;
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
  const groups = useMemo(
    () =>
      GROUPS.map(g => ({
        ...g,
        items: items.filter(i => nsOf(i) === g.ns && i.key in DOCUMENTS_SETTING_LABEL),
      })).filter(g => g.items.length > 0),
    [items],
  );
  const valueOf = (key: string) => {
    const i = items.find(x => x.key === key);
    return key in drafts ? drafts[key] : i?.value;
  };
  const dirty = items.filter(i => i.key in drafts && !same(drafts[i.key], i.value));
  const anyEdit = groups.some(g => canEdit(g.ns));
  /** Rows the registry marks `requiresReason` need a reason in the PATCH (BR-08-11); step-up runs in the API client. */
  const needsReason = dirty.some(i => i.requiresReason);
  const set = (i: SettingItem, v: unknown) => setDrafts(d => ({ ...d, [i.key]: v }));

  const problem = (i: SettingItem, v: unknown) =>
    i.key === K.expiryReminderDays ? reminderDaysProblem(v) : draftProblem(i, v);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const bad: Record<string, string> = {};
    for (const i of dirty) {
      const p = problem(i, drafts[i.key]);
      if (p) bad[i.key] = p;
    }
    // Cross-key rule: a change to either compliance key checks the pair (the Chairman row shows it).
    if (dirty.some(i => i.key === K.escalateSecretaryDays || i.key === K.escalateChairmanDays)) {
      const p = escalationProblem(valueOf(K.escalateSecretaryDays), valueOf(K.escalateChairmanDays));
      if (p) bad[K.escalateChairmanDays] = p;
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
      const saved = await documentsSettingsService.save(
        dirty.map(i => ({ key: i.key, value: drafts[i.key], version: i.version })),
        reason,
      );
      setItems(list => list.map(i => saved.find(s => s.key === i.key) ?? i));
      setDrafts({});
      setTexts({});
      toast.show('Documents settings saved.');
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
      setFormError(documentsError(e));
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate aria-label="Documents settings">
      {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
      {formError && !stale && (
        <div className="mb-3">
          <Alert tone="bad">{formError}</Alert>
        </div>
      )}
      {!anyEdit && (
        <div className="mb-3">
          <Alert tone="info">You can look at these settings but not change them.</Alert>
        </div>
      )}
      <div className="flex flex-col gap-4">
        {groups.map(g => (
          <Card key={g.ns} title={g.title} sub={g.sub}>
            {anyEdit && !canEdit(g.ns) && (
              <p className="mb-3 text-[13px] text-muted">
                You can look at these settings but not change them.
              </p>
            )}
            {g.items.map(i => (
              <Field
                key={i.key}
                item={i}
                value={valueOf(i.key)}
                text={texts[i.key]}
                error={errors[i.key]}
                disabled={!canEdit(g.ns) || !i.canEdit}
                onChange={v => set(i, v)}
                onText={t => {
                  setTexts(x => ({ ...x, [i.key]: t }));
                  set(i, daysList(t));
                }}
              />
            ))}
          </Card>
        ))}
      </div>
      {anyEdit && (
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
 * Settings › Documents (spec 11.1, 2.2, BE README D14): expiry reminders and storage warning (`documents`), share
 * defaults and register names (`registers`), notice / appeal / fine periods (`rules`) and compliance escalation days
 * (`compliance`). Each namespace loads only when the member may view it and is edited with its own permission; the
 * Chairman escalation must come after the Secretary one. Certificate settings have their own screen.
 */
export function DocumentsSettingsScreen() {
  const caps = useDocumentsCaps();
  const s = caps.settings;
  const namespaces = GROUPS.map(g => g.ns).filter(ns => s[ns].read);
  const load = useDocumentsSettings(namespaces);
  return (
    <Page>
      <PageHead
        title="Documents settings"
        sub="Reminders, register defaults, rule book periods and compliance escalation for this society."
      />
      {namespaces.length === 0 ? (
        <Alert tone="info">You cannot see any of these settings.</Alert>
      ) : (
        <RuleLoad
          load={load}
          feature="Documents settings"
          rows={5}
          isEmpty={d => d.length === 0}
          empty={{ title: 'No documents settings yet' }}
        >
          {rows => <Editor initial={rows} canEdit={ns => s[ns].edit} reload={load.reload} />}
        </RuleLoad>
      )}
    </Page>
  );
}
