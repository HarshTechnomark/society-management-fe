'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { shortDate } from '@/lib/money';
import { assetsService } from '@/services/vendors.assets';
import {
  ASSET_CATEGORIES,
  type Asset,
  type AssetAmc,
  type AssetCategory,
  type AssetListQuery,
  type AssetStatus,
  type AssetStatutory,
} from '@/types/vendors';
import {
  ASSET_CATEGORY_LABEL,
  ASSET_STATUS_CHIP,
  STATUTORY_LABEL,
  plainVendorsError,
  statutoryTone,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { QrTagsDialog } from './AssetDialogs';
import { AssetFormDialog } from './AssetFormDialog';
import { IdSelect, useLocations } from './partC';

type StatusKey = 'all' | AssetStatus;
const STATUS_SEGMENTS: { key: StatusKey; label: string }[] = [
  { key: 'all', label: 'All' },
  ...(['ACTIVE', 'UNDER_MAINTENANCE', 'BREAKDOWN', 'STANDBY', 'RETIRED', 'DISPOSED'] as const).map(s => ({
    key: s,
    label: ASSET_STATUS_CHIP[s][0],
  })),
];
type CategoryKey = 'all' | AssetCategory;
const CATEGORY_SEGMENTS: { key: CategoryKey; label: string }[] = [
  { key: 'all', label: 'All' },
  ...ASSET_CATEGORIES.map(c => ({ key: c, label: ASSET_CATEGORY_LABEL[c] })),
];

/** The 8.5.1 query of the S8 filters (search from 2 characters). */
export function assetListQuery(f: {
  q: string;
  category: CategoryKey;
  status: StatusKey;
  locationNodeId: number | null;
  page: number;
}): AssetListQuery {
  const text = f.q.trim();
  return {
    ...(text.length >= 2 ? { q: text.slice(0, 60) } : {}),
    ...(f.category !== 'all' ? { category: f.category } : {}),
    ...(f.status !== 'all' ? { status: [f.status] } : {}),
    ...(f.locationNodeId ? { locationNodeId: f.locationNodeId } : {}),
    page: f.page,
    limit: 24,
  };
}

/** S8 AMC badge: "AMC till 31 Mar 2027", "AMC expired", "No AMC". */
export function amcBadge(amc: AssetAmc | null): [string, 'ok' | 'bad' | 'neutral' | 'warn'] {
  if (!amc) return ['No AMC', 'neutral'];
  if (amc.status === 'ACTIVE') return [`AMC till ${shortDate(amc.endDate)}`, 'ok'];
  if (amc.status === 'EXPIRED') return ['AMC expired', 'bad'];
  if (amc.status === 'DRAFT') return ['AMC draft', 'warn'];
  return ['AMC ended', 'neutral'];
}

/** S8 statutory badge: "Lift licence · 26 days left" (red under 30), "Lift licence · overdue 3 days". */
export function statutoryBadge(s: AssetStatutory | null): [string, ReturnType<typeof statutoryTone>] | null {
  if (!s || s.type === 'NONE') return null;
  const name = STATUTORY_LABEL[s.type];
  if (s.daysLeft == null) return [`${name} · till ${shortDate(s.validUntil)}`, 'neutral'];
  if (s.daysLeft < 0) return [`${name} · overdue ${-s.daysLeft} days`, 'bad'];
  return [`${name} · ${s.daysLeft} day${s.daysLeft === 1 ? '' : 's'} left`, statutoryTone(s.daysLeft)];
}

function AssetCard({
  a,
  selectable,
  selected,
  onSelect,
  showAmc,
}: {
  a: Asset;
  selectable: boolean;
  selected: boolean;
  onSelect: (on: boolean) => void;
  showAmc: boolean;
}) {
  const [label, tone] = ASSET_STATUS_CHIP[a.status];
  const amc = amcBadge(a.amc);
  const stat = statutoryBadge(a.statutory);
  return (
    <li className="glass relative flex flex-col gap-2 p-4" data-testid="asset-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-muted">
            {a.assetCode} · {ASSET_CATEGORY_LABEL[a.category]}
          </p>
          <Link
            href={`/admin/assets/${a.id}`}
            className="block truncate text-[16px] font-bold text-navy hover:underline"
          >
            {a.name}
          </Link>
          <p className="truncate text-[13px] text-muted">{a.locationLabel ?? '-'}</p>
        </div>
        {selectable && (
          <input
            type="checkbox"
            className="mt-1 h-[18px] w-[18px] accent-[#143041]"
            aria-label={`Select ${a.assetCode}`}
            checked={selected}
            onChange={e => onSelect(e.target.checked)}
          />
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Chip tone={tone}>{label}</Chip>
        {a.isCritical && <Chip tone="gold">Critical</Chip>}
        {showAmc && <Chip tone={amc[1]}>{amc[0]}</Chip>}
        {stat && <Chip tone={stat[1]}>{stat[0]}</Chip>}
      </div>
      <p className="text-[13px] text-muted">
        {a.openWorkOrders
          ? `${a.openWorkOrders} open work order${a.openWorkOrders === 1 ? '' : 's'}`
          : 'No open work orders'}
      </p>
    </li>
  );
}

/** Admin › Assets › Assets (S8): category and status chips, location filter, cards, Add asset, Print QR tags. */
export function AssetsTab() {
  const caps = useVendorsCaps();
  const toast = useToast();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<CategoryKey>('all');
  const [status, setStatus] = useState<StatusKey>('all');
  const [locationNodeId, setLocation] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [adding, setAdding] = useState(false);
  const [printing, setPrinting] = useState(false);
  const locations = useLocations();
  const query = assetListQuery({ q, category, status, locationNodeId, page });
  const load = useLoad(
    () =>
      assetsService.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    JSON.stringify(query),
  );
  const add = caps.assets.create ? <Button onClick={() => setAdding(true)}>Add asset</Button> : undefined;
  const filtered = !!q.trim() || category !== 'all' || status !== 'all' || locationNodeId != null;
  const reset =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[220px] flex-1">
          <Input
            label="Search"
            type="search"
            placeholder="Code, name or serial number"
            value={q}
            maxLength={60}
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[200px]">
          <IdSelect
            label="Location"
            value={locationNodeId}
            onChange={reset(setLocation)}
            options={locations}
            none="Everywhere"
          />
        </div>
        <div className="flex gap-2 pb-4">
          {caps.assets.qrTags && (
            <Button variant="glass" disabled={selected.length === 0} onClick={() => setPrinting(true)}>
              Print QR tags{selected.length ? ` (${selected.length})` : ''}
            </Button>
          )}
          {add}
        </div>
      </div>
      <Segments label="Asset status" options={STATUS_SEGMENTS} value={status} onChange={reset(setStatus)} />
      <Segments
        label="Asset category"
        options={CATEGORY_SEGMENTS}
        value={category}
        onChange={reset(setCategory)}
      />
      <LoadState
        load={load}
        feature="Assets"
        isEmpty={d => d.items.length === 0}
        empty={
          filtered
            ? { title: 'No assets match', text: 'Try another filter or search.' }
            : {
                title: 'No assets yet',
                text: 'No assets. Add lifts, DG set, pumps and fire system.',
                action: add,
              }
        }
      >
        {data => {
          const allOn = data.items.every(a => selected.includes(a.id));
          return (
            <>
              {caps.assets.qrTags && (
                <div className="mb-2 flex justify-end">
                  <Button
                    size="xs"
                    variant="ghost"
                    onClick={() =>
                      setSelected(s =>
                        allOn
                          ? s.filter(id => !data.items.some(a => a.id === id))
                          : [...new Set([...s, ...data.items.map(a => a.id)])],
                      )
                    }
                  >
                    {allOn ? 'Clear this page' : 'Select this page'}
                  </Button>
                </div>
              )}
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Assets">
                {data.items.map(a => (
                  <AssetCard
                    key={a.id}
                    a={a}
                    showAmc={caps.assets.warrantyAmc || a.amc != null}
                    selectable={caps.assets.qrTags}
                    selected={selected.includes(a.id)}
                    onSelect={on => setSelected(s => (on ? [...s, a.id] : s.filter(id => id !== a.id)))}
                  />
                ))}
              </ul>
              <Pager
                page={page}
                totalPages={data.pagination?.totalPages ?? 1}
                onPage={setPage}
                label="Pages of assets"
              />
            </>
          );
        }}
      </LoadState>
      {adding && (
        <AssetFormDialog
          onClose={() => setAdding(false)}
          onSaved={a => {
            setAdding(false);
            toast.show(`Asset ${a.assetCode} added`);
            router.push(`/admin/assets/${a.id}`);
          }}
        />
      )}
      {printing && (
        <QrTagsDialog
          assetIds={selected}
          onClose={() => setPrinting(false)}
          onDone={downloaded => {
            setPrinting(false);
            setSelected([]);
            if (!downloaded)
              toast.show('QR tags are being prepared. We will notify you when the PDF is ready.');
          }}
        />
      )}
    </div>
  );
}
