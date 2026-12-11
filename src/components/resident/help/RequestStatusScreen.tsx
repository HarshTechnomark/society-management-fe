'use client';
import Link from 'next/link';
import { useState } from 'react';
import { STATUS_LABEL, STATUS_TONE, dateTime, typeLabel } from '@/components/approvals/format';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { NeedsInternet, PageError, Skeleton } from '@/components/resident/states/States';
import { errorText } from '@/components/resident/states/errorKey';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { approvalsService } from '@/services/approvals.service';
import { residentHelpService as svc } from '@/services/residentHelp.service';
import { Main } from '@/components/common/Main';

/**
 * Request status (spec 25 section 11.8): one of my approval requests (move, renovation, transfer, booking) with its
 * timeline ("Waiting for Secretary") and Withdraw while the API allows it (module 14 `GET /me/approval-requests/:id`,
 * `POST /:id/cancel` with `version` and a reason).
 */
export function RequestStatusScreen({ id }: { id: number }) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const load = useLoad(
    () => (id > 0 ? svc.approvalRequest(id) : Promise.reject(new ApiError(404, 'NOT_FOUND', 'Not found'))),
    id,
  );
  const [withdrawing, setWithdrawing] = useState(false);
  const r = load.data;

  const withdraw = async (reason: string) => {
    if (!r) return;
    try {
      await approvalsService.cancelMine(r.id, { version: r.version, reason });
      toast.show(t('help.request.withdrawn'));
      setWithdrawing(false);
      load.reload();
    } catch (e) {
      toast.show(errorText(e), 'error');
      if (e instanceof ApiError && e.code === 'STALE_VERSION') {
        setWithdrawing(false);
        load.reload();
      }
    }
  };

  return (
    <Main className="mx-auto w-full max-w-[720px] px-4 py-5 sm:py-8" data-testid="request-status">
      <Link href={residentHref('/help/requests')} className="text-[13.5px] font-semibold underline">
        {t('help.request.all')}
      </Link>
      {load.loading && !r ? (
        <Skeleton lines={5} card className="mt-4" />
      ) : !r ? (
        <PageError error={load.error} onRetry={load.reload} />
      ) : (
        <section className="glass mt-3 p-5">
          <p className="text-[13px] font-semibold uppercase tracking-wide text-muted">
            {typeLabel(r.type, r.typeLabel)}
          </p>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <h1 className="text-[22px] font-bold tracking-tight">{r.title}</h1>
            <Chip tone={STATUS_TONE[r.status] ?? 'neutral'}>
              {r.statusLabel || STATUS_LABEL[r.status] || r.status}
            </Chip>
          </div>
          {r.reason && (
            <Alert tone={r.status === 'REJECTED' ? 'bad' : 'info'} className="mt-3">
              {r.reason}
            </Alert>
          )}
          <h2 className="mt-4 text-[15px] font-bold">{t('help.request.timeline')}</h2>
          {r.timeline.length === 0 ? (
            <p className="text-[14px] text-muted">{t('help.request.noTimeline')}</p>
          ) : (
            <ol className="mt-2 grid gap-2">
              {r.timeline.map((s, i) => (
                <li key={i} className="border-l-2 border-[var(--line)] pl-3 text-[14px]">
                  {s.label}
                  <span className="block text-[12.5px] text-muted">{dateTime(s.at)}</span>
                </li>
              ))}
            </ol>
          )}
          {r.canCancel && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button variant="glass" size="sm" disabled={!online} onClick={() => setWithdrawing(true)}>
                {t('help.request.withdraw')}
              </Button>
              {!online && <NeedsInternet />}
            </div>
          )}
        </section>
      )}
      <ConfirmReason
        open={withdrawing}
        title={t('help.request.withdrawTitle')}
        description={t('help.request.withdrawText')}
        confirmLabel={t('help.request.withdraw')}
        onCancel={() => setWithdrawing(false)}
        onConfirm={reason => withdraw(reason)}
      />
    </Main>
  );
}
