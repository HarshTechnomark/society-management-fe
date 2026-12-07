'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { agendaService, meetingsService } from '@/services/governance.meetings';
import { pollsService } from '@/services/governance.polls';
import { societySetupService } from '@/services/society-setup.service';
import {
  PASS_RULES,
  POLL_AUDIENCES,
  RESULT_VISIBILITIES,
  type ChoiceType,
  type PassRule,
  type PollAudience,
  type PollDetail,
  type PollKind,
  type ResultVisibility,
  type VoteBasis,
} from '@/types/governance';
import {
  AUDIENCE_LABEL,
  MEETING_TYPE_SHORT,
  PASS_RULE_LABEL,
  POLL_STATUS_CHIP,
  VISIBILITY_LABEL,
  fieldErrorsOf,
  fieldLabel,
  governanceError,
  isPlanError,
  isStale,
  plainGovernanceError,
} from '../format';
import { useGovernanceCaps, useGovernanceSettings, usePollDetail } from '../hooks';
import { POLLS_HREF, pollHref } from './PollsScreen';
import {
  emptyPollForm,
  normalise,
  optionRow,
  pollBody,
  pollErrors,
  pollFormFrom,
  type OptionRow,
  type PollForm,
} from './pollForm';

/**
 * Spec 11.1 poll create wizard (`/admin/governance/polls/new`, `/:id/edit`, 8.6 POST / PATCH): question, options
 * with the abstain and pass option, who votes (audience, buildings, basis, dues rule when the plan has
 * `eligibility_rules`), ballot and results (anonymity, vote change, visibility, pass rule, minimum turnout), the
 * voting window in society time, FORMAL (`sealed_formal_voting`) and an AGM agenda item (`agm_e_voting_per_flat`).
 * Only a DRAFT can change; a FORMAL poll is locked after publish.
 */
export function PollEditorScreen({ pollId }: { pollId?: number }) {
  const load = usePollDetail(pollId ?? null);
  if (!pollId) return <Editor initial={null} />;
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Polls" />;
    return (
      <Page>
        <ErrorState
          error={plainGovernanceError(load.error)}
          notFoundAction={
            <Link href={POLLS_HREF} className="font-semibold text-navy">
              Back to polls
            </Link>
          }
          action={
            <Button size="sm" onClick={load.reload}>
              Try again
            </Button>
          }
        />
      </Page>
    );
  }
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  return <Editor key={`${load.data.id}-${load.data.version}`} initial={load.data} />;
}

const settingOf = (rows: { key: string; value: unknown }[] | null, key: string) =>
  rows?.find(r => r.key === key || r.key === `governance.${key}`)?.value;

function Editor({ initial }: { initial: PollDetail | null }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<PollForm>(() => (initial ? pollFormFrom(initial) : emptyPollForm()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const settings = useGovernanceSettings(caps.settings.read);
  const tenantsSetting = settingOf(settings.data, 'tenantsMayVote');
  const tenantsMayVote = typeof tenantsSetting === 'boolean' ? tenantsSetting : null;
  const defaultDues = Number(settingOf(settings.data, 'maxDuesPaise') ?? 0) || 0;
  const [someBuildings, setSomeBuildings] = useState(form.buildingIds.length > 0);
  const [withMeeting, setWithMeeting] = useState(form.meetingId != null);

  const canSave = initial ? caps.polls.edit : caps.polls.create;
  const formalLocked = !caps.polls.formal && form.pollKind !== 'FORMAL';

  if (initial && initial.status !== 'DRAFT')
    return (
      <Page>
        <PageHead title={initial.title} />
        <Alert tone="warn">
          This poll is {POLL_STATUS_CHIP[initial.status][0].toLowerCase()}, so it can no longer be edited
          {initial.pollKind === 'FORMAL' ? ' (a formal poll is locked once published)' : ''}.{' '}
          <Link href={pollHref(initial.id)} className="font-semibold underline">
            Open it
          </Link>
        </Alert>
      </Page>
    );

  const set = <K extends keyof PollForm>(k: K, v: PollForm[K]) => setForm(f => normalise({ ...f, [k]: v }));
  const setOption = (i: number, patch: Partial<OptionRow>) =>
    setForm(f =>
      normalise({
        ...f,
        options: f.options.map((o, j) => {
          if (j === i)
            return {
              ...o,
              ...patch,
              isPassOption: (patch.isPassOption ?? o.isPassOption) && !(patch.isAbstain ?? o.isAbstain),
            };
          return {
            ...o,
            // At most one abstain option and one pass option (BR-22-41).
            isAbstain: patch.isAbstain ? false : o.isAbstain,
            isPassOption: patch.isPassOption ? false : o.isPassOption,
          };
        }),
      }),
    );

  const save = async () => {
    const errs = pollErrors(form, { tenantsMayVote });
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const body = pollBody(form, { withEligibility: caps.polls.eligibility, editing: !!initial });
      const d = initial
        ? await pollsService.update(initial.id, { ...body, version: initial.version })
        : await pollsService.create(body);
      toast.show(initial ? 'Draft saved.' : 'Draft poll created. Check the voters, then publish it.');
      router.push(pollHref(d.id));
    } catch (e) {
      if (isStale(e)) setStale(true);
      setErrors(fieldErrorsOf(e));
      setServerError(governanceError(e));
    } finally {
      setBusy(false);
    }
  };

  const errorList = Object.entries(errors);
  const committee = form.audience === 'COMMITTEE';
  const formal = form.pollKind === 'FORMAL';
  const passOn = form.passRule !== 'NONE';

  return (
    <Page>
      <PageHead
        title={initial ? `Edit ${initial.title}` : 'New poll'}
        sub="Times are in society time. The server checks every rule again when you save and publish."
        actions={
          <Link
            href={initial ? pollHref(initial.id) : POLLS_HREF}
            className="text-[14px] font-semibold text-navy"
          >
            {initial ? 'Back to the poll' : 'Back to polls'}
          </Link>
        }
      />
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed this poll just now.{' '}
            <button type="button" className="font-semibold underline" onClick={() => router.refresh()}>
              Reload
            </button>
          </Alert>
        </div>
      )}
      {(serverError || errorList.length > 0) && (
        <div className="mb-4" data-testid="validation-summary">
          <Alert tone="bad">
            {serverError ?? 'Check these fields:'}
            {!serverError && (
              <ul className="mt-1 list-disc pl-5">
                {errorList.map(([k, m]) => (
                  <li key={k}>
                    {fieldLabel(k)}: {m}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        </div>
      )}

      <Card title="1. Question" className="mb-4">
        <Input
          label="Title"
          required
          value={form.title}
          maxLength={200}
          error={errors.title}
          placeholder="Upgrade the CCTV on the parking level?"
          onChange={e => set('title', e.target.value)}
        />
        <Textarea
          label="Description"
          value={form.description}
          maxLength={2000}
          error={errors.description}
          hint="Optional. Plain text, up to 2,000 characters."
          onChange={e => set('description', e.target.value)}
        />
        <Select
          label="Kind"
          value={form.pollKind}
          disabled={formalLocked}
          onChange={e => set('pollKind', e.target.value as PollKind)}
          options={[
            { value: 'INFORMAL', label: 'Informal poll' },
            { value: 'FORMAL', label: 'Formal sealed poll' },
          ]}
          hint={
            formalLocked
              ? 'Formal sealed polls are not part of your plan.'
              : formal
                ? 'Sealed: no live results, no vote change, re-authentication at casting when the society asks for it, and every field locks when published.'
                : 'Informal polls may show live results and allow a vote change on a named ballot.'
          }
        />
      </Card>

      <Card title="2. Options" sub="2 to 20 options with different labels." className="mb-4">
        <div className="grid gap-x-4 sm:grid-cols-3">
          <Select
            label="Choice"
            value={form.choiceType}
            disabled={passOn}
            onChange={e => set('choiceType', e.target.value as ChoiceType)}
            options={[
              { value: 'SINGLE', label: 'Pick one' },
              { value: 'MULTIPLE', label: 'Pick several' },
            ]}
            hint={passOn ? 'A pass rule needs a single choice.' : undefined}
          />
          {form.choiceType === 'MULTIPLE' && (
            <>
              <Input
                label="At least"
                inputMode="numeric"
                value={form.minChoices}
                error={errors.minChoices}
                onChange={e => set('minChoices', e.target.value)}
              />
              <Input
                label="At most"
                inputMode="numeric"
                value={form.maxChoices}
                error={errors.maxChoices}
                onChange={e => set('maxChoices', e.target.value)}
              />
            </>
          )}
        </div>
        {form.options.map((o, i) => (
          <fieldset key={o.key} aria-label={`Option ${i + 1}`} className="mb-3 rounded-2xl bg-white/40 p-3">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-[220px] flex-1">
                <Input
                  label={`Option ${i + 1}`}
                  required
                  value={o.label}
                  maxLength={200}
                  error={errors[`options.${i}.label`]}
                  onChange={e => setOption(i, { label: e.target.value })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-7">
                <Checkbox
                  className="!mb-0"
                  label="Abstain option"
                  checked={o.isAbstain}
                  onChange={e => setOption(i, { isAbstain: e.target.checked })}
                />
                {passOn && (
                  <label className="flex items-center gap-1.5 text-[14px]">
                    <input
                      type="radio"
                      name="pass-option"
                      disabled={o.isAbstain}
                      checked={o.isPassOption}
                      onChange={() => setOption(i, { isPassOption: true })}
                      aria-label={`Option ${i + 1} is the pass option`}
                    />
                    Pass option
                  </label>
                )}
                {form.options.length > 2 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={`Remove option ${i + 1}`}
                    onClick={() =>
                      set(
                        'options',
                        form.options.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
          </fieldset>
        ))}
        {errors.options && <p className="mb-2 text-[13px] font-medium text-bad">{errors.options}</p>}
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="glass"
            disabled={form.options.length >= 20}
            onClick={() => set('options', [...form.options, optionRow()])}
          >
            Add option
          </Button>
          {!form.options.some(o => o.isAbstain) && form.options.length < 20 && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => set('options', [...form.options, optionRow('Abstain', { isAbstain: true })])}
            >
              Add an abstain option
            </Button>
          )}
        </div>
      </Card>

      <Card title="3. Who votes" className="mb-4">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Select
            label="Audience"
            value={form.audience}
            error={errors.audience}
            onChange={e => {
              const a = e.target.value as PollAudience;
              if (a === 'COMMITTEE') setSomeBuildings(false);
              set('audience', a);
            }}
            options={POLL_AUDIENCES.map(a => ({ value: a, label: AUDIENCE_LABEL[a] }))}
            hint={
              form.audience === 'RESIDENTS'
                ? tenantsMayVote === false
                  ? undefined
                  : 'Tenants are on the roll only when the society lets tenants vote.'
                : committee
                  ? 'Seated committee members, one vote each.'
                  : 'Owners and co-owners of each flat.'
            }
          />
          <Select
            label="Vote basis"
            value={form.voteBasis}
            disabled={committee}
            onChange={e => set('voteBasis', e.target.value as VoteBasis)}
            options={[
              { value: 'UNIT', label: 'One vote per flat' },
              { value: 'MEMBER', label: 'One vote per member' },
            ]}
            hint={
              committee
                ? 'A committee poll votes per member.'
                : form.voteBasis === 'UNIT'
                  ? 'The first eligible person of the flat to vote casts it.'
                  : undefined
            }
          />
        </div>
        {!committee && (
          <Checkbox
            label="Only some buildings"
            checked={someBuildings}
            onChange={e => {
              setSomeBuildings(e.target.checked);
              if (!e.target.checked) set('buildingIds', []);
            }}
          />
        )}
        {!committee && someBuildings && (
          <BuildingPicker
            value={form.buildingIds}
            error={errors.buildingIds}
            onChange={ids => set('buildingIds', ids)}
          />
        )}
        {caps.polls.eligibility ? (
          <div className="mt-2 rounded-2xl bg-white/40 p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <span className="text-[14px] font-semibold">Only flats with dues cleared</span>
              <Switch
                label="Only flats with dues cleared"
                checked={form.duesCleared}
                onChange={v =>
                  setForm(f =>
                    normalise({
                      ...f,
                      duesCleared: v,
                      maxDues: v && !initial && f.maxDues === '0' ? String(defaultDues / 100) : f.maxDues,
                    }),
                  )
                }
              />
            </div>
            {form.duesCleared && (
              <Input
                label="Dues allowed (₹)"
                inputMode="decimal"
                value={form.maxDues}
                error={errors.eligibilityRules}
                onChange={e => set('maxDues', e.target.value)}
                hint="Flats owing more than this when the poll opens are not eligible. Voters see only the reason, never the amount."
              />
            )}
          </div>
        ) : (
          <p className="text-[12.5px] text-muted">Dues-based eligibility is not part of your plan.</p>
        )}
      </Card>

      <Card title="4. Ballot and results" className="mb-4">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Select
            label="Ballot"
            value={form.isAnonymous ? 'ANONYMOUS' : 'NAMED'}
            onChange={e => set('isAnonymous', e.target.value === 'ANONYMOUS')}
            options={[
              { value: 'NAMED', label: 'Named' },
              { value: 'ANONYMOUS', label: 'Anonymous' },
            ]}
            hint={
              form.isAnonymous
                ? 'Nobody, admins included, can see who chose what.'
                : 'The voter sees their own choice; named ballots can be exported by an approver.'
            }
          />
          <Select
            label="Results visible"
            value={form.resultVisibility}
            error={errors.resultVisibility}
            onChange={e => set('resultVisibility', e.target.value as ResultVisibility)}
            options={RESULT_VISIBILITIES.filter(v => !(formal && v === 'LIVE')).map(v => ({
              value: v,
              label: VISIBILITY_LABEL[v],
            }))}
          />
          <Select
            label="Pass rule"
            value={form.passRule}
            error={errors.passRule}
            onChange={e => set('passRule', e.target.value as PassRule)}
            options={PASS_RULES.map(r => ({ value: r, label: PASS_RULE_LABEL[r] }))}
            hint={passOn ? 'Mark the pass option above. Abstentions do not count.' : undefined}
          />
          <Input
            label="Minimum turnout (%)"
            inputMode="decimal"
            value={form.minParticipation}
            error={errors.minParticipationBp}
            onChange={e => set('minParticipation', e.target.value)}
            hint="Optional. Below this the poll closes as invalid and residents see only that."
          />
        </div>
        {!formal && !form.isAnonymous && (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-white/40 p-3">
            <span className="text-[14px] font-semibold">Voters may change their vote until close</span>
            <Switch
              label="Voters may change their vote until close"
              checked={form.allowVoteChange}
              onChange={v => set('allowVoteChange', v)}
            />
          </div>
        )}
        {errors.allowVoteChange && (
          <p className="mt-1 text-[13px] font-medium text-bad">{errors.allowVoteChange}</p>
        )}
      </Card>

      <Card title="5. Voting window" sub="Society time. Open for 1 hour to 60 days." className="mb-4">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Input
            label="Opens"
            type="datetime-local"
            required
            value={form.opensAt}
            error={errors.opensAt}
            onChange={e => set('opensAt', e.target.value)}
            hint="Publishing after this time opens the poll at once."
          />
          <Input
            label="Closes"
            type="datetime-local"
            required
            value={form.closesAt}
            error={errors.closesAt}
            onChange={e => set('closesAt', e.target.value)}
          />
        </div>
      </Card>

      {caps.polls.agenda && caps.meetings.read && (
        <Card title="6. AGM or SGM item" sub="Optional: residents vote on an agenda item." className="mb-4">
          <Checkbox
            label="Attach to a general meeting agenda item"
            checked={withMeeting}
            onChange={e => {
              setWithMeeting(e.target.checked);
              if (!e.target.checked) setForm(f => ({ ...f, meetingId: null, agendaItemId: null }));
            }}
          />
          {withMeeting && (
            <AgendaPicker
              pollId={initial?.id ?? null}
              meetingId={form.meetingId}
              agendaItemId={form.agendaItemId}
              error={errors.agendaItemId ?? errors.meetingId}
              onChange={(meetingId, agendaItemId) => setForm(f => ({ ...f, meetingId, agendaItemId }))}
            />
          )}
        </Card>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {canSave && (
          <Button loading={busy} onClick={save}>
            {initial ? 'Save draft' : 'Create draft'}
          </Button>
        )}
      </div>
      {!canSave && (
        <p className="mt-2 text-right text-[12.5px] text-muted">You can view this poll but not change it.</p>
      )}
    </Page>
  );
}

/** Buildings to limit the roll to (1 to 50). The list needs the society setup read; without it the poll is for all. */
function BuildingPicker({
  value,
  error,
  onChange,
}: {
  value: number[];
  error?: string;
  onChange: (ids: number[]) => void;
}) {
  const load = useLoad(
    () => societySetupService.buildings({ status: 'ACTIVE', limit: 100 }),
    'poll-buildings',
  );
  if (load.error)
    return (
      <p role="alert" className="mb-3 text-[13px] text-bad">
        The building list could not be loaded. Leave this off to include every building.
      </p>
    );
  if (load.loading || !load.data) return <div className="skeleton mb-3 h-10 w-full" />;
  return (
    <fieldset aria-label="Buildings" className="mb-3 flex flex-wrap gap-x-5">
      {load.data.items.map(b => (
        <Checkbox
          key={b.id}
          label={b.name}
          checked={value.includes(b.id)}
          onChange={e => onChange(e.target.checked ? [...value, b.id] : value.filter(x => x !== b.id))}
        />
      ))}
      {error && <p className="w-full text-[13px] font-medium text-bad">{error}</p>}
    </fieldset>
  );
}

/** An AGM / SGM that is not closed or cancelled, then one of its items that needs a resolution and has no poll. */
function AgendaPicker({
  pollId,
  meetingId,
  agendaItemId,
  error,
  onChange,
}: {
  pollId: number | null;
  meetingId: number | null;
  agendaItemId: number | null;
  error?: string;
  onChange: (meetingId: number | null, agendaItemId: number | null) => void;
}) {
  const meetings = useLoad(
    () =>
      meetingsService.list({
        meetingType: ['AGM', 'SGM'],
        status: ['DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'ADJOURNED'],
        limit: 50,
      }),
    'poll-agm-meetings',
  );
  const agenda = useLoad(
    () => (meetingId ? agendaService.get(meetingId) : Promise.resolve(null)),
    `poll-agenda-${meetingId}`,
  );
  if (meetings.error)
    return (
      <p role="alert" className="text-[13px] text-bad">
        {meetings.error instanceof ApiError
          ? governanceError(meetings.error)
          : 'Meetings could not be loaded.'}
      </p>
    );
  const items = (agenda.data?.items ?? []).filter(
    i => i.requiresResolution && (i.pollId == null || i.pollId === pollId),
  );
  return (
    <div className="grid gap-x-4 sm:grid-cols-2">
      <Select
        label="Meeting"
        value={meetingId ? String(meetingId) : ''}
        onChange={e => onChange(Number(e.target.value) || null, null)}
        options={[
          { value: '', label: meetings.loading ? 'Loading…' : 'Pick a meeting' },
          ...(meetings.data?.items ?? []).map(m => ({
            value: String(m.id),
            label: `${MEETING_TYPE_SHORT[m.meetingType]} · ${m.title}${m.meetingNo ? ` (${m.meetingNo})` : ''}`,
          })),
        ]}
        hint={
          meetings.data && meetings.data.items.length === 0
            ? 'No open annual or special general meeting.'
            : undefined
        }
      />
      <Select
        label="Agenda item"
        value={agendaItemId ? String(agendaItemId) : ''}
        disabled={!meetingId}
        error={error}
        onChange={e => onChange(meetingId, Number(e.target.value) || null)}
        options={[
          { value: '', label: agenda.loading && meetingId ? 'Loading…' : 'Pick an item' },
          ...items.map(i => ({ value: String(i.id), label: `${i.seq}. ${i.title}` })),
        ]}
        hint={
          meetingId && agenda.data && items.length === 0
            ? 'No item of this meeting needs a resolution without a poll already.'
            : agenda.error
              ? governanceError(agenda.error)
              : undefined
        }
      />
    </div>
  );
}
