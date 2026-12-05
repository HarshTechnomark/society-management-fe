'use client';
import { useState } from 'react';
import { Pager, useServerList } from '@/components/billing/useServerList';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { attendanceService } from '@/services/staff.roster';
import { VISIT_METHODS, type PersonType, type Visit, type VisitMethod } from '@/types/staff';
import { METHOD_LABEL, VISIT_STATE_CHIP, minutesLabel, staffError, visitState } from '../format';
import { addDaysIST, dateLabel, daysBetween, timeIST, todayIST } from '../roster/time';
import { AddVisitDialog, CorrectVisitDialog } from './VisitDialogs';

type Action = { kind: 'add' } | { kind: 'correct' | 'void'; visit: Visit };

/**
 * Visits register (8.17): date range (≤ 62 days; one day = the daily register) with person type, method, missing
 * exits and void filters; missing exits highlighted amber; Add visit, Correct, Void (reason) with edit.
 */
export function VisitsPanel({ canEdit }: { canEdit: boolean }) {
  const toast = useToast();
  const today = todayIST();
  const [fromDate, setFromDate] = useState(addDaysIST(today, -6));
  const [toDate, setToDate] = useState(today);
  const [personType, setPersonType] = useState<PersonType | ''>('');
  const [method, setMethod] = useState<VisitMethod | ''>('');
  const [missingExit, setMissingExit] = useState(false);
  const [includeVoid, setIncludeVoid] = useState(false);
  const [action, setAction] = useState<Action | null>(null);

  const rangeError =
    !fromDate || !toDate
      ? 'Pick both dates.'
      : toDate < fromDate
        ? 'The end date must be on or after the start date.'
        : toDate > today
          ? 'The end date cannot be in the future.'
          : daysBetween(fromDate, toDate) > 61
            ? 'Pick at most 62 days.'
            : null;
  const q = {
    fromDate,
    toDate,
    personType: personType || undefined,
    method: method || undefined,
    missingExit: missingExit || undefined,
    includeVoid: includeVoid || undefined,
    sortBy: 'inAt' as const,
    sortOrder: 'desc' as const,
  };
  const list = useServerList(
    page =>
      rangeError
        ? Promise.resolve({ items: [] as Visit[], pagination: null })
        : attendanceService
            .list({ ...q, page, limit: 50 })
            .then(r => ({ items: r.items, pagination: r.pagination ?? null })),
    JSON.stringify({ ...q, rangeError }),
    50,
  );
  const close = () => setAction(null);
  const done = () => {
    setAction(null);
    list.reload();
  };

  const columns: Column<Visit>[] = [
    {
      key: 'name',
      label: 'Person',
      render: v => (
        <div className={v.missingExit ? 'rounded-[8px] bg-[#f6e6c9] px-1.5 py-0.5' : undefined}>
          <span className="font-semibold">{v.name}</span>
          <span className="block text-[12.5px] text-muted">
            {v.personType === 'STAFF' ? 'Society staff' : 'Domestic help'}
          </span>
        </div>
      ),
    },
    { key: 'date', label: 'Date', render: v => dateLabel(v.workDate) },
    {
      key: 'in',
      label: 'In',
      render: v => (
        <span>
          {timeIST(v.inAt)}
          <span className="block text-[12.5px] text-muted">{METHOD_LABEL[v.inMethod]}</span>
        </span>
      ),
    },
    {
      key: 'out',
      label: 'Out',
      render: v => (
        <span>
          {v.outAt ? timeIST(v.outAt) : 'Inside'}
          {v.outMethod && <span className="block text-[12.5px] text-muted">{METHOD_LABEL[v.outMethod]}</span>}
        </span>
      ),
    },
    {
      key: 'shift',
      label: 'Shift',
      render: v =>
        v.shift
          ? `${v.shift.shiftName} ${v.shift.startTime}`
          : v.personType === 'STAFF'
            ? 'Unscheduled'
            : '-',
    },
    {
      key: 'late',
      label: 'Late',
      render: v =>
        v.lateMinutes == null ? (
          '-'
        ) : v.isLate ? (
          <Chip tone="warn">{minutesLabel(v.lateMinutes)} late</Chip>
        ) : (
          <span className="text-muted">
            {v.lateMinutes ? `${minutesLabel(v.lateMinutes)} (in grace)` : 'On time'}
          </span>
        ),
    },
    { key: 'worked', label: 'Worked', render: v => minutesLabel(v.workedMinutes) },
    {
      key: 'state',
      label: 'State',
      render: v => {
        const [label, tone] = VISIT_STATE_CHIP[visitState(v)];
        return (
          <div className="flex flex-wrap gap-1">
            <Chip tone={tone}>{label}</Chip>
            {v.missingExit && <Chip tone="warn">Missing exit</Chip>}
            {v.isOfflineCapture && <Chip tone="neutral">Recorded offline</Chip>}
            {v.correctionReason && (
              <span className="block w-full text-[12px] text-muted" title={v.correctionReason}>
                Corrected: {v.correctionReason}
              </span>
            )}
          </div>
        );
      },
    },
    {
      key: 'actions',
      label: 'Actions',
      hideLabel: true,
      render: v =>
        canEdit && !v.voided ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              size="xs"
              variant="glass"
              aria-label={`Correct visit of ${v.name} on ${dateLabel(v.workDate)}`}
              onClick={() => setAction({ kind: 'correct', visit: v })}
            >
              Correct
            </Button>
            <Button
              size="xs"
              variant="ghost"
              aria-label={`Void visit of ${v.name} on ${dateLabel(v.workDate)}`}
              onClick={() => setAction({ kind: 'void', visit: v })}
            >
              Void
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <div>
      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="From"
          type="date"
          max={today}
          value={fromDate}
          onChange={e => setFromDate(e.target.value)}
        />
        <Input label="To" type="date" max={today} value={toDate} onChange={e => setToDate(e.target.value)} />
        <Button
          size="sm"
          variant="ghost"
          className="mb-4"
          onClick={() => {
            setFromDate(today);
            setToDate(today);
          }}
        >
          Today
        </Button>
        <Select
          label="Person type"
          value={personType}
          onChange={e => setPersonType(e.target.value as PersonType | '')}
          options={[
            { value: '', label: 'Staff and help' },
            { value: 'STAFF', label: 'Society staff' },
            { value: 'HELP', label: 'Domestic help' },
          ]}
        />
        <Select
          label="Method"
          value={method}
          onChange={e => setMethod(e.target.value as VisitMethod | '')}
          options={[
            { value: '', label: 'Any method' },
            ...VISIT_METHODS.filter(m => m !== 'AUTO_CLOSE').map(m => ({ value: m, label: METHOD_LABEL[m] })),
          ]}
        />
        {canEdit && (
          <Button size="sm" className="mb-4 ml-auto" onClick={() => setAction({ kind: 'add' })}>
            Add visit
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-4">
        <Checkbox
          label="Missing exits only"
          checked={missingExit}
          onChange={e => setMissingExit(e.target.checked)}
        />
        <Checkbox
          label="Show void visits"
          checked={includeVoid}
          onChange={e => setIncludeVoid(e.target.checked)}
        />
      </div>
      {rangeError && <Alert tone="warn">{rangeError}</Alert>}
      <DataTable
        caption={`Visits from ${dateLabel(fromDate)} to ${dateLabel(toDate)}`}
        columns={columns}
        rows={list.rows}
        rowKey={v => v.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        pageSize={50}
        empty={{ title: 'No visits', text: 'Gate entries, self check-ins and manual visits appear here.' }}
      />
      <Pager pagination={list.pagination} page={list.page} onPage={list.setPage} />

      {action?.kind === 'add' && <AddVisitDialog onClose={close} onDone={done} />}
      {action?.kind === 'correct' && (
        <CorrectVisitDialog visit={action.visit} onClose={close} onDone={done} />
      )}
      {action?.kind === 'void' && (
        <ConfirmReason
          open
          title={`Void the visit of ${action.visit.name}?`}
          description={`${dateLabel(action.visit.workDate)}, in ${timeIST(action.visit.inAt)}. A void visit is left out of every summary and cannot be edited.`}
          confirmLabel="Void visit"
          maxLength={200}
          onCancel={close}
          onConfirm={async reason => {
            try {
              await attendanceService.voidVisit(action.visit.id, { reason, version: action.visit.version });
              toast.show('Visit voided.');
              done();
            } catch (e) {
              toast.show(staffError(e), 'error');
            }
          }}
        />
      )}
    </div>
  );
}
