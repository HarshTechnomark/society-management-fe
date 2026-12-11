'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { MandateAuthCard, SetupForm } from '@/components/payments/resident/AutoPayScreen';
import { useLoad } from '@/hooks/useLoad';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { billingResidentService } from '@/services/billingResident.service';
import { paymentsResidentService as svc } from '@/services/paymentsResident.service';
import type { MandateCreated } from '@/types/paymentsResident';
import { Empty, NeedsInternet, PageError, Skeleton } from '../states/States';

const LIVE = new Set(['PENDING_AUTH', 'ACTIVE', 'PAUSED']);

/**
 * Pay › AutoPay › Set up (spec 11.6): only when `features.autopay`; cap, start and end, authorise in the bank app. Flats
 * that already have a live mandate are left out (module 12 allows one per flat).
 */
export function AutoPayNewScreen() {
  const { t } = useT();
  const online = useOnline();
  const { config } = useAppConfig();
  const enabled = !!config?.features.autopay;
  const data = useLoad(
    () =>
      enabled
        ? Promise.all([svc.mandates(), billingResidentService.dues()]).then(([m, d]) => ({ m, d }))
        : Promise.resolve(null),
    `autopay-new-${enabled}`,
  );
  const [auth, setAuth] = useState<MandateCreated | null>(null);
  const back = (
    <Link className="font-semibold underline" href={residentHref('/pay/autopay')}>
      {t('pay.autopay.back')}
    </Link>
  );

  let body;
  if (!config) body = <Skeleton lines={4} card />;
  else if (!enabled)
    body = (
      <Empty title={t('pay.autopay.unavailable')} text={t('pay.autopay.unavailableText')} action={back} />
    );
  else if (auth)
    body = (
      <>
        <MandateAuthCard auth={auth} onDone={() => setAuth(null)} />
        {back}
      </>
    );
  else if (data.error) body = <PageError error={data.error} onRetry={data.reload} />;
  else if (data.loading || !data.data) body = <Skeleton lines={5} card />;
  else {
    const blocked = new Set(data.data.m.filter(m => LIVE.has(m.status)).map(m => m.unitId));
    const units = data.data.d.map(u => ({ id: u.unitId, label: u.unitLabel }));
    body = units.every(u => blocked.has(u.id)) ? (
      <Empty title={t('pay.autopay.allSet')} text={t('pay.autopay.allSetText')} action={back} />
    ) : !online ? (
      <div className="glass p-5">
        <NeedsInternet />
      </div>
    ) : (
      <SetupForm units={units} blocked={blocked} onCreated={setAuth} />
    );
  }
  return (
    <Page>
      <PageHead title={t('pay.autopay.title')} sub={t('pay.autopay.sub')} />
      {body}
    </Page>
  );
}
