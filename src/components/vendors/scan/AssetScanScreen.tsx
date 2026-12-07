'use client';
import Link from 'next/link';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { ApiError } from '@/lib/apiClient';
import { shortDate } from '@/lib/money';
import type { AssetScan } from '@/types/vendors';
import {
  ASSET_CATEGORY_LABEL,
  ASSET_STATUS_CHIP,
  CONTRACT_STATUS_CHIP,
  PRIORITY_CHIP,
  WORK_ORDER_STATUS_CHIP,
  plainVendorsError,
} from '../format';
import { useAssetScan, useVendorsCaps } from '../hooks';

export const workOrderHref = (id: number) => `/admin/assets?tab=work-orders&open=${id}`;
export const assetHref = (id: number) => `/admin/assets/${id}`;

/**
 * A scanned asset tag (8.5.4, `assets.asset_qr_information_page`): the asset summary, AMC, open work orders and the
 * last service, with links to the asset page and each work order. An unknown or rotated tag reads "Tag not found".
 */
export function AssetScanScreen({ qrToken }: { qrToken: string }) {
  const scan = useAssetScan(qrToken);
  const head = <PageHead title="Asset tag" sub="What this tag is on, its open work and its last service." />;
  if (scan.error) {
    const gone = scan.error instanceof ApiError && scan.error.status === 404;
    return (
      <Page>
        {head}
        <Card>
          {gone ? (
            <EmptyState
              title="Tag not found"
              text="This tag does not belong to an asset of this society, or it was replaced by a new tag."
              action={
                <Link href="/admin/assets" className={buttonClasses('glass', 'sm')}>
                  Go to assets
                </Link>
              }
            />
          ) : (
            <ErrorState
              error={plainVendorsError(scan.error)}
              action={
                <Button size="sm" onClick={scan.reload}>
                  Try again
                </Button>
              }
            />
          )}
        </Card>
      </Page>
    );
  }
  if (!scan.data)
    return (
      <Page>
        {head}
        <div aria-busy="true" aria-label="Loading" className="skeleton h-48 w-full" />
      </Page>
    );
  return (
    <Page>
      {head}
      <ScanBody a={scan.data} />
    </Page>
  );
}

function ScanBody({ a }: { a: AssetScan }) {
  const caps = useVendorsCaps();
  const [label, tone] = ASSET_STATUS_CHIP[a.status];
  return (
    <div className="grid gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[13px] text-muted">
              {a.assetCode} · {ASSET_CATEGORY_LABEL[a.category]}
            </p>
            <h2 className="text-[20px] font-semibold">{a.name}</h2>
            {a.locationLabel && <p className="text-[14px] text-muted">{a.locationLabel}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip tone={tone}>{label}</Chip>
            {a.isCritical && <Chip tone="bad">Critical</Chip>}
          </div>
        </div>
        <dl className="mt-3 grid gap-2 text-[14px] sm:grid-cols-2">
          <div>
            <dt className="text-[12.5px] text-muted">AMC</dt>
            <dd>
              {a.amc ? (
                <>
                  {a.amc.vendorName ?? 'Contract'}
                  {a.amc.endDate ? ` till ${shortDate(a.amc.endDate)}` : ''}{' '}
                  <Chip tone={CONTRACT_STATUS_CHIP[a.amc.status][1]}>
                    {CONTRACT_STATUS_CHIP[a.amc.status][0]}
                  </Chip>
                </>
              ) : (
                'None'
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[12.5px] text-muted">Last service</dt>
            <dd>
              {a.lastService
                ? `${shortDate(a.lastService.completedAt)} (${a.lastService.workOrderNo})`
                : 'No service recorded yet'}
            </dd>
          </div>
        </dl>
        {caps.assets.read && (
          <Link href={assetHref(a.id)} className={`${buttonClasses('primary', 'sm')} mt-4`}>
            Open asset page
          </Link>
        )}
      </Card>

      <Card title="Open work orders">
        {a.openWorkOrders.length === 0 ? (
          <p className="text-[14px] text-muted">No open work on this asset.</p>
        ) : (
          <ul className="grid gap-2" aria-label="Open work orders">
            {a.openWorkOrders.map(w => {
              const [sLabel, sTone] = WORK_ORDER_STATUS_CHIP[w.status];
              const [pLabel, pTone] = PRIORITY_CHIP[w.priority];
              return (
                <li
                  key={w.id}
                  data-testid={`scan-wo-${w.id}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] border border-white/80 bg-white/60 p-3"
                >
                  <div>
                    {caps.workOrders.read ? (
                      <Link
                        href={workOrderHref(w.id)}
                        className="font-semibold text-navy underline-offset-2 hover:underline"
                      >
                        {w.title}
                      </Link>
                    ) : (
                      <span className="font-semibold">{w.title}</span>
                    )}
                    <p className="text-[12.5px] text-muted">
                      {w.workOrderNo}
                      {w.assignee?.name ? ` · ${w.assignee.name}` : ''}
                      {w.dueAt ? ` · due ${shortDate(w.dueAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <Chip tone={pTone}>{pLabel}</Chip>
                    <Chip tone={sTone}>{sLabel}</Chip>
                    {w.isOverdue && <Chip tone="bad">Overdue</Chip>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
