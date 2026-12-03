'use client';
import { useState } from 'react';
import { Pager } from '@/components/billing/useServerList';
import { Card } from '@/components/common/PageHead';
import { ErrorState } from '@/components/common/ErrorState';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import type { Pagination } from '@/lib/apiClient';
import { drawKeyOf } from '@/services/parking.meMappers';
import type { DrawStatus, DrawSummary, VehicleClass } from '@/types/parking.me';
import { CLASS_LABEL, DRAW_CHIP, whenText } from './format';

export type DrawFilter = 'ALL' | DrawStatus;
export const DRAW_FILTERS: { key: DrawFilter; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'PENDING', label: 'Waiting for confirmation' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'REJECTED', label: 'Rejected' },
];
const DRAW_KEY = /^PLO-\d{4}-\d{2}-\d{6}$/;

/**
 * Admin lottery draws of one vehicle class (`GET /parking/waitlist/draws`, newest first, server paged) with a status
 * filter. "View result" / "Review and confirm" opens the 8.17 result. A rejected draw whose flats were drawn again
 * leaves this list, so a draw can still be opened by its number (audits, the result file).
 */
export function DrawsList({
  vehicleClass,
  filter,
  onFilter,
  rows,
  pagination,
  page,
  onPage,
  loading,
  error,
  onRetry,
  canDecide,
  onOpen,
}: {
  vehicleClass: VehicleClass;
  filter: DrawFilter;
  onFilter: (f: DrawFilter) => void;
  rows: DrawSummary[];
  pagination: Pagination | null;
  page: number;
  onPage: (p: number) => void;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  canDecide: boolean;
  onOpen: (drawKey: string) => void;
}) {
  const [lookup, setLookup] = useState('');
  const key = drawKeyOf(lookup.trim().toUpperCase());
  return (
    <Card
      title={`${CLASS_LABEL[vehicleClass]} lottery draws`}
      sub="A draw offers slots only after a second committee member confirms it."
    >
      <Segments label="Draw status" value={filter} onChange={onFilter} options={DRAW_FILTERS} />
      {loading ? (
        <div className="skeleton h-24 w-full" />
      ) : error ? (
        <ErrorState error={error} action={<Button onClick={onRetry}>Retry</Button>} />
      ) : rows.length === 0 ? (
        <p className="text-[13.5px] text-muted">
          {filter === 'ALL' ? 'No lottery has been run for this vehicle type.' : 'No draw with this status.'}
        </p>
      ) : (
        <ul aria-label="Lottery draws" className="flex flex-col gap-2">
          {rows.map(d => {
            const [label, tone] = DRAW_CHIP[d.drawStatus];
            const decide = d.drawStatus === 'PENDING' && canDecide;
            return (
              <li
                key={d.drawKey}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/60 px-3 py-2"
              >
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{d.drawRef}</span>
                    <Chip tone={tone}>{label}</Chip>
                  </div>
                  <span className="text-[12.5px] text-muted">
                    {d.entryCount} {d.entryCount === 1 ? 'flat' : 'flats'} · {d.slotCount}{' '}
                    {d.slotCount === 1 ? 'slot' : 'slots'} · run {whenText(d.drawnAt)}
                    {d.drawnBy ? ` by ${d.drawnBy.name}` : ''}
                    {d.drawStatus !== 'PENDING' && d.decidedAt
                      ? ` · ${d.drawStatus === 'CONFIRMED' ? 'confirmed' : 'rejected'} ${whenText(d.decidedAt)}${
                          d.decidedBy ? ` by ${d.decidedBy.name}` : ''
                        }`
                      : ''}
                  </span>
                </div>
                <Button
                  size="xs"
                  variant={decide ? 'primary' : 'glass'}
                  onClick={() => onOpen(d.drawKey)}
                  aria-label={`${decide ? 'Review and confirm' : 'View result'} ${d.drawRef}`}
                >
                  {decide ? 'Review and confirm' : 'View result'}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <Pager pagination={pagination} page={page} onPage={onPage} />
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={e => {
          e.preventDefault();
          if (DRAW_KEY.test(key)) onOpen(key);
        }}
      >
        <div className="min-w-[220px] flex-1">
          <Input
            label="Open a draw by number"
            value={lookup}
            onChange={e => setLookup(e.target.value)}
            placeholder="PLO/2026-27/000001"
            hint="Also finds a rejected draw whose flats were drawn again."
            error={
              lookup.trim() && !DRAW_KEY.test(key)
                ? 'Use the draw number, for example PLO/2026-27/000001.'
                : null
            }
          />
        </div>
        <Button type="submit" variant="glass" size="sm" className="mb-4">
          Open
        </Button>
      </form>
    </Card>
  );
}
