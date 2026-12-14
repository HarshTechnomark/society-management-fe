'use client';
import { useState, type ReactNode } from 'react';
import { ApprovalsWaitingCard } from '@/components/approvals/home/ApprovalsWaitingCard';
import { CommunityTodayCard } from '@/components/community/admin/CommunityTodayCard';
import { ErrorState } from '@/components/common/ErrorState';
import { IssuesCard } from '@/components/helpdesk/admin/IssuesCard';
import { ReportIssueModal } from '@/components/helpdesk/admin/ReportIssueModal';
import { NoticeComposer } from '@/components/notices/admin/NoticeComposer';
import { LiveCollectionsCard } from '@/components/payments/collections/LiveCollectionsCard';
import { SetupBanner } from '@/components/setup/SetupBanner';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { GateCard } from '@/components/visitors/GateCard';
import { useMe } from '@/lib/auth';
import type { TodayLayout } from '@/types/reports';
import {
  CARD_ORDER,
  DEFAULT_TZ,
  TODAY_POLL_MS,
  dataAsOf,
  orderTiles,
  plainReportsError,
  timeText,
  type TodayCard,
} from '../format';
import { useReportsCaps, useToday } from '../hooks';
import { KpiTile, KpiTileSkeleton, LockedKpiTile } from './KpiTile';
import { KpiTrendDrawer } from './KpiTrendDrawer';
import { LivePaymentsCard } from './LivePaymentsCard';
import { TodayBalanceCard } from './TodayBalanceCard';
import { tileKpi } from './tiles';

const LAYOUT_LABEL: Record<TodayLayout, string> = {
  TREASURER: 'Money first',
  CHAIRMAN: 'Decisions first',
  SECURITY: 'Gate first',
  ADMIN: '',
};

function greeting(tz: string): string {
  const h = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: tz }).format(new Date()),
  );
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** Cards owned by other modules (spec 11.1); each hides itself without permission or plan. */
function card(key: TodayCard, refreshKey: string, tz: string, gate: boolean): ReactNode {
  switch (key) {
    case 'decisions':
      return <ApprovalsWaitingCard />;
    case 'issues':
      return <IssuesCard />;
    case 'collections':
      return <LiveCollectionsCard />;
    case 'livePayments':
      return <LivePaymentsCard refreshKey={refreshKey} tz={tz} />;
    case 'gate':
      return gate ? <GateCard /> : null;
    case 'community':
      return <CommunityTodayCard />;
  }
}

/**
 * Spec 11.1 Today (`/admin/today`, also the admin landing `/admin`): header (greeting, society, role chip, "Report
 * issue" / "New notice"), "Finish setting up" (module 08 `SetupBanner`), the 8.1 balance card, up to 8 tiles ordered
 * by `layout` plus plan-locked ones, the cards of other modules in `CARD_ORDER[layout]`, a trend drawer per tile.
 * Polls `GET /dashboards/today` (`pollMs`, no socket client yet) and keeps the last good answer when a poll fails.
 */
export function TodayScreen({ pollMs = TODAY_POLL_MS }: { pollMs?: number } = {}) {
  const caps = useReportsCaps();
  const today = useToday(pollMs);
  const { me } = useMe(false);
  const toast = useToast();
  const [trend, setTrend] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [composing, setComposing] = useState(false);

  const v = today.data;
  const tz = v?.timezone || DEFAULT_TZ;
  const membership = me?.memberships.find(m => m.societyId === me.activeSocietyId) ?? null;
  const first = me?.user.name?.trim().split(/\s+/)[0];
  const layout: TodayLayout = v?.layout ?? 'ADMIN';

  return (
    <main className="mx-auto w-full max-w-[1100px] px-4 py-5 sm:px-6 sm:py-8">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">
            {greeting(tz)}
            {first ? `, ${first}` : ''}
          </h1>
          {membership && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[14px] text-muted">
              <span>{membership.societyName}</span>
              <Chip tone="gold">{membership.roleName}</Chip>
            </p>
          )}
        </div>
        {(caps.today.reportIssue || caps.today.newNotice) && (
          <div className="flex flex-wrap gap-2">
            {caps.today.reportIssue && (
              <Button size="sm" variant="glass" onClick={() => setReporting(true)}>
                Report issue
              </Button>
            )}
            {caps.today.newNotice && (
              <Button size="sm" onClick={() => setComposing(true)}>
                New notice
              </Button>
            )}
          </div>
        )}
      </header>

      <SetupBanner />

      {v === null && today.loading ? (
        <div aria-busy="true" aria-label="Loading Today">
          <div className="skeleton mb-4 h-40 w-full rounded-2xl" data-testid="balance-skeleton" />
          <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
            {Array.from({ length: 8 }, (_, i) => (
              <KpiTileSkeleton key={i} />
            ))}
          </div>
        </div>
      ) : v === null ? (
        <ErrorState
          error={plainReportsError(today.error)}
          title="Today could not be loaded"
          action={
            <Button size="sm" onClick={() => void today.reload()}>
              Try again
            </Button>
          }
        />
      ) : (
        <>
          {v.balance ? (
            <TodayBalanceCard balance={v.balance} asOf={v.asOf} tz={tz} />
          ) : caps.today.balance ? (
            <section
              className="glass mb-4 p-4 sm:p-5"
              aria-labelledby="today-balance"
              data-testid="today-balance-error"
            >
              <h2 id="today-balance" className="text-[15px] font-bold text-muted">
                Society balance
              </h2>
              <p className="mt-1 text-[14px]">
                Could not load.{' '}
                <button type="button" className="font-semibold underline" onClick={() => void today.reload()}>
                  Retry
                </button>
              </p>
            </section>
          ) : null}

          <section aria-labelledby="today-figures" className="mb-5">
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
              <h2 id="today-figures" className="text-[17px] font-bold">
                Key figures
                {LAYOUT_LABEL[layout] && (
                  <span className="sr-only">, {LAYOUT_LABEL[layout].toLowerCase()}</span>
                )}
              </h2>
              <p className="text-[12.5px] text-muted" data-testid="today-freshness">
                {dataAsOf(v.asOf, tz)}
              </p>
            </div>
            {today.error != null && (
              <p role="status" className="mb-2 text-[13px] text-muted" data-testid="today-stale">
                Could not refresh. Showing figures from {timeText(v.asOf, tz)}.{' '}
                <button type="button" className="font-semibold underline" onClick={() => void today.reload()}>
                  Retry
                </button>
              </p>
            )}
            {v.tiles.length === 0 && v.locked.length === 0 ? (
              <p className="text-[14px] text-muted">No figures for your role yet.</p>
            ) : (
              <div className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4" data-testid="today-tiles">
                {orderTiles(v.tiles, layout).map(t => {
                  const kpi = tileKpi(t.key);
                  return (
                    <KpiTile
                      key={t.key}
                      tile={t}
                      link={caps.today.kpiDrill}
                      onRetry={() => void today.reload()}
                      onTrend={caps.today.trends && kpi && t.state === 'OK' ? () => setTrend(kpi) : undefined}
                    />
                  );
                })}
                {v.locked.map(l => (
                  <LockedKpiTile key={l.key} locked={l} />
                ))}
              </div>
            )}
          </section>

          <div className="grid items-start gap-x-4 min-[1000px]:grid-cols-2" data-testid="today-cards">
            {CARD_ORDER[layout].map(k => (
              <div key={k} data-card={k} className="contents">
                {card(k, v.asOf, tz, caps.today.gateCard)}
              </div>
            ))}
          </div>
        </>
      )}

      <KpiTrendDrawer kpiKey={trend} open={trend !== null} onClose={() => setTrend(null)} />
      {reporting && (
        <ReportIssueModal
          onClose={() => setReporting(false)}
          onCreated={() => {
            setReporting(false);
            toast.show('Issue reported');
            void today.reload();
          }}
        />
      )}
      {composing && (
        <NoticeComposer
          onClose={() => setComposing(false)}
          onSaved={() => {
            setComposing(false);
            toast.show('Notice saved');
          }}
        />
      )}
    </main>
  );
}
