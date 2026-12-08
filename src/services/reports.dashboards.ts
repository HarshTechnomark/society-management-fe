/** Module 24 part a (+ module 07): Today, KPI registry and trends (spec 8.1, 8.2, 8.10). */
import { api } from '@/lib/apiClient';
import type { KpiTrendQuery, PlatformKpiKey, TrendDays } from '@/types/reports';
import { enc, pick } from './reportsApi';
import { listOf, mapKpi, mapKpiTrend, mapPlatformTrend, mapToday } from './reportsMappers';

export const dashboardsService = {
  /**
   * 8.1: balance card and the tiles the viewer may see. `background` marks polling calls so the idle timer is not
   * bumped (`X-User-Activity: 0`).
   */
  today: (background = false) =>
    api<unknown>('/dashboards/today', background ? { activity: false } : {}).then(mapToday),
  /** 8.2 registry with the latest value per visible KPI (`reports.kpi_registry`). */
  kpis: () => api<unknown>('/dashboards/kpis').then(d => listOf(d).map(mapKpi)),
  /** 8.2 daily series (30, 90 or 365 days); `anomaly` only on Premium with 60+ points. */
  trend: (kpiKey: string, q: KpiTrendQuery = {}) =>
    api<unknown>(`/dashboards/kpis/${enc(kpiKey)}/trend`, { query: pick(q) }).then(mapKpiTrend),
};

/** 8.10, platform audience (`platform.dashboard.view`), read by the module 07 dashboard charts. */
export const platformKpisService = {
  trend: (kpiKey: PlatformKpiKey, days: TrendDays = 90) =>
    api<unknown>('/platform/kpis/trend', { query: { kpiKey, days } }).then(mapPlatformTrend),
};
