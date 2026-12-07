'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { resolutionsService } from '@/services/governance.meetings';
import type {
  AgendaItem,
  Attendee,
  CastingVote,
  MeetingDetail,
  Quorum,
  ResolutionInput,
  ResolutionKind,
  VoteSource,
} from '@/types/governance';
import {
  RESOLUTION_KIND_LABEL,
  RESOLUTION_STATUS_CHIP,
  fieldErrorsOf,
  governanceError,
  resolutionOutcome,
} from '../format';
import { useGovernanceCaps, useGovernanceSettings } from '../hooks';
import { castingAllowed, count, settingOf, votesProblem } from '../resolutions/resolutionRules';

export interface ResolutionForm {
  agendaItemId: number | null;
  kind: ResolutionKind;
  text: string;
  proposer: number | null;
  seconder: number | null;
  source: VoteSource;
  votesFor: string;
  votesAgainst: string;
  votesAbstain: string;
  castingVote: CastingVote | null;
}

/** 8.4 checks before sending; `present` is the voting members present (null when unknown). */
export function resolutionErrors(
  f: ResolutionForm,
  present: number | null,
  pollId: number | null,
): Record<string, string> {
  const e: Record<string, string> = {};
  const t = f.text.trim();
  if (t.length < 10 || t.length > 4000) e.text = 'Enter 10 to 4,000 characters.';
  if (f.proposer && f.proposer === f.seconder) e.seconderAttendeeId = 'The seconder must be someone else.';
  if (f.source === 'POLL') {
    if (!pollId) e.voteSource = 'This agenda item has no poll.';
    return e;
  }
  const v = [count(f.votesFor), count(f.votesAgainst), count(f.votesAbstain)];
  if (v[0] == null) e.votesFor = 'Enter a whole number.';
  if (v[1] == null) e.votesAgainst = 'Enter a whole number.';
  if (v[2] == null) e.votesAbstain = 'Enter a whole number.';
  if (v.every(x => x != null)) {
    const p = votesProblem(v[0]!, v[1]!, v[2]!, present);
    if (p) e.votesFor = p;
  }
  return e;
}

export function resolutionBody(
  f: ResolutionForm,
  pollId: number | null,
  castingOk: boolean,
): ResolutionInput {
  const base: ResolutionInput = {
    agendaItemId: f.agendaItemId ?? undefined,
    resolutionKind: f.kind,
    text: f.text.trim(),
    proposerAttendeeId: f.proposer ?? undefined,
    seconderAttendeeId: f.seconder ?? undefined,
  };
  if (f.source === 'POLL') return { ...base, voteSource: 'POLL', pollId: pollId ?? undefined };
  return {
    ...base,
    voteSource: 'MANUAL',
    votesFor: count(f.votesFor) ?? 0,
    votesAgainst: count(f.votesAgainst) ?? 0,
    votesAbstain: count(f.votesAbstain) ?? 0,
    castingVote: castingOk && f.castingVote ? f.castingVote : undefined,
  };
}

/**
 * Run meeting › Record resolution (spec 11.1, 8.4): agenda item, kind, text, proposer and seconder from the people
 * present, counts with the BR-22-27 result preview (abstentions never count; the `specialMajority` setting), the
 * chair's casting vote on an ordinary committee tie (BR-22-28), or counts from the item's closed poll (BR-22-29).
 * The server needs quorum present (`422 QUORUM_NOT_REACHED`) and decides the result and number.
 */
export function RecordResolutionDrawer({
  meeting,
  items,
  present,
  quorum,
  itemId = null,
  onClose,
  onDone,
}: {
  meeting: MeetingDetail;
  items: AgendaItem[];
  /** People marked present with a vote (proposer and seconder picks). */
  present: Attendee[];
  quorum: Quorum | null;
  itemId?: number | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const caps = useGovernanceCaps();
  const toast = useToast();
  const settings = useGovernanceSettings();
  const special = settingOf(
    settings.data,
    'specialMajority',
    'TWO_THIRDS' as 'TWO_THIRDS' | 'THREE_QUARTERS',
  );
  const chairCasting = settingOf(settings.data, 'chairCastingVote', true);
  const first = items.find(i => i.id === itemId) ?? null;
  const [f, setF] = useState<ResolutionForm>({
    agendaItemId: first?.id ?? null,
    kind: first?.resolutionKind ?? 'ORDINARY',
    text: first?.draftResolutionText ?? '',
    proposer: null,
    seconder: null,
    source: 'MANUAL',
    votesFor: '',
    votesAgainst: '',
    votesAbstain: '',
    castingVote: null,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof ResolutionForm>(k: K, v: ResolutionForm[K]) => setF(x => ({ ...x, [k]: v }));

  const item = items.find(i => i.id === f.agendaItemId) ?? null;
  const pollId = item?.pollId ?? null;
  const vf = count(f.votesFor);
  const va = count(f.votesAgainst);
  const castingOk =
    vf != null && va != null && castingAllowed(meeting.meetingType, f.kind, vf, va, chairCasting);
  const noQuorum = quorum != null && !quorum.reached;
  const votingPresent = quorum?.presentCount ?? null;
  const vab = count(f.votesAbstain);
  // no "Result with these counts" while the counts are invalid (browser test bug 14)
  const countsBad = vf != null && va != null && vab != null && !!votesProblem(vf, va, vab, votingPresent);
  const preview =
    f.source === 'MANUAL' && vf != null && va != null && (vf > 0 || va > 0) && !countsBad
      ? resolutionOutcome(f.kind, { for: vf, against: va }, special, castingOk ? f.castingVote : null)
      : null;
  const people = present.filter(a => a.hasVote);

  const submit = async () => {
    const bad = resolutionErrors(f, votingPresent, pollId);
    setErrors(bad);
    setError(null);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      const r = await resolutionsService.record(meeting.id, resolutionBody(f, pollId, castingOk));
      toast.show(`${r.resolutionNo}: ${RESOLUTION_STATUS_CHIP[r.status][0].toLowerCase()}.`);
      onDone();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setError(governanceError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Drawer
      open
      onClose={onClose}
      size={640}
      title="Record a resolution"
      description="The number and the result are set when you record it."
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={noQuorum} onClick={submit}>
            Record resolution
          </Button>
        </div>
      }
    >
      {noQuorum && (
        <div className="mb-3">
          <Alert tone="warn">
            Quorum is not present ({quorum.presentCount} of {quorum.quorumRequired}), so a resolution cannot
            be recorded.
          </Alert>
        </div>
      )}
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Select
        label="Agenda item"
        value={f.agendaItemId ? String(f.agendaItemId) : ''}
        onChange={e => {
          const it = items.find(i => String(i.id) === e.target.value) ?? null;
          setF(x => ({
            ...x,
            agendaItemId: it?.id ?? null,
            kind: it?.resolutionKind ?? x.kind,
            text: it?.draftResolutionText && !x.text.trim() ? it.draftResolutionText : x.text,
            source: it?.pollId ? x.source : 'MANUAL',
          }));
        }}
        options={[
          { value: '', label: 'Not tied to an agenda item' },
          ...items.map(i => ({
            value: String(i.id),
            label: `${i.seq}. ${i.title}${i.resolutionId ? ' (has a resolution)' : ''}`,
          })),
        ]}
      />
      <Select
        label="Kind"
        value={f.kind}
        onChange={e => set('kind', e.target.value as ResolutionKind)}
        hint={
          f.kind === 'SPECIAL'
            ? `Passes with ${special === 'THREE_QUARTERS' ? 'three-quarters' : 'two-thirds'} of the votes cast.`
            : 'Passes with more votes for than against.'
        }
        options={(['ORDINARY', 'SPECIAL'] as const).map(k => ({ value: k, label: RESOLUTION_KIND_LABEL[k] }))}
      />
      <Textarea
        label="Resolution text"
        required
        rows={4}
        maxLength={4000}
        value={f.text}
        error={errors.text}
        onChange={e => set('text', e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Select
          label="Proposed by"
          value={f.proposer ? String(f.proposer) : ''}
          error={errors.proposerAttendeeId}
          onChange={e => set('proposer', Number(e.target.value) || null)}
          options={[
            { value: '', label: 'Not recorded' },
            ...people.map(a => ({
              value: String(a.id),
              label: a.unitLabel ? `${a.personName} (${a.unitLabel})` : a.personName,
            })),
          ]}
        />
        <Select
          label="Seconded by"
          value={f.seconder ? String(f.seconder) : ''}
          error={errors.seconderAttendeeId}
          onChange={e => set('seconder', Number(e.target.value) || null)}
          options={[
            { value: '', label: 'Not recorded' },
            ...people
              .filter(a => a.id !== f.proposer)
              .map(a => ({
                value: String(a.id),
                label: a.unitLabel ? `${a.personName} (${a.unitLabel})` : a.personName,
              })),
          ]}
        />
      </div>
      {pollId && caps.resolutions.fromPoll && (
        <Select
          label="Counts"
          value={f.source}
          error={errors.voteSource}
          onChange={e => set('source', e.target.value as VoteSource)}
          options={[
            { value: 'MANUAL', label: 'Counted at the meeting' },
            { value: 'POLL', label: 'From the closed poll of this item' },
          ]}
        />
      )}
      {f.source === 'MANUAL' ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Input
              label="For"
              inputMode="numeric"
              value={f.votesFor}
              error={errors.votesFor}
              onChange={e => set('votesFor', e.target.value)}
            />
            <Input
              label="Against"
              inputMode="numeric"
              value={f.votesAgainst}
              error={errors.votesAgainst}
              onChange={e => set('votesAgainst', e.target.value)}
            />
            <Input
              label="Abstain"
              inputMode="numeric"
              value={f.votesAbstain}
              error={errors.votesAbstain}
              onChange={e => set('votesAbstain', e.target.value)}
            />
          </div>
          {votingPresent != null && (
            <p className="mb-2 text-[12.5px] text-muted">
              {votingPresent} present can vote. Abstentions are not counted.
            </p>
          )}
          {castingOk && (
            <Select
              label="Chair’s casting vote (tie)"
              value={f.castingVote ?? ''}
              onChange={e => set('castingVote', (e.target.value || null) as CastingVote | null)}
              options={[
                { value: '', label: 'No casting vote' },
                { value: 'FOR', label: 'For' },
                { value: 'AGAINST', label: 'Against' },
              ]}
            />
          )}
          {preview && (
            <p className="text-[14px]" aria-live="polite" data-testid="resolution-preview">
              Result with these counts: <strong>{RESOLUTION_STATUS_CHIP[preview][0]}</strong>
            </p>
          )}
        </>
      ) : (
        <p className="text-[13.5px] text-muted">
          The counts are taken from the poll: the pass option is for, the abstain option abstains, the rest is
          against.
        </p>
      )}
    </Drawer>
  );
}
