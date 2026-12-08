'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { REPORT_GROUPS, type CatalogueGroup, type CatalogueReport } from '@/types/reports';
import { GROUP_LABEL, REPORTS_ROUTES, enumLabel, plainReportsError } from '../format';
import { useCatalogue, useReportsCaps } from '../hooks';

/** Group order of spec 5.3 (Finance, Operations, Security, Advanced); unknown groups keep API order at the end. */
const rank = (g: string) => {
  const i = REPORT_GROUPS.indexOf((g === 'ops' ? 'operations' : g) as (typeof REPORT_GROUPS)[number]);
  return i < 0 ? REPORT_GROUPS.length : i;
};

/** "Premium plan" from the catalogue `plan` tier. */
export const planName = (plan: string | null | undefined) =>
  plan ? `${enumLabel(plan)} plan` : 'a higher plan';

/**
 * Catalogue groups the viewer should see: reports the API sent (it already omits what the member may not run), minus
 * plan-locked entries for members without `settings.subscription.view`, minus PDF-only reports when the committee
 * pack cannot be opened, filtered by the search text. Empty groups are dropped.
 */
export function visibleGroups(
  groups: CatalogueGroup[],
  q: string,
  showLocked: boolean,
  canPack: boolean,
): CatalogueGroup[] {
  const term = q.trim().toLowerCase();
  return groups
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rank(a.g.group) - rank(b.g.group) || a.i - b.i)
    .map(({ g }) => ({
      ...g,
      reports: g.reports.filter(
        r =>
          (r.available || showLocked) &&
          (r.runnable || !r.available || canPack) &&
          (!term || `${r.name} ${r.description} ${r.key}`.toLowerCase().includes(term)),
      ),
    }))
    .filter(g => g.reports.length > 0);
}

function LockIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      aria-hidden="true"
    >
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

const CARD =
  'flex h-full min-h-[88px] w-full flex-col gap-1 rounded-[16px] border border-[var(--line)] bg-white/60 p-3.5 text-left';

function ReportCard({ r, onCommitteePack }: { r: CatalogueReport; onCommitteePack?: () => void }) {
  const body = (
    <>
      <span className="flex flex-wrap items-center gap-1.5">
        <span className="text-[15px] font-bold">{r.name}</span>
        {!r.available && (
          <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted">
            <LockIcon />
            <span>{planName(r.plan)}</span>
          </span>
        )}
        {r.delegated && <Chip tone="info">From Accounts</Chip>}
        {!r.runnable && <Chip tone="gold">PDF</Chip>}
      </span>
      {r.description && <span className="text-[13px] text-muted">{r.description}</span>}
    </>
  );
  if (!r.available)
    return (
      <div className={cx(CARD, 'opacity-75')} data-testid="locked-report">
        <span className="sr-only">Locked. </span>
        {body}
      </div>
    );
  if (!r.runnable)
    return (
      <button type="button" className={cx(CARD, 'hover:bg-white/90')} onClick={onCommitteePack}>
        {body}
      </button>
    );
  return (
    <Link href={REPORTS_ROUTES.report(r.key)} className={cx(CARD, 'hover:bg-white/90')}>
      {body}
    </Link>
  );
}

/**
 * Spec 11.2 Reports tab catalogue: search box, groups Finance / Operations / Security / Advanced, a card per report
 * with name and one-line description. Reports the member may not run never arrive (8.3); plan-locked ones show a lock
 * and the plan name, only for `settings.subscription.view`; delegated module 13 statements carry "From Accounts";
 * PDF-only reports (committee pack) open the committee pack drawer, and are hidden when it cannot be opened.
 */
export function CatalogueTab({ onCommitteePack }: { onCommitteePack?: () => void }) {
  const caps = useReportsCaps();
  const cat = useCatalogue(caps.reports.read);
  const [q, setQ] = useState('');
  const groups = useMemo(
    () => visibleGroups(cat.data ?? [], q, caps.reports.showLocked, !!onCommitteePack),
    [cat.data, q, caps.reports.showLocked, onCommitteePack],
  );

  return (
    <section aria-labelledby="catalogue-title" className="mt-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="catalogue-title" className="text-[17px] font-bold">
          All reports
        </h2>
        <input
          type="search"
          aria-label="Search reports"
          placeholder="Search reports"
          value={q}
          onChange={e => setQ(e.target.value)}
          className="h-10 w-full min-w-0 rounded-full border-[1.5px] border-[rgba(20,35,44,0.16)] bg-white/80 px-4 text-[14px] focus:border-navy focus:outline-none sm:max-w-xs"
        />
      </div>
      {cat.error ? (
        <ErrorState
          error={plainReportsError(cat.error)}
          title="Could not load the reports"
          action={
            <button className="underline" onClick={cat.reload}>
              Try again
            </button>
          }
        />
      ) : cat.loading ? (
        <div
          aria-busy="true"
          aria-label="Loading reports"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="skeleton h-[88px] w-full" data-testid="skeleton-card" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          title={q.trim() ? 'No match' : 'No reports yet'}
          text={q.trim() ? 'No report matches that search.' : 'Your role and plan have no reports to show.'}
        />
      ) : (
        groups.map(g => (
          <section key={g.group} aria-labelledby={`group-${g.group}`} className="mb-5">
            <h3
              id={`group-${g.group}`}
              className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-muted"
            >
              {GROUP_LABEL[g.group as keyof typeof GROUP_LABEL] ?? g.label}
            </h3>
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.reports.map(r => (
                <li key={r.key}>
                  <ReportCard r={r} onCommitteePack={onCommitteePack} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </section>
  );
}
