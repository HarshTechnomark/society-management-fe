'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Section, Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { inr, shortDate } from '@/lib/money';
import { assetsService } from '@/services/vendors.assets';
import type { AssetDetail } from '@/types/vendors';
import {
  ASSET_CATEGORY_LABEL,
  ASSET_STATUS_CHIP,
  METER_STATUS_CHIP,
  METER_TYPE_LABEL,
  PRIORITY_CHIP,
  SCHEDULE_STATUS_CHIP,
  STATUTORY_LABEL,
  WORK_ORDER_STATUS_CHIP,
  isPlanError,
  isStale,
  milliWithUom,
  minutesLabel,
  pctLabel,
  plainVendorsError,
  recurrenceLabel,
  vendorsError,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { AssetStatusDialog, assetTargets } from './AssetDialogs';
import { AssetFormDialog } from './AssetFormDialog';
import { amcBadge, statutoryBadge } from './AssetsTab';
import { StaleNote, dateTimeText } from './partC';

type TabKey = 'overview' | 'maintenance' | 'work-orders' | 'meters' | 'compliance' | 'costs';
type Dialog = 'EDIT' | 'STATUS' | 'ROTATE' | 'DELETE' | null;

const DEP_LABEL = { NONE: 'None', SLM: 'Straight line', WDV: 'Written down value' } as const;

/** Minutes of the running breakdown (BR-21-48), counted up to now. */
export function runningDowntime(breakdownSince: string | null, now = Date.now()): number | null {
  if (!breakdownSince) return null;
  const t = new Date(breakdownSince).getTime();
  return Number.isNaN(t) ? null : Math.max(0, Math.ceil((now - t) / 60_000));
}

function Empty({ text }: { text: string }) {
  return <p className="py-3 text-[14px] text-muted">{text}</p>;
}

function Overview({ a, caps }: { a: AssetDetail; caps: ReturnType<typeof useVendorsCaps> }) {
  const amc = amcBadge(a.amc);
  return (
    <>
      <Section title="Details">
        <dl>
          <KV label="Category">{ASSET_CATEGORY_LABEL[a.category]}</KV>
          <KV label="Location">{a.locationLabel ?? a.locationText ?? '-'}</KV>
          {a.parent && (
            <KV label="Part of">
              <Link className="text-navy underline" href={`/admin/assets/${a.parent.id}`}>
                {a.parent.assetCode} · {a.parent.name}
              </Link>
            </KV>
          )}
          <KV label="Make and model">{[a.make, a.model].filter(Boolean).join(' ') || '-'}</KV>
          <KV label="Serial number">{a.serialNo ?? '-'}</KV>
          <KV label="Capacity">{a.capacityText ?? '-'}</KV>
          <KV label="Installed on">{shortDate(a.installDate)}</KV>
          {a.description && <KV label="Description">{a.description}</KV>}
        </dl>
      </Section>
      {a.specs.length > 0 && (
        <Section title="Specifications">
          <dl>
            {a.specs.map((s, i) => (
              <KV key={i} label={s.label}>
                {s.value}
              </KV>
            ))}
          </dl>
        </Section>
      )}
      {a.components.length > 0 && (
        <Section title="Components">
          <ul className="text-[14px]">
            {a.components.map(c => (
              <li key={c.id} className="py-1">
                <Link className="text-navy underline" href={`/admin/assets/${c.id}`}>
                  {c.assetCode} · {c.name}
                </Link>
                {c.status && (
                  <span className="ml-2">
                    <Chip tone={ASSET_STATUS_CHIP[c.status][1]}>{ASSET_STATUS_CHIP[c.status][0]}</Chip>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Warranty and AMC">
        <dl>
          <KV label="Warranty until">{shortDate(a.warrantyUntil)}</KV>
          <KV label="AMC">
            <Chip tone={amc[1]}>{amc[0]}</Chip>
            {a.amc?.vendorName && <span className="ml-2">{a.amc.vendorName}</span>}
          </KV>
        </dl>
        {!caps.assets.warrantyAmc && (
          <p className="text-[12.5px] text-muted">Warranty and AMC links are not in your plan.</p>
        )}
      </Section>
      <Section title="Purchase">
        <dl>
          <KV label="Purchased on">{shortDate(a.purchaseDate)}</KV>
          <KV label="Purchase cost">{inr(a.purchaseCostPaise)}</KV>
          <KV label="Supplier">
            {a.supplier ? (
              <Link className="text-navy underline" href={`/admin/vendors/${a.supplier.id}`}>
                {a.supplier.legalName}
              </Link>
            ) : (
              '-'
            )}
          </KV>
          {a.purchaseOrderId && (
            <KV label="Purchase order">
              <Link
                className="text-navy underline"
                href={`/admin/vendors/purchase-orders/${a.purchaseOrderId}`}
              >
                Open
              </Link>
            </KV>
          )}
          {caps.assets.lifecycle && <KV label="Book value">{inr(a.bookValuePaise)}</KV>}
        </dl>
      </Section>
      {(a.qrUrl || a.media.length > 0) && (
        <Section title="Tag and files">
          <dl>
            {a.qrUrl && (
              <KV label="QR tag link">
                <span className="break-all font-mono text-[12.5px]">{a.qrUrl}</span>
              </KV>
            )}
            {a.media.map(m => (
              <KV key={m.id} label="File">
                {m.name ?? `File ${m.id}`}
              </KV>
            ))}
          </dl>
        </Section>
      )}
    </>
  );
}

function Maintenance({ a }: { a: AssetDetail }) {
  if (!a.schedules.length) return <Empty text="No maintenance schedules for this asset." />;
  return (
    <ul className="divide-y divide-[var(--line)]" aria-label="Schedules">
      {a.schedules.map(s => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[14px]">
          <div className="min-w-0">
            <Link
              className="font-semibold text-navy underline"
              href={`/admin/assets?tab=maintenance&open=${s.id}`}
            >
              {s.title}
            </Link>
            <p className="text-[13px] text-muted">
              {s.frequency ? `${recurrenceLabel(s)} · next due` : 'Next due'} {shortDate(s.nextDueDate)}
            </p>
          </div>
          <Chip tone={SCHEDULE_STATUS_CHIP[s.status][1]}>{SCHEDULE_STATUS_CHIP[s.status][0]}</Chip>
        </li>
      ))}
    </ul>
  );
}

function WorkOrders({ a }: { a: AssetDetail }) {
  if (!a.recentWorkOrders.length) return <Empty text="No work orders for this asset yet." />;
  return (
    <ul className="divide-y divide-[var(--line)]" aria-label="Recent work orders">
      {a.recentWorkOrders.map(w => (
        <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[14px]">
          <div className="min-w-0">
            <Link
              className="font-semibold text-navy underline"
              href={`/admin/assets?tab=work-orders&open=${w.id}`}
            >
              {w.workOrderNo}
            </Link>
            <span className="ml-2">{w.title}</span>
            {w.completedAt ? (
              <p className="text-[13px] text-muted">Completed {dateTimeText(w.completedAt)}</p>
            ) : (
              w.dueAt && <p className="text-[13px] text-muted">Due {dateTimeText(w.dueAt)}</p>
            )}
          </div>
          <span className="flex gap-1.5">
            {w.priority && <Chip tone={PRIORITY_CHIP[w.priority][1]}>{PRIORITY_CHIP[w.priority][0]}</Chip>}
            <Chip tone={WORK_ORDER_STATUS_CHIP[w.status][1]}>{WORK_ORDER_STATUS_CHIP[w.status][0]}</Chip>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Meters({ a }: { a: AssetDetail }) {
  if (!a.meters.length) return <Empty text="No meters on this asset." />;
  return (
    <ul className="divide-y divide-[var(--line)]" aria-label="Meters">
      {a.meters.map(m => (
        <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[14px]">
          <div>
            <p className="font-semibold">
              {m.meterCode} · {METER_TYPE_LABEL[m.meterType]}
            </p>
            {m.lastReadingDate && m.uom && (
              <p className="text-[13px] text-muted">
                Last reading {milliWithUom(m.lastReadingMilli, m.uom)} on {shortDate(m.lastReadingDate)}
              </p>
            )}
          </div>
          {m.status && <Chip tone={METER_STATUS_CHIP[m.status][1]}>{METER_STATUS_CHIP[m.status][0]}</Chip>}
        </li>
      ))}
    </ul>
  );
}

function Compliance({ a, on }: { a: AssetDetail; on: boolean }) {
  const badge = statutoryBadge(a.statutory);
  if (!a.statutory || a.statutory.type === 'NONE')
    return (
      <Empty
        text={
          on
            ? 'No statutory certificate is tracked for this asset.'
            : 'Statutory tracking is not in your plan.'
        }
      />
    );
  return (
    <dl>
      <KV label="Certificate">{STATUTORY_LABEL[a.statutory.type]}</KV>
      <KV label="Number">{a.statutoryCertificateNo ?? '-'}</KV>
      <KV label="Issued by">{a.statutoryAuthority ?? '-'}</KV>
      <KV label="Valid until">
        {shortDate(a.statutory.validUntil)}
        {badge && (
          <span className="ml-2">
            <Chip tone={badge[1]}>{badge[0]}</Chip>
          </span>
        )}
      </KV>
      <KV label="Compliance reminder">
        {a.statutory.complianceItemId ? 'On the compliance calendar' : 'Not linked yet'}
      </KV>
    </dl>
  );
}

function Costs({ a, caps }: { a: AssetDetail; caps: ReturnType<typeof useVendorsCaps> }) {
  const running = a.status === 'BREAKDOWN' ? runningDowntime(a.breakdownSince) : null;
  return (
    <dl>
      <KV label="Cost to date (verified work)">{inr(a.costToDatePaise)}</KV>
      {caps.assets.breakdown || a.totalDowntimeMinutes > 0 ? (
        <KV label="Total downtime">{minutesLabel(a.totalDowntimeMinutes)}</KV>
      ) : null}
      {running != null && (
        <KV label="Down since">
          {dateTimeText(a.breakdownSince)} ({minutesLabel(running)} so far)
        </KV>
      )}
      {caps.assets.lifecycle && (
        <>
          <KV label="Purchase cost">{inr(a.purchaseCostPaise)}</KV>
          <KV label="Depreciation">{DEP_LABEL[a.depreciationMethod]}</KV>
          {a.depreciationMethod === 'SLM' && (
            <KV label="Useful life">{a.usefulLifeYears == null ? '-' : `${a.usefulLifeYears} years`}</KV>
          )}
          {a.depreciationMethod === 'WDV' && <KV label="Rate per year">{pctLabel(a.wdvRatePct)}</KV>}
          {a.depreciationMethod !== 'NONE' && <KV label="Salvage value">{inr(a.salvageValuePaise)}</KV>}
          <KV label="Book value today">{inr(a.bookValuePaise)}</KV>
        </>
      )}
      {a.retiredAt && <KV label="Retired on">{shortDate(a.retiredAt)}</KV>}
      {a.retireReason && <KV label="Reason">{a.retireReason}</KV>}
      {a.disposalValuePaise != null && <KV label="Disposal value">{inr(a.disposalValuePaise)}</KV>}
    </dl>
  );
}

/** Admin › Assets › one asset (S9): tabs Overview, Maintenance, Work orders, Meters, Compliance, Costs. */
export function AssetDetailScreen({ assetId }: { assetId: number }) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const router = useRouter();
  const load = useLoad(
    () =>
      assetsService.detail(assetId).catch(e => {
        throw plainVendorsError(e);
      }),
    assetId,
  );
  const [tab, setTab] = useState<TabKey>('overview');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);

  const onStale = () => {
    setDialog(null);
    setStale(true);
  };
  const after = (message: string) => {
    toast.show(message);
    setDialog(null);
    setStale(false);
    load.reload();
  };

  const a = load.data;
  const back = (
    <Link href="/admin/assets" className="text-[13px] font-semibold text-navy underline">
      All assets
    </Link>
  );
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Assets" />
    ) : (
      <ErrorState
        error={load.error}
        title="Could not load the asset"
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
        notFoundAction={back}
      />
    );
  } else if (!a) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2].map(i => (
          <div key={i} className="skeleton mb-3 h-14 w-full" />
        ))}
      </div>
    );
  } else {
    const ended = a.status === 'DISPOSED';
    const tabs: { key: TabKey; label: string }[] = [
      { key: 'overview', label: 'Overview' },
      { key: 'maintenance', label: 'Maintenance' },
      { key: 'work-orders', label: 'Work orders' },
      { key: 'meters', label: 'Meters' },
      { key: 'compliance', label: 'Compliance' },
      { key: 'costs', label: 'Costs' },
    ];
    body = (
      <Card>
        {stale && <StaleNote what="asset" onReload={() => (setStale(false), load.reload())} />}
        {qrUrl && (
          <div className="mb-3">
            <Alert tone="ok">
              New tag link: <span className="break-all font-mono">{qrUrl}</span>. Print and replace the old
              tag; it no longer works.
            </Alert>
          </div>
        )}
        <div className="mb-4 flex flex-wrap items-center gap-1.5">
          <Chip tone={ASSET_STATUS_CHIP[a.status][1]}>{ASSET_STATUS_CHIP[a.status][0]}</Chip>
          {a.isCritical && <Chip tone="gold">Critical</Chip>}
          {a.openWorkOrders > 0 && (
            <Chip tone="info">
              {a.openWorkOrders} open work order{a.openWorkOrders === 1 ? '' : 's'}
            </Chip>
          )}
        </div>
        <Tabs label="Asset" tabs={tabs} value={tab} onChange={setTab} />
        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === 'overview' && <Overview a={a} caps={caps} />}
          {tab === 'maintenance' && <Maintenance a={a} />}
          {tab === 'work-orders' && <WorkOrders a={a} />}
          {tab === 'meters' && <Meters a={a} />}
          {tab === 'compliance' && <Compliance a={a} on={caps.assets.statutory} />}
          {tab === 'costs' && <Costs a={a} caps={caps} />}
        </div>
        {dialog === 'EDIT' && (
          <AssetFormDialog
            asset={a}
            onClose={() => setDialog(null)}
            onSaved={() => after('Asset saved')}
            onStale={onStale}
          />
        )}
        {dialog === 'STATUS' && (
          <AssetStatusDialog
            asset={a}
            breakdown={caps.assets.breakdown}
            onClose={() => setDialog(null)}
            onDone={r => after(`Status changed to ${ASSET_STATUS_CHIP[r.status][0].toLowerCase()}`)}
            onStale={onStale}
          />
        )}
        {(dialog === 'ROTATE' || dialog === 'DELETE') && (
          <Modal
            open
            onClose={() => setDialog(null)}
            title={dialog === 'ROTATE' ? 'Issue a new QR tag?' : `Delete ${a.assetCode}?`}
            description={
              dialog === 'ROTATE'
                ? 'The printed tag stops working at once. Print the new one and replace it.'
                : 'Only an asset with no open work, schedules, meters or parts can be deleted.'
            }
            footer={
              <>
                <Button variant="ghost" onClick={() => setDialog(null)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  loading={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      if (dialog === 'ROTATE') {
                        const r = await assetsService.rotateQr(a.id, { version: a.version });
                        setQrUrl(r.qrUrl);
                        after('New QR tag issued');
                      } else {
                        await assetsService.remove(a.id, { version: a.version });
                        toast.show(`Asset ${a.assetCode} deleted`);
                        router.push('/admin/assets');
                      }
                    } catch (e) {
                      if (isStale(e)) onStale();
                      else {
                        setDialog(null);
                        toast.show(vendorsError(e), 'error');
                      }
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {dialog === 'ROTATE' ? 'Issue new tag' : 'Delete'}
                </Button>
              </>
            }
          >
            {null}
          </Modal>
        )}
        {ended && (
          <p className="mt-3 text-[13px] text-muted">A disposed asset is kept for the record only.</p>
        )}
      </Card>
    );
  }

  const actions =
    a && load.error == null ? (
      <>
        {caps.assets.edit && a.status !== 'DISPOSED' && (
          <Button variant="glass" onClick={() => setDialog('EDIT')}>
            Edit
          </Button>
        )}
        {caps.assets.edit && assetTargets(a.status, caps.assets.breakdown).length > 0 && (
          <Button variant="glass" onClick={() => setDialog('STATUS')}>
            Change status
          </Button>
        )}
        {caps.assets.rotateQr && a.status !== 'DISPOSED' && (
          <Button variant="glass" onClick={() => setDialog('ROTATE')}>
            Rotate QR
          </Button>
        )}
        {caps.assets.delete && (
          <Button variant="danger-soft" onClick={() => setDialog('DELETE')}>
            Delete
          </Button>
        )}
      </>
    ) : undefined;

  return (
    <Page>
      <div className="mb-2">{back}</div>
      <PageHead
        title={a ? `${a.assetCode} · ${a.name}` : 'Asset'}
        sub={a?.locationLabel ?? undefined}
        actions={actions}
      />
      {body}
    </Page>
  );
}
