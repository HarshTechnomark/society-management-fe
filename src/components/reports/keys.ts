/**
 * Module 24 plan keys (spec 2.2) and permission groups (spec 2.1), kept free of client code so server route pages can
 * import them. `format.ts` re-exports everything here.
 */
import { PERMISSIONS } from '@/constants/permissions';

// ---------------------------------------------------------------- plan keys (spec 2.2, module 04 catalogue)

export const REPORTS_FEATURE = {
  /** KPI registry and the trend endpoint (Starter). */
  kpiRegistry: 'reports.kpi_registry',
  adminDashboard: 'reports.society_admin_dashboard',
  treasurerDashboard: 'reports.treasurer_dashboard',
  chairmanDashboard: 'reports.chairman_dashboard',
  /** Gate-first Today for the Security Supervisor (Standard). */
  guardSupervisorDashboard: 'reports.guard_supervisor_dashboard',
  financeReports: 'reports.standard_finance_reports',
  operationsReports: 'reports.standard_operations_reports',
  /** Security set (Standard). */
  securityReports: 'reports.standard_security_reports',
  /** Reserved (spec 17), no reports yet. */
  communityReports: 'reports.standard_community_reports',
  asyncExports: 'reports.async_exports',
  drillDown: 'reports.drill_down',
  kpiDrillDown: 'reports.kpi_drill_down',
  /** Column picker (Premium). */
  columnPicker: 'reports.custom_report_builder',
  /** Saved reports (Premium). */
  savedReports: 'reports.saved_filters_and_views',
  /** Schedules (Premium), capped by `limit.scheduled_reports`. */
  schedules: 'reports.scheduled_report_emails',
  committeePack: 'reports.monthly_committee_pack_pdf',
  defaultRisk: 'reports.default_risk_score',
  anomalyFlags: 'reports.anomaly_flags',
  /** Module 17 "At the gate" Today card (`GET /visitors/summary`, Standard). */
  gateDashboard: 'visitor.gate_dashboard',
  /** Module 13 balance card on Today. */
  liveBalance: 'accounting.live_society_balance',
} as const;

/** The report sets that open the Reports hub (any one is enough). */
export const REPORT_SET_FEATURES = [
  REPORTS_FEATURE.financeReports,
  REPORTS_FEATURE.operationsReports,
  REPORTS_FEATURE.securityReports,
] as const;

export const SCHEDULE_LIMIT_KEY = 'limit.scheduled_reports';

// ---------------------------------------------------------------- permissions (spec 2.1, ROLES_AND_PERMISSIONS.md)

export const REPORTS_PERMS = {
  /** Today and KPI trends (every society role). */
  todayView: PERMISSIONS.dashboard.today.view,
  /** Catalogue, run, private saved reports, reconciliation (with `finance.accounts.view`). */
  reportsView: PERMISSIONS.reports.reports.view,
  /** Export, share saved reports, schedules. */
  reportsExport: PERMISSIONS.reports.reports.export,
  /** Unmasked phones and emails on screen; "Show phone numbers" on exports (with step-up). */
  contactsView: PERMISSIONS.residents.contacts.view,
  /** Checks page and the committee pack. */
  accountsView: PERMISSIONS.finance.accounts.view,
  /** Plan-locked catalogue entries and Today tiles are listed only for this key. */
  subscriptionView: PERMISSIONS.settings.subscription.view,
  /** Delete someone else's SHARED saved report. */
  membersEdit: PERMISSIONS.settings.members.edit,
  /** Today header buttons. */
  ticketCreate: PERMISSIONS.helpdesk.tickets.create,
  noticeCreate: PERMISSIONS.communication.notices.create,
  /** Defaulters "Remind all listed" (module 11 reminder flow). */
  paymentsCreate: PERMISSIONS.finance.payments.create,
  /** Module 11 per-invoice reminder (`POST /invoices/:id/remind`) behind "Remind all listed". */
  billingEdit: PERMISSIONS.finance.billing.edit,
  /** Module 07 platform dashboard (KPI trend charts). */
  platformDashboard: PERMISSIONS.platform.dashboard.view,
} as const;

/** Report keys match `^[a-z]+(\.[a-z_]+)+$` (spec 5.3); anything else is a 404 without a call. */
export const REPORT_KEY = /^[a-z]+(\.[a-z_]+)+$/;
export const reportKeyOf = (raw: string): string | null => {
  const k = decodeURIComponent(raw);
  return REPORT_KEY.test(k) && k.length <= 80 ? k : null;
};
/** Route ids are positive integers. */
export const ROUTE_ID = /^[1-9]\d{0,19}$/;
export const routeId = (raw: string): number | null => {
  const id = Number(raw);
  return ROUTE_ID.test(raw) && Number.isSafeInteger(id) ? id : null;
};

/** App routes of module 24 (admin app). */
export const REPORTS_ROUTES = {
  today: '/admin/today',
  hub: '/admin/reports',
  checks: '/admin/reports/checks',
  report: (key: string) => `/admin/reports/${key}`,
} as const;

/** Hub tabs (spec 11.2): `?tab=` value. Checks has its own route. */
export const HUB_TABS = ['reports', 'saved', 'scheduled'] as const;
export type HubTab = (typeof HUB_TABS)[number];
