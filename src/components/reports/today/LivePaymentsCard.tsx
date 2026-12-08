'use client';
import Link from 'next/link';
import { Card } from '@/components/common/PageHead';
import { methodLabel, WHAT_LABEL } from '@/components/payments/admin/format';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { paymentsService } from '@/services/payments.service';
import { money, timeText } from '../format';
import { useRefreshOn } from './useRefreshOn';

/**
 * Today card "Live payments" (spec 11.1, data from module 12 `GET /payments/live-feed`): the latest five payments.
 * Hidden without `finance.payments.view` or the instant payment feature. Reloads when `refreshKey` changes (the
 * Today poll), as a background call.
 */
export function LivePaymentsCard({ refreshKey = '', tz }: { refreshKey?: string; tz?: string }) {
  const can = usePermission(PERMISSIONS.finance.payments.view);
  const on = useFeature('payments.instant_payment_to_society_balance');
  if (!can || !on) return null;
  return <Inner refreshKey={refreshKey} tz={tz} />;
}

function Inner({ refreshKey, tz }: { refreshKey: string; tz?: string }) {
  const feed = useLoad(() => paymentsService.liveFeed());
  useRefreshOn(feed.reload, refreshKey);
  const items = feed.data ?? [];
  return (
    <Card title="Live payments" sub="The latest payments as they come in" className="mb-4">
      {feed.loading && !feed.data ? (
        <div className="skeleton h-14 w-full" data-testid="skeleton-row" />
      ) : feed.error != null ? (
        <p role="alert" className="text-[14px] text-muted">
          Payments could not be loaded.{' '}
          <button type="button" className="font-semibold underline" onClick={feed.reload}>
            Try again
          </button>
        </p>
      ) : items.length === 0 ? (
        <p className="text-[14px] text-muted">No payments yet</p>
      ) : (
        <ul aria-label="Latest payments" className="flex flex-col gap-1.5 text-[14px]">
          {items.slice(0, 5).map(i => (
            <li key={i.id} className="flex justify-between gap-2" data-testid="live-payment">
              <span className="min-w-0">
                <strong>{i.unitLabel}</strong> paid {money(i.amountPaise)}{' '}
                <span className="text-muted">
                  ({WHAT_LABEL[i.what] ?? i.what}, {methodLabel(i.method)})
                </span>
              </span>
              <span className="shrink-0 text-[12.5px] text-muted">{timeText(i.at, tz)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[13.5px]">
        <Link href="/admin/payments" className="font-semibold underline">
          All payments
        </Link>
      </p>
    </Card>
  );
}
