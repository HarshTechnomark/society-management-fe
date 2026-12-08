'use client';
import Link from 'next/link';
import type { LockedTile as LockedTileData, TodayTile } from '@/types/reports';
import { tileErrorText, tileHref, unitValue } from '../format';
import { PLANS_HREF, secondaryText, tileLabel } from './tiles';

const BOX = 'glass relative flex min-h-[112px] flex-col p-4';

function Body({ tile }: { tile: TodayTile }) {
  const sub = secondaryText(tile);
  return (
    <>
      <span className="pr-8 text-[12.5px] font-semibold uppercase tracking-wide text-muted">
        {tile.label}
      </span>
      <span
        className="mt-1 text-[24px] font-bold tabular-nums max-[700px]:text-[21px]"
        data-testid="tile-value"
      >
        {unitValue(tile.value, tile.unit, true)}
      </span>
      {sub && <span className="text-[13px] text-muted">{sub}</span>}
    </>
  );
}

/**
 * Spec 11.1 KPI tile: label, value (`unitValue(value, unit, true)`), secondary line ("₹x of ₹y", "14 flats
 * overdue"). An OK tile with a drill target is a link (`<a href>`, keyboard focusable) to `tileHref(tile)` unless
 * `link` is off (no `reports.kpi_drill_down`). `state: ERROR` shows `tileErrorText(errorCode)` with Retry
 * (`onRetry`) and never hides the other tiles. `onTrend` adds a "Trend" button beside the link (not inside it).
 */
export function KpiTile({
  tile,
  onRetry,
  link = true,
  onTrend,
}: {
  tile: TodayTile;
  onRetry?: () => void;
  link?: boolean;
  onTrend?: () => void;
}) {
  if (tile.state === 'ERROR')
    return (
      <div className={BOX} data-testid="kpi-tile" data-key={tile.key} data-state="ERROR">
        <span className="text-[12.5px] font-semibold uppercase tracking-wide text-muted">{tile.label}</span>
        <p role="alert" className="mt-1 text-[14px] font-semibold text-bad">
          {tileErrorText(tile.errorCode)}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-auto self-start text-[13.5px] font-semibold underline"
            aria-label={`Retry ${tile.label}`}
          >
            Retry
          </button>
        )}
      </div>
    );
  const href = link ? tileHref(tile) : null;
  return (
    <div className={BOX} data-testid="kpi-tile" data-key={tile.key} data-state="OK">
      {href ? (
        <Link
          href={href}
          className="flex flex-1 flex-col rounded-xl outline-offset-4 after:absolute after:inset-0 after:content-['']"
        >
          <Body tile={tile} />
        </Link>
      ) : (
        <div className="flex flex-1 flex-col">
          <Body tile={tile} />
        </div>
      )}
      {onTrend && (
        <button
          type="button"
          onClick={onTrend}
          aria-label={`Trend for ${tile.label}`}
          title="Trend"
          className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-black/5"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 17l6-6 4 4 8-8M15 7h6v6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** A tile whose plan feature is missing (listed only for `settings.subscription.view`, spec 2.1). */
export function LockedKpiTile({ locked }: { locked: LockedTileData }) {
  const label = tileLabel(locked.key);
  return (
    <div className={`${BOX} opacity-80`} data-testid="kpi-tile" data-key={locked.key} data-state="LOCKED">
      <span className="flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-wide text-muted">
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden="true"
        >
          <rect x="5" y="11" width="14" height="9" rx="2" />
          <path d="M8 11V8a4 4 0 018 0v3" />
        </svg>
        {label}
      </span>
      <p className="mt-1 text-[14px] text-muted">Not in your plan</p>
      <Link href={PLANS_HREF} className="mt-auto self-start text-[13.5px] font-semibold underline">
        See plans<span className="sr-only"> for {label}</span>
      </Link>
    </div>
  );
}

export function KpiTileSkeleton() {
  return <div className="skeleton h-[112px] w-full rounded-2xl" data-testid="tile-skeleton" />;
}
