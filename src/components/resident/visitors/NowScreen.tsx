'use client';
import Link from 'next/link';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import { buttonClasses } from '@/components/ui/Button';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { useT } from '@/lib/i18n';
import { useAppConfig } from '@/lib/resident/appConfig';
import { residentHref } from '@/lib/resident/routes';
import { useCachedAt } from '@/lib/resident/pwa/swClient';
import { useActiveUnit } from '@/lib/resident/units';
import { residentVisitorsService as svc } from '@/services/residentVisitors.service';
import type { MyPass, MyVisit } from '@/types/residentVisitors';
import { CardError, Empty, LastUpdated, Skeleton } from '../states/States';
import { ApprovalCard } from './ApprovalCard';
import { VisitorPhoto, VisitorsNav, timeText, useSocietyZone, validityText } from './common';
import { useLive } from './useLive';
import { usePolling } from './usePolling';

/** True when a pass can be used today (device date). */
export function passToday(p: MyPass, now = new Date()): boolean {
  if (p.status !== 'ACTIVE') return false;
  if (p.passType === 'ONE_TIME') {
    const from = p.validFrom ? Date.parse(p.validFrom) : 0;
    const until = p.validUntil ? Date.parse(p.validUntil) : 0;
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return from < start + 86_400_000 && until >= now.getTime();
  }
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const day = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][now.getDay()];
  return (
    (!p.startDate || p.startDate <= ymd) &&
    (!p.endDate || p.endDate >= ymd) &&
    p.daysOfWeek.includes(day as MyPass['daysOfWeek'][number])
  );
}

/**
 * Visitors › Now (spec 11.7): approvals waiting on top (Allow, Deny, Leave at gate, Call guard), then who is inside now
 * and who is expected today, for the active flat. Polls every 30 s while visible (BR-25-17).
 */
export function NowScreen() {
  const { t } = useT();
  const { config } = useAppConfig();
  const { activeUnitId, loading: unitsLoading } = useActiveUnit();
  const canCreate = usePermission(PERMISSIONS.resident.visitors.create);
  const f = config?.features;
  const walkIn = !!f?.walkInApproval;
  const cachedVisits = useCachedAt('/me/visitors');
  const unit = activeUnitId ?? 0;

  const visits = useLive(async background => {
    if (!walkIn || !unit) return { waiting: [], inside: [], expected: [] as MyVisit[] };
    const [w, i, a] = await Promise.all([
      svc.visits({ unitId: unit, status: ['WAITING'], limit: 20 }, { background }),
      svc.visits({ unitId: unit, status: ['INSIDE'], limit: 50 }, { background }),
      svc.visits({ unitId: unit, status: ['APPROVED'], limit: 20 }, { background }),
    ]);
    return { waiting: w.items, inside: i.items, expected: a.items };
  }, `now-${unit}-${walkIn}`);
  const passes = useLive(
    () =>
      f?.passes && unit
        ? svc
            .passes({ unitId: unit, status: 'ACTIVE', limit: 50 })
            .then(r => r.items.filter(p => passToday(p)))
        : Promise.resolve([]),
    `now-passes-${unit}-${!!f?.passes}`,
  );
  const parcels = useLive(
    () =>
      f?.deliveries && unit
        ? svc.deliveries({ unitId: unit, status: 'AT_GATE', limit: 1 }).then(r => r.total)
        : Promise.resolve(0),
    `now-parcels-${unit}-${!!f?.deliveries}`,
  );
  usePolling(
    () => {
      visits.refresh();
      parcels.refresh();
    },
    30_000,
    walkIn && !!unit,
  );

  const head = (
    <PageHead
      title={t('visitors.title')}
      sub={t('visitors.now.sub')}
      actions={
        canCreate && f?.passes ? (
          <Link className={buttonClasses('primary', 'sm')} href={residentHref('/visitors/passes/new')}>
            {t('visitors.passes.invite')}
          </Link>
        ) : undefined
      }
    />
  );

  let body;
  if (!config || (unitsLoading && !unit)) body = <Skeleton lines={5} card />;
  else if (!f?.visitors && !f?.domesticHelp && !f?.guestParking)
    body = <Empty title={t('visitors.unavailable')} text={t('visitors.unavailableText')} />;
  else if (!unit) body = <Empty title={t('shell.flat.none')} />;
  else
    body = (
      <div className="grid gap-4 min-[1001px]:grid-cols-[1.2fr_1fr]">
        <section aria-labelledby="v-waiting" className="flex flex-col gap-3">
          <h2 id="v-waiting" className="text-[17px] font-bold">
            {t('visitors.now.waiting')}
          </h2>
          {!walkIn ? (
            <p className="text-[13.5px] text-muted">{t('visitors.now.noWalkIn')}</p>
          ) : visits.error ? (
            <CardError error={visits.error} onRetry={visits.reload} />
          ) : visits.loading || !visits.data ? (
            <Skeleton lines={3} card />
          ) : visits.data.waiting.length === 0 ? (
            <Card>
              <p className="text-[14px] text-muted">{t('visitors.now.noneWaiting')}</p>
            </Card>
          ) : (
            visits.data.waiting.map(v => (
              <ApprovalCard key={v.id} visit={v} onDecided={() => visits.refresh()} />
            ))
          )}
          {walkIn && <LastUpdated at={cachedVisits?.storedAt ?? visits.at} />}
          {!!parcels.data && (
            <Link
              href={residentHref('/visitors/deliveries')}
              className="glass flex items-center justify-between rounded-[18px] px-4 py-3 text-[14.5px] font-semibold"
            >
              {t('visitors.now.parcels', { count: parcels.data })}
              <span aria-hidden="true">›</span>
            </Link>
          )}
        </section>
        <div className="flex flex-col gap-4">
          {walkIn && (
            <Card title={t('visitors.now.inside')}>
              {visits.data && visits.data.inside.length > 0 ? (
                <VisitList items={visits.data.inside} at="checkedInAt" />
              ) : visits.loading ? (
                <Skeleton lines={2} />
              ) : (
                <p className="text-[14px] text-muted">{t('visitors.now.noneInside')}</p>
              )}
            </Card>
          )}
          <Card title={t('visitors.now.expected')}>
            <Expected
              visits={visits.data?.expected ?? []}
              passes={passes.data ?? []}
              loading={visits.loading || passes.loading}
            />
          </Card>
          <QuickLinks />
        </div>
      </div>
    );
  return (
    <Page>
      {head}
      <VisitorsNav />
      {body}
    </Page>
  );
}

function VisitList({ items, at }: { items: MyVisit[]; at: 'checkedInAt' | 'decidedAt' }) {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  return (
    <ul className="divide-y divide-[var(--line)]">
      {items.map(v => (
        <li key={v.id} className="flex items-center gap-3 py-2">
          <VisitorPhoto entryId={v.id} hasPhoto={false} name={v.visitor.name} size={36} />
          <span className="min-w-0 flex-1 text-[14px]">
            <span className="block font-semibold">{v.visitor.name}</span>
            <span className="block text-[12.5px] text-muted">
              {t('visitors.type', { type: v.visitorType })}
              {v[at] ? ` · ${timeText(v[at], locale, zone)}` : ''}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function Expected({ visits, passes, loading }: { visits: MyVisit[]; passes: MyPass[]; loading: boolean }) {
  const { t, locale } = useT();
  const zone = useSocietyZone();
  if (loading && visits.length === 0 && passes.length === 0) return <Skeleton lines={2} />;
  if (visits.length === 0 && passes.length === 0)
    return <p className="text-[14px] text-muted">{t('visitors.now.noneExpected')}</p>;
  return (
    <ul className="divide-y divide-[var(--line)]">
      {visits.map(v => (
        <li key={`v${v.id}`} className="flex items-center justify-between gap-2 py-2 text-[14px]">
          <span className="font-semibold">{v.visitor.name}</span>
          <Chip tone="ok">{t('visitors.status', { status: v.status })}</Chip>
        </li>
      ))}
      {passes.map(p => (
        <li key={`p${p.id}`} className="py-2 text-[14px]">
          <Link href={residentHref(`/visitors/passes/${p.id}`)} className="block">
            <span className="block font-semibold">{p.visitorName}</span>
            <span className="block text-[12.5px] text-muted">{validityText(p, t, locale, zone)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Daily help and guest parking live in their own screens (modules 20 and 18). */
function QuickLinks() {
  const { t } = useT();
  const { config } = useAppConfig();
  const f = config?.features;
  const links = [
    f?.domesticHelp && { href: '/visitors/help', label: t('visitors.nav.help') },
    f?.guestParking && { href: '/visitors/parking', label: t('visitors.links.parking') },
    f?.walkInApproval && { href: '/visitors/history', label: t('visitors.nav.history') },
  ].filter(Boolean) as { href: string; label: string }[];
  if (!links.length) return null;
  return (
    <ul className="grid grid-cols-2 gap-2">
      {links.map(l => (
        <li key={l.href}>
          <Link
            className="glass block rounded-[18px] px-3.5 py-3 text-[14px] font-semibold"
            href={residentHref(l.href)}
          >
            {l.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
