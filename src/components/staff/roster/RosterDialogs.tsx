'use client';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { plural } from '@/lib/plural';
import { rosterService } from '@/services/staff.roster';
import type { GenerateResult, Shift } from '@/types/staff';
import { staffError } from '../format';
import { overlapIds } from './ShiftDialog';
import { addDaysIST, dateLabel, todayIST } from './time';

const range = (from: string, to: string) => `${dateLabel(from)} to ${dateLabel(to)}`;

/** Generate week (BR-20-46): DRAFT shifts from default shifts, from today at the earliest. */
export function GenerateDialog({
  weekStart,
  onClose,
  onDone,
}: {
  weekStart: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayIST();
  const fromDate = weekStart < today ? today : weekStart;
  const toDate = addDaysIST(weekStart, 6);
  const past = toDate < today;
  const [skipHolidays, setSkipHolidays] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<GenerateResult | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      setResult(await rosterService.generate({ fromDate, toDate, skipHolidays }));
    } catch (e) {
      setError(staffError(e));
    } finally {
      setBusy(false);
    }
  };
  const s = result?.skipped;
  return (
    <Modal
      open
      onClose={result ? onDone : onClose}
      title="Generate week"
      description={`Draft shifts from each active staff member's default shift, ${range(fromDate, toDate)}.`}
      footer={
        result ? (
          <Button onClick={onDone}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button loading={busy} disabled={past} onClick={run}>
              Generate
            </Button>
          </>
        )
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      {past && <Alert tone="warn">This week is over. Pick this week or a later one.</Alert>}
      {result ? (
        <div role="status">
          <p className="mb-2 text-[15px] font-semibold">{plural(result.created, 'draft shift')} created.</p>
          <ul className="list-disc pl-5 text-[14px] text-muted">
            <li>Weekly off: {s!.weeklyOff}</li>
            <li>On leave: {s!.onLeave}</li>
            <li>Already had a shift: {s!.existing}</li>
            <li>Holiday: {s!.holiday}</li>
            <li>No default shift: {s!.noDefault}</li>
          </ul>
          <p className="mt-3 text-[13.5px] text-muted">Check the drafts, then publish the week.</p>
        </div>
      ) : (
        <>
          <p className="mb-3 text-[14px] text-muted">
            Weekly offs, approved leave and days that already have a shift are skipped.
          </p>
          <Checkbox
            label="Skip society holidays"
            checked={skipHolidays}
            onChange={e => setSkipHolidays(e.target.checked)}
          />
        </>
      )}
    </Modal>
  );
}

/** Publish week (BR-20-47): every DRAFT shift of the week becomes PUBLISHED; each staff login gets one notice. */
export function PublishDialog({
  weekStart,
  drafts,
  onClose,
  onDone,
}: {
  weekStart: string;
  drafts: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const toDate = addDaysIST(weekStart, 6);
  return (
    <FormDialog
      title="Publish week"
      description={`${plural(drafts, 'draft shift')} from ${range(weekStart, toDate)} will be published. Staff with a login are told.`}
      submitLabel="Publish"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        try {
          const r = await rosterService.publish({ fromDate: weekStart, toDate });
          return { message: `${plural(r.published, 'shift')} published.` };
        } catch (e) {
          return { error: staffError(e) };
        }
      }}
    >
      <span />
    </FormDialog>
  );
}

/** Copy the week's shifts to the next week as drafts, in one all-or-nothing request (8.16, 1–200 rows). */
export function CopyWeekDialog({
  weekStart,
  shifts,
  onClose,
  onDone,
  onConflicts,
}: {
  weekStart: string;
  shifts: Shift[];
  onClose: () => void;
  /** Called with the next week's Monday. */
  onDone: (nextWeek: string) => void;
  onConflicts: (ids: number[]) => void;
}) {
  const toast = useToast();
  const rows = shifts.filter(s => s.status !== 'CANCELLED');
  const next = addDaysIST(weekStart, 7);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<string[]>([]);
  const tooMany = rows.length > 200;

  const run = async () => {
    setBusy(true);
    setError(null);
    setRowErrors([]);
    try {
      const r = await rosterService.create(
        rows.map(s => ({
          staffId: s.staffId,
          dutyDate: addDaysIST(s.dutyDate, 7),
          shiftName: s.shiftName,
          startTime: s.startTime,
          endTime: s.endTime,
          locationNodeId: s.locationNodeId,
          postLabel: s.postLabel,
          note: s.note,
        })),
      );
      toast.show(`${plural(r.created, 'draft shift')} copied to the week of ${dateLabel(next)}.`);
      onDone(next);
    } catch (e) {
      setError(staffError(e));
      const ids = overlapIds(e);
      if (ids.length) onConflicts(ids);
      const errs = e instanceof ApiError ? (e.errors ?? []) : [];
      setRowErrors(
        errs.flatMap(x => {
          const m = /^shifts\.(\d+)\./.exec(x.field ?? '');
          const s = m ? rows[Number(m[1])] : undefined;
          return s ? [`${s.staffName}, ${dateLabel(addDaysIST(s.dutyDate, 7))}: ${x.message}`] : [];
        }),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Copy to next week"
      description={`${plural(rows.length, 'shift')} of this week will be added as drafts to ${range(next, addDaysIST(next, 6))}.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={!rows.length || tooMany} onClick={run}>
            Copy shifts
          </Button>
        </>
      }
    >
      {error && <Alert tone="bad">{error}</Alert>}
      {rowErrors.length > 0 && (
        <ul className="mb-3 list-disc pl-5 text-[13.5px] text-bad">
          {rowErrors.map(r => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {tooMany && (
        <Alert tone="warn">At most 200 shifts can be copied at once. Filter by category first.</Alert>
      )}
      {!rows.length && <p className="text-[14px] text-muted">There are no shifts to copy this week.</p>}
      <p className="text-[13.5px] text-muted">
        Nothing is copied if any shift clashes; fix the clash and try again.
      </p>
    </Modal>
  );
}
