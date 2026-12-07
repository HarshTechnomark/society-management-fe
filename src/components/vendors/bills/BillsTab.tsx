'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { vendorBillsService as svc } from '@/services/vendors.bills';
import type { BillListQuery } from '@/types/vendors';
import { BILL_STATUS_CHIP, MATCH_STATUS_CHIP, plainVendorsError } from '../format';
import { useVendorsCaps } from '../hooks';
import { BillDrawer } from './BillDrawer';

export type BillSegment = 'all' | 'dueSoon' | 'unpaid' | 'variance' | 'drafts' | 'pending';
export const BILL_SEGMENTS: { key: BillSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'dueSoon', label: 'Due soon' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'variance', label: 'Variance' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'pending', label: 'Awaiting approval' },
];
/** "Due soon" = approved, unpaid bills due within 7 days (or overdue). */
export const DUE_SOON_DAYS = 7;

/** 8.4.1 list query of a segment, search and page. */
export function billQuery(segment: BillSegment, q: string, page: number, today = todayIST()): BillListQuery {
  const base: BillListQuery = { q: q.trim() || undefined, page, limit: 20 };
  switch (segment) {
    case 'dueSoon':
      return { ...base, dueBefore: addDaysIST(today, DUE_SOON_DAYS), sortBy: 'dueDate', sortOrder: 'asc' };
    case 'unpaid':
      return { ...base, status: ['APPROVED', 'PARTIALLY_PAID'], sortBy: 'dueDate', sortOrder: 'asc' };
    case 'variance':
      return { ...base, matchStatus: 'VARIANCE' };
    case 'drafts':
      return { ...base, status: ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'] };
    case 'pending':
      return { ...base, status: ['PENDING_APPROVAL'] };
    default:
      return base;
  }
}

const idParam = (v: string | null) => (v && /^[1-9]\d{0,15}$/.test(v) ? Number(v) : null);

/**
 * Vendors › Bills (S7): Due soon, Unpaid and Variance filters plus drafts and pending; columns bill, vendor, dates,
 * status, match, total and outstanding; "Record bill" opens the bill drawer. `?open=<id>` opens a bill and
 * `?po=<id>` starts a new bill against that purchase order (links from S6 and notifications).
 */
export function BillsTab() {
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const [segment, setSegment] = useState<BillSegment>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [drawer, setDrawer] = useState<{ id: number | null; po: number | null } | null>(() => {
    const open = idParam(params.get('open'));
    if (open) return { id: open, po: null };
    const po = idParam(params.get('po'));
    return po && caps.bills.create ? { id: null, po } : null;
  });
  const today = todayIST();
  const query = billQuery(segment, q, page, today);
  const load = useLoad(
    () =>
      svc.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[220px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Bill or invoice number"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        {caps.bills.create && (
          <div className="pb-4">
            <Button onClick={() => setDrawer({ id: null, po: null })}>Record bill</Button>
          </div>
        )}
      </div>
      <Segments
        label="Bill filter"
        options={BILL_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Vendor bills"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: segment === 'all' && !q ? 'No bills yet' : 'Nothing here',
          text:
            segment === 'dueSoon'
              ? `No approved bill is due in the next ${DUE_SOON_DAYS} days.`
              : 'Record vendor bills to match them with orders and pay them from Accounts.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Vendor bills"
              head={['Bill', 'Vendor', 'Dates', 'Status', 'Match', 'Total', 'Outstanding']}
            >
              {data.items.map(b => {
                const [label, tone] = BILL_STATUS_CHIP[b.status];
                const [mLabel, mTone] = MATCH_STATUS_CHIP[b.matchStatus];
                const unpaid = b.status === 'APPROVED' || b.status === 'PARTIALLY_PAID';
                const overdue = unpaid && b.dueDate < today;
                return (
                  <tr key={b.id} className={tr}>
                    <td data-label="Bill" className={td}>
                      <button
                        type="button"
                        className="block text-left font-semibold text-navy"
                        onClick={() => setDrawer({ id: b.id, po: null })}
                      >
                        {b.billNo ?? 'Draft'}
                      </button>
                      <span className="block text-[12.5px] text-muted">
                        Invoice {b.vendorInvoiceNo}
                        {b.poNumber ? ` · ${b.poNumber}` : ''}
                      </span>
                    </td>
                    <td data-label="Vendor" className={td}>
                      {b.vendor?.legalName ?? '-'}
                    </td>
                    <td data-label="Dates" className={td}>
                      <span className="block">{shortDate(b.billDate)}</span>
                      <span
                        className={`block text-[12.5px] ${overdue ? 'font-semibold text-bad' : 'text-muted'}`}
                      >
                        {overdue ? 'Overdue, ' : 'Due '}
                        {shortDate(b.dueDate)}
                      </span>
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                    <td data-label="Match" className={td}>
                      <Chip tone={mTone}>{mLabel}</Chip>
                    </td>
                    <td data-label="Total" className={td}>
                      {inr(b.totalPaise)}
                    </td>
                    <td data-label="Outstanding" className={td}>
                      {unpaid ? inr(b.outstandingPaise) : '-'}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of bills"
            />
          </>
        )}
      </LoadState>
      {drawer && (
        <BillDrawer
          billId={drawer.id}
          presetPoId={drawer.po}
          onClose={() => setDrawer(null)}
          onChanged={() => setTick(t => t + 1)}
        />
      )}
    </div>
  );
}
