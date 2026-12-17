'use client';
/**
 * Security › Console settings (spec 27 2.3, F30, F31; gate-console README 11.5): the four `console.*` settings of
 * module 08, read with `GET /society/settings?namespace=console` and saved with `PATCH /society/settings`
 * (`{ changes: [{ key, value, version }] }`, only changed keys). Editing needs `security.guards.edit` and the row's
 * `canEdit`. `400 SETTING_VALUE_INVALID` marks the field; `409 STALE_VERSION` asks to reload. The tablets pick the
 * values up at their next config call (start, shift login, every 10 minutes).
 */
import { useState } from 'react';
import { Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { CONSOLE_SETTING_KEYS as K, consoleSettingsService } from '@/services/securitySync.service';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import { LoadState } from '@/components/visitors/common';

export interface Contact {
  label: string;
  number: string;
}
interface Form {
  idle: string;
  offline: string;
  fullscreen: boolean;
  contacts: Contact[];
}

const MAX_CONTACTS = 8;

const byKey = (items: SettingItem[], key: string) => items.find(i => i.key === key);
const contactsOf = (v: unknown): Contact[] =>
  Array.isArray(v)
    ? v
        .filter((c): c is Contact => !!c && typeof c === 'object')
        .map(c => ({ label: String(c.label ?? ''), number: String(c.number ?? '') }))
    : [];

function formOf(items: SettingItem[]): Form {
  return {
    idle: String(byKey(items, K.idleLockSeconds)?.value ?? 120),
    offline: String(byKey(items, K.offlineMaxHours)?.value ?? 72),
    fullscreen: byKey(items, K.requireFullscreen)?.value !== false,
    contacts: contactsOf(byKey(items, K.emergencyContacts)?.value),
  };
}

/** Client checks of spec 2.3 (the server checks again). Keyed by setting key; contacts by `contact.<i>`. */
export function validateConsole(f: Form): Record<string, string> {
  const e: Record<string, string> = {};
  const idle = Number(f.idle);
  if (!/^\d+$/.test(f.idle) || idle < 30 || idle > 900) e[K.idleLockSeconds] = 'Enter 30 to 900 seconds.';
  const off = Number(f.offline);
  if (!/^\d+$/.test(f.offline) || off < 12 || off > 72) e[K.offlineMaxHours] = 'Enter 12 to 72 hours.';
  if (f.contacts.length > MAX_CONTACTS) e[K.emergencyContacts] = 'Enter at most 8 contacts.';
  f.contacts.forEach((c, i) => {
    const l = c.label.trim();
    if (l.length < 2 || l.length > 40) e[`contact.${i}.label`] = 'Use 2 to 40 characters.';
    if (!/^[0-9]{3,12}$/.test(c.number.trim())) e[`contact.${i}.number`] = 'Use 3 to 12 digits.';
  });
  return e;
}

/** The changed settings with their versions. */
export function changesOf(items: SettingItem[], f: Form): SettingChange[] {
  const out: SettingChange[] = [];
  const push = (key: string, value: unknown) => {
    const row = byKey(items, key);
    if (!row) return;
    if (JSON.stringify(row.value) !== JSON.stringify(value)) out.push({ key, value, version: row.version });
  };
  push(K.idleLockSeconds, Number(f.idle));
  push(K.offlineMaxHours, Number(f.offline));
  push(K.requireFullscreen, f.fullscreen);
  push(
    K.emergencyContacts,
    f.contacts.map(c => ({ label: c.label.trim(), number: c.number.trim() })),
  );
  return out;
}

function Editor({
  items,
  canEdit,
  onReload,
}: {
  items: SettingItem[];
  canEdit: boolean;
  onReload: () => void;
}) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => formOf(items));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stale, setStale] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const editable = canEdit && items.some(i => i.canEdit);
  const rowEditable = (key: string) => editable && byKey(items, key)?.canEdit !== false;
  const changes = changesOf(items, form);

  const save = async () => {
    setFailure(null);
    setStale(false);
    const e = validateConsole(form);
    setErrors(e);
    if (Object.keys(e).length > 0 || changes.length === 0) return;
    setBusy(true);
    try {
      await consoleSettingsService.save(changes);
      toast.show('Console settings saved. Tablets use them within 10 minutes.');
      onReload();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'STALE_VERSION') setStale(true);
      else if (
        err instanceof ApiError &&
        (err.code === 'SETTING_VALUE_INVALID' || err.code === 'VALIDATION_FAILED')
      ) {
        const fe: Record<string, string> = {};
        for (const x of err.errors ?? []) {
          const key = Object.values(K).find(k => x.field === k || x.field?.startsWith(`${k}.`)) ?? x.field;
          if (key) fe[key] = x.message || 'This value is not allowed.';
        }
        setErrors(fe);
        if (Object.keys(fe).length === 0) setFailure('A value is not allowed. Check the fields.');
      } else if (err instanceof ApiError && err.code === 'PERMISSION_DENIED')
        setFailure('You are not allowed to change these settings.');
      else
        setFailure(
          err instanceof ApiError ? `Could not save. Reference: ${err.requestId ?? '-'}` : 'Could not save.',
        );
    } finally {
      setBusy(false);
    }
  };

  const setContact = (i: number, patch: Partial<Contact>) =>
    setForm(f => ({ ...f, contacts: f.contacts.map((c, j) => (j === i ? { ...c, ...patch } : c)) }));

  return (
    <div data-testid="console-settings">
      {stale && (
        <Alert tone="warn" className="mb-3">
          Someone else changed these settings a moment ago.{' '}
          <button type="button" className="font-semibold underline" onClick={onReload}>
            Reload the latest values
          </button>
        </Alert>
      )}
      {failure && (
        <Alert tone="bad" className="mb-3">
          {failure}
        </Alert>
      )}
      {!editable && (
        <Alert tone="info" className="mb-3">
          You can see these settings. Changing them needs the guards edit permission.
        </Alert>
      )}
      <Section title="Screen lock and offline use">
        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label="Lock the screen after (seconds without a touch)"
            inputMode="numeric"
            value={form.idle}
            disabled={!rowEditable(K.idleLockSeconds)}
            hint="30 to 900 seconds. Default 120."
            error={errors[K.idleLockSeconds]}
            onChange={e => setForm(f => ({ ...f, idle: e.target.value.replace(/\D/g, '') }))}
          />
          <Input
            label="Work offline for up to (hours)"
            inputMode="numeric"
            value={form.offline}
            disabled={!rowEditable(K.offlineMaxHours)}
            hint="12 to 72 hours after the last sync. Default 72."
            error={errors[K.offlineMaxHours]}
            onChange={e => setForm(f => ({ ...f, offline: e.target.value.replace(/\D/g, '') }))}
          />
        </div>
        <div className="mt-3">
          <Checkbox
            label="Only allow the installed app or fullscreen (kiosk)"
            checked={form.fullscreen}
            disabled={!rowEditable(K.requireFullscreen)}
            onChange={e => setForm(f => ({ ...f, fullscreen: e.target.checked }))}
          />
          {errors[K.requireFullscreen] && (
            <p className="mt-1 text-[13px] text-bad">{errors[K.requireFullscreen]}</p>
          )}
        </div>
      </Section>
      <Section
        title="Emergency contacts on the gate console"
        action={
          rowEditable(K.emergencyContacts) && form.contacts.length < MAX_CONTACTS ? (
            <Button
              size="sm"
              variant="glass"
              onClick={() => setForm(f => ({ ...f, contacts: [...f.contacts, { label: '', number: '' }] }))}
            >
              Add contact
            </Button>
          ) : undefined
        }
      >
        <p className="mb-2 text-[13px] text-muted">
          Shown to guards with a call button, also when the tablet is offline. Up to 8 numbers.
        </p>
        {errors[K.emergencyContacts] && (
          <Alert tone="bad" className="mb-2">
            {errors[K.emergencyContacts]}
          </Alert>
        )}
        {form.contacts.length === 0 ? (
          <p className="text-[14px] text-muted">No emergency contacts yet.</p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label="Emergency contacts">
            {form.contacts.map((c, i) => (
              <li
                key={i}
                className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]"
                data-testid="console-contact"
              >
                <Input
                  label={`Contact ${i + 1} name`}
                  value={c.label}
                  maxLength={40}
                  disabled={!rowEditable(K.emergencyContacts)}
                  error={errors[`contact.${i}.label`]}
                  onChange={e => setContact(i, { label: e.target.value })}
                />
                <Input
                  label={`Contact ${i + 1} number`}
                  inputMode="tel"
                  value={c.number}
                  maxLength={12}
                  disabled={!rowEditable(K.emergencyContacts)}
                  error={errors[`contact.${i}.number`]}
                  onChange={e => setContact(i, { number: e.target.value.replace(/\D/g, '') })}
                />
                {rowEditable(K.emergencyContacts) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="sm:mt-7"
                    aria-label={`Remove contact ${i + 1}`}
                    onClick={() => setForm(f => ({ ...f, contacts: f.contacts.filter((_, j) => j !== i) }))}
                  >
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
      {editable && (
        <div className="flex justify-end gap-2">
          <Button
            variant="ghost"
            disabled={busy || changes.length === 0}
            onClick={() => setForm(formOf(items))}
          >
            Undo changes
          </Button>
          <Button loading={busy} disabled={changes.length === 0} onClick={() => void save()}>
            Save settings
          </Button>
        </div>
      )}
    </div>
  );
}

export function ConsoleSettingsTab({ canEdit }: { canEdit: boolean }) {
  const load = useLoad(() => consoleSettingsService.get(), 'console-settings');
  return (
    <LoadState
      load={load}
      feature="Offline guard console"
      isEmpty={d => d.length === 0}
      empty={{ title: 'No console settings' }}
    >
      {items => (
        <Editor
          key={items.map(i => `${i.key}:${i.version}`).join(',')}
          items={items}
          canEdit={canEdit}
          onReload={load.reload}
        />
      )}
    </LoadState>
  );
}
