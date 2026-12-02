'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { downloadBlob } from '@/components/maintenance/ledger/format';
import { Tabs } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useReadableFeature } from '@/lib/entitlements';
import { usePermission } from '@/hooks/usePermission';
import { todayIST } from '@/lib/indiaDate';
import { visitorsService } from '@/services/visitors.service';
import type { VisitorSummary } from '@/types/visitors';
import { BlacklistTab } from './BlacklistTab';
import { Kpi, usePolled } from './common';
import { DeliveriesTab } from './DeliveriesTab';
import { age, gateError, isPlanError, timeText } from './format';
import { LogTab, initialLogFilters, logQuery, type LogFilters } from './LogTab';
import { PassesTab } from './PassesTab';

type TabKey = 'log' | 'passes' | 'deliveries' | 'blacklist';
const TABS: { key: TabKey; label: string }[] = [
  { key: 'log', label: 'Log' },
  { key: 'passes', label: 'Passes' },
  { key: 'deliveries', label: 'Deliveries' },
  { key: 'blacklist', label: 'Blacklist' },
];

const SOS_LABEL: Record<string, string> = {
  MEDICAL: 'Medical',
  FIRE: 'Fire',
  SECURITY: 'Security',
  ELDER: 'Elder care',
  OTHER: 'Other',
};

/** Patrol meter: green at 90 % and above (spec 11.1). */
export function PatrolMeter({ pct, label }: { pct: number; label: string }) {
  const v = Math.max(0, Math.min(100, pct));
  return (
    <div className="mt-1 flex items-center gap-2">
      <div
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={v}
        className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/10"
      >
        <div className={`h-full ${v >= 90 ? 'bg-[#1f8a5b]' : 'bg-[#c98a1b]'}`} style={{ width: `${v}%` }} />
      </div>
      <span className="text-[12px] font-semibold">{v}%</span>
    </div>
  );
}

/** Side card "Guards on duty" with the SOS line below (spec 11.1). */
export function GuardsCard({
  summary,
  failed,
  planLocked,
}: {
  summary: VisitorSummary | null;
  failed?: boolean;
  /** The plan lacks the gate dashboard (402 on 8.11.4). */
  planLocked?: boolean;
}) {
  const guards = summary?.guardsOnDuty ?? [];
  const sos = summary?.openSos ?? [];
  return (
    <Card title="Guards on duty">
      {planLocked ? (
        <p className="text-[14px] text-muted">The gate dashboard is not part of your current plan.</p>
      ) : failed ? (
        <p className="text-[14px] text-muted">Guards on duty could not be loaded.</p>
      ) : !summary ? (
        <div className="skeleton h-24 w-full" aria-busy="true" aria-label="Loading" />
      ) : guards.length === 0 ? (
        <p className="text-[14px] text-muted">No guard is on duty.</p>
      ) : (
        <ul aria-label="Guards on duty" className="flex flex-col gap-3">
          {guards.map(g => (
            <li key={g.userId} className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-navy text-[13px] font-bold text-[#FDF8EE]"
              >
                {g.name
                  .split(' ')
                  .map(p => p[0])
                  .slice(0, 2)
                  .join('')}
              </span>
              <span className="min-w-0 flex-1 text-[14px]">
                <span className="block font-semibold">{g.name}</span>
                <span className="block text-[12.5px] text-muted">
                  {[g.gate, g.since ? `since ${timeText(g.since)}` : null].filter(Boolean).join(' · ')}
                </span>
                {g.patrolPct != null && <PatrolMeter pct={g.patrolPct} label={`Patrol of ${g.name}`} />}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        {summary && sos.length === 0 && <p className="text-[13px] text-muted">No SOS alerts today</p>}
        {sos.map(s => (
          <Link
            key={s.id}
            href="/admin/security?tab=sos"
            role="alert"
            className="mb-2 block rounded-xl bg-[#f6dcda] px-3 py-2 text-[13.5px] font-semibold text-[#8a1d17]"
          >
            SOS {SOS_LABEL[s.category] ?? s.category} · {s.unitLabel ?? s.locationName ?? 'Society'} ·{' '}
            {age(s.createdAt)} ago
          </Link>
        ))}
      </div>
    </Card>
  );
}

/** Admin Visitors and gate (spec 11.1). */
export function VisitorsScreen() {
  const P = PERMISSIONS.security.visitors;
  // The export needs the visitor log in the plan (8.11.2, read mode: a read-only feature still exports).
  const logInPlan = useReadableFeature('visitor.visitor_types_purpose');
  const canExport = usePermission(P.export) && logInPlan;
  const canEdit = usePermission(P.edit);
  const patrolOn = useFeature('visitor.guard_patrolling_with_qr_checkpoints');
  const toast = useToast();
  const [tab, setTab] = useState<TabKey>('log');
  const [filters, setFilters] = useState<LogFilters>(initialLogFilters);
  const [exporting, setExporting] = useState(false);
  const [tick, setTick] = useState(0);
  const summaryLoad = usePolled(
    background => visitorsService.summary({ background }),
    `summary-${tick}`,
    30000,
  );
  const summary = summaryLoad.data;

  const exportCsv = async () => {
    setExporting(true);
    try {
      const q = logQuery(filters);
      const blob = await visitorsService.exportCsv({ ...q, page: undefined, limit: undefined });
      downloadBlob(blob, `visitors-${todayIST()}.csv`);
    } catch (e) {
      toast.show(gateError(e), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Page>
      <PageHead
        title="Visitors and gate"
        sub={
          summary
            ? `${summary.insideNow} inside now`
            : 'Who came in, who is inside and what waits at the gate.'
        }
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#dcefe5] px-3 py-1 text-[12px] font-bold text-[#14583a]">
              <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#1f8a5b]" />
              Live
            </span>
            {canExport && (
              <Button variant="glass" loading={exporting} onClick={() => void exportCsv()}>
                Export CSV
              </Button>
            )}
          </>
        }
      />
      {!summary && summaryLoad.loading && (
        <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4" aria-busy="true" aria-label="Loading">
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="skeleton h-[74px] w-full" data-testid="kpi-skeleton" />
          ))}
        </div>
      )}
      {summary && (
        <div
          className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4"
          role="group"
          aria-label="Today at the gate"
          data-testid="gate-kpis"
        >
          <Kpi label="Inside now" value={summary.insideNow} />
          <Kpi label="Entries today" value={summary.entriesToday} />
          <Kpi label="Deliveries" value={summary.deliveriesToday} />
          {patrolOn && summary.patrolCompliancePct != null && (
            <Kpi
              label="Patrol compliance"
              value={`${summary.patrolCompliancePct}%`}
              tone={summary.patrolCompliancePct >= 90 ? 'ok' : 'warn'}
            />
          )}
        </div>
      )}
      {summaryLoad.error != null && !isPlanError(summaryLoad.error) && (
        <p className="mb-3 text-[13px] text-muted">Today&apos;s numbers could not be loaded.</p>
      )}
      <div className="grid gap-4 min-[1000px]:grid-cols-[1fr_300px]">
        <Card>
          <Tabs label="Visitors and gate" tabs={TABS} value={tab} onChange={setTab} />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {tab === 'log' && (
              <LogTab
                filters={filters}
                onFilters={setFilters}
                canEdit={canEdit}
                onChanged={() => setTick(t => t + 1)}
              />
            )}
            {tab === 'passes' && <PassesTab canEdit={canEdit} />}
            {tab === 'deliveries' && <DeliveriesTab canEdit={canEdit} />}
            {tab === 'blacklist' && <BlacklistTab canEdit={canEdit} />}
          </div>
        </Card>
        <div>
          <GuardsCard
            summary={summary}
            failed={summaryLoad.error != null}
            planLocked={isPlanError(summaryLoad.error)}
          />
        </div>
      </div>
    </Page>
  );
}
