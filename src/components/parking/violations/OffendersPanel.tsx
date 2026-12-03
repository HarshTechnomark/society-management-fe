'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useLoad } from '@/hooks/useLoad';
import { useReadableFeature } from '@/lib/entitlements';
import { parkingViolationsService as svc } from '@/services/parking.violations';
import { FEATURE, whenIST } from './format';

/** 8.15 repeat offenders (Premium `parking.repeat_offender_handling`): confirmed violations per flat in a window. */
export function OffendersPanel({ onPickUnit }: { onPickUnit?: (unitId: number, label: string) => void }) {
  const on = useReadableFeature(FEATURE.repeatOffenders);
  if (!on) return <PlanLocked title="Repeat offenders" />;
  return <Inner onPickUnit={onPickUnit} />;
}

function Inner({ onPickUnit }: { onPickUnit?: (unitId: number, label: string) => void }) {
  const [windowDays, setWindowDays] = useState('');
  const [minCount, setMinCount] = useState('');
  const [applied, setApplied] = useState<{ windowDays?: number; minCount?: number }>({});
  const r = useLoad(() => svc.offenders({ ...applied, limit: 50 }), JSON.stringify(applied));
  const wd = Number(windowDays);
  const mc = Number(minCount);
  const wdBad = windowDays !== '' && (!Number.isInteger(wd) || wd < 7 || wd > 180);
  const mcBad = minCount !== '' && (!Number.isInteger(mc) || mc < 1 || mc > 50);
  return (
    <div>
      <form
        aria-label="Offender filters"
        className="mb-3 grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        onSubmit={e => {
          e.preventDefault();
          if (wdBad || mcBad) return;
          setApplied({
            ...(windowDays ? { windowDays: wd } : {}),
            ...(minCount ? { minCount: mc } : {}),
          });
        }}
      >
        <Input
          label="Window (days)"
          hint="7 to 180; empty uses the setting."
          inputMode="numeric"
          value={windowDays}
          error={wdBad ? 'Enter 7 to 180.' : null}
          onChange={e => setWindowDays(e.target.value.replace(/\D/g, ''))}
        />
        <Input
          label="At least (violations)"
          hint="1 to 50; empty uses the setting."
          inputMode="numeric"
          value={minCount}
          error={mcBad ? 'Enter 1 to 50.' : null}
          onChange={e => setMinCount(e.target.value.replace(/\D/g, ''))}
        />
        <Button type="submit" variant="glass">
          Apply
        </Button>
      </form>
      {r.loading ? (
        <div className="skeleton h-32 w-full" />
      ) : r.error ? (
        <ErrorState error={r.error} action={<Button onClick={r.reload}>Try again</Button>} />
      ) : !r.data?.items.length ? (
        <EmptyState title="No repeat offenders" text="No flat crossed the limit in this window." />
      ) : (
        <ul aria-label="Repeat offenders" className="grid gap-2">
          {r.data.items.map(o => (
            <li key={o.unitId} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
              <p className="min-w-[90px] text-[16px] font-bold">{o.unitLabel}</p>
              <div className="min-w-0 flex-1 text-[13.5px]">
                <p>
                  {o.confirmedCount} confirmed · {o.finedCount} fined
                </p>
                <p className="text-muted">Last {whenIST(o.lastViolationAt)}</p>
              </div>
              {o.warningSentAt ? (
                <Chip tone="warn">{`Warned ${whenIST(o.warningSentAt)}`}</Chip>
              ) : (
                <Chip tone="neutral">Not warned</Chip>
              )}
              {onPickUnit && (
                <Button size="xs" variant="ghost" onClick={() => onPickUnit(o.unitId, o.unitLabel)}>
                  Show violations
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
