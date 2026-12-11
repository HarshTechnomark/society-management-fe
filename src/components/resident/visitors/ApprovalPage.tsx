'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { useAppConfig } from '@/lib/resident/appConfig';
import { useOnline } from '@/lib/resident/online';
import { residentHref } from '@/lib/resident/routes';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { MyVisit } from '@/types/residentVisitors';
import { PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';
import { ApprovalCard } from './ApprovalCard';
import { useLive } from './useLive';
import { usePolling } from './usePolling';

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * `/visitors/approval/[id]` (spec 11.7, 6.4): the approval card full screen, the target of push, WhatsApp and the banner.
 * Polls the entry every 5 s while it waits (BR-25-17).
 */
export function ApprovalPage({ entryId }: { entryId: number }) {
  const { t } = useT();
  const q = useLive(background => svc.visit(entryId, { background }), entryId);
  usePolling(() => q.refresh(), 5_000, q.data?.status === 'WAITING');
  const [decided, setDecided] = useState<MyVisit | null>(null);
  const visit = q.data;
  return (
    <Page>
      <PageHead title={t('visitors.approval.title')} />
      {q.error ? (
        <PageError error={q.error} onRetry={q.reload} />
      ) : !visit ? (
        <Skeleton lines={5} card />
      ) : (
        <div className="mx-auto flex max-w-[560px] flex-col gap-4">
          <ApprovalCard visit={visit} variant="page" onDecided={v => (v ? setDecided(v) : q.refresh())} />
          <AlwaysAllow visit={decided ?? visit} justAllowed={!!decided && decided.status !== 'DENIED'} />
          <Link className="text-center text-[14px] font-semibold underline" href={residentHref('/visitors')}>
            {t('visitors.approval.backToVisitors')}
          </Link>
        </div>
      )}
    </Page>
  );
}

/**
 * "Always allow this visitor": a recurring pass for every day, 6 am to 10 pm, 90 days (needs `features.recurringPasses`).
 * Offered while the request waits, and right after this person allowed it here; not on an old approved, denied or
 * expired request opened later.
 */
function AlwaysAllow({ visit, justAllowed }: { visit: MyVisit; justAllowed: boolean }) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const { config } = useAppConfig();
  const canCreate = usePermission(PERMISSIONS.resident.visitors.create);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [passId, setPassId] = useState<number | null>(null);
  const [key] = useState(newKey);
  const open = visit.status === 'WAITING' || justAllowed;
  if (!canCreate || !config?.features.recurringPasses || !visit.unitId || !open) return null;
  if (passId)
    return (
      <p className="glass p-4 text-[14px]">
        {t('visitors.approval.alwaysDone', { name: visit.visitor.name })}{' '}
        <Link className="font-semibold underline" href={residentHref(`/visitors/passes/${passId}`)}>
          {t('visitors.approval.seePass')}
        </Link>
      </p>
    );
  const create = async () => {
    setBusy(true);
    setProblem(null);
    try {
      const today = todayIST();
      const p = await svc.createPass(
        {
          passType: 'RECURRING',
          unitId: visit.unitId!,
          visitorType: visit.visitorType,
          visitorName: visit.visitor.name,
          ...(visit.purpose ? { purpose: visit.purpose.slice(0, 120) } : {}),
          daysOfWeek: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
          windowStart: '06:00',
          windowEnd: '22:00',
          startDate: today,
          endDate: addDaysIST(today, 90),
        },
        key,
      );
      setPassId(p.id);
      toast.show(t('visitors.approval.alwaysDone', { name: visit.visitor.name }));
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="glass flex flex-col gap-2 p-4">
      <p className="text-[13.5px] text-muted">{t('visitors.approval.alwaysHint')}</p>
      {problem && <p className="text-[13px] text-bad">{problem}</p>}
      <Button variant="glass" disabled={!online} loading={busy} onClick={create}>
        {t('visitors.approval.always')}
      </Button>
    </div>
  );
}
