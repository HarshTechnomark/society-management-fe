'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Drill, KpiView, ReportResult, ReportRunQuery } from '@/types/reports';
import {
  REPORTS_ROUTES,
  compactMoney,
  drillHref,
  isPermissionError,
  isPlanError,
  monthLabel,
  paramsQuery,
  reportsError,
  unitValue,
} from '../format';
import { useKpis, useReportRun, useReportsCaps } from '../hooks';
import { DrillBars, type BarItem } from '../viewer/DrillBars';

/** The four KPIs of the prototype Reports page, from the KPI registry (spec 5.5). */
export const OVERVIEW_KPIS = [
  { key: 'collection.month_efficiency_bp', label: 'Collection efficiency' },
  { key: 'dues.outstanding_paise', label: 'Outstanding' },
  { key: 'dues.overdue_flats', label: 'Defaulters' },
] as const;

/** Ageing buckets of `finance.ageing_by_unit` totals (module 11 buckets overdue invoices from day 1). */
export const AGEING_BUCKETS = [
  { key: 'd1_30Paise', label: '1 to 30 days' },
  { key: 'd31_60Paise', label: '31 to 60 days' },
  { key: 'd61_90Paise', label: '61 to 90 days' },
  { key: 'd91PlusPaise', label: 'Over 90 days' },
] as const;

const COLLECTION_Q: ReportRunQuery = {
  preset: 'THIS_FY',
  groupBy: 'month',
  sortBy: 'group',
  sortDir: 'ASC',
  limit: 12,
};
const AGEING_Q: ReportRunQuery = { limit: 1 };
const EXPENSE_Q: ReportRunQuery = { preset: 'THIS_FY', sortBy: 'amountPaise', sortDir: 'DESC', limit: 6 };

/** `2026-04` → "Apr 2026" (kept here for older imports). */
export { monthLabel };

const reportHref = (reportKey: string, params: Record<string, unknown> = {}) => {
  const q = paramsQuery(params);
  return `${REPORTS_ROUTES.report(reportKey)}${q ? `?${q}` : ''}`;
};
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0);

function Tile({ label, value, href }: { label: string; value: string; href: string | null }) {
  const body = (
    <>
      <span className="block text-[12.5px] font-semibold uppercase tracking-wide text-muted">{label}</span>
      <span className="mt-1 block text-[22px] font-bold tabular-nums">{value}</span>
    </>
  );
  return (
    <li data-testid="overview-kpi">
      {href ? (
        <Link href={href} className="glass block p-3.5 hover:bg-white/80">
          {body}
        </Link>
      ) : (
        <div className="glass p-3.5">{body}</div>
      )}
    </li>
  );
}

/** A chart slot: skeleton while loading, hidden on 402 / 403 (not in plan or no right), a retry line on other errors. */
function Slot({
  run,
  title,
  children,
}: {
  run: { data: ReportResult | null; loading: boolean; error: unknown; reload: () => void };
  title: string;
  children: (r: ReportResult) => ReactNode;
}) {
  if (run.error && (isPlanError(run.error) || isPermissionError(run.error))) return null;
  return (
    <div className="glass min-w-0 p-4">
      {run.error ? (
        <div role="alert" className="text-[13px] text-muted">
          <p className="mb-1 font-bold text-ink">{title}</p>
          {reportsError(run.error)}{' '}
          <button type="button" className="underline" onClick={run.reload}>
            Try again
          </button>
        </div>
      ) : run.loading || !run.data ? (
        <div aria-busy="true" aria-label={`Loading ${title}`}>
          <p className="mb-2 text-[14px] font-bold">{title}</p>
          <div className="skeleton h-24 w-full" />
        </div>
      ) : (
        children(run.data)
      )}
    </div>
  );
}

/**
 * Spec 11.2 Overview at the top of the Reports tab (Starter and above): KPIs Collection efficiency, Outstanding,
 * Defaulters (KPI registry) and Spent this FY (`finance.expense_by_head` total), and the charts "Maintenance
 * collected" (`finance.collection_summary` by month), "Overdue by age" (`finance.ageing_by_unit` bucket totals) and
 * "Where the money went" (`finance.expense_by_head`). With drill-down in the plan every tile and bar is a link.
 */
export function ReportsOverview() {
  const caps = useReportsCaps();
  const fin = caps.reports.finance;
  const drill = caps.reports.drill;
  const kpis = useKpis(caps.today.trends);
  const collection = useReportRun(fin ? 'finance.collection_summary' : null, COLLECTION_Q);
  const ageing = useReportRun(fin ? 'finance.ageing_by_unit' : null, AGEING_Q);
  const expense = useReportRun(fin ? 'finance.expense_by_head' : null, EXPENSE_Q);

  const link = (d: Drill | null | undefined, fallback: string) => (drill ? (drillHref(d) ?? fallback) : null);
  const byKey = new Map<string, KpiView>((kpis.data ?? []).map(k => [k.key, k]));
  const tiles: { label: string; value: string; href: string | null }[] = OVERVIEW_KPIS.flatMap(t => {
    const k = byKey.get(t.key);
    return k
      ? [{ label: t.label, value: unitValue(k.value, k.unit, true), href: drill ? drillHref(k.drill) : null }]
      : [];
  });
  const spent = expense.data?.totals.amountPaise;
  if (expense.data && spent !== undefined)
    tiles.push({
      label: 'Spent this FY',
      value: compactMoney(spent === null ? null : num(spent)),
      href: link(null, reportHref('finance.expense_by_head', { preset: 'THIS_FY' })),
    });

  if (!fin && !tiles.length) return null;
  return (
    <section aria-labelledby="overview-title">
      <h2 id="overview-title" className="mb-3 text-[17px] font-bold">
        Overview
      </h2>
      {tiles.length > 0 && (
        <ul className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {tiles.map(t => (
            <Tile key={t.label} {...t} />
          ))}
        </ul>
      )}
      {fin && (
        <div className="grid gap-3 lg:grid-cols-3">
          <Slot run={collection} title="Maintenance collected">
            {r => (
              <DrillBars
                title="Maintenance collected"
                empty="No bills yet"
                items={r.rows.map((row): BarItem => ({
                  label: monthLabel(row.group),
                  value: num(row.collectedPaise),
                  text: compactMoney(num(row.collectedPaise)),
                  href: link(row.drill, reportHref('finance.collection_summary', { preset: 'THIS_FY' })),
                }))}
              />
            )}
          </Slot>
          <Slot run={ageing} title="Overdue by age">
            {r => (
              <DrillBars
                title="Overdue by age"
                empty="Nothing overdue"
                items={AGEING_BUCKETS.map((b): BarItem => ({
                  label: b.label,
                  value: num(r.totals[b.key]),
                  text: compactMoney(num(r.totals[b.key])),
                  href: link(
                    null,
                    reportHref(
                      'finance.ageing_by_unit',
                      b.key === 'd91PlusPaise' ? { sortBy: 'd91PlusPaise', sortDir: 'DESC' } : {},
                    ),
                  ),
                }))}
              />
            )}
          </Slot>
          <Slot run={expense} title="Where the money went">
            {r => (
              <DrillBars
                title="Where the money went"
                empty="No expenses this financial year"
                items={r.rows.map((row): BarItem => ({
                  label: String(row.headName ?? row.headCode ?? '-'),
                  value: num(row.amountPaise),
                  text: compactMoney(num(row.amountPaise)),
                  href: link(row.drill, reportHref('finance.expense_by_head', { preset: 'THIS_FY' })),
                }))}
              />
            )}
          </Slot>
        </div>
      )}
    </section>
  );
}
