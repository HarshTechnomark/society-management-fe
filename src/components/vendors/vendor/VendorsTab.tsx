'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { shortDate } from '@/lib/money';
import { vendorsService } from '@/services/vendors.vendors';
import { VENDOR_CATEGORIES, type VendorCategory, type VendorListQuery } from '@/types/vendors';
import {
  BANK_STATUS_CHIP,
  VENDOR_CATEGORY_LABEL,
  VENDOR_STATUS_CHIP,
  plainVendorsError,
  ratingLabel,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { VendorFormDialog } from './VendorFormDialog';

export type VendorSegment = 'current' | 'ACTIVE' | 'SUSPENDED' | 'BLACKLISTED' | 'INACTIVE';
const SEGMENTS: { key: VendorSegment; label: string }[] = [
  { key: 'current', label: 'All' },
  { key: 'ACTIVE', label: 'Active' },
  { key: 'SUSPENDED', label: 'Suspended' },
  { key: 'BLACKLISTED', label: 'Blacklisted' },
  { key: 'INACTIVE', label: 'Inactive' },
];

/** The 8.1.1 query of the S1 filters ("All" is the API default: everything except INACTIVE). */
export function vendorListQuery(f: {
  segment: VendorSegment;
  q: string;
  category: VendorCategory | '';
  kycExpiring: boolean;
  page: number;
}): VendorListQuery {
  const text = f.q.trim();
  return {
    ...(f.segment !== 'current' ? { status: [f.segment] } : {}),
    ...(text ? { q: text.slice(0, 100) } : {}),
    ...(f.category ? { category: f.category } : {}),
    ...(f.kycExpiring ? { kycExpiring: true } : {}),
    page: f.page,
    limit: 20,
  };
}

/** Admin › Vendors › Vendors (spec 11 S1): search, category / status / KYC-expiring filters, table, Add vendor. */
export function VendorsTab() {
  const caps = useVendorsCaps();
  const router = useRouter();
  const [segment, setSegment] = useState<VendorSegment>('current');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<VendorCategory | ''>('');
  const [kycExpiring, setKycExpiring] = useState(false);
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const query = vendorListQuery({ segment, q, category, kycExpiring, page });
  const load = useLoad(
    () =>
      vendorsService.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    JSON.stringify(query),
  );
  const filtered = segment !== 'current' || !!q.trim() || !!category || kycExpiring;
  const add = caps.vendors.create ? <Button onClick={() => setAdding(true)}>Add vendor</Button> : undefined;
  const open = (id: number) => router.push(`/admin/vendors/${id}`);

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[220px] flex-1">
          <Input
            label="Search"
            type="search"
            placeholder="Name, code or GSTIN"
            value={q}
            maxLength={100}
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label="Category"
            value={category}
            onChange={e => (setCategory(e.target.value as VendorCategory | ''), setPage(1))}
            options={[
              { value: '', label: 'All categories' },
              ...VENDOR_CATEGORIES.map(c => ({ value: c, label: VENDOR_CATEGORY_LABEL[c] })),
            ]}
          />
        </div>
        {add && <div className="pb-4">{add}</div>}
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <Segments
          label="Vendor status"
          options={SEGMENTS}
          value={segment}
          onChange={k => (setSegment(k), setPage(1))}
        />
        <button
          type="button"
          aria-pressed={kycExpiring}
          onClick={() => (setKycExpiring(v => !v), setPage(1))}
          className={`mb-3 rounded-full px-3.5 py-1.5 text-[13px] font-semibold ${
            kycExpiring ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2 hover:bg-white/90'
          }`}
        >
          KYC expiring
        </button>
      </div>
      <LoadState
        load={load}
        feature="Vendors"
        isEmpty={d => d.items.length === 0}
        empty={
          filtered
            ? { title: 'No vendors match', text: 'Try another filter or search.' }
            : {
                title: 'No vendors yet',
                text: 'No vendors yet. Add your lift, plumbing and security vendors.',
                action: add,
              }
        }
      >
        {data => (
          <>
            <Table
              cards
              caption="Vendors"
              head={[
                'Code',
                'Name',
                'Category',
                'GSTIN',
                'Bank',
                ...(caps.vendors.rating ? ['Rating'] : []),
                'Status',
                '',
              ]}
            >
              {data.items.map(v => {
                const [bank, bankTone] = BANK_STATUS_CHIP[v.bankStatus];
                const [status, statusTone] = VENDOR_STATUS_CHIP[v.status];
                return (
                  <tr key={v.id} className={tr}>
                    <td data-label="Code" className={`${td} tabular-nums`}>
                      {v.vendorCode}
                    </td>
                    <td data-label="Name" className={td}>
                      <span className="block">
                        <Link href={`/admin/vendors/${v.id}`} className="font-semibold hover:underline">
                          {v.legalName}
                        </Link>
                        {v.tradeName && <span className="block text-[12.5px] text-muted">{v.tradeName}</span>}
                        {v.kycHasExpired ? (
                          <Chip tone="bad" className="mt-1">
                            KYC expired
                          </Chip>
                        ) : v.kycNextExpiryOn ? (
                          <span className="block text-[12.5px] text-muted">
                            KYC valid till {shortDate(v.kycNextExpiryOn)}
                          </span>
                        ) : null}
                      </span>
                    </td>
                    <td data-label="Category" className={td}>
                      {VENDOR_CATEGORY_LABEL[v.primaryCategory]}
                    </td>
                    <td data-label="GSTIN" className={`${td} tabular-nums`}>
                      {v.gstin ?? <span className="text-muted">Not registered</span>}
                    </td>
                    <td data-label="Bank" className={td}>
                      <Chip tone={bankTone}>{bank}</Chip>
                    </td>
                    {caps.vendors.rating && (
                      <td data-label="Rating" className={td}>
                        {ratingLabel(v.ratingAvg, v.ratingCount)}
                      </td>
                    )}
                    <td data-label="Status" className={td}>
                      <Chip tone={statusTone}>{status}</Chip>
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <Button
                        size="xs"
                        variant="glass"
                        aria-label={`Open ${v.legalName}`}
                        onClick={() => open(v.id)}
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
              label="Pages of vendors"
            />
          </>
        )}
      </LoadState>
      {adding && (
        <VendorFormDialog
          onClose={() => setAdding(false)}
          onDone={v => {
            setAdding(false);
            open(v.id);
          }}
          onOpenOther={id => (setAdding(false), open(id))}
        />
      )}
    </div>
  );
}
