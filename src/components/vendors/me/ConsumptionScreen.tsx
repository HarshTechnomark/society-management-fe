'use client';
import { useState } from 'react';
import { useMyUnits } from '@/components/amenities/resident/useMyUnits';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { monthLabel } from '@/components/staff/roster/time';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { ApiError } from '@/lib/apiClient';
import type { Consumption } from '@/types/vendors';
import { milliText, plainVendorsError } from '../format';
import { useConsumption } from '../hooks';
import { monthsEnding } from '../meters/meterRules';

/** S14 shows six months of water use. */
export const CONSUMPTION_MONTHS = 6;
export const NO_METER_TEXT =
  'Your flat has no water meter readings yet. They show here once the society approves them.';

/** "Oct" from "2026-10". */
const shortMonth = (ym: string) =>
  new Intl.DateTimeFormat('en-IN', { month: 'short', timeZone: 'UTC' }).format(
    new Date(`${ym}-01T00:00:00Z`),
  );

/**
 * Resident app › Pay › Water usage (spec 11 S14, 8.9.6): flat picker when the resident has several flats, monthly
 * bars for 6 months in kL (estimated months marked) and the society median line (only when the API sends it, at
 * least 10 flats). With no approved reading for the flat the card says so; a flat without a billable water meter
 * gets no usage card (the menu link is hidden too, see `useWaterUsageShown`).
 */
export function ConsumptionScreen() {
  const { units, loading: unitsLoading } = useMyUnits();
  const [picked, setPicked] = useState<number | null>(null);
  const unitId = picked ?? units[0]?.unitId ?? null;
  const data = useConsumption(unitId ? { unitId, meterType: 'WATER', months: CONSUMPTION_MONTHS } : null);

  return (
    <Page>
      <PageHead title="Water usage" sub="Your flat's monthly water use from the approved meter readings." />
      {units.length > 1 && (
        <div className="mb-4 w-48">
          <Select
            label="Flat"
            value={unitId ? String(unitId) : ''}
            onChange={e => setPicked(Number(e.target.value))}
            options={units.map(u => ({ value: String(u.unitId), label: u.unitLabel }))}
          />
        </div>
      )}
      <Card>
        {unitsLoading || (unitId && data.loading) ? (
          <div aria-busy="true" aria-label="Loading" className="skeleton h-56 w-full" />
        ) : !unitId ? (
          <EmptyState title="No flat" text="Water usage shows for the flats you live in or own." />
        ) : data.error ? (
          data.error instanceof ApiError && data.error.status === 404 ? (
            <EmptyState title="No water meter" text={NO_METER_TEXT} />
          ) : (
            <ErrorState
              error={plainVendorsError(data.error)}
              action={
                <Button size="sm" onClick={data.reload}>
                  Try again
                </Button>
              }
            />
          )
        ) : data.data && !data.data.hasBillableMeter ? (
          <EmptyState
            title="Water usage is not tracked"
            text={`Flat ${data.data.unit.label} has no billable water meter, so there is no water usage to show.`}
          />
        ) : !data.data || data.data.months.length === 0 ? (
          <EmptyState title="No water meter readings" text={NO_METER_TEXT} />
        ) : (
          <UsageBars c={data.data} />
        )}
      </Card>
    </Page>
  );
}

/** Bars per month (kL) with the society median as a dashed line. */
export function UsageBars({ c }: { c: Consumption }) {
  const byMonth = new Map(c.months.map(m => [m.month, m]));
  const last = [...c.months].sort((a, b) => a.month.localeCompare(b.month)).at(-1)!.month;
  const months = monthsEnding(last, CONSUMPTION_MONTHS);
  const median = c.societyMedianMilli;
  const top = Math.max(1, median ?? 0, ...c.months.map(m => m.consumptionMilli));
  const latest = byMonth.get(last)!;
  const pct = (v: number) => `${Math.round((v / top) * 100)}%`;

  return (
    <div>
      <p className="text-[14px] text-muted">Flat {c.unit.label}</p>
      <p className="mb-4 text-[15px]">
        <strong className="text-[22px]">{milliText(latest.consumptionMilli)} kL</strong> in {monthLabel(last)}
        {latest.isEstimated ? ' (estimated)' : ''}
        {median != null && (
          <span className="block text-[13.5px] text-muted">
            Society median {milliText(median)} kL
            {latest.consumptionMilli > median ? ', you used more than most flats' : ''}
          </span>
        )}
      </p>
      <div
        className="relative h-48"
        role="img"
        aria-label={`Water use for the last ${CONSUMPTION_MONTHS} months`}
      >
        {median != null && (
          <div
            data-testid="median-line"
            className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-[#c9a961]"
            style={{ bottom: pct(median) }}
          >
            <span className="absolute -top-5 right-0 text-[11.5px] text-gold-ink">Median</span>
          </div>
        )}
        <div className="flex h-full items-end gap-2">
          {months.map(ym => {
            const m = byMonth.get(ym);
            return (
              <div key={ym} className="flex h-full flex-1 flex-col items-center justify-end">
                {m ? (
                  <div
                    data-testid={`bar-${ym}`}
                    className={`w-full max-w-12 rounded-t-[8px] ${m.isEstimated ? 'bg-navy/40' : 'bg-navy'}`}
                    style={{ height: pct(m.consumptionMilli) }}
                    title={`${monthLabel(ym)}: ${milliText(m.consumptionMilli)} kL${m.isEstimated ? ' (estimated)' : ''}`}
                  />
                ) : (
                  <div className="w-full max-w-12 border-b border-black/10" />
                )}
              </div>
            );
          })}
        </div>
      </div>
      <ul className="mt-2 flex gap-2" aria-label="Monthly water use">
        {months.map(ym => {
          const m = byMonth.get(ym);
          return (
            <li key={ym} className="flex-1 text-center text-[12px]">
              <span className="block font-semibold">{shortMonth(ym)}</span>
              <span className="block text-muted">
                {m ? `${milliText(m.consumptionMilli)} kL` : 'No reading'}
              </span>
              {m?.isEstimated && <Chip tone="warn">Estimated</Chip>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
