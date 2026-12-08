'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { useRoles } from '@/components/approvals/rules/pickers';
import { Segments } from '@/components/residents/common';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { savedReportsService } from '@/services/reports.saved';
import type { ReportSetup, SavedReport, SavedReportQuery } from '@/types/reports';
import {
  FILTER_DEBOUNCE_MS,
  REPORTS_ROUTES,
  dateText,
  isPlanError,
  plainReportsError,
  reportsError,
} from '../format';
import { useReportsCaps, useSavedReports } from '../hooks';
import { SaveReportDialog } from './SaveReportDialog';

type Scope = NonNullable<SavedReportQuery['scope']>;

/** What the dialog saves when renaming or sharing from the tab: the saved report's own setup. */
export const setupOf = (s: SavedReport): ReportSetup => ({
  reportKey: s.reportKey,
  params: s.params,
  columns: s.columns,
  sortBy: s.sortBy,
  sortDir: s.sortDir,
  savedReportId: s.id,
});

export const openHref = (s: SavedReport) => `${REPORTS_ROUTES.report(s.reportKey)}?savedReportId=${s.id}`;

/**
 * Spec 11.4 Saved tab (Premium): Name, Report, Visibility (Private / Shared with roles), Owner, Updated; Open
 * (`/admin/reports/<key>?savedReportId=<id>`), Rename and Share (owner; Share needs `reports.reports.export`), Delete
 * (owner, or `settings.members.edit` for a SHARED one, BR-24-24). Upgraded reports show their `warnings`; a removed
 * report is `unavailable` and cannot be opened. A row on phones, a table row on wider screens.
 */
export function SavedReportsTab() {
  const caps = useReportsCaps();
  const router = useRouter();
  const toast = useToast();
  const { names } = useRoles();
  const [scope, setScope] = useState<Scope>('all');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);
  const query = useMemo<SavedReportQuery>(
    () => ({ scope, ...(q ? { q: q.slice(0, 40) } : {}), sortBy: 'updatedAt', sortDir: 'DESC', limit: 100 }),
    [scope, q],
  );
  const load = useSavedReports(query, caps.saved.read);
  const [editing, setEditing] = useState<SavedReport | null>(null);
  const [deleting, setDeleting] = useState<SavedReport | null>(null);

  const rows = load.data?.items ?? [];
  const canEdit = (s: SavedReport) => s.isMine && caps.saved.create;
  const canDelete = (s: SavedReport) =>
    caps.saved.create && (s.isMine || (s.visibility === 'SHARED' && caps.saved.deleteShared));

  const remove = async () => {
    if (!deleting) return;
    try {
      await savedReportsService.remove(deleting.id);
      toast.show('Saved report deleted');
      setDeleting(null);
      load.reload();
    } catch (e) {
      toast.show(reportsError(e), 'error');
    }
  };

  if (load.error != null && isPlanError(load.error))
    return (
      <EmptyState
        title="Saved reports are not in your plan"
        text="Your saved reports are kept. Upgrade to the Premium plan to use them again."
      />
    );

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <Segments
          label="Show"
          options={[
            { key: 'all', label: 'All' },
            { key: 'mine', label: 'Mine' },
            { key: 'shared', label: 'Shared with me' },
          ]}
          value={scope}
          onChange={setScope}
        />
        <div className="sm:w-[260px]">
          <Input
            label="Search saved reports"
            value={text}
            maxLength={40}
            onChange={e => setText(e.target.value)}
            placeholder="Name"
          />
        </div>
      </div>

      {!caps.saved.create && caps.saved.read && (
        <p className="mb-3 rounded-[12px] bg-[#f6e6c9] px-3 py-2 text-[13px] text-[#6f4200]">
          Your plan no longer includes saved reports. You can see them but not change them.
        </p>
      )}

      {load.loading && !load.data ? (
        <div aria-busy="true" aria-label="Loading saved reports">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-2 h-16 w-full" data-testid="skeleton-row" />
          ))}
        </div>
      ) : load.error != null ? (
        <ErrorState
          error={plainReportsError(load.error)}
          title="Could not load saved reports"
          action={
            <Button size="sm" variant="glass" onClick={load.reload}>
              Retry
            </Button>
          }
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title={q || scope !== 'all' ? 'Nothing matches' : 'No saved reports yet'}
          text="Save a filter to run it again in one tap."
        />
      ) : (
        <div role="table" aria-label="Saved reports">
          <div
            role="row"
            className="hidden gap-3 px-3.5 pb-1.5 text-[12px] font-semibold uppercase tracking-wide text-muted md:grid md:grid-cols-[2fr_1.4fr_1.3fr_1fr_0.9fr_auto]"
          >
            <span role="columnheader">Name</span>
            <span role="columnheader">Report</span>
            <span role="columnheader">Visibility</span>
            <span role="columnheader">Owner</span>
            <span role="columnheader">Updated</span>
            <span role="columnheader" className="sr-only">
              Actions
            </span>
          </div>
          <div role="rowgroup" className="flex flex-col gap-2">
            {rows.map(s => (
              <div
                key={s.id}
                role="row"
                aria-label={s.name}
                className="grid gap-x-3 gap-y-1 rounded-[14px] bg-white/70 px-3.5 py-3 md:grid-cols-[2fr_1.4fr_1.3fr_1fr_0.9fr_auto] md:items-center"
              >
                <div role="cell" className="min-w-0">
                  <p className="truncate font-semibold">{s.name}</p>
                  {s.unavailable && (
                    <p className="text-[12.5px] text-bad">This report no longer exists. It cannot be run.</p>
                  )}
                  {s.warnings.map(w => (
                    <p key={w} className="text-[12.5px] text-[#6f4200]">
                      {w}
                    </p>
                  ))}
                </div>
                <div role="cell" className="text-[13.5px] text-muted md:text-ink">
                  {s.reportName || s.reportKey}
                </div>
                <div role="cell">
                  {s.visibility === 'SHARED' ? (
                    <Chip tone="info">
                      Shared with {s.sharedRoleKeys.map(k => names[k] ?? k).join(', ') || 'roles'}
                    </Chip>
                  ) : (
                    <Chip tone="neutral">Private</Chip>
                  )}
                </div>
                <div role="cell" className="text-[13px] text-muted">
                  {s.isMine ? 'You' : (s.ownerName ?? '-')}
                </div>
                <div role="cell" className="text-[13px] text-muted">
                  <span className="md:hidden">Updated </span>
                  {dateText(s.updatedAt)}
                </div>
                <div role="cell" className="mt-1 flex flex-wrap gap-1.5 md:mt-0 md:justify-end">
                  <Button
                    size="xs"
                    disabled={s.unavailable}
                    aria-label={`Open ${s.name}`}
                    onClick={() => router.push(openHref(s))}
                  >
                    Open
                  </Button>
                  {canEdit(s) && (
                    <Button
                      size="xs"
                      variant="glass"
                      aria-label={`Rename ${s.name}`}
                      onClick={() => setEditing(s)}
                    >
                      Rename
                    </Button>
                  )}
                  {canEdit(s) && caps.saved.share && (
                    <Button
                      size="xs"
                      variant="glass"
                      aria-label={`Share ${s.name}`}
                      onClick={() => setEditing(s)}
                    >
                      Share
                    </Button>
                  )}
                  {canDelete(s) && (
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
            ))}
          </div>
        </div>
      )}

      {editing && (
        <SaveReportDialog
          open
          onClose={() => setEditing(null)}
          setup={setupOf(editing)}
          saved={editing}
          onSaved={() => load.reload()}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        title={`Delete "${deleting?.name ?? ''}"?`}
        description={
          deleting && !deleting.isMine
            ? `This shared report belongs to ${deleting.ownerName ?? 'someone else'}. It is removed for everyone.`
            : 'Schedules made from it keep their own copy of the filters.'
        }
        confirmLabel="Delete"
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </div>
  );
}
