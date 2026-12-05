'use client';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { attendanceService } from '@/services/staff.roster';
import type { ExportInput } from '@/types/staff';
import { attempt } from '../roster/forms';
import { monthIST, monthLabel } from '../roster/time';

/**
 * Export attendance (spec 11.1 page head action and Attendance tab, US-20-11, 8.17 exports): month, CSV or XLSX,
 * optional visit sheet. `202 { jobId }`; the file arrives by the `staff.attendance_export_ready` notification.
 * Callers show it only with `useStaffCaps().attendance.export` (`staff.attendance.export` + `staff.payroll_ready_export`).
 */
export function ExportAttendanceDialog({
  open,
  onClose,
  month: initialMonth,
}: {
  open: boolean;
  onClose: () => void;
  /** `YYYY-MM` to start with; the current month by default. */
  month?: string;
}) {
  if (!open) return null;
  return <Inner onClose={onClose} initialMonth={initialMonth} />;
}

function Inner({ onClose, initialMonth }: { onClose: () => void; initialMonth?: string }) {
  const current = monthIST();
  const [month, setMonth] = useState(initialMonth && initialMonth <= current ? initialMonth : current);
  const [format, setFormat] = useState<ExportInput['format']>('XLSX');
  const [includeVisits, setIncludeVisits] = useState(false);
  const [monthError, setMonthError] = useState<string | null>(null);

  const submit = async () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month > current) {
      setMonthError('Pick this month or an earlier one.');
      return { error: '' };
    }
    setMonthError(null);
    return attempt(
      () => attendanceService.export({ month, format, includeVisits }),
      `Export of ${monthLabel(month)} started. You will get a notification when the file is ready.`,
      f => setMonthError(f.month ?? null),
    );
  };

  return (
    <FormDialog
      title="Export attendance"
      description="One row per staff member: scheduled, present, late, absent, leave days, worked minutes and missing exits."
      submitLabel="Export"
      onClose={onClose}
      onDone={onClose}
      onSubmit={submit}
    >
      <Input
        label="Month"
        type="month"
        required
        max={current}
        value={month}
        onChange={e => setMonth(e.target.value)}
        error={monthError}
      />
      <Select
        label="File type"
        value={format}
        onChange={e => setFormat(e.target.value as ExportInput['format'])}
        options={[
          { value: 'XLSX', label: 'Excel (XLSX)' },
          { value: 'CSV', label: 'CSV' },
        ]}
      />
      <Checkbox
        label="Also include every visit (a second sheet or file)"
        checked={includeVisits}
        onChange={e => setIncludeVisits(e.target.checked)}
      />
    </FormDialog>
  );
}
