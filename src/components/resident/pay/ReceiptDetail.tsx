'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { inr, shortDate } from '@/lib/money';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { METHOD_LABEL } from '@/components/payments/resident/format';
import { paymentsResidentService as svc } from '@/services/paymentsResident.service';
import { residentPayService, type PaymentDetail } from '@/services/residentPay.service';
import { NeedsInternet, PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';

/** Share text of a receipt (Web Share API; copied to the clipboard where sharing is not offered). */
export const receiptShareText = (p: PaymentDetail, t: ReturnType<typeof useT>['t']) =>
  t('pay.receipt.shareText', {
    amount: inr(p.grossAmountPaise),
    unit: p.unitLabel,
    date: shortDate(p.paymentDate),
    receipt: p.receiptNo ?? '-',
  });

/** Pay › Receipts › one payment (spec 11.6): amount, mode, what it paid, download and share the receipt. */
export function ReceiptDetail({ paymentId }: { paymentId: number }) {
  const { t } = useT();
  const online = useOnline();
  const q = useLoad(() => residentPayService.payment(paymentId), paymentId);
  const [busy, setBusy] = useState<'download' | 'share' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const receiptUrl = async () => (await svc.receiptUrl(paymentId)).url;
  const download = async () => {
    setBusy('download');
    setProblem(null);
    try {
      window.open(await receiptUrl(), '_blank', 'noopener');
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  const share = async (p: PaymentDetail) => {
    setBusy('share');
    setProblem(null);
    try {
      const text = receiptShareText(p, t);
      const url = p.receiptNo ? await receiptUrl() : undefined;
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title: t('pay.receipt.title'), text, url });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(url ? `${text}\n${url}` : text);
        setNote(t('pay.receipt.copied'));
      }
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) setProblem(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  let body;
  if (q.error) body = <PageError error={q.error} onRetry={q.reload} />;
  else if (q.loading || !q.data) body = <Skeleton lines={6} card />;
  else {
    const p = q.data;
    const rows: [string, string][] = [
      [t('pay.receipt.flat'), p.unitLabel],
      [t('pay.receipt.date'), shortDate(p.paymentDate)],
      [t('pay.receipt.mode'), METHOD_LABEL[p.method] ?? p.method.replace(/_/g, ' ')],
      ...(p.receiptNo ? ([[t('pay.receipt.number'), p.receiptNo]] as [string, string][]) : []),
      ...(p.referenceNo ? ([[t('pay.receipt.reference'), p.referenceNo]] as [string, string][]) : []),
    ];
    body = (
      <div className="grid gap-4 min-[1001px]:grid-cols-[1fr_320px]">
        <Card>
          <p className="text-[13px] text-muted">{t('pay.receipt.paid')}</p>
          <p className="text-[30px] font-bold tabular-nums" data-testid="receipt-amount">
            {inr(p.grossAmountPaise)}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip
              tone={
                p.status === 'BOUNCED' || p.status === 'REVERSED'
                  ? 'bad'
                  : p.status === 'CAPTURED' || p.status === 'CONFIRMED'
                    ? 'ok'
                    : 'warn'
              }
            >
              {t('pay.receipt.status', { status: p.status })}
            </Chip>
            {p.refundedPaise > 0 && (
              <Chip tone="info">{t('pay.receipt.refunded', { amount: inr(p.refundedPaise) })}</Chip>
            )}
          </div>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[14px]">
            {rows.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-muted">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
          <h2 className="mt-5 mb-1 text-[15px] font-bold">{t('pay.receipt.lines')}</h2>
          <ul aria-label={t('pay.receipt.lines')} className="divide-y divide-[var(--line)] text-[14px]">
            {p.allocations.map(a => (
              <li key={a.id} className="flex justify-between gap-3 py-1.5">
                <span>
                  {a.invoiceId ? (
                    <Link className="underline" href={residentHref(`/pay/invoices/${a.invoiceId}`)}>
                      {t('pay.receipt.bill', { number: a.invoiceNo ?? String(a.invoiceId) })}
                    </Link>
                  ) : a.collectionTitle ? (
                    a.collectionTitle
                  ) : (
                    t('pay.receipt.toAdvance')
                  )}
                  {a.reversal && (
                    <span className="ml-1 text-[12.5px] text-bad">{t('pay.receipt.reversed')}</span>
                  )}
                </span>
                <span className="tabular-nums">{inr(a.amountPaise)}</span>
              </li>
            ))}
            {p.allocations.length === 0 && p.toAdvancePaise > 0 && (
              <li className="flex justify-between py-1.5">
                <span>{t('pay.receipt.toAdvance')}</span>
                <span className="tabular-nums">{inr(p.toAdvancePaise)}</span>
              </li>
            )}
            {p.convenienceFeePaise > 0 && (
              <li className="flex justify-between py-1.5">
                <span>{t('pay.receipt.fee')}</span>
                <span className="tabular-nums">{inr(p.convenienceFeePaise + p.convenienceFeeGstPaise)}</span>
              </li>
            )}
          </ul>
        </Card>
        <Card>
          {problem && (
            <Alert tone="bad" className="mb-3">
              {problem}
            </Alert>
          )}
          {note && (
            <Alert tone="info" className="mb-3">
              {note}
            </Alert>
          )}
          {p.receiptNo ? (
            <div className="grid gap-2">
              <Button disabled={!online} loading={busy === 'download'} onClick={download}>
                {t('pay.receipt.download')}
              </Button>
              <Button variant="glass" disabled={!online} loading={busy === 'share'} onClick={() => share(p)}>
                {t('pay.receipt.share')}
              </Button>
              {!online && <NeedsInternet />}
            </div>
          ) : (
            <p className="text-[13.5px] text-muted">{t('pay.receipt.notReady')}</p>
          )}
          <Link
            className="mt-3 block text-[14px] font-semibold underline"
            href={residentHref('/pay/receipts')}
          >
            {t('pay.receipt.all')}
          </Link>
        </Card>
      </div>
    );
  }
  return (
    <Page>
      <PageHead title={t('pay.receipt.title')} />
      {body}
    </Page>
  );
}
