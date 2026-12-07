'use client';
/**
 * Violation step dialogs (spec 8.9, BR-23-52 to BR-23-58): notice, response, hearing, decision (step-up), appeal,
 * appeal decision (step-up), waiver request and the REPORTED-only edit. Each returns the server's error in plain
 * words and keeps the dialog open; step-up (`401 REAUTH_REQUIRED`) is handled by the API client.
 */
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { inr } from '@/lib/money';
import { societyToday } from '@/services/documentsMappers';
import { violationsService } from '@/services/documents.rulebook';
import type { AppealVerdict, ViolationDecision, ViolationView } from '@/types/documents';
import { documentsError, fieldErrorsOf } from '../format';
import { addDays, localToIso, paiseToRupees, rupeesToPaise } from './parts';
import { FINE_CEILING_PAISE } from './ruleForm';

type Done = { onClose: () => void; onDone: () => void };
const len = (s: string, min: number, max: number) => s.trim().length >= min && s.trim().length <= max;
const fail = (e: unknown, set: (x: Record<string, string>) => void) => {
  set(fieldErrorsOf(e));
  return { error: documentsError(e) };
};

/** One text box with a length rule: the response (5-2000) and the appeal (10-2000), admin or resident. */
export function TextDialog({
  title,
  description,
  label,
  submitLabel,
  min,
  max,
  send,
  doneMessage,
  onClose,
  onDone,
}: Done & {
  title: string;
  description?: string;
  label: string;
  submitLabel: string;
  min: number;
  max: number;
  send: (text: string) => Promise<unknown>;
  doneMessage: string;
}) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title={title}
      description={description}
      submitLabel={submitLabel}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (!len(text, min, max)) {
          setErrors({ text: `Write ${min} to ${max} characters.` });
          return { error: '' };
        }
        setErrors({});
        try {
          await send(text.trim());
          return { message: doneMessage };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Textarea
        label={label}
        rows={5}
        maxLength={max}
        value={text}
        error={errors.text}
        onChange={e => setText(e.target.value)}
      />
    </FormDialog>
  );
}

export function NoticeDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  const today = societyToday();
  const [message, setMessage] = useState('');
  const [due, setDue] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Send a show-cause notice"
      description={`The residents of ${v.unitLabel} are told and asked to explain. The notice never names who reported it.`}
      submitLabel="Send notice"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (!len(message, 10, 2000)) bad.message = 'Write 10 to 2000 characters.';
        if (due && (due < addDays(today, 1) || due > addDays(today, 60)))
          bad.responseDueOn = 'Pick a date from tomorrow to 60 days ahead.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await violationsService.notice(v.id, {
            message: message.trim(),
            ...(due ? { responseDueOn: due } : {}),
          });
          return { message: 'Notice sent.' };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Textarea
        label="Notice"
        rows={5}
        maxLength={2000}
        value={message}
        error={errors.message}
        onChange={e => setMessage(e.target.value)}
      />
      <Input
        label="Reply by (optional)"
        type="date"
        min={addDays(today, 1)}
        max={addDays(today, 60)}
        value={due}
        error={errors.responseDueOn}
        hint="Left empty, the reply period of Documents settings applies."
        onChange={e => setDue(e.target.value)}
      />
    </FormDialog>
  );
}

export function HearingDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  const [at, setAt] = useState('');
  const [venue, setVenue] = useState(v.hearingVenue ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const again = v.status === 'HEARING_SCHEDULED';
  return (
    <FormDialog
      title={again ? 'Move the hearing' : 'Schedule a hearing'}
      description={`The residents of ${v.unitLabel} are told the time and place.`}
      submitLabel={again ? 'Move hearing' : 'Schedule hearing'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const iso = localToIso(at);
        const t = iso ? Date.parse(iso) : NaN;
        if (!iso || t <= Date.now() || t > Date.now() + 60 * 86_400_000)
          bad.hearingAt = 'Pick a time in the next 60 days.';
        if (venue.trim().length > 150) bad.hearingVenue = 'Use at most 150 characters.';
        setErrors(bad);
        if (Object.keys(bad).length || !iso) return { error: '' };
        try {
          await violationsService.hearing(v.id, {
            hearingAt: iso,
            ...(venue.trim() ? { hearingVenue: venue.trim() } : {}),
          });
          return { message: again ? 'Hearing moved.' : 'Hearing scheduled.' };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Input
        label="Hearing time"
        type="datetime-local"
        value={at}
        error={errors.hearingAt}
        onChange={e => setAt(e.target.value)}
      />
      <Input
        label="Where (optional)"
        maxLength={150}
        value={venue}
        error={errors.hearingVenue}
        onChange={e => setVenue(e.target.value)}
      />
    </FormDialog>
  );
}

const DECISION_OPTIONS: { value: ViolationDecision; label: string }[] = [
  { value: 'WARN', label: 'Warn the flat' },
  { value: 'FINE', label: 'Fine the flat' },
  { value: 'DISMISS', label: 'Dismiss (no breach)' },
];

/** BR-23-54 / 55: WARN, FINE (amount, a note when it differs from the suggestion) or DISMISS (reason 5-500). */
export function DecisionDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  // BR-23-55: an API that sends `suggestedOffenceNo` sends a null suggestion when the first offence is a warning.
  const warningOnly =
    v.rule.isFineable && v.suggestedOffenceNo !== undefined && v.suggestedFinePaise === null;
  const fineable = v.rule.isFineable && !warningOnly;
  const offenceNo = v.suggestedOffenceNo ?? v.offenceNo ?? 1;
  const [decision, setDecision] = useState<ViolationDecision>('WARN');
  const [amount, setAmount] = useState(paiseToRupees(v.suggestedFinePaise));
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const max = Math.min(v.rule.maxFinePaise || FINE_CEILING_PAISE, FINE_CEILING_PAISE);
  const paise = rupeesToPaise(amount);
  const differs = decision === 'FINE' && paise !== null && paise !== v.suggestedFinePaise;
  return (
    <FormDialog
      title="Decide this violation"
      description="You may be asked for a fresh code. You cannot decide a violation you reported."
      submitLabel="Record decision"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (decision === 'FINE' && (paise === null || paise < 100 || paise > max))
          bad.finePaise = `Enter an amount from ₹1 to ${inr(max)}.`;
        if (decision === 'DISMISS' && !len(note, 5, 500))
          bad.decisionNote = 'Give the reason in 5 to 500 characters.';
        else if (differs && !len(note, 10, 500))
          bad.decisionNote = 'Say why the fine differs from the suggestion (10 to 500 characters).';
        else if (note.trim().length > 500) bad.decisionNote = 'Use at most 500 characters.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await violationsService.decide(v.id, {
            version: v.version,
            decision,
            ...(decision === 'FINE' && paise !== null ? { finePaise: paise } : {}),
            ...(note.trim() ? { decisionNote: note.trim() } : {}),
          });
          return {
            message:
              decision === 'FINE'
                ? 'Fine levied. An invoice was raised for the flat.'
                : decision === 'WARN'
                  ? 'Warning issued.'
                  : 'Violation dismissed.',
          };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Select
        label="Decision"
        value={decision}
        onChange={e => setDecision(e.target.value as ViolationDecision)}
        options={DECISION_OPTIONS.filter(o => o.value !== 'FINE' || fineable)}
        hint={warningOnly ? 'A first offence gets a warning.' : undefined}
      />
      {decision === 'FINE' && (
        <Input
          label="Fine (₹)"
          inputMode="decimal"
          value={amount}
          error={errors.finePaise}
          hint={
            v.suggestedFinePaise != null
              ? `Suggested for offence ${offenceNo}: ${inr(v.suggestedFinePaise)}. Largest allowed: ${inr(max)}.`
              : `Largest allowed: ${inr(max)}.`
          }
          onChange={e => setAmount(e.target.value)}
        />
      )}
      <Textarea
        label={decision === 'DISMISS' ? 'Reason' : differs ? 'Why this amount' : 'Note (optional)'}
        rows={3}
        maxLength={500}
        value={note}
        error={errors.decisionNote}
        onChange={e => setNote(e.target.value)}
      />
    </FormDialog>
  );
}

/** BR-23-57: REJECT keeps the fine; ALLOW asks for a `FINE_WAIVER` approval for `waivePercent` (default 100). */
export function AppealDecisionDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  const [outcome, setOutcome] = useState<AppealVerdict>('REJECT');
  const [percent, setPercent] = useState('100');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Decide the appeal"
      description="You may be asked for a fresh code. The person who levied the fine cannot decide its appeal."
      submitLabel="Record decision"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const p = Number(percent);
        if (outcome === 'ALLOW' && (!/^\d{1,3}(\.\d{1,2})?$/.test(percent.trim()) || p < 0.01 || p > 100))
          bad.waivePercent = 'Enter 0.01 to 100.';
        if (note.trim().length > 500) bad.note = 'Use at most 500 characters.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await violationsService.appealDecision(v.id, {
            version: v.version,
            outcome,
            ...(outcome === 'ALLOW' ? { waivePercent: p } : {}),
            ...(note.trim() ? { note: note.trim() } : {}),
          });
          return {
            message:
              outcome === 'ALLOW'
                ? 'Appeal allowed. The waiver now waits for approval.'
                : 'Appeal rejected. The fine stands.',
          };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      {v.appealText && (
        <p className="mb-3 whitespace-pre-line rounded-[14px] bg-white/50 p-3 text-[14px]">{v.appealText}</p>
      )}
      <Select
        label="Outcome"
        value={outcome}
        onChange={e => setOutcome(e.target.value as AppealVerdict)}
        options={[
          { value: 'REJECT', label: 'Reject: the fine stands' },
          { value: 'ALLOW', label: 'Allow: waive the fine (needs approval)' },
        ]}
      />
      {outcome === 'ALLOW' && (
        <Input
          label="Waive (%)"
          inputMode="decimal"
          value={percent}
          error={errors.waivePercent}
          onChange={e => setPercent(e.target.value)}
        />
      )}
      <Textarea
        label="Note (optional)"
        rows={3}
        maxLength={500}
        value={note}
        error={errors.note}
        onChange={e => setNote(e.target.value)}
      />
    </FormDialog>
  );
}

/** BR-23-58: part or all of a fine (up to what is left), with a reason; module 14 approves it. */
export function WaiveDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  const left = Math.max(0, 100 - Number(v.waivedPercent ?? 0));
  const [percent, setPercent] = useState(String(Number(left.toFixed(2))));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Ask to waive the fine"
      description={`Fine ${inr(v.finePaise)}${v.waivedPaise ? `, ${inr(v.waivedPaise)} waived already` : ''}. Someone else approves the waiver.`}
      submitLabel="Ask for approval"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const p = Number(percent);
        if (!/^\d{1,3}(\.\d{1,2})?$/.test(percent.trim()) || p < 0.01 || p > left)
          bad.waivePercent = `Enter 0.01 to ${Number(left.toFixed(2))}.`;
        if (!len(reason, 10, 500)) bad.reason = 'Give the reason in 10 to 500 characters.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await violationsService.waive(v.id, { waivePercent: p, reason: reason.trim() });
          return { message: 'Waiver sent for approval.' };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Input
        label="Waive (%)"
        inputMode="decimal"
        value={percent}
        error={errors.waivePercent}
        onChange={e => setPercent(e.target.value)}
      />
      <Textarea
        label="Reason"
        rows={3}
        maxLength={500}
        value={reason}
        error={errors.reason}
        onChange={e => setReason(e.target.value)}
      />
    </FormDialog>
  );
}

/** BR-23-50: description and place, while REPORTED. */
export function EditViolationDialog({ v, onClose, onDone }: Done & { v: ViolationView }) {
  const [description, setDescription] = useState(v.description);
  const [location, setLocation] = useState(v.location ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  return (
    <FormDialog
      title="Edit the report"
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (!len(description, 10, 1000)) bad.description = 'Describe it in 10 to 1000 characters.';
        if (location.trim().length > 150) bad.location = 'Use at most 150 characters.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          await violationsService.update(v.id, {
            version: v.version,
            description: description.trim(),
            location: location.trim() || null,
          });
          return { message: 'Report saved.' };
        } catch (e) {
          return fail(e, setErrors);
        }
      }}
    >
      <Textarea
        label="What happened"
        rows={4}
        maxLength={1000}
        value={description}
        error={errors.description}
        onChange={e => setDescription(e.target.value)}
      />
      <Input
        label="Where (optional)"
        maxLength={150}
        value={location}
        error={errors.location}
        onChange={e => setLocation(e.target.value)}
      />
    </FormDialog>
  );
}
