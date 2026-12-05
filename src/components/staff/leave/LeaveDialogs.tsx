'use client';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { leaveService } from '@/services/staff.roster';
import { STAFF_LEAVE_TYPES, type Leave, type StaffLeaveType } from '@/types/staff';
import { LEAVE_TYPE_LABEL } from '../format';
import { attempt, reasonProblem } from '../roster/forms';
import { PersonPicker } from '../roster/PersonPicker';
import { addDaysIST, dateLabel, daysBetween, todayIST, ymdOk } from '../roster/time';

/** BR-20-41 for an admin entry: from ≤ to, at most 60 days, from no earlier than 31 days ago, half day on one day. */
export function leaveProblem(fromDate: string, toDate: string, isHalfDay: boolean, today = todayIST()) {
  const e: Record<string, string> = {};
  if (!ymdOk(fromDate)) e.fromDate = 'Pick the first day.';
  else if (fromDate < addDaysIST(today, -31)) e.fromDate = 'The first day can be at most 31 days ago.';
  if (!ymdOk(toDate)) e.toDate = 'Pick the last day.';
  if (e.fromDate || e.toDate) return e;
  if (toDate < fromDate) e.toDate = 'The last day must be on or after the first day.';
  else if (daysBetween(fromDate, toDate) + 1 > 60) e.toDate = 'Leave can be at most 60 days.';
  if (isHalfDay && fromDate !== toDate) e.isHalfDay = 'A half day is for one day only.';
  return e;
}

/** Calendar days of the leave ("0.5" for a half day), as the API counts them. */
export const leaveDaysOf = (fromDate: string, toDate: string, isHalfDay: boolean) =>
  ymdOk(fromDate) && ymdOk(toDate) && toDate >= fromDate
    ? isHalfDay && fromDate === toDate
      ? 0.5
      : daysBetween(fromDate, toDate) + 1
    : 0;

/** Add leave (8.18 POST /staff/leave): an admin entry, optionally approved at once (`approveNow`). */
export function AddLeaveDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const today = todayIST();
  const [staffId, setStaffId] = useState<number | null>(null);
  const [leaveType, setLeaveType] = useState<StaffLeaveType>('CASUAL');
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [isHalfDay, setHalfDay] = useState(false);
  const [reason, setReason] = useState('');
  const [approveNow, setApproveNow] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const days = leaveDaysOf(fromDate, toDate, isHalfDay);

  const submit = async () => {
    const e = leaveProblem(fromDate, toDate, isHalfDay, today);
    if (!staffId) e.staffId = 'Choose the staff member.';
    if (reason.trim().length > 300) e.reason = 'Use at most 300 characters.';
    setErrors(e);
    if (Object.keys(e).length) return { error: '' };
    return attempt(
      () =>
        leaveService.create({
          staffId: staffId!,
          leaveType,
          fromDate,
          toDate,
          isHalfDay,
          reason: reason.trim() || null,
          approveNow,
        }),
      approveNow ? 'Leave added and approved.' : 'Leave added. It waits for approval.',
      setErrors,
    );
  };

  return (
    <FormDialog title="Add leave" submitLabel="Add leave" onClose={onClose} onDone={onDone} onSubmit={submit}>
      <PersonPicker value={staffId} onChange={setStaffId} error={errors.staffId} />
      <Select
        label="Leave type"
        value={leaveType}
        onChange={e => setLeaveType(e.target.value as StaffLeaveType)}
        options={STAFF_LEAVE_TYPES.map(t => ({ value: t, label: LEAVE_TYPE_LABEL[t] }))}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="First day"
          type="date"
          required
          min={addDaysIST(today, -31)}
          value={fromDate}
          onChange={e => {
            setFromDate(e.target.value);
            if (toDate < e.target.value) setToDate(e.target.value);
          }}
          error={errors.fromDate ?? errors.leaveFrom}
        />
        <Input
          label="Last day"
          type="date"
          required
          min={fromDate}
          value={toDate}
          onChange={e => setToDate(e.target.value)}
          error={errors.toDate ?? errors.leaveTo}
        />
      </div>
      <Checkbox
        label="Half day"
        checked={isHalfDay}
        disabled={fromDate !== toDate}
        onChange={e => setHalfDay(e.target.checked)}
        error={errors.isHalfDay}
      />
      <Input
        label="Reason (optional)"
        maxLength={300}
        value={reason}
        onChange={e => setReason(e.target.value)}
        error={errors.reason}
      />
      <Checkbox
        label="Approve now (shifts on these days are marked on leave)"
        checked={approveNow}
        onChange={e => setApproveNow(e.target.checked)}
      />
      {days > 0 && (
        <p className="text-[13.5px] text-muted" role="status">
          {days} {days === 1 ? 'day' : 'days'} of leave.
        </p>
      )}
    </FormDialog>
  );
}

/** Approve (note optional, 0–300) or Reject (note 5–300) a PENDING leave (8.18, BR-20-42 maker-checker). */
export function DecideLeaveDialog({
  leave,
  decision,
  onClose,
  onDone,
}: {
  leave: Leave;
  decision: 'approve' | 'reject';
  onClose: () => void;
  onDone: () => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const approve = decision === 'approve';
  const range = `${dateLabel(leave.leaveFrom)}${leave.leaveTo !== leave.leaveFrom ? ` to ${dateLabel(leave.leaveTo)}` : ''}`;

  const submit = async () => {
    const problem = approve
      ? note.trim().length > 300
        ? 'Use at most 300 characters.'
        : null
      : reasonProblem(note, 5, 300);
    setError(problem);
    if (problem) return { error: '' };
    return attempt(
      () =>
        approve
          ? leaveService.approve(leave.id, {
              ...(note.trim() ? { note: note.trim() } : {}),
              version: leave.version,
            })
          : leaveService.reject(leave.id, { note: note.trim(), version: leave.version }),
      approve ? 'Leave approved.' : 'Leave rejected.',
      f => f.note && setError(f.note),
    );
  };

  return (
    <FormDialog
      title={`${approve ? 'Approve' : 'Reject'} leave of ${leave.name}?`}
      description={
        approve
          ? `${range}. ${leave.affectedShifts ? `${leave.affectedShifts} ${leave.affectedShifts === 1 ? 'shift' : 'shifts'} on these days will be marked on leave.` : 'No shifts are planned on these days.'}`
          : `${range}. ${leave.name} is told the reason.`
      }
      submitLabel={approve ? 'Approve' : 'Reject'}
      variant={approve ? 'primary' : 'danger'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={submit}
    >
      <Input
        label={approve ? 'Note (optional)' : 'Note'}
        required={!approve}
        maxLength={300}
        value={note}
        onChange={e => setNote(e.target.value)}
        error={error}
        hint={approve ? 'Up to 300 characters.' : '5 to 300 characters.'}
      />
    </FormDialog>
  );
}
