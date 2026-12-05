'use client';
import { useState } from 'react';
import { FormDialog, Segments } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { attendanceService } from '@/services/staff.roster';
import type { PersonType, Visit } from '@/types/staff';
import { attempt, reasonProblem } from '../roster/forms';
import { PersonPicker } from '../roster/PersonPicker';
import { dateLabel, isoToLocalIST, localISTToIso, timeIST } from '../roster/time';

const DAY = 86_400_000;

/** BR-20-40: in before out, out not in the future, at most 24 hours, in within the last 62 days. */
export function visitTimesProblem(inAt: string | null, outAt: string | null, now = Date.now()) {
  const e: Record<string, string> = {};
  const a = inAt ? new Date(inAt).getTime() : NaN;
  if (!inAt) e.inAt = 'Enter the time in.';
  else if (a < now - 62 * DAY) e.inAt = 'The time in must be within the last 62 days.';
  if (outAt === null) return e;
  if (!outAt) e.outAt = 'Enter the time out.';
  if (!inAt || !outAt) return e;
  const b = new Date(outAt).getTime();
  if (b <= a) e.outAt = 'The time out must be after the time in.';
  else if (b > now) e.outAt = 'The time out cannot be in the future.';
  else if (b - a > DAY) e.outAt = 'A visit lasts at most 24 hours.';
  return e;
}

/** Add visit (manual regularisation, 8.17 POST /staff/attendance/visits): method MANUAL, reason 5–200. */
export function AddVisitDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [personType, setPersonType] = useState<PersonType>('STAFF');
  const [personId, setPersonId] = useState<number | null>(null);
  const [inAt, setInAt] = useState('');
  const [outAt, setOutAt] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async () => {
    const a = localISTToIso(inAt);
    const b = localISTToIso(outAt);
    const e = visitTimesProblem(a, b ?? '');
    if (!personId) e.personId = 'Choose the person.';
    const r = reasonProblem(reason);
    if (r) e.reason = r;
    setErrors(e);
    if (Object.keys(e).length) return { error: '' };
    return attempt(
      () =>
        attendanceService.addVisit({
          personType,
          personId: personId!,
          inAt: a!,
          outAt: b!,
          reason: reason.trim(),
        }),
      'Visit added.',
      setErrors,
    );
  };

  return (
    <FormDialog
      title="Add visit"
      description="Record a visit the gate missed. Times are India time."
      submitLabel="Add visit"
      onClose={onClose}
      onDone={onDone}
      onSubmit={submit}
    >
      <Segments
        label="Person type"
        value={personType}
        onChange={t => {
          setPersonType(t);
          setPersonId(null);
        }}
        options={[
          { key: 'STAFF', label: 'Society staff' },
          { key: 'HELP', label: 'Domestic help' },
        ]}
      />
      <PersonPicker
        key={personType}
        personType={personType}
        value={personId}
        onChange={setPersonId}
        error={errors.personId}
      />
      <div className="grid grid-cols-2 gap-3 max-[520px]:grid-cols-1">
        <Input
          label="Time in"
          type="datetime-local"
          required
          value={inAt}
          onChange={e => setInAt(e.target.value)}
          error={errors.inAt}
        />
        <Input
          label="Time out"
          type="datetime-local"
          required
          value={outAt}
          onChange={e => setOutAt(e.target.value)}
          error={errors.outAt}
        />
      </div>
      <Input
        label="Reason"
        required
        maxLength={200}
        value={reason}
        onChange={e => setReason(e.target.value)}
        error={errors.reason}
        hint="5 to 200 characters. Kept in the audit log."
      />
    </FormDialog>
  );
}

/** Correct visit (8.17 PATCH /visits/:id): new in / out time with a reason; an open visit may get its out time. */
export function CorrectVisitDialog({
  visit,
  onClose,
  onDone,
}: {
  visit: Visit;
  onClose: () => void;
  onDone: () => void;
}) {
  const [inAt, setInAt] = useState(isoToLocalIST(visit.inAt));
  const [outAt, setOutAt] = useState(visit.missingExit ? '' : isoToLocalIST(visit.outAt));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async () => {
    const a = localISTToIso(inAt);
    const b = outAt ? localISTToIso(outAt) : null;
    const inChanged = a !== null && a !== new Date(visit.inAt).toISOString();
    const outChanged =
      b !== null && (!visit.outAt || b !== new Date(visit.outAt).toISOString() || visit.missingExit);
    const e = visitTimesProblem(a, b);
    if (outAt && !b) e.outAt = 'Enter the time out.';
    const r = reasonProblem(reason);
    if (r) e.reason = r;
    if (!Object.keys(e).length && !inChanged && !outChanged) e.inAt = 'Change the time in or the time out.';
    setErrors(e);
    if (Object.keys(e).length) return { error: '' };
    return attempt(
      () =>
        attendanceService.correctVisit(visit.id, {
          ...(inChanged ? { inAt: a! } : {}),
          ...(outChanged ? { outAt: b! } : {}),
          reason: reason.trim(),
          version: visit.version,
        }),
      'Visit corrected.',
      setErrors,
    );
  };

  return (
    <FormDialog
      title={`Correct visit · ${visit.name}`}
      description={`${dateLabel(visit.workDate)}, in ${timeIST(visit.inAt)}${visit.outAt ? `, out ${timeIST(visit.outAt)}` : ', still inside'}${visit.missingExit ? ' (exit missing)' : ''}. Times are India time.`}
      submitLabel="Save correction"
      onClose={onClose}
      onDone={onDone}
      onSubmit={submit}
    >
      <div className="grid grid-cols-2 gap-3 max-[520px]:grid-cols-1">
        <Input
          label="Time in"
          type="datetime-local"
          required
          value={inAt}
          onChange={e => setInAt(e.target.value)}
          error={errors.inAt}
        />
        <Input
          label="Time out"
          type="datetime-local"
          value={outAt}
          onChange={e => setOutAt(e.target.value)}
          error={errors.outAt}
          hint={visit.missingExit ? 'The exit was not recorded; enter the real time out.' : undefined}
        />
      </div>
      <Input
        label="Reason"
        required
        maxLength={200}
        value={reason}
        onChange={e => setReason(e.target.value)}
        error={errors.reason}
        hint="5 to 200 characters. Kept in the audit log."
      />
    </FormDialog>
  );
}
