'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { contractsService } from '@/services/vendors.vendors';
import type { Contract, ContractListQuery } from '@/types/vendors';
import { CONTRACT_STATUS_CHIP, CONTRACT_TYPE_LABEL, plainVendorsError } from '../format';
import { useVendorsCaps } from '../hooks';
import { ContractDrawer, expiryText } from './ContractDrawer';
import { ContractFormDialog } from './ContractFormDialog';

export type ContractSegment = 'all' | 'active' | 'expiring' | 'expired' | 'draft';
const SEGMENTS: { key: ContractSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'expiring', label: 'Expiring in 60 days' },
  { key: 'expired', label: 'Expired' },
  { key: 'draft', label: 'Draft' },
];

/** The 8.2.1 query of an S4 chip. */
export function contractListQuery(segment: ContractSegment, page: number): ContractListQuery {
  return {
    ...(segment === 'active' ? { status: ['ACTIVE' as const] } : {}),
    ...(segment === 'expiring' ? { expiringWithinDays: 60 } : {}),
    ...(segment === 'expired' ? { status: ['EXPIRED' as const] } : {}),
    ...(segment === 'draft' ? { status: ['DRAFT' as const] } : {}),
    page,
    limit: 20,
  };
}

const MONTH_FMT = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
/** The next 12 months from `today` as `YYYY-MM` keys with labels ("Dec 2026"). */
export function nextMonths(today: string): { key: string; label: string }[] {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(y!, m! - 1 + i, 1));
    return { key: d.toISOString().slice(0, 7), label: MONTH_FMT.format(d) };
  });
}

/** S4 timeline: ACTIVE contracts ending in the next 12 months, one column per month. */
function EndDateTimeline({ tick, onOpen }: { tick: number; onOpen: (id: number) => void }) {
  const today = todayIST();
  const load = useLoad(
    () =>
      contractsService.list({ status: ['ACTIVE'], expiringWithinDays: 365, sortBy: 'endDate', limit: 100 }),
    `timeline-${tick}`,
  );
  const months = nextMonths(today);
  const byMonth = new Map<string, Contract[]>();
  for (const c of load.data?.items ?? []) {
    const k = c.endDate.slice(0, 7);
    byMonth.set(k, [...(byMonth.get(k) ?? []), c]);
  }
  if (load.error != null || !load.data || load.data.items.length === 0) return null;
  return (
    <section className="mb-4" aria-label="Contract end dates in the next 12 months">
      <h3 className="mb-2 text-[14px] font-bold uppercase tracking-wide text-muted">
        Ending in the next 12 months
      </h3>
      <ol className="flex gap-2 overflow-x-auto pb-1">
        {months.map(m => {
          const items = byMonth.get(m.key) ?? [];
          return (
            <li
              key={m.key}
              className={`min-w-[120px] flex-1 rounded-2xl p-2 ${items.length ? 'bg-[#f6e6c9]/70' : 'bg-white/40'}`}
              aria-label={`${m.label}: ${items.length} ending`}
            >
              <p className="text-[12px] font-semibold text-muted">{m.label}</p>
              {items.map(c => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onOpen(c.id)}
                  className="mt-1 block w-full truncate text-left text-[12.5px] font-semibold hover:underline"
                  title={`${c.title}, ends ${shortDate(c.endDate)}`}
                >
                  {c.title}
                </button>
              ))}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/**
 * Admin › Vendors › Contracts (spec 11 S4): end-date timeline (next 12 months), chips Active / Expiring in 60 days /
 * Expired, table, contract drawer (`?open=<id>` opens one), New contract.
 */
export function ContractsTab() {
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const asked = Number(params?.get('open'));
  const [segment, setSegment] = useState<ContractSegment>('all');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<number | null>(Number.isSafeInteger(asked) && asked > 0 ? asked : null);
  const [adding, setAdding] = useState(false);
  const query = contractListQuery(segment, page);
  const load = useLoad(
    () =>
      contractsService.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const changed = () => setTick(t => t + 1);
  const add = caps.contracts.create ? (
    <Button onClick={() => setAdding(true)}>New contract</Button>
  ) : undefined;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <Segments
          label="Contract status"
          options={SEGMENTS}
          value={segment}
          onChange={k => (setSegment(k), setPage(1))}
        />
        {add}
      </div>
      <EndDateTimeline tick={tick} onOpen={setOpen} />
      <LoadState
        load={load}
        feature="Contracts"
        isEmpty={d => d.items.length === 0}
        empty={
          segment === 'all'
            ? { title: 'No contracts', text: 'No contracts. Record your lift AMC first.', action: add }
            : { title: 'No contracts match', text: 'Try another filter.' }
        }
      >
        {data => (
          <>
            <Table
              cards
              caption="Contracts"
              head={['Contract', 'Vendor', 'Type', 'Period', 'Value', 'Assets', 'Status', '']}
            >
              {data.items.map(c => {
                const [label, tone] = CONTRACT_STATUS_CHIP[c.status];
                const expiry = expiryText(c);
                return (
                  <tr key={c.id} className={tr}>
                    <td data-label="Contract" className={td}>
                      <span className="font-semibold">{c.title}</span>
                    </td>
                    <td data-label="Vendor" className={td}>
                      {c.vendor?.legalName ?? '-'}
                    </td>
                    <td data-label="Type" className={td}>
                      {CONTRACT_TYPE_LABEL[c.contractType]}
                    </td>
                    <td data-label="Period" className={td}>
                      {shortDate(c.startDate)} to {shortDate(c.endDate)}
                      {expiry && <span className="block text-[12.5px] text-muted">{expiry}</span>}
                    </td>
                    <td data-label="Value" className={`${td} tabular-nums`}>
                      {inr(c.valuePaise)}
                    </td>
                    <td data-label="Assets" className={td}>
                      {c.coveredAssetCount}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <Button
                        size="xs"
                        variant="glass"
                        aria-label={`Open ${c.title}`}
                        onClick={() => setOpen(c.id)}
                      >
                        Open
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of contracts"
            />
          </>
        )}
      </LoadState>
      {open != null && (
        <ContractDrawer
          key={open}
          id={open}
          onClose={() => setOpen(null)}
          onChanged={changed}
          onOpen={setOpen}
        />
      )}
      {adding && (
        <ContractFormDialog
          onClose={() => setAdding(false)}
          onDone={c => {
            setAdding(false);
            changed();
            setOpen(c.id);
          }}
        />
      )}
    </div>
  );
}
