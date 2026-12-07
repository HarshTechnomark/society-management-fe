'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FormDialog, KV } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { inr } from '@/lib/money';
import { resolutionsService } from '@/services/governance.meetings';
import {
  LINKED_ENTITY_TYPES,
  type CastingVote,
  type LinkedEntityType,
  type Resolution,
  type ResolutionPatch,
} from '@/types/governance';
import {
  LINKED_ENTITY_LABEL,
  RESOLUTION_KIND_LABEL,
  RESOLUTION_STATUS_CHIP,
  fieldErrorsOf,
  governanceError,
  resolutionOutcome,
} from '../format';
import { useGovernanceCaps, useGovernanceSettings } from '../hooks';
import { dateTime, meetingHref, useActions } from '../meetings/parts';
import { count, rupeesToPaise, settingOf, votesProblem } from './resolutionRules';

/** Editable until the minutes are approved (BR-22-25, BR-22-31); a withdrawn one stays as it is. */
export const resolutionEditable = (r: Pick<Resolution, 'isLocked' | 'status'>) =>
  !r.isLocked && r.status !== 'WITHDRAWN';

function EditDialog({ r, onClose, onDone }: { r: Resolution; onClose: () => void; onDone: () => void }) {
  const settings = useGovernanceSettings();
  const special = settingOf(
    settings.data,
    'specialMajority',
    'TWO_THIRDS' as 'TWO_THIRDS' | 'THREE_QUARTERS',
  );
  const [text, setText] = useState(r.text);
  const [vf, setVf] = useState(String(r.votesFor));
  const [va, setVa] = useState(String(r.votesAgainst));
  const [vab, setVab] = useState(String(r.votesAbstain));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const manual = r.voteSource === 'MANUAL';
  const f = count(vf);
  const a = count(va);
  const ab = count(vab);
  const preview =
    f != null && a != null
      ? resolutionOutcome(r.resolutionKind, { for: f, against: a }, special, r.castingVote)
      : null;
  return (
    <FormDialog
      title={`Edit ${r.resolutionNo}`}
      description="Changes are allowed until the minutes are approved. The result is worked out again."
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const t = text.trim();
        if (t.length < 10 || t.length > 4000) bad.text = 'Enter 10 to 4,000 characters.';
        if (manual) {
          if (f == null) bad.votesFor = 'Enter a whole number.';
          if (a == null) bad.votesAgainst = 'Enter a whole number.';
          if (ab == null) bad.votesAbstain = 'Enter a whole number.';
          const p = f != null && a != null && ab != null ? votesProblem(f, a, ab, r.votingPresent) : null;
          if (p) bad.votesFor = p;
        }
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        const body: ResolutionPatch = { version: r.version };
        if (t !== r.text) body.text = t;
        if (manual && f !== r.votesFor) body.votesFor = f!;
        if (manual && a !== r.votesAgainst) body.votesAgainst = a!;
        if (manual && ab !== r.votesAbstain) body.votesAbstain = ab!;
        try {
          const saved = await resolutionsService.update(r.id, body);
          return { message: `Saved. ${RESOLUTION_STATUS_CHIP[saved.status][0]}.` };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: governanceError(e) };
        }
      }}
    >
      <Textarea
        label="Resolution text"
        rows={4}
        maxLength={4000}
        value={text}
        error={errors.text}
        onChange={e => setText(e.target.value)}
      />
      {manual ? (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Input
              label="For"
              inputMode="numeric"
              value={vf}
              error={errors.votesFor}
              onChange={e => setVf(e.target.value)}
            />
            <Input
              label="Against"
              inputMode="numeric"
              value={va}
              error={errors.votesAgainst}
              onChange={e => setVa(e.target.value)}
            />
            <Input
              label="Abstain"
              inputMode="numeric"
              value={vab}
              error={errors.votesAbstain}
              onChange={e => setVab(e.target.value)}
            />
          </div>
          {preview && (
            <p className="text-[13.5px]" aria-live="polite">
              With these counts: <strong>{RESOLUTION_STATUS_CHIP[preview][0]}</strong>
            </p>
          )}
        </>
      ) : (
        <p className="text-[13.5px] text-muted">The counts come from the poll and cannot be edited here.</p>
      )}
    </FormDialog>
  );
}

function LinkDialog({ r, onClose, onDone }: { r: Resolution; onClose: () => void; onDone: () => void }) {
  const [type, setType] = useState<LinkedEntityType>(r.linkedEntityType ?? 'EXPENSE');
  const [id, setId] = useState(r.linkedEntityId ? String(r.linkedEntityId) : '');
  const [amount, setAmount] = useState(r.amountPaise != null ? String(r.amountPaise / 100) : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title={r.linkedEntityType ? 'Change the linked record' : 'Link a record'}
      description="The amount is what the resolution sanctions. It never moves money."
      submitLabel="Save link"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const n = Number(id);
        if (!/^\d+$/.test(id.trim()) || n < 1) bad.linkedEntityId = 'Enter the record number.';
        const paise = rupeesToPaise(amount);
        if (paise === null) bad.amountPaise = 'Enter an amount in rupees, such as 45000 or 45000.50.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await resolutionsService.link(r.id, {
            linkedEntityType: type,
            linkedEntityId: n,
            amountPaise: paise ?? undefined,
          });
          return { message: 'Record linked.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: governanceError(e) };
        }
      }}
    >
      <Select
        label="Record type"
        value={type}
        onChange={e => setType(e.target.value as LinkedEntityType)}
        options={LINKED_ENTITY_TYPES.map(t => ({ value: t, label: LINKED_ENTITY_LABEL[t] }))}
      />
      <Input
        label="Record number (id)"
        inputMode="numeric"
        value={id}
        error={errors.linkedEntityId}
        onChange={e => setId(e.target.value)}
      />
      <Input
        label="Sanctioned amount (₹, optional)"
        inputMode="decimal"
        value={amount}
        error={errors.amountPaise}
        onChange={e => setAmount(e.target.value)}
      />
    </FormDialog>
  );
}

const castingText = (c: CastingVote) =>
  c === 'FOR' ? 'Chair’s casting vote: for' : 'Chair’s casting vote: against';

/**
 * One resolution (register drawer and the meeting's Resolutions tab, spec 11.1): text, counts and result, proposer
 * and seconder, linked record; Edit and Withdraw until the lock (`409 RESOLUTION_LOCKED`), Link on a PASSED one.
 */
export function ResolutionDrawer({
  resolution: r,
  onClose,
  onChanged,
  showMeeting = true,
}: {
  resolution: Resolution | null;
  onClose: () => void;
  onChanged: () => void;
  showMeeting?: boolean;
}) {
  const caps = useGovernanceCaps();
  const [dialog, setDialog] = useState<'edit' | 'withdraw' | 'link' | null>(null);
  const act = useActions(onChanged);
  if (!r) return null;
  const [sl, st] = RESOLUTION_STATUS_CHIP[r.status];
  const editable = resolutionEditable(r);
  const done = () => (setDialog(null), onChanged());
  return (
    <Drawer
      open
      onClose={onClose}
      title={r.resolutionNo}
      description={`${RESOLUTION_KIND_LABEL[r.resolutionKind]} resolution · decided ${dateTime(r.decidedAt)}`}
      footer={
        editable && (caps.resolutions.edit || caps.resolutions.link) ? (
          <div className="flex flex-wrap justify-end gap-2">
            {caps.resolutions.edit && (
              <Button size="sm" variant="glass" onClick={() => setDialog('edit')}>
                Edit
              </Button>
            )}
            {r.status === 'PASSED' && caps.resolutions.link && (
              <Button size="sm" variant="glass" onClick={() => setDialog('link')}>
                {r.linkedEntityType ? 'Change link' : 'Link a record'}
              </Button>
            )}
            {r.status === 'PASSED' && caps.resolutions.edit && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog('withdraw')}>
                Withdraw
              </Button>
            )}
          </div>
        ) : undefined
      }
    >
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {r.isLocked && <Chip tone="neutral">Locked: minutes approved</Chip>}
        {r.voteSource === 'POLL' && <Chip tone="info">Counts from a poll</Chip>}
      </div>
      <p className="mb-4 whitespace-pre-line text-[14.5px]">{r.text}</p>
      {r.status === 'WITHDRAWN' && r.withdrawReason && (
        <div className="mb-3">
          <Alert tone="info">Withdrawn: {r.withdrawReason}</Alert>
        </div>
      )}
      <dl aria-label="Votes">
        <KV label="For">{r.votesFor}</KV>
        <KV label="Against">{r.votesAgainst}</KV>
        <KV label="Abstain (not counted)">{r.votesAbstain}</KV>
        <KV label="Could vote">{r.votingPresent}</KV>
        {r.castingVote && <KV label="Casting vote">{castingText(r.castingVote)}</KV>}
        {r.proposer && <KV label="Proposed by">{r.proposer.name}</KV>}
        {r.seconder && <KV label="Seconded by">{r.seconder.name}</KV>}
        {showMeeting && (
          <KV label="Meeting">
            <Link href={meetingHref(r.meetingId, 'resolutions')} className="text-navy">
              {r.meetingNo ?? r.meetingTitle ?? `Meeting ${r.meetingId}`}
            </Link>
          </KV>
        )}
        {r.linkedEntityType && (
          <KV label="Linked record">
            {LINKED_ENTITY_LABEL[r.linkedEntityType]} #{r.linkedEntityId}
            {r.amountPaise != null ? ` · ${inr(r.amountPaise)}` : ''}
          </KV>
        )}
      </dl>
      {dialog === 'edit' && <EditDialog r={r} onClose={() => setDialog(null)} onDone={done} />}
      {dialog === 'link' && <LinkDialog r={r} onClose={() => setDialog(null)} onDone={done} />}
      <ConfirmReason
        open={dialog === 'withdraw'}
        title={`Withdraw ${r.resolutionNo}`}
        description="The number stays used and the resolution shows as withdrawn in the register."
        confirmLabel="Withdraw"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'withdraw',
            () => resolutionsService.withdraw(r.id, { version: r.version, reason }),
            'Resolution withdrawn.',
          );
        }}
      />
    </Drawer>
  );
}
