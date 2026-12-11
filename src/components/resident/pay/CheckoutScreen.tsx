'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { CheckoutSheet, type Selection } from '@/components/payments/resident/CheckoutSheet';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { inr, shortDate } from '@/lib/money';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { useActiveUnit } from '@/lib/resident/units';
import { paymentsResidentService as svc } from '@/services/paymentsResident.service';
import type { Payable, Payables } from '@/types/paymentsResident';
import { Empty, NeedsInternet, PageError, Skeleton } from '../states/States';

/**
 * What a checkout link pays: `?invoiceId=` or `?requestId=` picks one item (full amount, or the suggested amount of a
 * collection); without them every open bill that is not under dispute. Disputed bills cannot be paid online.
 */
export function checkoutSelection(p: Payables, invoiceId: number, requestId: number): Selection {
  const amount = (x: Payable) =>
    x.type === 'INVOICE' ? (x.outstandingPaise ?? 0) : Math.max(x.suggestedPaise ?? 0, x.minPaise);
  const picked = p.items.filter(x =>
    invoiceId
      ? x.type === 'INVOICE' && x.id === invoiceId
      : requestId
        ? x.type === 'COLLECTION_REQUEST' && x.id === requestId
        : x.type === 'INVOICE',
  );
  const items = picked
    .filter(x => !x.isDisputed && amount(x) > 0)
    .map(x => ({ type: x.type, id: x.id, amountPaise: Math.min(amount(x), x.maxPaise || amount(x)) }));
  return { items, advancePaise: 0, totalPaise: items.reduce((s, i) => s + i.amountPaise, 0) };
}

/** Pay › Checkout (spec 11.6): order summary of the active flat, then the module 12 checkout (methods, fee, pay). */
export function CheckoutScreen() {
  const { t } = useT();
  const params = useSearchParams();
  const online = useOnline();
  const canPay = usePermission(PERMISSIONS.resident.payments.create);
  const { activeUnitId, loading: unitsLoading } = useActiveUnit();
  const wanted = Number(params.get('unitId')) || activeUnitId || 0;
  const invoiceId = Number(params.get('invoiceId')) || 0;
  const requestId = Number(params.get('requestId')) || 0;
  const pay = useLoad(() => (wanted ? svc.payables(wanted) : Promise.resolve(null)), `checkout-${wanted}`);
  const [open, setOpen] = useState(false);
  const [changed, setChanged] = useState(false);

  let body;
  if (!wanted) body = unitsLoading ? <Skeleton lines={4} card /> : <Empty title={t('shell.flat.none')} />;
  else if (pay.error) body = <PageError error={pay.error} onRetry={pay.reload} />;
  else if (pay.loading || !pay.data) body = <Skeleton lines={4} card />;
  else {
    const p = pay.data;
    const sel = checkoutSelection(p, invoiceId, requestId);
    const label = (type: string, id: number) =>
      p.items.find(x => x.type === type && x.id === id)?.label ?? t('pay.checkout.item');
    body =
      sel.items.length === 0 ? (
        <Card>
          <Empty
            title={t('pay.checkout.nothing')}
            text={t('pay.checkout.nothingText')}
            action={
              <Link className="font-semibold underline" href={residentHref('/pay')}>
                {t('pay.checkout.backToList')}
              </Link>
            }
          />
        </Card>
      ) : (
        <Card title={p.unit.label} sub={t('pay.checkout.summary')}>
          {changed && (
            <Alert tone="warn" className="mb-3">
              {t('pay.checkout.changed')}
            </Alert>
          )}
          {!p.gatewayReady && (
            <Alert tone="warn" className="mb-3">
              {t('pay.checkout.noGateway')}{' '}
              <Link className="font-bold underline" href={residentHref('/pay/offline')}>
                {t('pay.links.offline')}
              </Link>
            </Alert>
          )}
          <ul aria-label={t('pay.checkout.summary')} className="divide-y divide-[var(--line)] text-[14.5px]">
            {sel.items.map(i => {
              const item = p.items.find(x => x.type === i.type && x.id === i.id);
              return (
                <li key={`${i.type}-${i.id}`} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <span className="block font-semibold">{label(i.type, i.id)}</span>
                    {item?.dueDate && (
                      <span className="block text-[12.5px] text-muted">
                        {t('pay.checkout.dueBy', { date: shortDate(item.dueDate) })}
                      </span>
                    )}
                  </span>
                  <span className="tabular-nums">{inr(i.amountPaise)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 flex justify-between border-t border-[var(--line)] pt-2 text-[16px] font-bold">
            <span>{t('pay.checkout.total')}</span>
            <span className="tabular-nums" data-testid="checkout-total">
              {inr(sel.totalPaise)}
            </span>
          </p>
          <p className="mt-1 text-[12.5px] text-muted">{t('pay.checkout.feeNote')}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canPay ? (
              <Button disabled={!online || !p.gatewayReady} onClick={() => setOpen(true)}>
                {t('pay.checkout.pay', { amount: inr(sel.totalPaise) })}
              </Button>
            ) : (
              <p className="text-[13.5px] text-muted">{t('pay.checkout.noPermission')}</p>
            )}
            {!online && <NeedsInternet />}
            <Link className="px-2 text-[14px] font-semibold underline" href={residentHref('/pay')}>
              {t('pay.checkout.change')}
            </Link>
          </div>
          {open && (
            <CheckoutSheet
              payables={p}
              selection={sel}
              onClose={() => setOpen(false)}
              onChanged={() => {
                setOpen(false);
                setChanged(true);
                pay.reload();
              }}
            />
          )}
        </Card>
      );
  }

  return (
    <Page>
      <PageHead title={t('pay.checkout.title')} sub={t('pay.checkout.sub')} />
      {body}
    </Page>
  );
}
