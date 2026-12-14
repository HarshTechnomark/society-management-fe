'use client';
/**
 * Spec 11.13 Admin › Community › Settings: the `community.*` keys of 7.11 grouped as Who can post, Approvals, Safety,
 * Marketplace and lost and found, Events and Privacy. Saved with `PATCH /society/settings` (module 08, each row
 * version-checked; a reason when a changed row needs one). View with `community.posts.view`, edit with
 * `community.posts.approve` (BE README D14); without it the form is read-only.
 */
import { useMemo, useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { billingSetupService } from '@/services/billingSetup.service';
import { communitySettingsService } from '@/services/community/admin.service';
import { communityErrorText } from '@/services/community/errors';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import { useCommunityAccess } from '../hooks';
import { COMMUNITY_PERMS } from '../keys';
import { AdminCommunityFrame } from './AdminCommunityFrame';
import { ListState, isStale } from './shared';

type Kind =
  | { type: 'bool' }
  | { type: 'enum'; options: [string, string][] }
  | { type: 'int'; min: number; max: number; hint?: string }
  | { type: 'words' }
  | { type: 'head' };

interface Def {
  key: string;
  label: string;
  kind: Kind;
}

const int = (min: number, max: number, hint?: string): Kind => ({ type: 'int', min, max, hint });

export const SETTING_GROUPS: { title: string; defs: Def[] }[] = [
  {
    title: 'Who can post',
    defs: [
      { key: 'tenantsCanPost', label: 'Tenants can post', kind: { type: 'bool' } },
      { key: 'familyCanPost', label: 'Family members can post', kind: { type: 'bool' } },
    ],
  },
  {
    title: 'Approvals',
    defs: [
      {
        key: 'postApprovalMode',
        label: 'Posts need approval',
        kind: {
          type: 'enum',
          options: [
            ['OFF', 'No'],
            ['FIRST_POSTS', 'First posts of each resident'],
            ['ALL', 'Every post'],
          ],
        },
      },
      {
        key: 'listingApprovalMode',
        label: 'Marketplace listings need approval',
        kind: {
          type: 'enum',
          options: [
            ['OFF', 'No'],
            ['ALL', 'Every listing'],
          ],
        },
      },
      {
        key: 'residentEventsMode',
        label: 'Events by residents',
        kind: {
          type: 'enum',
          options: [
            ['OFF', 'Not allowed'],
            ['APPROVAL', 'Allowed after approval'],
            ['OPEN', 'Allowed'],
          ],
        },
      },
      {
        key: 'groupCreateMode',
        label: 'Who can start a group',
        kind: {
          type: 'enum',
          options: [
            ['ADMIN_ONLY', 'Admins only'],
            ['APPROVAL', 'Residents, after approval'],
            ['OPEN', 'Residents'],
          ],
        },
      },
    ],
  },
  {
    title: 'Safety',
    defs: [
      { key: 'blockedWords', label: 'Blocked words', kind: { type: 'words' } },
      { key: 'maskPhoneNumbers', label: 'Hide phone numbers in posts', kind: { type: 'bool' } },
      {
        key: 'autoHideReportUnits',
        label: 'Hide content after reports from this many flats',
        kind: int(2, 10),
      },
      { key: 'postsPerHour', label: 'Posts per resident per hour', kind: int(1, 60) },
      { key: 'commentsPerHour', label: 'Comments per resident per hour', kind: int(5, 300) },
      { key: 'listingsPerDay', label: 'Listings per resident per day', kind: int(1, 20) },
      { key: 'reportsPerDay', label: 'Reports per resident per day', kind: int(5, 50) },
    ],
  },
  {
    title: 'Marketplace and lost and found',
    defs: [
      { key: 'listingExpiryDays', label: 'Listings expire after (days)', kind: int(7, 90) },
      { key: 'lostFoundExpiryDays', label: 'Lost and found items expire after (days)', kind: int(14, 180) },
    ],
  },
  {
    title: 'Events',
    defs: [
      {
        key: 'eventReminderHours',
        label: 'Reminder before an event (hours)',
        kind: int(0, 72, '0 = no reminder.'),
      },
      {
        key: 'eventGalleryDays',
        label: 'Photo gallery open for (days)',
        kind: int(0, 90, '0 = no gallery.'),
      },
      { key: 'eventChargeHeadKey', label: 'Charge head for per-head event fees', kind: { type: 'head' } },
    ],
  },
  {
    title: 'Privacy',
    defs: [
      { key: 'showFlatLabel', label: 'Show the flat next to names', kind: { type: 'bool' } },
      {
        key: 'showAttendeesToResidents',
        label: 'Residents see who is going to an event',
        kind: { type: 'bool' },
      },
    ],
  },
];

const full = (k: string) => `community.${k}`;
/** The word list may come as an array or its JSON text. */
const wordList = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const p = JSON.parse(v) as unknown;
      return Array.isArray(p) ? p.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
};
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const HEAD_KEY = /^[A-Z][A-Z0-9_]{1,39}$/;

/** Client check of a draft against 7.11; null when it is fine. */
export function settingProblem(def: Def, value: unknown): string | null {
  const k = def.kind;
  if (k.type === 'int') {
    const n = Number(value);
    return value === '' || !Number.isInteger(n) || n < k.min || n > k.max
      ? `Enter a whole number from ${k.min} to ${k.max}.`
      : null;
  }
  if (k.type === 'words') {
    const list = wordList(value);
    if (list.length > 100) return 'Up to 100 words.';
    if (list.some(w => w.length < 2 || w.length > 30)) return 'Each word has 2 to 30 characters.';
    return null;
  }
  if (k.type === 'head')
    return value === null || HEAD_KEY.test(String(value)) ? null : 'Choose a charge head.';
  return null;
}

export function SettingsScreen() {
  const { can } = useCommunityAccess();
  const toast = useToast();
  const [tick, setTick] = useState(0);
  const load = useLoad(() => communitySettingsService.rows(), tick);
  const heads = useLoad(() => billingSetupService.chargeHeads({ status: 'ACTIVE' }).catch(() => null), null);
  const rows = useMemo(() => new Map((load.data ?? []).map(r => [r.key, r])), [load.data]);
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<SettingChange[] | null>(null);
  const editable = can(COMMUNITY_PERMS.postsApprove);

  const valueOf = (k: string) => (k in draft ? draft[k] : rows.get(full(k))?.value);
  const canEditRow = (k: string) => editable && (rows.get(full(k))?.canEdit ?? false);
  const set = (k: string, v: unknown) => setDraft(d => ({ ...d, [k]: v }));
  const defs = SETTING_GROUPS.flatMap(g => g.defs);
  const changed = defs.filter(
    d => d.key in draft && rows.has(full(d.key)) && !same(draft[d.key], rows.get(full(d.key))!.value),
  );
  const problems = new Map(changed.map(d => [d.key, settingProblem(d, draft[d.key])]));
  const invalid = [...problems.values()].some(Boolean);

  const send = async (changes: SettingChange[], reason?: string) => {
    setBusy(true);
    setError(null);
    try {
      await communitySettingsService.save(changes, reason);
      toast.show('Settings saved');
      setDraft({});
      setAsking(null);
      setTick(t => t + 1);
    } catch (e) {
      setError(communityErrorText(e));
      if (isStale(e)) setTick(t => t + 1);
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (invalid || changed.length === 0) return;
    const changes: SettingChange[] = changed.map(d => {
      const row = rows.get(full(d.key))!;
      const v = draft[d.key];
      return { key: row.key, value: d.kind.type === 'int' ? Number(v) : v, version: row.version };
    });
    if (changed.some(d => rows.get(full(d.key))!.requiresReason)) setAsking(changes);
    else void send(changes);
  };

  const field = (d: Def, row: SettingItem | undefined) => {
    const v = valueOf(d.key);
    const disabled = !row || !canEditRow(d.key);
    const problem = problems.get(d.key) ?? undefined;
    const k = d.kind;
    switch (k.type) {
      case 'bool':
        return (
          <div className="mb-4">
            <Switch
              label={d.label}
              checked={v === true || v === 'true'}
              disabled={disabled}
              onChange={x => set(d.key, x)}
            />
          </div>
        );
      case 'enum':
        return (
          <Select
            label={d.label}
            value={String(v ?? '')}
            disabled={disabled}
            onChange={e => set(d.key, e.target.value)}
            options={k.options.map(([value, label]) => ({ value, label }))}
          />
        );
      case 'int':
        return (
          <Input
            label={d.label}
            type="number"
            min={k.min}
            max={k.max}
            value={v === undefined || v === null ? '' : String(v)}
            disabled={disabled}
            hint={`${k.min} to ${k.max}.${k.hint ? ` ${k.hint}` : ''}`}
            error={problem}
            onChange={e => set(d.key, e.target.value)}
          />
        );
      case 'head': {
        const list = heads.data;
        return list ? (
          <Select
            label={d.label}
            value={v ? String(v) : ''}
            disabled={disabled}
            error={problem}
            onChange={e => set(d.key, e.target.value || null)}
            options={[
              { value: '', label: 'Not set' },
              ...list.map(h => ({ value: h.key, label: `${h.name} (${h.key})` })),
            ]}
          />
        ) : (
          <Input
            label={`${d.label} (key)`}
            value={v ? String(v) : ''}
            disabled={disabled}
            error={problem}
            onChange={e => set(d.key, e.target.value.trim().toUpperCase() || null)}
          />
        );
      }
      case 'words': {
        const list = wordList(v);
        const add = () => {
          const w = word.trim().toLowerCase();
          if (w && !list.includes(w)) set(d.key, [...list, w]);
          setWord('');
        };
        return (
          <fieldset className="mb-4" aria-label={d.label}>
            <legend className="mb-1 text-[14px] font-semibold">{d.label}</legend>
            <p className="mb-2 text-[12.5px] text-muted">
              Posts with these words wait for approval. Up to 100 words of 2 to 30 characters.
            </p>
            <ul className="mb-2 flex flex-wrap gap-1.5" data-testid="blocked-words">
              {list.length === 0 && <li className="text-[13px] text-muted">No words yet.</li>}
              {list.map(w => (
                <li key={w}>
                  <Chip>
                    {w}
                    {!disabled && (
                      <button
                        type="button"
                        className="ml-1 font-bold"
                        aria-label={`Remove ${w}`}
                        onClick={() =>
                          set(
                            d.key,
                            list.filter(x => x !== w),
                          )
                        }
                      >
                        ×
                      </button>
                    )}
                  </Chip>
                </li>
              ))}
            </ul>
            {!disabled && (
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Input
                    label="Add a word"
                    value={word}
                    maxLength={30}
                    onChange={e => setWord(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        add();
                      }
                    }}
                  />
                </div>
                <Button className="mb-4" variant="glass" onClick={add}>
                  Add
                </Button>
              </div>
            )}
            {problem && <p className="text-[12.5px] font-medium text-bad">{problem}</p>}
          </fieldset>
        );
      }
    }
  };

  return (
    <AdminCommunityFrame section="settings">
      <ListState error={load.error} loading={load.loading} empty={false} onRetry={load.reload}>
        {!editable && (
          <Alert tone="info" className="mb-4">
            You can view these settings. Changing them needs the permission to approve community content.
          </Alert>
        )}
        <div className="grid items-start gap-4 min-[1000px]:grid-cols-2" data-testid="community-settings">
          {SETTING_GROUPS.map(g => (
            <Card key={g.title} title={g.title}>
              {g.defs.map(d => (
                <div key={d.key}>{field(d, rows.get(full(d.key)))}</div>
              ))}
            </Card>
          ))}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-[13px] font-medium text-bad">
            {error}
          </p>
        )}
        {editable && (
          <div className="sticky bottom-3 mt-4 flex justify-end gap-2">
            <Button variant="ghost" disabled={changed.length === 0 || busy} onClick={() => setDraft({})}>
              Discard
            </Button>
            <Button loading={busy} disabled={changed.length === 0 || invalid} onClick={save}>
              Save {changed.length > 0 ? `(${changed.length})` : ''}
            </Button>
          </div>
        )}
      </ListState>
      <ConfirmReason
        open={asking !== null}
        title="Why are you changing these settings?"
        confirmLabel="Save"
        variant="primary"
        maxLength={300}
        onCancel={() => setAsking(null)}
        onConfirm={reason => send(asking!, reason)}
      />
    </AdminCommunityFrame>
  );
}
