'use client';
import { useState } from 'react';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import {
  EMPLOYER_TYPES,
  STAFF_CATEGORIES,
  type AttendanceSummaryRow,
  type EmployerType,
  type StaffCategory,
} from '@/types/staff';
import { CATEGORY_LABEL, EMPLOYER_LABEL, minutesLabel } from '../format';
import { useAttendanceSummary } from '../hooks';
import { monthIST, monthLabel } from '../roster/time';

const num = (n: number) => <span className="tabular-nums">{n}</span>;

/** Monthly summary (8.17, BR-20-44): one row per staff member; scheduled = present + absent + leave + upcoming. */
export function SummaryPanel({ month, onMonth }: { month: string; onMonth: (m: string) => void }) {
  const current = monthIST();
  const [category, setCategory] = useState<StaffCategory | ''>('');
  const [employerType, setEmployerType] = useState<EmployerType | ''>('');
  const load = useAttendanceSummary({
    month,
    category: category || undefined,
    employerType: employerType || undefined,
  });
  const data = load.data;

  const columns: Column<AttendanceSummaryRow>[] = [
    {
      key: 'name',
      label: 'Staff',
      render: r => (
        <div>
          <span className="font-semibold">{r.name}</span>
          <span className="block text-[12.5px] text-muted">
            {[r.category && CATEGORY_LABEL[r.category], r.employerType && EMPLOYER_LABEL[r.employerType]]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
      ),
      sortValue: r => r.name,
    },
    {
      key: 'scheduled',
      label: 'Scheduled',
      render: r => num(r.scheduledShifts),
      sortValue: r => r.scheduledShifts,
    },
    { key: 'present', label: 'Present', render: r => num(r.presentShifts), sortValue: r => r.presentShifts },
    {
      key: 'late',
      label: 'Late',
      render: r => (r.lateShifts ? <Chip tone="warn">{r.lateShifts}</Chip> : num(0)),
      sortValue: r => r.lateShifts,
    },
    {
      key: 'absent',
      label: 'Absent',
      render: r => (r.absentShifts ? <Chip tone="bad">{r.absentShifts}</Chip> : num(0)),
      sortValue: r => r.absentShifts,
    },
    {
      key: 'leave',
      label: 'Leave',
      render: r => (
        <span className="tabular-nums">
          {r.onLeaveShifts} {r.onLeaveShifts === 1 ? 'shift' : 'shifts'}
          <span className="block text-[12.5px] text-muted">{r.leaveDays} days</span>
        </span>
      ),
      sortValue: r => Number(r.leaveDays),
    },
    {
      key: 'upcoming',
      label: 'Upcoming',
      render: r => num(r.upcomingShifts),
      sortValue: r => r.upcomingShifts,
    },
    {
      key: 'worked',
      label: 'Worked',
      render: r => (
        <span>
          {minutesLabel(r.workedMinutes)}
          {r.extraMinutes > 0 && (
            <span className="block text-[12.5px] text-muted">+{minutesLabel(r.extraMinutes)} extra</span>
          )}
        </span>
      ),
      sortValue: r => r.workedMinutes,
    },
    {
      key: 'missing',
      label: 'Missing exits',
      render: r => (r.missingExits ? <Chip tone="warn">{r.missingExits}</Chip> : num(0)),
      sortValue: r => r.missingExits,
    },
    {
      key: 'unscheduled',
      label: 'Unscheduled visits',
      render: r => num(r.unscheduledVisits),
      sortValue: r => r.unscheduledVisits,
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="Month"
          type="month"
          max={current}
          value={month}
          onChange={e => e.target.value && e.target.value <= current && onMonth(e.target.value)}
        />
        <Select
          label="Category"
          value={category}
          onChange={e => setCategory(e.target.value as StaffCategory | '')}
          options={[
            { value: '', label: 'All categories' },
            ...STAFF_CATEGORIES.map(c => ({ value: c, label: CATEGORY_LABEL[c] })),
          ]}
        />
        <Select
          label="Employer"
          value={employerType}
          onChange={e => setEmployerType(e.target.value as EmployerType | '')}
          options={[
            { value: '', label: 'Society and agency' },
            ...EMPLOYER_TYPES.map(t => ({ value: t, label: EMPLOYER_LABEL[t] })),
          ]}
        />
      </div>
      {data && (
        <p className="mb-3 text-[13.5px] text-muted" data-testid="summary-totals">
          {monthLabel(data.month)}: {data.totals.staff} staff · {data.totals.scheduledShifts} scheduled ·{' '}
          {data.totals.presentShifts} present · {data.totals.absentShifts} absent ·{' '}
          {data.totals.onLeaveShifts} on leave · {data.totals.upcomingShifts} upcoming. Late means more than{' '}
          {data.lateGraceMinutes} minutes after the shift start.
        </p>
      )}
      <DataTable
        caption={`Attendance summary for ${monthLabel(month)}`}
        columns={columns}
        rows={data?.items ?? []}
        rowKey={r => r.staffId}
        loading={load.loading}
        error={load.error}
        onRetry={load.reload}
        searchText={r => r.name}
        searchLabel="Search staff"
        pageSize={25}
        initialSort={{ key: 'name', dir: 'asc' }}
        empty={{ title: 'No attendance this month', text: 'Shifts and visits of the month appear here.' }}
      />
    </div>
  );
}
