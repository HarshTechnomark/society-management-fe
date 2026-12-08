'use client';
/**
 * Module 24 shared hooks: what the member may do (permissions + plan, spec 2) and `useLoad` readers for every screen.
 * The repo has no React Query and no realtime client yet: readers re-run when their query changes, expose `reload()`
 * after a write, and Today / export jobs poll with `useEvery` (spec 6.4 F03, 11.3).
 */
import { useEffect, useRef } from 'react';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePolling } from '@/components/platformOps/usePolling';
import { usePermission } from '@/hooks/usePermission';
import { loadEntitlements, useEntitlements, useReadableFeature } from '@/lib/entitlements';
import { reconciliationService } from '@/services/reports.checks';
import { dashboardsService, platformKpisService } from '@/services/reports.dashboards';
import { exportsService } from '@/services/reports.exports';
import { reportsService } from '@/services/reports.runner';
import { savedReportsService, schedulesService } from '@/services/reports.saved';
import type {
  CheckId,
  ExportJobQuery,
  KpiTrendQuery,
  PlatformKpiKey,
  ReportRunQuery,
  SavedReportQuery,
  ScheduleQuery,
  ScheduleUsage,
  TrendDays,
} from '@/types/reports';
import { EXPORT_POLL_MS, TODAY_POLL_MS, isExportRunning } from './format';
import { REPORTS_FEATURE as F, REPORTS_PERMS as K, SCHEDULE_LIMIT_KEY } from './keys';

/**
 * Every capability flag the module 24 screens need. `read` flags use read mode (kept readable after a downgrade);
 * action flags need the feature in the plan. Report-level rights (`requires`) are the catalogue's job: it omits what
 * the viewer may not run. The API decides.
 */
export function useReportsCaps() {
  const today = usePermission(K.todayView);
  const view = usePermission(K.reportsView);
  const exp = usePermission(K.reportsExport);
  const contacts = usePermission(K.contactsView);
  const accounts = usePermission(K.accountsView);
  const subscription = usePermission(K.subscriptionView);
  const membersEdit = usePermission(K.membersEdit);
  const ticketCreate = usePermission(K.ticketCreate);
  const noticeCreate = usePermission(K.noticeCreate);
  const paymentsCreate = usePermission(K.paymentsCreate);
  const billingEdit = usePermission(K.billingEdit);
  const platform = usePermission(K.platformDashboard);

  const kpi = useReadableFeature(F.kpiRegistry);
  const finance = useReadableFeature(F.financeReports);
  const ops = useReadableFeature(F.operationsReports);
  const security = useReadableFeature(F.securityReports);
  const exportsOn = useFeature(F.asyncExports);
  const exportsRead = useReadableFeature(F.asyncExports);
  const drill = useReadableFeature(F.drillDown);
  const kpiDrill = useReadableFeature(F.kpiDrillDown);
  const columns = useFeature(F.columnPicker);
  const saved = useFeature(F.savedReports);
  const savedRead = useReadableFeature(F.savedReports);
  const schedules = useFeature(F.schedules);
  const schedulesRead = useReadableFeature(F.schedules);
  const pack = useFeature(F.committeePack);
  const risk = useReadableFeature(F.defaultRisk);
  const anomalies = useReadableFeature(F.anomalyFlags);
  const gateLayout = useReadableFeature(F.guardSupervisorDashboard);
  const gateCard = useReadableFeature(F.gateDashboard);
  const liveBalance = useReadableFeature(F.liveBalance);

  const anySet = finance || ops || security;
  return {
    today: {
      read: today,
      trends: today && kpi,
      kpiDrill: today && kpiDrill,
      reportIssue: ticketCreate,
      newNotice: noticeCreate,
      gateLayout,
      /** "At the gate" card: asked only when the plan has the gate dashboard (no 402 on Starter). */
      gateCard,
      /** The balance card is expected (so a missing one shows "Could not load"). */
      balance: accounts && liveBalance,
    },
    /** Reports hub and viewer. */
    reports: {
      read: view && anySet,
      finance: view && finance,
      ops: view && ops,
      security: view && security,
      drill: view && drill,
      /** Show plan-locked entries with a lock (only for `settings.subscription.view`, spec 8.3). */
      showLocked: subscription,
      /** On-screen phones and emails unmasked. */
      contacts,
      /** Defaulters "Remind all listed" (spec 11.3: `finance.payments.create`; module 11's per-flat reminder needs `finance.billing.edit`). */
      remind: paymentsCreate && billingEdit,
    },
    exports: {
      read: view && exportsRead,
      start: exp && exportsOn,
      /** "Show phone numbers" switch (step-up on export). */
      unmasked: exp && exportsOn && contacts,
    },
    saved: {
      read: view && savedRead,
      create: view && saved,
      /** Share with roles. */
      share: exp && saved,
      columns: view && columns,
      /** Delete a SHARED report of someone else. */
      deleteShared: membersEdit && saved,
    },
    schedules: {
      read: exp && schedulesRead,
      edit: exp && schedules,
    },
    checks: { read: view && accounts },
    pack: {
      read: exp && accounts && pack,
      generate: exp && accounts && pack && exportsOn,
      /** Why "Generate PDF" is off: the plan lacks the pack or exports, or the member lacks a right. */
      blocked: (!pack ? 'PLAN' : !exp || !accounts ? 'PERMISSION' : !exportsOn ? 'EXPORTS' : null) as
        'PLAN' | 'PERMISSION' | 'EXPORTS' | null,
    },
    advanced: { risk: view && risk, anomalies: view && anomalies },
    platform: { trends: platform },
  };
}
export type ReportsCaps = ReturnType<typeof useReportsCaps>;

/** Calls `fn` every `ms` while `on`; skips ticks while the tab is hidden; stops when unmounted. */
export function useEvery(fn: () => void, ms: number, on = true) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!on || ms <= 0) return;
    const t = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') ref.current();
    }, ms);
    return () => clearInterval(t);
  }, [ms, on]);
}

/** "7 of 20 schedules" from the entitlements snapshot (`limit.scheduled_reports`; null limit = unlimited). */
export function useScheduleUsage(): ScheduleUsage | null {
  const ent = useEntitlements();
  const l = ent?.limits?.[SCHEDULE_LIMIT_KEY];
  return l ? { used: l.used, limit: l.limit } : null;
}

/** Re-reads the entitlements after a schedule is created or deleted, so the "7 of 20" meter moves at once. */
export const refreshScheduleUsage = () => void loadEntitlements(true);

const k = (q: unknown) => JSON.stringify(q ?? null);
const off = () => Promise.resolve(null);

// ---------------------------------------------------------------- part a: Today and KPIs

/**
 * Today (8.1) with polling (module 07's `usePolling`): keeps the last good answer when a refresh fails, so one
 * failed poll never blanks the screen. The first load is a normal call; refreshes every `pollMs` are background calls
 * (no idle-timer bump). `reload()` refreshes at once (tile Retry, realtime event once a socket client exists).
 */
export function useToday(pollMs = TODAY_POLL_MS, on = true) {
  const first = useRef(true);
  return usePolling(
    () => {
      if (!on) return off();
      const bg = !first.current;
      first.current = false;
      return dashboardsService.today(bg);
    },
    pollMs,
    on,
  );
}
export const useKpis = (on = true) => useLoad(() => (on ? dashboardsService.kpis() : off()), `kpis-${on}`);
/** A null key loads nothing (closed trend drawer). */
export const useKpiTrend = (kpiKey: string | null, q: KpiTrendQuery = {}) =>
  useLoad(() => (kpiKey ? dashboardsService.trend(kpiKey, q) : off()), `${kpiKey}-${k(q)}`);

// ---------------------------------------------------------------- part b: catalogue, definition, run

export const useCatalogue = (on = true) =>
  useLoad(() => (on ? reportsService.catalogue() : off()), `catalogue-${on}`);
export const useReportDefinition = (reportKey: string | null) =>
  useLoad(() => (reportKey ? reportsService.definition(reportKey) : off()), `def-${reportKey}`);
/** Runs when `reportKey` is set and `q` changes (debounce the filters in the screen, 400 ms). */
export const useReportRun = (reportKey: string | null, q: ReportRunQuery) =>
  useLoad(() => (reportKey ? reportsService.run(reportKey, q) : off()), `run-${reportKey}-${k(q)}`);

// ---------------------------------------------------------------- part c: exports, saved, schedules

export const useExportJobs = (q: ExportJobQuery = {}, on = true) =>
  useLoad(() => (on ? exportsService.list(q) : off()), `exports-${on}-${k(q)}`);
/** One job; polls every 1.5 s while QUEUED or RUNNING (spec 11.3). A null id loads nothing. */
export function useExportJob(jobId: string | null, ms = EXPORT_POLL_MS) {
  const first = useRef<string | null>(null);
  const load = useLoad(() => {
    if (!jobId) return off();
    const bg = first.current === jobId;
    first.current = jobId;
    return exportsService.get(jobId, bg);
  }, `job-${jobId}`);
  useEvery(load.reload, ms, !!jobId && isExportRunning(load.data?.status));
  return load;
}
export const useSavedReports = (q: SavedReportQuery = {}, on = true) =>
  useLoad(() => (on ? savedReportsService.list(q) : off()), `saved-${on}-${k(q)}`);
export const useSavedReport = (id: number | null) =>
  useLoad(() => (id ? savedReportsService.get(id) : off()), `saved-${id}`);
export const useSchedules = (q: ScheduleQuery = {}, on = true) =>
  useLoad(() => (on ? schedulesService.list(q) : off()), `schedules-${on}-${k(q)}`);
export const useSchedule = (id: number | null) =>
  useLoad(() => (id ? schedulesService.get(id) : off()), `schedule-${id}`);

// ---------------------------------------------------------------- part d: checks, platform trend

export const useReconciliation = (checks: CheckId[] = [], on = true) =>
  useLoad(() => (on ? reconciliationService.run(checks) : off()), `recon-${on}-${checks.join(',')}`);
/** Module 07 dashboard charts (8.10). */
export const usePlatformKpiTrend = (kpiKey: PlatformKpiKey | null, days: TrendDays = 90) =>
  useLoad(() => (kpiKey ? platformKpisService.trend(kpiKey, days) : off()), `platform-${kpiKey}-${days}`);
