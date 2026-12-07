'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { inr, shortDate } from '@/lib/money';
import { purchaseOrdersService as svc } from '@/services/vendors.purchaseOrders';
import type { PoListQuery, PoStatus } from '@/types/vendors';
import { PO_STATUS_CHIP, plainVendorsError } from '../format';
import { useVendorOptionList, useVendorsCaps } from '../hooks';
import { ORDER_TYPE_LABEL, poHref } from './procurement';

export type PoSegment = 'all' | 'drafts' | 'pending' | 'open' | 'awaitingBill' | 'done';
export const PO_SEGMENTS: { key: PoSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'pending', label: 'Awaiting approval' },
  { key: 'open', label: 'Open' },
  { key: 'awaitingBill', label: 'Awaiting bill' },
  { key: 'done', label: 'Closed' },
];
const SEGMENT_STATUS: Record<PoSegment, PoStatus[] | undefined> = {
  all: undefined,
  drafts: ['DRAFT', 'CHANGES_REQUESTED', 'REJECTED'],
  pending: ['PENDING_APPROVAL'],
  open: ['APPROVED', 'ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED'],
  awaitingBill: undefined,
  done: ['CLOSED', 'CANCELLED'],
};

/** 8.3.1 list query of a segment, vendor filter, search and page. */
export function poQuery(segment: PoSegment, vendorId: number | null, q: string, page: number): PoListQuery {
  return {
    status: SEGMENT_STATUS[segment],
    awaitingBill: segment === 'awaitingBill' ? true : undefined,
    vendorId: vendorId ?? undefined,
    q: q.trim() || undefined,
    page,
    limit: 20,
  };
}

/**
 * Vendors › Purchase orders (S5, S6 list): status segments, the "Awaiting bill" chip (8.3.1 `awaitingBill`), vendor
 * filter (for members who may list vendors), search on PO number or title, "New purchase order". A row opens S6.
 */
export function PurchaseOrdersTab() {
  const caps = useVendorsCaps();
  const [segment, setSegment] = useState<PoSegment>('all');
  const [vendorId, setVendorId] = useState<number | null>(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = poQuery(segment, vendorId, q, page);
  const load = useLoad(
    () =>
      svc.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    JSON.stringify(query),
  );
  // D1 options: PO viewers without vendor view (Accountants) can filter by vendor too.
  const vendors = useVendorOptionList(true, true);

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3">
          <div className="min-w-[220px]">
            <Input
              label="Search"
              type="search"
              value={q}
              placeholder="PO number or title"
              onChange={e => (setQ(e.target.value), setPage(1))}
            />
          </div>
          {(vendors.data?.length ?? 0) > 0 && (
            <div className="min-w-[220px]">
              <Select
                label="Vendor"
                value={vendorId ? String(vendorId) : ''}
                onChange={e => (setVendorId(Number(e.target.value) || null), setPage(1))}
                options={[
                  { value: '', label: 'All vendors' },
                  ...(vendors.data ?? []).map(v => ({ value: String(v.id), label: v.legalName })),
                ]}
              />
            </div>
          )}
        </div>
        {caps.po.create && (
          <div className="pb-4">
            <Link href="/admin/vendors/purchase-orders/new" className={buttonClasses('primary', 'md')}>
              New purchase order
            </Link>
          </div>
        )}
      </div>
      <Segments
        label="Purchase order status"
        options={PO_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Purchase orders"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: segment === 'all' && !q && !vendorId ? 'No purchase orders yet' : 'Nothing here',
          text:
            segment === 'awaitingBill'
              ? 'Every received order has been billed.'
              : 'Raise a purchase order to get a purchase approved and numbered.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Purchase orders"
              head={['Order', 'Vendor', 'Status', 'Total', 'Received', 'Ordered on']}
            >
              {data.items.map(p => {
                const [label, tone] = PO_STATUS_CHIP[p.status];
                const toBill = p.receivedValuePaise > p.billedTaxablePaise;
                return (
                  <tr key={p.id} className={tr}>
                    <td data-label="Order" className={td}>
                      <Link href={poHref(p.id)} className="block font-semibold text-navy">
                        {p.poNumber ?? 'Draft'}
                      </Link>
                      <span className="block text-[12.5px] text-muted">
                        {p.title} · {ORDER_TYPE_LABEL[p.orderType]}
                      </span>
                    </td>
                    <td data-label="Vendor" className={td}>
                      {p.vendor?.legalName ?? '-'}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                      {toBill && ['ISSUED', 'PARTIALLY_RECEIVED', 'RECEIVED'].includes(p.status) && (
                        <span className="mt-1 block">
                          <Chip tone="warn">Awaiting bill</Chip>
                        </span>
                      )}
                    </td>
                    <td data-label="Total" className={td}>
                      {inr(p.totalPaise)}
                    </td>
                    <td data-label="Received" className={td}>
                      {p.receivedValuePaise ? inr(p.receivedValuePaise) : '-'}
                    </td>
                    <td data-label="Ordered on" className={td}>
                      {p.orderDate ? shortDate(p.orderDate) : '-'}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of purchase orders"
            />
          </>
        )}
      </LoadState>
    </div>
  );
}
