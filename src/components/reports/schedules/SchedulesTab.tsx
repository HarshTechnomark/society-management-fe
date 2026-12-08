'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { useRoles } from '@/components/approvals/rules/pickers';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { schedulesService } from '@/services/reports.saved';
import type { Schedule } from '@/types/reports';
import {
  FORMAT_LABEL,
  RUN_STATUS_CHIP,
  SCHEDULE_STATUS_CHIP,
  REPORTS_ERROR_TEXT,
  dateTimeText,
  enumLabel,
  isPlanError,
  pauseReasonText,
  plainReportsError,
  reportsError,
  scheduleWhen,
} from '../format';
import { refreshScheduleUsage, useReportsCaps, useScheduleUsage, useSchedules } from '../hooks';
import { ScheduleEditorDrawer } from './ScheduleEditorDrawer';

/** Reasons the shared table leaves out (spec 6.3: manual pause, three failures in a row). */
const EXTRA_PAUSE_TEXT: Record<string, string> = {
  MANUAL: 'Paused by hand.',
  FAILURES: 'Stopped after 3 failed runs in a row. Fix the cause, then resume.',
};
export const pauseText = (r: string | null) => (r ? (EXTRA_PAUSE_TEXT[r] ?? pauseReasonText(r)) : '');
/** A last-run error code (job result or section 12) in words. */
export const lastErrorText = (code: string) => REPORTS_ERROR_TEXT[code] ?? enumLabel(code);

/** "Treasurer, Arun Iyer" (role names from the society's roles when known). */
export function recipientsText(s: Schedule, roleNames: Record<string, string>) {
  return s.recipients
    .map(r =>
      r.type === 'ROLE' ? (r.name ?? roleNames[r.roleKey] ?? r.roleKey) : (r.name ?? `Member ${r.userId}`),
    )
    .join(', ');
}

type Action = 'pause' | 'resume' | 'runNow';

/**
 * Spec 11.4 Scheduled tab (Premium): Name, Report, When ("Every Monday 09:00", society time), Format, Recipients,
 * Status (Active, Paused, Auto-paused with the reason), Last run (Success, Partial, Failed with the error), Next run;
 * Pause or Resume, Run now (ACTIVE or PAUSED), Edit, Delete (releases the limit); usage meter "7 of 20 schedules"
 * (`limit.scheduled_reports`). A row on phones, a table row on wider screens.
 */
export function SchedulesTab() {
  const caps = useReportsCaps();
  const toast = useToast();
  const usage = useScheduleUsage();
  const { names } = useRoles();
  const load = useSchedules({ limit: 100 }, caps.schedules.read);
  const [editing, setEditing] = useState<Schedule | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const rows = load.data?.items ?? [];
  const full = usage !== null && usage.limit !== null && usage.used >= usage.limit;
  const edit = caps.schedules.edit;

  const act = async (s: Schedule, a: Action) => {
    setBusy(`${a}:${s.id}`);
    try {
      if (a === 'pause') await schedulesService.pause(s.id);
      else if (a === 'resume') await schedulesService.resume(s.id);
      else await schedulesService.runNow(s.id);
      toast.show(
        a === 'pause'
          ? `${s.name} paused`
          : a === 'resume'
            ? `${s.name} resumed`
            : `${s.name} is running now. Recipients get it in a few minutes.`,
      );
      load.reload();
    } catch (e) {
      toast.show(reportsError(e), 'error');
      load.reload();
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await schedulesService.remove(deleting.id);
      toast.show('Schedule deleted');
      setDeleting(null);
      load.reload();
      refreshScheduleUsage();
    } catch (e) {
      toast.show(reportsError(e), 'error');
    }
  };

  if (load.error != null && isPlanError(load.error))
    return (
      <EmptyState
        title="Scheduled reports are not in your plan"
        text="Your schedules are kept but do not run. Upgrade to the Premium plan to use them again."
      />
    );

  return (
    <div>
      <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {usage ? <UsageMeter used={usage.used} limit={usage.limit} /> : <span />}
        {edit && (
          <Button size="sm" disabled={full} onClick={() => setEditing('new')}>
            New schedule
          </Button>
        )}
      </div>
      {full && edit && (
        <p className="mb-3 rounded-[12px] bg-[#f6e6c9] px-3 py-2 text-[13px] text-[#6f4200]">
          You have used all {usage?.limit} schedules in your plan. Delete one or upgrade to add more.
        </p>
      )}
      {!edit && caps.schedules.read && (
        <p className="mb-3 rounded-[12px] bg-[#f6e6c9] px-3 py-2 text-[13px] text-[#6f4200]">
          Your plan no longer includes scheduled report emails. You can see the schedules but not change them.
        </p>
      )}

      {load.loading && !load.data ? (
        <div aria-busy="true" aria-label="Loading schedules">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-20 w-full" data-testid="skeleton-row" />
          ))}
        </div>
      ) : load.error != null ? (
        <ErrorState
          error={plainReportsError(load.error)}
          title="Could not load schedules"
          action={
            <Button size="sm" variant="glass" onClick={load.reload}>
              Retry
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No scheduled reports yet"
          text="Open a report and use Schedule to email it every day, week or month."
        />
      ) : (
        <div role="table" aria-label="Scheduled reports">
          <div
            role="row"
            className="hidden gap-3 px-3.5 pb-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted lg:grid lg:grid-cols-[1.6fr_1.3fr_1fr_1.2fr_1.2fr_1.1fr_auto]"
          >
            <span role="columnheader">Name</span>
            <span role="columnheader">When</span>
            <span role="columnheader">Recipients</span>
            <span role="columnheader">Status</span>
            <span role="columnheader">Last run</span>
            <span role="columnheader">Next run</span>
            <span role="columnheader" className="sr-only">
              Actions
            </span>
          </div>
          <div role="rowgroup" className="flex flex-col gap-2">
            {rows.map(s => {
              const [statusLabel, statusTone] = SCHEDULE_STATUS_CHIP[s.status] ?? [s.status, 'neutral'];
              const run = s.lastRunStatus
                ? (RUN_STATUS_CHIP[s.lastRunStatus] ?? [s.lastRunStatus, 'neutral'])
                : null;
              return (
                <div
                  key={s.id}
                  role="row"
                  aria-label={s.name}
                  className="grid gap-x-3 gap-y-1.5 rounded-[14px] bg-white/70 px-3.5 py-3 lg:grid-cols-[1.6fr_1.3fr_1fr_1.2fr_1.2fr_1.1fr_auto] lg:items-center"
                >
                  <div role="cell" className="min-w-0">
                    <p className="truncate font-semibold">{s.name}</p>
                    <p className="truncate text-[12.5px] text-muted">
                      {s.reportName || s.reportKey} · {FORMAT_LABEL[s.format]}
                    </p>
                  </div>
                  <div role="cell" className="text-[13.5px]">
                    {scheduleWhen(s)}
                  </div>
                  <div role="cell" className="min-w-0 text-[13px] text-muted">
                    <span className="line-clamp-2">{recipientsText(s, names)}</span>
                  </div>
                  <div role="cell" className="min-w-0">
                    <Chip tone={statusTone}>{statusLabel}</Chip>
                    {s.status !== 'ACTIVE' && s.pauseReason && (
                      <p className="mt-0.5 text-[12.5px] text-muted">{pauseText(s.pauseReason)}</p>
                    )}
                  </div>
                  <div role="cell" className="min-w-0 text-[13px]">
                    {run ? (
                      <>
                        <Chip tone={run[1]}>{run[0]}</Chip>
                        <span className="ml-1.5 text-muted">{dateTimeText(s.lastRunAt)}</span>
                        {s.lastRunSkipped > 0 && (
                          <p className="text-[12.5px] text-muted">{s.lastRunSkipped} recipients skipped</p>
                        )}
                        {s.lastError && s.lastRunStatus !== 'SUCCESS' && (
                          <p className="text-[12.5px] text-bad">{lastErrorText(s.lastError)}</p>
                        )}
                      </>
                    ) : (
                      <span className="text-muted">Not run yet</span>
                    )}
                  </div>
                  <div role="cell" className="text-[13px]">
                    <span className="text-muted lg:hidden">Next run </span>
                    {s.status === 'ACTIVE' && s.nextRunAt ? dateTimeText(s.nextRunAt) : '-'}
                  </div>
                  <div role="cell" className="mt-1 flex flex-wrap gap-1.5 lg:mt-0 lg:justify-end">
                    {edit && s.status === 'ACTIVE' && (
                      <Button
                        size="xs"
                        variant="glass"
                        loading={busy === `pause:${s.id}`}
                        aria-label={`Pause ${s.name}`}
                        onClick={() => act(s, 'pause')}
                      >
                        Pause
                      </Button>
                    )}
                    {edit && s.status !== 'ACTIVE' && (
                      <Button
                        size="xs"
                        variant="glass"
                        loading={busy === `resume:${s.id}`}
                        aria-label={`Resume ${s.name}`}
                        onClick={() => act(s, 'resume')}
                      >
                        Resume
                      </Button>
                    )}
                    {edit && s.status !== 'AUTO_PAUSED' && (
                      <Button
                        size="xs"
                        variant="glass"
                        loading={busy === `runNow:${s.id}`}
                        aria-label={`Run ${s.name} now`}
                        onClick={() => act(s, 'runNow')}
                      >
                        Run now
                      </Button>
                    )}
                    {edit && (
                      <Button
                        size="xs"
                        variant="glass"
                        aria-label={`Edit ${s.name}`}
                        onClick={() => setEditing(s)}
                      >
                        Edit
                      </Button>
                    )}
                    {edit && (
                      <Button
                        size="xs"
                        variant="danger-soft"
                        aria-label={`Delete ${s.name}`}
                        onClick={() => setDeleting(s)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <ScheduleEditorDrawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        schedule={editing === 'new' ? null : editing}
        onSaved={() => load.reload()}
      />
      <ConfirmDialog
        open={!!deleting}
        title={`Delete "${deleting?.name ?? ''}"?`}
        description="It stops sending and frees one schedule in your plan."
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </div>
  );
}

function UsageMeter({ used, limit }: { used: number; limit: number | null }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className="min-w-[200px]">
      <p className="text-[13.5px] font-semibold">
        {limit === null ? `${used} schedules (no limit)` : `${used} of ${limit} schedules`}
      </p>
      {limit !== null && (
        <div
          role="meter"
          aria-label="Schedules used"
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[rgba(20,35,44,0.1)]"
        >
          <div className={pct >= 100 ? 'h-full bg-bad' : 'h-full bg-navy'} style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
