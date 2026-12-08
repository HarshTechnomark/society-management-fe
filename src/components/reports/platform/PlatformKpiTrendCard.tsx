'use client';
import { useState } from 'react';
import { Card } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { LineChart } from '@/components/platformOps/dashboard/Charts';
import { Segment } from '@/components/societies/bits';
import { TREND_DAYS, type PlatformKpiKey, type TrendDays } from '@/types/reports';
import { compactMoney, count, dateText, plainReportsError } from '../format';
import { usePlatformKpiTrend } from '../hooks';

const TITLE: Record<PlatformKpiKey, string> = {
  'platform.active_societies': 'Active societies trend',
  'platform.mrr_paise': 'MRR trend',
};

/**
 * Module 07 platform dashboard chart of a platform KPI (spec 8.10, BR-24-40): the daily snapshot line of
 * `platform.active_societies` or `platform.mrr_paise` with a 30 / 90 / 365 day switch. MRR is shown compact
 * (`compactMoney`). Platform audience only (`platform.dashboard.view`); no society data is ever returned.
 */
export function PlatformKpiTrendCard({ kpiKey, days = 90 }: { kpiKey: PlatformKpiKey; days?: TrendDays }) {
  const [span, setSpan] = useState<TrendDays>(days);
  const trend = usePlatformKpiTrend(kpiKey, span);
  const money = kpiKey === 'platform.mrr_paise' || trend.data?.unit === 'PAISE';
  const fmt = (v: number) => (money ? compactMoney(v) : count(v));
  const points = (trend.data?.points ?? []).filter(
    (p): p is { date: string; value: number } => p.value !== null && Number.isFinite(p.value),
  );
  const latest = points.at(-1);
  const first = points[0];
  const change = latest && first && points.length > 1 ? latest.value - first.value : null;
  const title = TITLE[kpiKey] ?? kpiKey;

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold">{title}</h2>
          <p className="text-[13px] text-muted">Daily close, last {span} days</p>
        </div>
        <Segment<`${TrendDays}`>
          label={`${title} period`}
          value={`${span}`}
          onChange={v => setSpan(Number(v) as TrendDays)}
          options={TREND_DAYS.map(d => ({ value: `${d}` as `${TrendDays}`, label: `${d} d` }))}
        />
      </div>
      {trend.error ? (
        <ErrorState
          error={plainReportsError(trend.error)}
          title="Could not load the trend"
          action={
            <button className="underline" onClick={trend.reload}>
              Try again
            </button>
          }
        />
      ) : !trend.data ? (
        <div data-testid="platform-trend-skeleton" className="skeleton h-32 w-full" />
      ) : points.length === 0 ? (
        <EmptyState title="No data yet" text="Daily figures appear after the first nightly snapshot." />
      ) : (
        <>
          <p className="mb-2 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[24px] font-bold tabular-nums">{fmt(latest!.value)}</span>
            <span className="text-[13px] text-muted">on {dateText(latest!.date)}</span>
            {change !== null && (
              <span
                className={`text-[13px] font-semibold tabular-nums ${change < 0 ? 'text-bad' : 'text-ok'}`}
              >
                {change > 0 ? '+' : change < 0 ? '-' : ''}
                {fmt(Math.abs(change))} in {span} days
              </span>
            )}
          </p>
          <LineChart
            labels={[dateText(first!.date), dateText(latest!.date)]}
            values={points.map(p => p.value)}
            title={`${title}: ${fmt(latest!.value)} on ${dateText(latest!.date)}`}
          />
        </>
      )}
    </Card>
  );
}
