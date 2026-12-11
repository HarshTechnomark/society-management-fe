'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { buttonClasses, Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { residentHref } from '@/lib/resident/routes';
import { useCachedAt } from '@/lib/resident/pwa/swClient';
import { useActiveUnit } from '@/lib/resident/units';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { PassStatus } from '@/types/visitors';
import { Empty, LastUpdated, PageError, Skeleton } from '../states/States';
import { VisitorsNav, passTone, useFeatures, useSocietyZone, validityText } from './common';

const STATUSES: PassStatus[] = ['ACTIVE', 'USED', 'EXPIRED', 'CANCELLED'];

/** Visitors › Passes (spec 11.7): active and past passes of the active flat with status chips, Invite guest. */
export function PassesScreen() {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  const f = useFeatures();
  const canCreate = usePermission(PERMISSIONS.resident.visitors.create);
  const { activeUnitId, loading: unitsLoading } = useActiveUnit();
  const [status, setStatus] = useState<PassStatus>('ACTIVE');
  const cachedPasses = useCachedAt('/me/visitor-passes');
  const [page, setPage] = useState(1);
  const unit = activeUnitId ?? 0;
  const list = useLoad(
    () => (unit && f?.passes ? svc.passes({ unitId: unit, status, page, limit: 20 }) : Promise.resolve(null)),
    `passes-${unit}-${status}-${page}-${!!f?.passes}`,
  );
  const invite =
    canCreate && f?.passes ? (
      <Link className={buttonClasses('primary', 'sm')} href={residentHref('/visitors/passes/new')}>
        {t('visitors.passes.invite')}
      </Link>
    ) : undefined;

  let body;
  if (!f || (unitsLoading && !unit)) body = <Skeleton lines={4} card />;
  else if (!f.passes) body = <Empty title={t('visitors.unavailable')} text={t('visitors.unavailableText')} />;
  else if (!unit) body = <Empty title={t('shell.flat.none')} />;
  else if (list.error) body = <PageError error={list.error} onRetry={list.reload} />;
  else if (list.loading || !list.data) body = <Skeleton lines={4} card />;
  else if (list.data.items.length === 0)
    body = (
      <Card>
        <Empty
          title={t('visitors.passes.empty', { status })}
          text={status === 'ACTIVE' ? t('visitors.passes.emptyText') : undefined}
          action={status === 'ACTIVE' ? invite : undefined}
        />
      </Card>
    );
  else
    body = (
      <>
        <ul className="grid gap-2.5 min-[1001px]:grid-cols-2" aria-label={t('visitors.nav.passes')}>
          {list.data.items.map(p => (
            <li key={p.id}>
              <Link
                href={residentHref(`/visitors/passes/${p.id}`)}
                className="glass flex flex-col gap-1 rounded-[18px] p-4 hover:bg-white/90"
                data-testid="pass-row"
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="text-[15.5px] font-bold">{p.visitorName}</span>
                  <Chip tone={passTone(p.status)}>{t('visitors.passStatus', { status: p.status })}</Chip>
                </span>
                <span className="text-[13px] text-muted">
                  {t('visitors.type', { type: p.visitorType })} ·{' '}
                  {t(p.passType === 'RECURRING' ? 'visitors.pass.recurring' : 'visitors.pass.oneTime')}
                </span>
                <span className="text-[13px]">{validityText(p, t, locale, zone)}</span>
                {p.maxEntries !== null && (
                  <span className="text-[12.5px] text-muted">
                    {t('visitors.pass.entries', { used: p.entriesUsed, max: p.maxEntries })}
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>
        {list.data.totalPages > 1 && (
          <nav className="mt-3 flex items-center justify-between" aria-label={t('visitors.pages')}>
            <Button size="sm" variant="glass" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
              {t('visitors.prev')}
            </Button>
            <span className="text-[13px]">{t('visitors.pageOf', { page, total: list.data.totalPages })}</span>
            <Button
              size="sm"
              variant="glass"
              disabled={page >= list.data.totalPages}
              onClick={() => setPage(p => p + 1)}
            >
              {t('visitors.next')}
            </Button>
          </nav>
        )}
      </>
    );

  return (
    <Page>
      <PageHead title={t('visitors.passes.title')} sub={t('visitors.passes.sub')} actions={invite} />
      <VisitorsNav />
      {cachedPasses && <LastUpdated at={cachedPasses.storedAt} />}
      {f?.passes && (
        <div role="group" aria-label={t('visitors.passes.filter')} className="mb-3 flex flex-wrap gap-1.5">
          {STATUSES.map(s => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => {
                setStatus(s);
                setPage(1);
              }}
              className={cx(
                'rounded-full px-3 py-1.5 text-[13px] font-semibold',
                status === s ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-ink-2',
              )}
            >
              {t('visitors.passStatus', { status: s })}
            </button>
          ))}
        </div>
      )}
      {body}
    </Page>
  );
}
