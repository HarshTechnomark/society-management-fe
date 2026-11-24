'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Button } from '@/components/ui/Button';
import { useLoad, type Loaded } from '@/hooks/useLoad';
import { isPlanError, plainError } from './format';

/**
 * `useLoad` plus a quiet refresh every `ms` while the tab is visible (the live log and summary; the app has no
 * realtime client yet, so `society:<id>:gate` events are approximated by polling). A failed refresh keeps the old data.
 */
export function usePolled<T>(fn: (background: boolean) => Promise<T>, key: string, ms: number): Loaded<T> {
  const load = useLoad(() => fn(false), key);
  const [fresh, setFresh] = useState<{ key: string; data: T } | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => {
    if (!ms) return;
    const id = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fnRef.current(true).then(
        data => setFresh({ key, data }),
        () => undefined,
      );
    }, ms);
    return () => window.clearInterval(id);
  }, [key, ms]);
  const useFresh = fresh !== null && fresh.key === key && !load.loading && load.error == null;
  return {
    ...load,
    data: useFresh ? fresh.data : load.data,
    reload: () => {
      setFresh(null);
      load.reload();
    },
  };
}

/**
 * The state every module 17 tab shows (spec 11.3): skeleton rows, the upgrade card on a 402, the error with its
 * `requestId`, an empty state with a primary action, or the content.
 */
export function LoadState<T>({
  load,
  feature,
  empty,
  isEmpty,
  rows = 4,
  children,
}: {
  load: Loaded<T>;
  /** Shown in the upgrade card: "Patrol is not part of your current plan". */
  feature: string;
  empty?: { title: string; text?: string; action?: ReactNode };
  isEmpty?: (data: T) => boolean;
  rows?: number;
  children: (data: T) => ReactNode;
}) {
  if (load.error != null) {
    if (isPlanError(load.error)) return <PlanLocked title={feature} />;
    return (
      <ErrorState
        error={plainError(load.error)}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
      />
    );
  }
  if (load.loading || load.data === null)
    return (
      <div aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="skeleton mb-2 h-12 w-full" data-testid="skeleton-row" />
        ))}
      </div>
    );
  if (empty && isEmpty?.(load.data)) return <EmptyState {...empty} />;
  return <>{children(load.data)}</>;
}

export function Pager({
  page,
  totalPages,
  onPage,
  label,
}: {
  page: number;
  totalPages: number;
  onPage: (p: number) => void;
  label: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label={label} className="mt-3 flex items-center justify-between gap-2">
      <Button size="sm" variant="glass" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Previous
      </Button>
      <span className="text-[13px] text-muted">
        Page {page} of {totalPages}
      </span>
      <Button size="sm" variant="glass" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

/**
 * A table that scrolls sideways on phones. With `cards` (the Visitors tabs, spec 11.1 phone layout) every row becomes a
 * card below 640 px instead and each cell shows its column name from `data-label`; use `cardTd` and `cardTr` then.
 */
export function Table({
  caption,
  head,
  cards,
  children,
}: {
  caption: string;
  head: string[];
  cards?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={cards ? 'sm:overflow-x-auto' : 'overflow-x-auto'}>
      <table
        className={`w-full text-left text-[14px] ${cards ? 'max-sm:block sm:min-w-[640px]' : 'min-w-[640px]'}`}
        data-layout={cards ? 'cards-on-phone' : undefined}
      >
        <caption className="sr-only">{caption}</caption>
        <thead className={cards ? 'max-sm:sr-only' : undefined}>
          <tr className="border-b border-[var(--line)] text-[12px] uppercase tracking-wide text-muted">
            {head.map((h, i) => (
              <th key={i} scope="col" className="px-2 py-2 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={cards ? 'max-sm:flex max-sm:flex-col max-sm:gap-2' : undefined}>{children}</tbody>
      </table>
    </div>
  );
}

export const td = 'px-2 py-2.5 align-top';
export const tr = 'border-b border-[var(--line)] last:border-0';
/** Cell and row of a `cards` table: table cells on wide screens, label and value lines of a card on phones. */
export const cardTd = `${td} max-sm:flex max-sm:items-start max-sm:justify-between max-sm:gap-3 max-sm:px-0 max-sm:py-1 max-sm:text-right max-sm:before:shrink-0 max-sm:before:text-left max-sm:before:text-[12px] max-sm:before:font-semibold max-sm:before:text-muted max-sm:before:content-[attr(data-label)] max-sm:empty:hidden`;
export const cardTr = `${tr} max-sm:block max-sm:rounded-2xl max-sm:border-0 max-sm:bg-white/50 max-sm:p-3`;

/** A KPI tile: big number and a label. */
export function Kpi({
  label,
  value,
  tone,
}: {
  label: string;
  value: ReactNode;
  tone?: 'ok' | 'warn' | 'bad';
}) {
  const color =
    tone === 'ok' ? 'text-[#14583a]' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-[#6f4200]' : '';
  return (
    <div className="glass p-4">
      <p className={`text-[26px] font-bold leading-tight ${color}`}>{value}</p>
      <p className="text-[13px] text-muted">{label}</p>
    </div>
  );
}
