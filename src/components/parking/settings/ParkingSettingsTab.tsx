'use client';
import { useMemo, useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { hasFeature } from '@/lib/entitlements';
import { parkingSlotsService } from '@/services/parking.slots';
import type { SettingItem } from '@/types/societySetup';
import { isStale, parkingError, plainError } from '../format';
import { PARKING_SETTING_GROUPS, draftOf, parseDraft, rowsByKey, type SettingDef } from './parkingSettings';

/**
 * Admin › Parking › Settings (spec 11.1): the `parking.*` keys of module 08, grouped. Save sends only the changed keys,
 * each with its version (a stale row answers 409 STALE_VERSION and nothing is saved).
 */
export function ParkingSettingsTab({ canEdit }: { canEdit: boolean }) {
  const load = useLoad(() => parkingSlotsService.settings(), 'parking-settings');
  if (load.error != null)
    return (
      <ErrorState
        error={plainError(load.error)}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
      />
    );
  if (load.loading || !load.data)
    return (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  return <SettingsForm initial={load.data} canEdit={canEdit} onReload={load.reload} />;
}

function SettingsForm({
  initial,
  canEdit,
  onReload,
}: {
  initial: SettingItem[];
  canEdit: boolean;
  onReload: () => void;
}) {
  const toast = useToast();
  const [rows, setRows] = useState(initial);
  const byKey = useMemo(() => rowsByKey(rows), [rows]);
  const [drafts, setDrafts] = useState<Record<string, string | boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);

  const valueOf = (d: SettingDef) => (d.key in drafts ? drafts[d.key] : draftOf(d, byKey.get(d.key)?.value));
  const groups = PARKING_SETTING_GROUPS.map(g => ({
    ...g,
    defs: g.defs.filter(d => byKey.has(d.key)),
  })).filter(g => g.defs.length > 0);
  const dirty = groups
    .flatMap(g => g.defs)
    .filter(d => d.key in drafts && drafts[d.key] !== draftOf(d, byKey.get(d.key)?.value));

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const bad: Record<string, string> = {};
    const changes: { key: string; value: unknown; version: number }[] = [];
    for (const d of dirty) {
      const p = parseDraft(d, drafts[d.key]!);
      if (p.error) bad[d.key] = p.error;
      else changes.push({ key: d.key, value: p.value, version: byKey.get(d.key)!.version });
    }
    setErrors(bad);
    setFormError(null);
    setStale(false);
    if (Object.keys(bad).length || changes.length === 0) return;
    setBusy(true);
    try {
      const saved = await parkingSlotsService.saveSettings(changes);
      setRows(list => list.map(r => saved.find(s => s.key === r.key) ?? r));
      setDrafts({});
      toast.show('Parking settings saved.');
    } catch (e) {
      const err = e as { errors?: { field: string; message: string }[] };
      const fe: Record<string, string> = {};
      for (const x of err.errors ?? []) if (x.field) fe[x.field] = x.message;
      setErrors(fe);
      setFormError(parkingError(e));
      setStale(isStale(e));
    } finally {
      setBusy(false);
    }
  };

  if (groups.length === 0)
    return <p className="text-[14px] text-muted">There are no parking settings you can view.</p>;

  return (
    <form onSubmit={save} noValidate aria-label="Parking settings">
      {formError && (
        <Alert tone="bad">
          {formError}{' '}
          {stale && (
            <button type="button" className="font-semibold underline" onClick={onReload}>
              Reload settings
            </button>
          )}
        </Alert>
      )}
      {!canEdit && (
        <Alert tone="info">You can view these settings. Changing them needs parking edit access.</Alert>
      )}
      {groups.map(g => (
        <fieldset key={g.title} className="mb-5 rounded-2xl border border-[var(--line)] p-4">
          <legend className="px-1 text-[15px] font-bold">
            {g.title}
            {g.feature && !hasFeature(g.feature) && (
              <span className="ml-2 align-middle">
                <Chip>Not in your plan</Chip>
              </span>
            )}
          </legend>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {g.defs.map(d => (
              <Field
                key={d.key}
                def={d}
                row={byKey.get(d.key)!}
                value={valueOf(d)}
                error={errors[d.key]}
                disabled={!canEdit || byKey.get(d.key)?.canEdit === false}
                onChange={v => setDrafts(x => ({ ...x, [d.key]: v }))}
              />
            ))}
          </div>
        </fieldset>
      ))}
      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] text-muted">
            {dirty.length > 0
              ? `${dirty.length} unsaved ${dirty.length === 1 ? 'change' : 'changes'}`
              : 'No changes yet'}
          </span>
          <Button type="submit" loading={busy} disabled={dirty.length === 0}>
            Save changes
          </Button>
        </div>
      )}
    </form>
  );
}

function Field({
  def,
  row,
  value,
  error,
  disabled,
  onChange,
}: {
  def: SettingDef;
  row: SettingItem;
  value: string | boolean;
  error?: string;
  disabled: boolean;
  onChange: (v: string | boolean) => void;
}) {
  if (def.kind === 'bool')
    return (
      <div className="mb-4 flex items-start justify-between gap-3 sm:col-span-2">
        <span className="text-[14px]">
          {def.label}
          {error && (
            <span role="alert" className="block text-[12.5px] font-medium text-bad">
              {error}
            </span>
          )}
        </span>
        <Switch checked={value === true} onChange={onChange} label={def.label} disabled={disabled} />
      </div>
    );
  if (def.kind === 'enum')
    return (
      <Select
        label={def.label}
        value={String(value)}
        onChange={e => onChange(e.target.value)}
        options={def.options ?? []}
        disabled={disabled}
        error={error}
        hint={def.hint}
      />
    );
  const range =
    def.kind === 'money'
      ? `₹${Number(def.min ?? 0) / 100} to ₹${(Number(def.max ?? 0) / 100).toLocaleString('en-IN')}`
      : `${def.min} to ${def.max}${def.unit ? ` ${def.unit}` : ''}`;
  return (
    <Input
      label={def.kind === 'money' ? `${def.label} (₹)` : def.unit ? `${def.label} (${def.unit})` : def.label}
      inputMode={def.kind === 'money' ? 'decimal' : 'numeric'}
      value={String(value)}
      onChange={e => onChange(e.target.value)}
      disabled={disabled}
      error={error}
      hint={[def.hint, `${range}.`, row.isDefault ? 'Default value.' : null].filter(Boolean).join(' ')}
    />
  );
}
