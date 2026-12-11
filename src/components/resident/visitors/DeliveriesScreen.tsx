'use client';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { useActiveUnit } from '@/lib/resident/units';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { MyDelivery } from '@/types/residentVisitors';
import type { DeliveryStatus } from '@/types/visitors';
import { Empty, NeedsInternet, PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';
import { VisitorsNav, dateTimeText, useFeatures, useSocietyZone } from './common';

const STATUSES: DeliveryStatus[] = ['AT_GATE', 'COLLECTED', 'RETURNED'];

/** Visitors › Deliveries (spec 11.7, module 17 8.7.4): parcels at the gate with the collection code; Allow handover. */
export function DeliveriesScreen() {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const f = useFeatures();
  const online = useOnline();
  const toast = useToast();
  const canApprove = usePermission(PERMISSIONS.resident.visitors.approve);
  const { activeUnitId, loading: unitsLoading } = useActiveUnit();
  const unit = activeUnitId ?? 0;
  const [status, setStatus] = useState<DeliveryStatus>('AT_GATE');
  const list = useLoad(
    () =>
      unit && f?.deliveries ? svc.deliveries({ unitId: unit, status, limit: 50 }) : Promise.resolve(null),
    `deliveries-${unit}-${status}-${!!f?.deliveries}`,
  );
  const [handover, setHandover] = useState<MyDelivery | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const allow = async () => {
    if (!handover) return;
    if (name.trim().length < 2) {
      setProblem(t('visitors.deliveries.err.name'));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await svc.allowHandover(handover.id, name.trim());
      toast.show(t('visitors.deliveries.allowed', { name: name.trim() }));
      setHandover(null);
      setName('');
      list.reload();
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (!f || (unitsLoading && !unit)) body = <Skeleton lines={4} card />;
  else if (!f.deliveries)
    body = <Empty title={t('visitors.unavailable')} text={t('visitors.unavailableText')} />;
  else if (!unit) body = <Empty title={t('shell.flat.none')} />;
  else if (list.error) body = <PageError error={list.error} onRetry={list.reload} />;
  else if (list.loading || !list.data) body = <Skeleton lines={4} card />;
  else if (list.data.items.length === 0)
    body = (
      <Card>
        <Empty title={t('visitors.deliveries.empty', { status })} />
      </Card>
    );
  else
    body = (
      <ul className="grid gap-2.5 min-[1001px]:grid-cols-2" aria-label={t('visitors.nav.deliveries')}>
        {list.data.items.map(d => (
          <li key={d.id} className="glass flex gap-3 rounded-[18px] p-4" data-testid="delivery-row">
            {d.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={d.photoUrl}
                alt={t('visitors.deliveries.photo', { courier: d.courierName })}
                className="h-16 w-16 shrink-0 rounded-2xl object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-[15.5px] font-bold">{d.courierName}</h3>
                {d.isPerishable && <Chip tone="warn">{t('visitors.deliveries.perishable')}</Chip>}
              </div>
              <p className="text-[13px] text-muted">
                {t('visitors.deliveries.packages', { count: d.packageCount })} ·{' '}
                {dateTimeText(d.receivedAt, locale, zone)}
                {d.shelfLabel ? ` · ${t('visitors.deliveries.shelf', { shelf: d.shelfLabel })}` : ''}
              </p>
              {d.status === 'AT_GATE' && d.collectCode && (
                <p className="mt-1 text-[13px]">
                  {t('visitors.deliveries.code')}{' '}
                  <strong className="font-mono text-[18px] tracking-[0.2em]" data-testid="collect-code">
                    {d.collectCode}
                  </strong>
                </p>
              )}
              {d.status === 'COLLECTED' && d.collectedByName && (
                <p className="text-[13px]">
                  {t('visitors.deliveries.collectedBy', { name: d.collectedByName })}
                </p>
              )}
              {d.status === 'AT_GATE' && canApprove && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="glass" disabled={!online} onClick={() => setHandover(d)}>
                    {t('visitors.deliveries.allow')}
                  </Button>
                  {!online && <NeedsInternet />}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    );

  return (
    <Page>
      <PageHead title={t('visitors.deliveries.title')} sub={t('visitors.deliveries.sub')} />
      <VisitorsNav />
      {f?.deliveries && (
        <div
          role="group"
          aria-label={t('visitors.deliveries.filter')}
          className="mb-3 flex flex-wrap gap-1.5"
        >
          {STATUSES.map(s => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cx(
                'rounded-full px-3 py-1.5 text-[13px] font-semibold',
                status === s ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2',
              )}
            >
              {t('visitors.deliveryStatus', { status: s })}
            </button>
          ))}
        </div>
      )}
      {body}
      <Modal
        open={handover !== null}
        onClose={() => !busy && setHandover(null)}
        title={t('visitors.deliveries.allowTitle')}
        description={t('visitors.deliveries.allowText')}
        footer={
          <>
            <Button variant="ghost" disabled={busy} onClick={() => setHandover(null)}>
              {t('visitors.keep')}
            </Button>
            <Button loading={busy} onClick={allow}>
              {t('visitors.deliveries.allow')}
            </Button>
          </>
        }
      >
        <Input
          label={t('visitors.deliveries.collector')}
          value={name}
          maxLength={120}
          onChange={e => setName(e.target.value)}
          error={problem}
        />
      </Modal>
    </Page>
  );
}
