'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { visitorsService } from '@/services/visitors.service';
import type { EntryListQuery, Paged, VisitorEntry } from '@/types/visitors';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr, usePolled } from './common';
import { EntryDrawer } from './EntryDrawer';
import { ENTRY_LABEL, ENTRY_TONE, gateError, timeText } from './format';

export type LogSegment = 'ALL' | 'INSIDE' | 'GUEST' | 'DELIVERY' | 'CAB' | 'SERVICE';
export const LOG_SEGMENTS: { key: LogSegment; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'INSIDE', label: 'Inside now' },
  { key: 'GUEST', label: 'Guests' },
  { key: 'DELIVERY', label: 'Deliveries' },
  { key: 'CAB', label: 'Cabs' },
  { key: 'SERVICE', label: 'Service' },
];

export interface LogFilters {
  segment: LogSegment;
  q: string;
  from: string;
  to: string;
  page: number;
}
export const initialLogFilters: LogFilters = { segment: 'ALL', q: '', from: '', to: '', page: 1 };

/** The segment chips map to 8.11.1 filters: "Inside now" is `status=INSIDE`, the others `visitorType`. */
export function logQuery(f: LogFilters): EntryListQuery {
  return {
    status: f.segment === 'INSIDE' ? 'INSIDE' : undefined,
    visitorType: f.segment !== 'ALL' && f.segment !== 'INSIDE' ? f.segment : undefined,
    q: f.q.trim() || undefined,
    from: f.from || undefined,
    to: f.to || f.from || undefined,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    page: f.page,
    limit: 20,
  };
}

/** Visitor log tab (spec 11.1 Log): search, segments, table, Mark exited, row drawer, live refresh. */
export function LogTab({
  filters,
  onFilters,
  canEdit,
  onChanged,
}: {
  filters: LogFilters;
  onFilters: (f: LogFilters) => void;
  canEdit: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const query = logQuery(filters);
  const load = usePolled<Paged<VisitorEntry>>(
    background => visitorsService.entries(query, { background }),
    JSON.stringify(query),
    30000,
  );
  const [openId, setOpenId] = useState<number | null>(null);
  const [exiting, setExiting] = useState<VisitorEntry | null>(null);
  const set = (patch: Partial<LogFilters>) => onFilters({ ...filters, page: 1, ...patch });
  const refresh = () => {
    load.reload();
    onChanged();
  };

  return (
    <div>
      <Input
        label="Search"
        type="search"
        placeholder="Search name, flat or purpose"
        value={filters.q}
        onChange={e => set({ q: e.target.value })}
        autoComplete="off"
      />
      <div className="mt-3">
        <Segments
          label="Visitor filters"
          options={LOG_SEGMENTS}
          value={filters.segment}
          onChange={k => set({ segment: k })}
        />
      </div>
      <div className="mb-3 grid gap-3 sm:grid-cols-2">
        <Input
          label="From"
          type="date"
          value={filters.from}
          onChange={e => set({ from: e.target.value })}
          hint="Empty: today"
        />
        <Input label="To" type="date" value={filters.to} onChange={e => set({ to: e.target.value })} />
      </div>
      <LoadState
        load={load}
        feature="The visitor log"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'No visitors', text: 'No visits match these filters.' }}
      >
        {data => (
          <>
            <Table cards caption="Visitor log" head={['Visitor', 'To flat', 'Gate', 'In', 'Out', '']}>
              {data.items.map(e => (
                <tr
                  key={e.id}
                  className={`${tr} cursor-pointer hover:bg-white/40`}
                  onClick={() => setOpenId(e.id)}
                  aria-label={`Open visit of ${e.visitor.name}`}
                >
                  <td data-label="Visitor" className={td}>
                    <span className="block font-semibold">
                      {e.visitor.name}
                      {e.watchlist && (
                        <Chip tone="bad" className="ml-1.5">
                          Watchlist
                        </Chip>
                      )}
                    </span>
                    <span className="block text-[12.5px] text-muted">
                      {[e.purpose, e.approvedVia].filter(Boolean).join(' · ') || '-'}
                    </span>
                  </td>
                  <td data-label="To flat" className={td}>
                    {e.destination === 'SOCIETY_OFFICE' ? (
                      'Society office'
                    ) : e.unitLabel ? (
                      <Link href="/admin/units" className="underline" onClick={ev => ev.stopPropagation()}>
                        {e.unitLabel}
                      </Link>
                    ) : (
                      '-'
                    )}
                  </td>
                  <td data-label="Gate" className={td}>
                    {e.entryGate?.name ?? '-'}
                  </td>
                  <td data-label="In" className={td}>
                    {timeText(e.checkedInAt)}
                  </td>
                  <td data-label="Out" className={td}>
                    {e.status === 'INSIDE' ? (
                      <Chip tone="ok">Inside</Chip>
                    ) : e.checkedOutAt ? (
                      timeText(e.checkedOutAt)
                    ) : (
                      <Chip tone={ENTRY_TONE[e.status]}>{ENTRY_LABEL[e.status]}</Chip>
                    )}
                  </td>
                  <td data-label="" className={`${td} text-right`}>
                    {canEdit && e.status === 'INSIDE' && (
                      <Button
                        size="xs"
                        variant="glass"
                        onClick={ev => {
                          ev.stopPropagation();
                          setExiting(e);
                        }}
                      >
                        Mark exited
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager
              page={filters.page}
              totalPages={data.totalPages}
              onPage={p => onFilters({ ...filters, page: p })}
              label="Pages of the visitor log"
            />
          </>
        )}
      </LoadState>
      {openId != null && (
        <EntryDrawer
          key={openId}
          id={openId}
          canEdit={canEdit}
          onClose={() => setOpenId(null)}
          onChanged={refresh}
        />
      )}
      <ConfirmReason
        open={exiting != null}
        title="Mark exited"
        description={exiting ? `${exiting.visitor.name} will be shown as exited now.` : undefined}
        confirmLabel="Mark exited"
        variant="primary"
        minLength={3}
        onCancel={() => setExiting(null)}
        onConfirm={async reason => {
          if (!exiting) return;
          try {
            await visitorsService.exit(exiting.id, { reason, version: exiting.version });
            toast.show('Marked as exited');
            setExiting(null);
            refresh();
          } catch (err) {
            toast.show(gateError(err), 'error');
          }
        }}
      />
    </div>
  );
}
