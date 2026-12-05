'use client';
import { useState } from 'react';
import { FormDialog, KV } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { ApiError } from '@/lib/apiClient';
import { rosterService } from '@/services/staff.roster';
import type { Shift, ShiftTemplate } from '@/types/staff';
import {
  CATEGORY_LABEL,
  SHIFT_ATTENDANCE_CHIP,
  SHIFT_STATUS_CHIP,
  fieldErrorsOf,
  staffError,
} from '../format';
import { PersonPicker, type PersonOption } from './PersonPicker';
import {
  addDaysIST,
  dateLabel,
  daysBetween,
  minutesOfDay,
  overnight,
  shiftMinutes,
  timeOk,
  todayIST,
  ymdOk,
} from './time';

/** A shift may be edited or cancelled while DRAFT or PUBLISHED and not yet over (BR-20-39). */
export const shiftEditable = (s: Shift, now = Date.now()) =>
  (s.status === 'DRAFT' || s.status === 'PUBLISHED') && new Date(s.endAt).getTime() > now;

/** Minutes from a fixed day, so shifts of different dates compare without time zones. */
const span = (dutyDate: string, start: string, end: string) => {
  const from = daysBetween('2000-01-01', dutyDate) * 1440 + minutesOfDay(start);
  return [from, from + shiftMinutes(start, end)] as const;
};
/** Shifts of the same staff member (not cancelled, not `selfId`) that overlap the times given. */
export function localClashes(
  shifts: Shift[],
  staffId: number,
  dutyDate: string,
  start: string,
  end: string,
  selfId?: number,
) {
  if (!ymdOk(dutyDate) || !timeOk(start) || !timeOk(end) || start === end) return [];
  const [a, b] = span(dutyDate, start, end);
  return shifts.filter(s => {
    if (s.staffId !== staffId || s.id === selfId || s.status === 'CANCELLED') return false;
    const [c, d] = span(s.dutyDate, s.startTime, s.endTime);
    return a < d && c < b;
  });
}
/** `errors[0].shiftIds` of a `409 SHIFT_OVERLAP`. */
export function overlapIds(e: unknown): number[] {
  if (!(e instanceof ApiError) || e.code !== 'SHIFT_OVERLAP' || !e.errors?.length) return [];
  return e.errors.flatMap(x => {
    const ids = (x as unknown as { shiftIds?: unknown }).shiftIds;
    return Array.isArray(ids) ? ids.map(Number).filter(Number.isFinite) : [];
  });
}

interface Draft {
  staffId: number | null;
  dutyDate: string;
  template: string;
  shiftName: string;
  startTime: string;
  endTime: string;
  postLabel: string;
  note: string;
  publish: boolean;
}

function check(d: Draft, today: string): Record<string, string> {
  const e: Record<string, string> = {};
  if (!d.staffId) e.staffId = 'Choose the staff member.';
  if (!ymdOk(d.dutyDate)) e.dutyDate = 'Pick the date.';
  else if (d.dutyDate < addDaysIST(today, -7) || d.dutyDate > addDaysIST(today, 92))
    e.dutyDate = 'Pick a date from 7 days ago to 92 days ahead.';
  const name = d.shiftName.trim();
  if (name.length < 2 || name.length > 40) e.shiftName = 'Use 2 to 40 characters.';
  if (!timeOk(d.startTime)) e.startTime = 'Enter the start time.';
  if (!timeOk(d.endTime)) e.endTime = 'Enter the end time.';
  else if (timeOk(d.startTime)) {
    const m = shiftMinutes(d.startTime, d.endTime);
    if (d.startTime === d.endTime || m < 60 || m > 960) e.endTime = 'A shift lasts 1 to 16 hours.';
  }
  if (d.postLabel.trim().length > 60) e.postLabel = 'Use at most 60 characters.';
  if (d.note.trim().length > 200) e.note = 'Use at most 200 characters.';
  return e;
}

type Props = {
  templates: ShiftTemplate[];
  /** Shifts on screen, for the overlap warning. */
  shifts: Shift[];
  people: PersonOption[];
  onClose: () => void;
  /** After a save; `conflicts` are shift ids the server named in `SHIFT_OVERLAP`. */
  onDone: () => void;
  onConflicts: (ids: number[]) => void;
  onCancelShift?: (s: Shift) => void;
} & ({ shift: Shift } | { shift?: undefined; staffId?: number | null; dutyDate?: string });

/** Add or edit shift (11.1 popover): template select from `staff.shiftTemplates`, overnight shifts, overlap check. */
export function ShiftDialog(props: Props) {
  const { templates, shifts, people, onClose, onDone, onConflicts, onCancelShift } = props;
  const editing = props.shift;
  const today = todayIST();
  const known = editing && templates.find(t => t.name === editing.shiftName);
  const first = templates[0];
  const [d, setD] = useState<Draft>(() =>
    editing
      ? {
          staffId: editing.staffId,
          dutyDate: editing.dutyDate,
          template: known ? known.name : '',
          shiftName: editing.shiftName,
          startTime: editing.startTime,
          endTime: editing.endTime,
          postLabel: editing.postLabel ?? '',
          note: editing.note ?? '',
          publish: false,
        }
      : {
          staffId: props.staffId ?? null,
          dutyDate: props.dutyDate ?? today,
          template: first?.name ?? '',
          shiftName: first?.name ?? '',
          startTime: first?.start ?? '',
          endTime: first?.end ?? '',
          postLabel: '',
          note: '',
          publish: false,
        },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (p: Partial<Draft>) => setD(x => ({ ...x, ...p }));
  const pickTemplate = (name: string) => {
    const t = templates.find(x => x.name === name);
    set(t ? { template: name, shiftName: t.name, startTime: t.start, endTime: t.end } : { template: '' });
  };
  const clashes = d.staffId
    ? localClashes(shifts, d.staffId, d.dutyDate, d.startTime, d.endTime, editing?.id)
    : [];

  const submit = async () => {
    const e = check(d, today);
    setErrors(e);
    if (Object.keys(e).length) return { error: '' };
    const body = {
      dutyDate: d.dutyDate,
      shiftName: d.shiftName.trim(),
      startTime: d.startTime,
      endTime: d.endTime,
      postLabel: d.postLabel.trim() || null,
      note: d.note.trim() || null,
    };
    try {
      if (editing) await rosterService.update(editing.id, { ...body, version: editing.version });
      else await rosterService.create([{ staffId: d.staffId!, ...body }], d.publish);
      onConflicts([]);
      return {
        message: editing
          ? 'Shift updated.'
          : d.publish
            ? 'Shift added and published.'
            : 'Shift added as a draft.',
      };
    } catch (err) {
      setErrors(
        Object.fromEntries(
          Object.entries(fieldErrorsOf(err)).map(([k, v]) => [k.replace(/^shifts\.\d+\./, ''), v]),
        ),
      );
      const ids = overlapIds(err);
      if (ids.length) onConflicts(ids);
      return {
        error: staffError(err) + (ids.length ? ' The clashing shifts are marked on the roster.' : ''),
      };
    }
  };

  return (
    <FormDialog
      title={editing ? `Edit shift · ${editing.staffName}` : 'Add shift'}
      description={
        editing?.status === 'PUBLISHED'
          ? 'The staff member is told about changes to a published shift.'
          : undefined
      }
      submitLabel={editing ? 'Save shift' : 'Add shift'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={submit}
      extra={
        clashes.length ? (
          <Alert tone="warn">
            Overlaps{' '}
            {clashes
              .map(s => `${s.shiftName} ${s.startTime}-${s.endTime} on ${dateLabel(s.dutyDate)}`)
              .join(', ')}
            .
          </Alert>
        ) : null
      }
    >
      {!editing && (
        <PersonPicker
          value={d.staffId}
          onChange={id => set({ staffId: id })}
          error={errors.staffId}
          fallback={people}
        />
      )}
      <Input
        label="Date"
        type="date"
        required
        value={d.dutyDate}
        min={addDaysIST(today, -7)}
        max={addDaysIST(today, 92)}
        onChange={e => set({ dutyDate: e.target.value })}
        error={errors.dutyDate}
      />
      <Select
        label="Template"
        value={d.template}
        onChange={e => pickTemplate(e.target.value)}
        options={[
          ...templates.map(t => ({ value: t.name, label: `${t.name} (${t.start}-${t.end})` })),
          { value: '', label: 'Custom times' },
        ]}
      />
      <Input
        label="Shift name"
        required
        maxLength={40}
        value={d.shiftName}
        onChange={e => set({ shiftName: e.target.value, template: '' })}
        error={errors.shiftName}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Starts"
          type="time"
          required
          value={d.startTime}
          onChange={e => set({ startTime: e.target.value, template: '' })}
          error={errors.startTime}
        />
        <Input
          label="Ends"
          type="time"
          required
          value={d.endTime}
          onChange={e => set({ endTime: e.target.value, template: '' })}
          error={errors.endTime}
          hint={
            timeOk(d.startTime) && timeOk(d.endTime) && overnight(d.startTime, d.endTime)
              ? 'Ends the next day.'
              : undefined
          }
        />
      </div>
      <Input
        label="Post"
        maxLength={60}
        value={d.postLabel}
        placeholder="Main gate"
        onChange={e => set({ postLabel: e.target.value })}
        error={errors.postLabel ?? errors.locationNodeId}
      />
      <Input
        label="Note"
        maxLength={200}
        value={d.note}
        onChange={e => set({ note: e.target.value })}
        error={errors.note}
      />
      {!editing && (
        <Checkbox
          label="Publish now (the staff member is told)"
          checked={d.publish}
          onChange={e => set({ publish: e.target.checked })}
        />
      )}
      {editing && onCancelShift && (
        <Button variant="danger-soft" size="sm" onClick={() => onCancelShift(editing)}>
          Cancel this shift
        </Button>
      )}
    </FormDialog>
  );
}

/** A shift that can no longer change (past, on leave or cancelled), or any shift for a read-only member. */
export function ShiftDetails({ shift, onClose }: { shift: Shift; onClose: () => void }) {
  const [label, tone] = SHIFT_STATUS_CHIP[shift.status];
  const att = shift.attendance ? SHIFT_ATTENDANCE_CHIP[shift.attendance] : null;
  return (
    <Modal
      open
      onClose={onClose}
      title={`${shift.shiftName} · ${shift.staffName}`}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <dl>
        <KV label="Date">{dateLabel(shift.dutyDate)}</KV>
        <KV label="Time">
          {shift.startTime}-{shift.endTime}
          {overnight(shift.startTime, shift.endTime) ? ' (next day)' : ''}
        </KV>
        {shift.category && <KV label="Category">{CATEGORY_LABEL[shift.category]}</KV>}
        {shift.postLabel && <KV label="Post">{shift.postLabel}</KV>}
        <KV label="Status">
          <Chip tone={tone}>{label}</Chip>
        </KV>
        {att && (
          <KV label="Attendance">
            <Chip tone={att[1]}>{att[0]}</Chip>
          </KV>
        )}
        {shift.note && <KV label="Note">{shift.note}</KV>}
        {shift.cancelReason && <KV label="Cancel reason">{shift.cancelReason}</KV>}
      </dl>
    </Modal>
  );
}
