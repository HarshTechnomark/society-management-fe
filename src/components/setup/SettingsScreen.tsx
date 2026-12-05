'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Page, PageHead, Card } from '@/components/common/PageHead';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { societySetupService } from '@/services/society-setup.service';
import type { SettingItem } from '@/types/societySetup';
import { Gate } from './Gate';
import { setupError } from './format';

export const NAMESPACE_LABEL: Record<string, string> = {
  structure: 'Structure',
  billing: 'Billing',
  payments: 'Payments',
  approvals: 'Approvals',
  committee: 'Committee',
  amenities: 'Amenities',
  helpdesk: 'Helpdesk',
  staff: 'Staff',
  parking: 'Parking',
  vendors: 'Vendors',
  finance: 'Finance',
  visitors: 'Visitors',
  security: 'Security',
  office: 'Office',
  communication: 'Communication',
  residents: 'Residents',
};
const ORDER = Object.keys(NAMESPACE_LABEL);

const ACRONYM = /\b(gst|tds|upi|otp|kyc|nach|sms|pan|fy|pdf|qr)\b/g;
const LABEL_OVERRIDE: Record<string, string> = {
  'finance.gstInputClaimable': 'GST input credit can be claimed',
  'finance.billRequiredAbovePaise': 'Bill photo required above (in paise)',
  // module 20 (spec 7.7), used while the registry sends no `label`
  'staff.helpRequiresApproval': 'New domestic help needs approval',
  'staff.helpMaxUnits': 'Most flats one domestic help may work in',
  'staff.unitMaxHelps': 'Most domestic helps one flat may have',
  'staff.entryRequiresVerification': 'Only verified help may enter',
  'staff.absenceGraceMinutes': 'Mark absent after (minutes)',
  'staff.lateGraceMinutes': 'Mark late after (minutes)',
  'staff.autoCloseHours': 'Close open attendance after (hours)',
  'staff.selfCheckInEnabled': 'Staff may check themselves in',
  'staff.staffAbsenceAlerts': 'Alert when staff are absent',
  'staff.verificationReminderDays': 'Remind before a verification expires (days)',
  'staff.policeVerificationValidityMonths': 'Police verification valid for (months)',
  'staff.reviewMinDays': 'Days of service before a resident can review',
  'staff.reviewModeration': 'Reviews that need approval',
  'staff.shiftTemplates': 'Shift templates',
};

/** A readable label from the setting key: words split, acronyms in capitals, units in brackets. */
export const words = (key: string) => {
  if (LABEL_OVERRIDE[key]) return LABEL_OVERRIDE[key];
  let tail = key.split('.')[1] ?? key;
  let unit = '';
  if (tail.endsWith('Paise')) {
    tail = tail.slice(0, -5);
    unit = ' (in paise)';
  } else if (tail.endsWith('Pct')) {
    tail = tail.slice(0, -3);
    unit = ' (%)';
  }
  const s = tail
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
    .replace(ACRONYM, m => m.toUpperCase())
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1) + unit;
};

/** The label shown for a key: the registry's own label when sent, else the key in words. */
export const labelOf = (item: Pick<SettingItem, 'key' | 'label'>) => item.label || words(item.key);

/** A JSON key whose value is a short list of whole numbers (such as reminder days): edited as "30, 7, 0". */
export const isNumberList = (item: SettingItem) =>
  item.type === 'JSON' &&
  Array.isArray(item.default) &&
  item.default.length > 0 &&
  item.default.every(n => typeof n === 'number');

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The rule of a key in plain words, such as "Enter a whole number from 10 to 240." */
export function ruleText(item: SettingItem): string | null {
  const r = item.rules ?? {};
  const min = num(r.min);
  const max = num(r.max);
  const range =
    min !== undefined && max !== undefined
      ? `from ${min} to ${max}`
      : min !== undefined
        ? `of ${min} or more`
        : max !== undefined
          ? `of ${max} or less`
          : '';
  if (isNumberList(item)) {
    const most = num(r.maxItems);
    const parts = [
      `Enter ${most ? `up to ${most} ` : ''}whole numbers${range ? ` ${range}` : ''}, separated by commas`,
      r.unique ? 'no repeats' : null,
      r.order === 'descending' ? 'largest first' : r.order === 'ascending' ? 'smallest first' : null,
    ].filter(Boolean);
    return `${parts.join(', ')}.`;
  }
  if ((item.type === 'INT' || item.type === 'DEC') && range)
    return `Enter ${item.type === 'INT' ? 'a whole number' : 'a number'} ${range}.`;
  return null;
}

/** The problem with a draft before it is sent, in plain words (null when it is fine). */
export function draftProblem(item: SettingItem, value: unknown): string | null {
  const r = item.rules ?? {};
  const min = num(r.min);
  const max = num(r.max);
  const out = (n: number) => (min !== undefined && n < min) || (max !== undefined && n > max);
  if (isNumberList(item)) {
    if (!Array.isArray(value) || !value.every(n => Number.isInteger(n))) return ruleText(item);
    const list = value as number[];
    const fewest = num(r.minItems) ?? 1;
    const most = num(r.maxItems);
    const bad =
      list.length < fewest ||
      (most !== undefined && list.length > most) ||
      list.some(out) ||
      (r.unique === true && new Set(list).size !== list.length) ||
      (r.order === 'descending' && list.some((n, i) => i > 0 && n > list[i - 1]!)) ||
      (r.order === 'ascending' && list.some((n, i) => i > 0 && n < list[i - 1]!));
    return bad ? ruleText(item) : null;
  }
  if (item.type === 'INT' || item.type === 'DEC') {
    if (value === '' || value === null || value === undefined)
      return item.type === 'INT' ? 'Enter a whole number.' : 'Enter a number.';
    const n = Number(value);
    if (!Number.isFinite(n) || (item.type === 'INT' && !Number.isInteger(n)) || out(n))
      return ruleText(item) ?? 'Enter a valid number.';
  }
  return null;
}

/** Raw schema text (from the API's field errors) such as "Too big: expected number to be <=240". */
const RAW = /^(too (big|small)|expected|invalid|number must|array must|string must|required$)|[<>]=/i;

/** An API field error for a key in plain words: raw schema text becomes the key's rule. */
export function friendlyError(item: SettingItem | undefined, message: string): string {
  if (!item || !RAW.test(message)) return message;
  return ruleText(item) ?? 'This value is not allowed.';
}

/** The JSON text of a value, so a draft and a saved value compare the same way. */
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Hint such as "= ₹25,000" under an amount in paise. */
function unitHint(item: SettingItem, value: unknown): string | undefined {
  const n = Number(value);
  if (item.key.endsWith('Paise') && Number.isFinite(n)) return `Entered in paise. That is ${inr(n)}.`;
  if (item.key.endsWith('Pct')) return 'Percent';
  return undefined;
}

/** Settings > typed key editor by namespace (spec 5.2 and section 8.4/8.5). */
export function SettingsScreen() {
  return (
    <Gate view={PERMISSIONS.settings.society.view} feature="property.society_settings" title="Settings">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const { data, error, loading, reload } = useLoad(() => societySetupService.settings());
  return (
    <Page>
      <PageHead
        title="Settings"
        sub="Rules other parts of SocietyApp read, such as bill dates, office hours and approval limits."
      />
      {error ? (
        <Card>
          <ErrorState
            error={error}
            action={
              <button className="underline" onClick={reload}>
                Try again
              </button>
            }
          />
        </Card>
      ) : loading || !data ? (
        <Card>
          <div className="space-y-3" aria-busy="true">
            <div className="skeleton h-10 w-full" />
            <div className="skeleton h-10 w-full" />
          </div>
        </Card>
      ) : (
        <Editor initial={data} onReload={reload} />
      )}
    </Page>
  );
}

function Editor({ initial, onReload }: { initial: SettingItem[]; onReload: () => void }) {
  const toast = useToast();
  const canSeeRules = usePermission(PERMISSIONS.settings.billingRules.view);
  const [items, setItems] = useState(initial);
  const editable = useMemo(() => items.filter(i => i.editVia === 'SETTINGS'), [items]);
  const namespaces = useMemo(() => {
    const present = new Set(editable.map(i => i.namespace));
    return [...ORDER.filter(n => present.has(n)), ...[...present].filter(n => !ORDER.includes(n))];
  }, [editable]);
  const [ns, setNs] = useState(namespaces[0] ?? '');
  const [drafts, setDrafts] = useState<Record<string, unknown>>({});
  const [jsonText, setJsonText] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const current = editable.filter(i => i.namespace === ns);
  const valueOf = (i: SettingItem) => (i.key in drafts ? drafts[i.key] : i.value);
  const dirty = current.filter(i => i.key in drafts && !same(drafts[i.key], i.value));
  const needsReason = dirty.some(i => i.requiresReason);

  const setDraft = (i: SettingItem, v: unknown) => setDrafts(d => ({ ...d, [i.key]: v }));

  const save = async (reason?: string) => {
    setBusy(true);
    setFormError(null);
    setErrors({});
    try {
      const saved = await societySetupService.saveSettings(
        dirty.map(i => ({ key: i.key, value: drafts[i.key], version: i.version })),
        reason,
      );
      setItems(list => list.map(i => saved.find(s => s.key === i.key) ?? i));
      setDrafts(d => {
        const n = { ...d };
        dirty.forEach(i => delete n[i.key]);
        return n;
      });
      toast.show('Settings saved.');
      setAsking(false);
    } catch (e) {
      const fe: Record<string, string> = {};
      const err = e as { errors?: { field: string; message: string }[]; code?: string };
      for (const x of err.errors ?? [])
        fe[x.field] = friendlyError(
          items.find(i => i.key === x.field),
          x.message,
        );
      setErrors(fe);
      setFormError(setupError(e));
      setStale(err.code === 'STALE_VERSION');
      setAsking(false);
    } finally {
      setBusy(false);
    }
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const bad: Record<string, string> = {};
    for (const i of dirty) {
      const problem = draftProblem(i, drafts[i.key]);
      if (problem) bad[i.key] = problem;
      else if (i.type === 'JSON' && !isNumberList(i)) {
        try {
          JSON.parse(jsonText[i.key] ?? '');
        } catch {
          bad[i.key] = 'Enter valid JSON.';
        }
      }
    }
    setErrors(bad);
    if (Object.keys(bad).length) return;
    if (needsReason) setAsking(true);
    else void save();
  };

  if (namespaces.length === 0)
    return (
      <Card>
        <p className="text-[14px] text-muted">There are no settings you can view.</p>
      </Card>
    );

  return (
    <Card>
      <div role="tablist" aria-label="Settings groups" className="mb-4 flex flex-wrap gap-1.5">
        {namespaces.map(n => (
          <Button
            key={n}
            size="sm"
            role="tab"
            aria-selected={ns === n}
            variant={ns === n ? 'primary' : 'glass'}
            onClick={() => {
              setNs(n);
              setErrors({});
              setFormError(null);
            }}
          >
            {NAMESPACE_LABEL[n] ?? n}
          </Button>
        ))}
      </div>
      {ns === 'billing' && canSeeRules && (
        <p className="mb-4 text-[13.5px]">
          Charge heads, rates, split rules and the late fee policy are on the{' '}
          <Link href="/admin/settings/billing" className="font-semibold underline">
            Billing rules page
          </Link>
          .
        </p>
      )}
      {formError && (
        <Alert tone="bad">
          {formError}{' '}
          {stale && (
            <button className="font-semibold underline" onClick={onReload}>
              Reload settings
            </button>
          )}
        </Alert>
      )}
      <form onSubmit={submit} noValidate aria-label={`${NAMESPACE_LABEL[ns] ?? ns} settings`}>
        {current.map(i => (
          <SettingField
            key={i.key}
            item={i}
            value={valueOf(i)}
            error={errors[i.key]}
            json={jsonText[i.key]}
            onJson={t => {
              setJsonText(x => ({ ...x, [i.key]: t }));
              if (isNumberList(i)) {
                const parts = t
                  .split(',')
                  .map(p => p.trim())
                  .filter(Boolean);
                setDraft(i, parts.every(p => /^-?\d+$/.test(p)) ? parts.map(Number) : t);
                return;
              }
              try {
                setDraft(i, JSON.parse(t));
              } catch {
                setDraft(i, t);
              }
            }}
            onChange={v => setDraft(i, v)}
          />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="text-[13px] text-muted">
            {dirty.length > 0
              ? `${dirty.length} unsaved ${dirty.length === 1 ? 'change' : 'changes'}`
              : 'No changes yet'}
          </span>
          <Button type="submit" loading={busy && !asking} disabled={dirty.length === 0}>
            Save changes
          </Button>
        </div>
      </form>
      <ConfirmReason
        open={asking}
        title="Why are you changing this?"
        description="The reason is kept in the audit trail. You may be asked for a fresh code."
        confirmLabel="Save changes"
        variant="primary"
        onCancel={() => setAsking(false)}
        onConfirm={save}
      />
    </Card>
  );
}

function SettingField({
  item,
  value,
  error,
  json,
  onChange,
  onJson,
}: {
  item: SettingItem;
  value: unknown;
  error?: string;
  json?: string;
  onChange: (v: unknown) => void;
  onJson: (t: string) => void;
}) {
  const label = labelOf(item);
  const ro = !item.canEdit;
  const rules = item.rules ?? {};
  const badges = (
    <span className="ml-2 inline-flex gap-1 align-middle">
      {item.requiresStepUp && <Chip tone="warn">Fresh code needed</Chip>}
      {ro && <Chip>View only</Chip>}
    </span>
  );
  const hintText = [
    item.description,
    item.appliesFrom ? `Applies from FY ${item.appliesFrom}.` : null,
    unitHint(item, value),
  ]
    .filter(Boolean)
    .join(' ');
  const hint = (
    <>
      {hintText}
      {badges}
    </>
  );

  if (item.type === 'BOOL')
    return (
      <div className="mb-4 flex items-start justify-between gap-3 rounded-[14px] bg-white/50 p-3">
        <div>
          <p className="text-[14px] font-semibold">
            {label}
            {badges}
          </p>
          {hintText && <p className="text-[12.5px] text-muted">{hintText}</p>}
          {error && <p className="text-[12.5px] font-medium text-bad">{error}</p>}
        </div>
        <Switch label={label} checked={value === true} onChange={onChange} disabled={ro} />
      </div>
    );

  const options = rules.oneOf;
  if (options || item.type === 'ENUM')
    return (
      <Select
        label={label}
        hint={hint}
        error={error}
        disabled={ro}
        value={String(value ?? '')}
        onChange={e => {
          const raw = e.target.value;
          onChange(item.type === 'INT' ? Number(raw) : raw);
        }}
        options={(options ?? [String(value ?? '')]).map(o => ({
          value: String(o),
          label: String(o)
            .replace(/_/g, ' ')
            .toLowerCase()
            .replace(/^./, c => c.toUpperCase()),
        }))}
      />
    );

  if (isNumberList(item))
    return (
      <Input
        label={label}
        hint={
          <>
            {[hintText, ruleText(item)].filter(Boolean).join(' ')}
            {badges}
          </>
        }
        error={error}
        disabled={ro}
        inputMode="numeric"
        value={json ?? (Array.isArray(value) ? value.join(', ') : String(value ?? ''))}
        onChange={e => onJson(e.target.value)}
      />
    );

  if (item.type === 'JSON')
    return (
      <Textarea
        label={label}
        hint={hintText ? hint : <>JSON{badges}</>}
        error={error}
        disabled={ro}
        rows={4}
        value={json ?? JSON.stringify(value)}
        onChange={e => onJson(e.target.value)}
      />
    );

  const inputType =
    item.type === 'TIME'
      ? 'time'
      : item.type === 'DATE'
        ? 'date'
        : item.type === 'INT' || item.type === 'DEC'
          ? 'number'
          : 'text';
  return (
    <Input
      label={label}
      hint={hint}
      error={error}
      disabled={ro}
      type={inputType}
      step={item.type === 'DEC' ? '0.0001' : undefined}
      min={rules.min}
      max={rules.max}
      value={value === null || value === undefined ? '' : String(value)}
      onChange={e => {
        const raw = e.target.value;
        onChange(
          item.type === 'INT'
            ? raw === ''
              ? ''
              : Number(raw)
            : raw === '' && item.type !== 'STRING'
              ? null
              : raw,
        );
      }}
    />
  );
}
