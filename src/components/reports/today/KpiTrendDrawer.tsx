'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/Button';
import { Drawer } from '@/components/ui/Drawer';
import { useLoad } from '@/hooks/useLoad';
import { collectionsService } from '@/services/collections.service';
import { TREND_DAYS, type TrendDays } from '@/types/reports';
import { dateText, drillHref, plainReportsError, unitValue } from '../format';
import { useKpiTrend, useKpis, useReportsCaps } from '../hooks';
import { AnomalyNote } from '../risk/AnomalyNote';
import { TrendChart } from './TrendChart';

/** KPIs the nightly snapshot also keeps per building (BE `reports.kpi.ts` `byBuilding`). */
export const BUILDING_KPIS = ['dues.outstanding_paise', 'issues.open', 'occupancy.vacant_units'];

/** Whether the trend of a KPI can be split by building: the API's `dimensions` when sent, else `BUILDING_KPIS`. */
export const hasBuildingDimension = (kpiKey: string, dimensions: string[] | null | undefined) =>
  dimensions ? dimensions.includes('building') : BUILDING_KPIS.includes(kpiKey);

/**
 * KPI trend (spec 8.2, F04/F05/F21): definition and latest value from the registry (`useKpis()`), a 30 / 90 / 365
 * day line (`useKpiTrend`, default 90), an optional building dimension (`building:<id>`, shown with two or more
 * buildings, only for KPIs kept per building) and part d's `AnomalyNote` when the API flags one (Premium, 60+
 * points). Only with `caps.today.trends`.
 */
export function KpiTrendDrawer({
  kpiKey,
  open,
  onClose,
}: {
  kpiKey: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const caps = useReportsCaps();
  if (!open || !kpiKey || !caps.today.trends) return null;
  return <Inner key={kpiKey} kpiKey={kpiKey} onClose={onClose} drill={caps.today.kpiDrill} />;
}

function Inner({ kpiKey, onClose, drill }: { kpiKey: string; onClose: () => void; drill: boolean }) {
  const [days, setDays] = useState<TrendDays>(90);
  const [dim, setDim] = useState('ALL');
  const kpis = useKpis();
  const kpi = kpis.data?.find(k => k.key === kpiKey) ?? null;
  const trend = useKpiTrend(kpiKey, { days, dimensionKey: dim === 'ALL' ? undefined : dim });
  const byBuilding = hasBuildingDimension(kpiKey, kpi?.dimensions);
  const buildings = useLoad(
    () => (byBuilding ? collectionsService.buildings().catch(() => []) : Promise.resolve([])),
    `today-buildings-${byBuilding}`,
  );
  const blds = buildings.data ?? [];
  const title = kpi?.label ?? 'Trend';
  const href = drill ? drillHref(kpi?.drill) : null;
  const t = trend.data;

  return (
    <Drawer open onClose={onClose} title={title} description="How this figure moved, one value a day">
      <div className="flex flex-col gap-4" data-testid="kpi-trend">
        {kpi && (
          <section aria-label="Definition">
            <p className="text-[24px] font-bold tabular-nums">{unitValue(kpi.value, kpi.unit, true)}</p>
            {kpi.asOf && <p className="text-[12.5px] text-muted">As of {dateText(kpi.asOf)}</p>}
            {kpi.definition && <p className="mt-2 text-[13.5px]">{kpi.definition}</p>}
          </section>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <div role="group" aria-label="Period" className="inline-flex rounded-full bg-black/5 p-1">
            {TREND_DAYS.map(d => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={`min-h-9 rounded-full px-3 text-[13.5px] font-semibold ${
                  days === d ? 'bg-white shadow-sm' : 'text-muted'
                }`}
              >
                {d} days
              </button>
            ))}
          </div>
          {byBuilding && blds.length > 1 && (
            <label className="flex items-center gap-2 text-[13.5px]">
              <span className="text-muted">Building</span>
              <select
                value={dim}
                onChange={e => setDim(e.target.value)}
                className="min-h-9 rounded-xl border border-[var(--line)] bg-white/70 px-2"
              >
                <option value="ALL">All buildings</option>
                {blds.map(b => (
                  <option key={b.id} value={`building:${b.id}`}>
                    {b.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
        {trend.loading && !t ? (
          <div className="skeleton h-36 w-full" data-testid="trend-skeleton" />
        ) : trend.error != null ? (
          <ErrorState
            error={plainReportsError(trend.error)}
            title="The trend could not be loaded"
            action={
              <Button size="sm" onClick={trend.reload}>
                Try again
              </Button>
            }
          />
        ) : t ? (
          <>
            <TrendChart points={t.points} unit={t.unit} label={title} anomaly={t.anomaly} />
            <AnomalyNote anomaly={t.anomaly} />
          </>
        ) : null}
        {href && (
          <Link href={href} className="self-start text-[13.5px] font-semibold underline">
            Open the report
          </Link>
        )}
      </div>
    </Drawer>
  );
}
