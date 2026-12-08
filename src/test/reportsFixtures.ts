/**
 * Module 24 fixtures: raw API shapes of the BE RESPONSE CONTRACT (`src/modules/reports/README.md` section 4 on
 * `tmp/24-prep-be`; spec 24 section 8 examples) for Sky Heights (Premium, Asia/Kolkata, 30 Oct 2026). Each
 * builder takes overrides.
 */
type Over = Record<string, unknown>;

/** Every module 24 plan key a Premium society has, plus the source features of the reports used below. */
export const REPORTS_PREMIUM = [
  'reports.kpi_registry',
  'reports.society_admin_dashboard',
  'reports.treasurer_dashboard',
  'reports.chairman_dashboard',
  'reports.guard_supervisor_dashboard',
  'reports.standard_finance_reports',
  'reports.standard_operations_reports',
  'reports.standard_security_reports',
  'reports.standard_community_reports',
  'reports.async_exports',
  'reports.read_model_and_refresh',
  'reports.drill_down',
  'reports.kpi_drill_down',
  'reports.custom_report_builder',
  'reports.saved_filters_and_views',
  'reports.scheduled_report_emails',
  'reports.monthly_committee_pack_pdf',
  'reports.default_risk_score',
  'reports.anomaly_flags',
  'accounting.live_society_balance',
  'billing.defaulter_list',
  'visitor.gate_dashboard',
  'staff.attendance_register',
  'documents.compliance_calendar',
];
/** Starter (Green Park): finance and operations sets, exports, drill-down, KPI registry; nothing Premium. */
export const REPORTS_STARTER = [
  'reports.kpi_registry',
  'reports.society_admin_dashboard',
  'reports.treasurer_dashboard',
  'reports.chairman_dashboard',
  'reports.standard_finance_reports',
  'reports.standard_operations_reports',
  'reports.async_exports',
  'reports.read_model_and_refresh',
  'reports.drill_down',
  'reports.kpi_drill_down',
  'accounting.live_society_balance',
  'billing.defaulter_list',
];

/** Treasurer (ROLES: Reports View + Export, finance views). */
export const REPORTS_TREASURER = [
  'dashboard.today.view',
  'reports.reports.view',
  'reports.reports.export',
  'finance.accounts.view',
  'finance.billing.view',
  'finance.billing.edit',
  'finance.payments.view',
  'finance.payments.create',
  'finance.expenses.view',
  'finance.collections.view',
  'residents.contacts.view',
  'settings.subscription.view',
  'helpdesk.tickets.view',
  'approvals.inbox.view',
];
/**
 * Committee member: Reports View only (no export, no schedules). Society Admin holds View + Export since the BE
 * contract follows ROLES_AND_PERMISSIONS.md 3.3 (BE README D11), so the no-export role in tests is the committee member.
 */
export const REPORTS_COMMITTEE = [
  'dashboard.today.view',
  'reports.reports.view',
  'helpdesk.tickets.view',
  'helpdesk.tickets.create',
  'communication.notices.create',
];
/** Facility Manager: operations reports only. */
export const REPORTS_FACILITY = [
  'dashboard.today.view',
  'reports.reports.view',
  'helpdesk.tickets.view',
  'staff.attendance.view',
];

export const pageOf = (total: number, limit = 20) => ({
  pagination: { page: 1, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
});

// ---------------------------------------------------------------- 8.1 Today

export const tileRaw = (over: Over = {}) => ({
  key: 'collection.today',
  label: 'Collected today',
  state: 'OK',
  value: 1250000,
  unit: 'PAISE',
  secondary: { label: 'payments', value: 4, unit: 'COUNT' },
  drill: { type: 'REPORT', reportKey: 'finance.payments_register', params: { preset: 'TODAY' } },
  ...over,
});

export const todayRaw = (over: Over = {}) => ({
  asOf: '2026-10-30T10:05:11.204Z',
  timezone: 'Asia/Kolkata',
  layout: 'TREASURER',
  balance: {
    totalPaise: 123640900,
    inBankPaise: 123030900,
    clearingPaise: 0,
    cashPaise: 610000,
    chequesPaise: 0,
    lastChangedAt: '2026-10-30T09:58:02.114Z',
    freshness: 'LIVE',
    drill: { type: 'ROUTE', route: '/money?tab=balance' },
  },
  tiles: [
    tileRaw(),
    tileRaw({
      key: 'collection.month',
      label: 'This month',
      value: '85.0',
      unit: 'PERCENT',
      secondary: { label: 'collected of billed', value: 25500000, unit: 'PAISE', of: 30000000 },
      drill: { type: 'REPORT', reportKey: 'finance.collection_summary', params: { preset: 'THIS_MONTH' } },
    }),
    tileRaw({
      key: 'dues.outstanding',
      label: 'Outstanding dues',
      value: 18450000,
      unit: 'PAISE',
      secondary: { label: 'flats overdue', value: 14, unit: 'COUNT' },
      drill: { type: 'REPORT', reportKey: 'finance.ageing_by_unit', params: { asOf: 'TODAY' } },
    }),
    tileRaw({
      key: 'issues.open',
      label: 'Open issues',
      value: 12,
      unit: 'COUNT',
      secondary: { label: 'urgent', value: 1, unit: 'COUNT' },
      drill: { type: 'ROUTE', route: '/issues' },
    }),
    tileRaw({
      key: 'approvals.pending',
      label: 'Pending approvals',
      value: 3,
      unit: 'COUNT',
      secondary: undefined,
      drill: { type: 'ROUTE', route: '/approvals' },
    }),
    tileRaw({
      key: 'visitors.today',
      label: 'Visitors today',
      value: 86,
      unit: 'COUNT',
      secondary: { label: 'guards on duty', value: 4, unit: 'COUNT' },
      drill: { type: 'REPORT', reportKey: 'security.gate_traffic', params: { preset: 'TODAY' } },
    }),
    { key: 'staff.present', label: 'Staff present', state: 'ERROR', errorCode: 'REPORT_TIMEOUT' },
    tileRaw({
      key: 'compliance.expiring',
      label: 'Expiring compliance',
      value: 2,
      unit: 'COUNT',
      secondary: { label: 'overdue', value: 0, unit: 'COUNT' },
      drill: { type: 'REPORT', reportKey: 'ops.compliance_status', params: { status: 'DUE_SOON' } },
    }),
  ],
  locked: [],
  ...over,
});

// ---------------------------------------------------------------- 8.2 KPIs

export const kpiRaw = (over: Over = {}) => ({
  key: 'dues.outstanding_paise',
  label: 'Outstanding dues',
  unit: 'PAISE',
  definition: 'All open invoices (billing summary outstanding).',
  drill: { type: 'REPORT', reportKey: 'finance.ageing_by_unit', params: { asOf: 'TODAY' } },
  anomaly: true,
  value: 18450000,
  asOf: '2026-10-29',
  ...over,
});

export const trendRaw = (over: Over = {}) => ({
  kpiKey: 'dues.outstanding_paise',
  unit: 'PAISE',
  dimensionKey: 'ALL',
  points: [
    { date: '2026-10-29', value: 18210000 },
    { date: '2026-10-28', value: 17990000 },
  ],
  anomaly: {
    flagged: true,
    zScore: '2.31',
    text: 'Outstanding dues is ₹4.2 L above its 6-month average',
  },
  ...over,
});

export const platformTrendRaw = (over: Over = {}) => ({
  kpiKey: 'platform.mrr_paise',
  unit: 'PAISE',
  points: [
    { date: '2026-10-28', value: 4500000000 },
    { date: '2026-10-29', value: 4520000000 },
  ],
  ...over,
});

// ---------------------------------------------------------------- 8.3 catalogue and definition

export const catalogueReportRaw = (over: Over = {}) => ({
  key: 'finance.defaulters',
  name: 'Defaulters',
  description: 'Flats with overdue dues above a threshold.',
  set: 'F',
  plan: 'STARTER',
  exportFormats: ['CSV', 'XLSX', 'PDF'],
  runnable: true,
  delegated: false,
  available: true,
  lockedReason: null,
  ...over,
});

export const catalogueRaw = () => ({
  groups: [
    {
      group: 'finance',
      label: 'Finance',
      reports: [
        catalogueReportRaw(),
        catalogueReportRaw({
          key: 'finance.payments_register',
          name: 'Payments register',
          description: 'Every payment in the period.',
        }),
        catalogueReportRaw({
          key: 'finance.trial_balance',
          name: 'Trial balance',
          set: 'A',
          plan: 'PREMIUM',
          delegated: true,
        }),
      ],
    },
    {
      group: 'operations',
      label: 'Operations',
      reports: [
        catalogueReportRaw({
          key: 'ops.helpdesk_sla',
          name: 'Helpdesk and SLA',
          description: 'Open, resolved and SLA met.',
          set: 'O',
        }),
      ],
    },
    {
      group: 'security',
      label: 'Security',
      reports: [
        catalogueReportRaw({
          key: 'security.visitor_log',
          name: 'Visitor log',
          set: 'S',
          plan: 'STANDARD',
          available: false,
          lockedReason: 'FEATURE_NOT_IN_PLAN',
        }),
      ],
    },
    {
      group: 'advanced',
      label: 'Advanced',
      reports: [
        catalogueReportRaw({
          key: 'advanced.committee_pack',
          name: 'Monthly committee pack',
          set: 'A',
          plan: 'PREMIUM',
          exportFormats: ['PDF'],
          runnable: false,
        }),
      ],
    },
  ],
});

export const definitionRaw = (over: Over = {}) => ({
  key: 'finance.defaulters',
  name: 'Defaulters',
  version: 1,
  dateMode: 'NONE',
  presets: [],
  maxRangeDays: null,
  filters: [
    { name: 'minDaysOverdue', type: 'INT', required: false, min: 1, max: 3650, default: 90 },
    { name: 'minAmountPaise', type: 'MONEY', required: false, min: 0, max: 1000000000, default: 500000 },
    { name: 'buildingId', type: 'ID', required: false },
  ],
  columns: [
    { key: 'unitLabel', label: 'Flat', type: 'TEXT', sortable: true, defaultVisible: true, pii: false },
    { key: 'ownerName', label: 'Owner', type: 'TEXT', sortable: false, defaultVisible: true, pii: false },
    {
      key: 'billToNames',
      label: 'Bill to',
      type: 'TEXT',
      sortable: false,
      defaultVisible: false,
      pii: false,
    },
    { key: 'ownerMobile', label: 'Mobile', type: 'PHONE', sortable: false, defaultVisible: true, pii: true },
    {
      key: 'overduePaise',
      label: 'Overdue',
      type: 'MONEY',
      sortable: true,
      defaultVisible: true,
      pii: false,
    },
    {
      key: 'oldestDueDate',
      label: 'Oldest due',
      type: 'DATE',
      sortable: false,
      defaultVisible: false,
      pii: false,
    },
    {
      key: 'daysOverdue',
      label: 'Days late',
      type: 'INT',
      sortable: false,
      defaultVisible: true,
      pii: false,
    },
    {
      key: 'invoiceCount',
      label: 'Invoices',
      type: 'INT',
      sortable: false,
      defaultVisible: false,
      pii: false,
    },
  ],
  sortWhitelist: ['overduePaise', 'daysOverdue', 'unitLabel'],
  defaultSort: { sortBy: 'overduePaise', sortDir: 'DESC' },
  exportFormats: ['CSV', 'XLSX', 'PDF'],
  rowLimits: { CSV: 200000, XLSX: 100000, PDF: 5000 },
  drill: [{ to: 'finance.ageing_by_unit', params: ['unitId'] }],
  ...over,
});

// ---------------------------------------------------------------- 8.4 run

export const runRaw = (over: Over = {}) => ({
  reportKey: 'finance.defaulters',
  title: 'Defaulters',
  version: 1,
  generatedAt: '2026-10-30T10:05:11.204Z',
  asOf: '2026-10-30',
  from: null,
  to: null,
  timezone: 'Asia/Kolkata',
  params: { minDaysOverdue: 90, minAmountPaise: 500000, buildingId: null },
  freshness: { mode: 'CACHED', cachedAt: '2026-10-30T10:04:40.000Z', lagSeconds: null },
  columns: [
    { key: 'unitLabel', label: 'Flat', type: 'TEXT' },
    { key: 'ownerName', label: 'Owner', type: 'TEXT' },
    { key: 'ownerMobile', label: 'Mobile', type: 'PHONE' },
    { key: 'overduePaise', label: 'Overdue', type: 'MONEY' },
    { key: 'daysOverdue', label: 'Days late', type: 'INT' },
  ],
  rows: [
    {
      unitLabel: 'A-101',
      ownerName: 'Rajesh Mehta',
      ownerMobile: '98XXXXX111',
      overduePaise: 1200000,
      daysOverdue: 95,
      invoiceCount: 4,
      oldestDueDate: '2026-07-27',
      drill: { reportKey: 'finance.ageing_by_unit', params: { unitId: 101 } },
    },
    {
      unitLabel: 'B-204',
      ownerName: 'Sunita Rao',
      ownerMobile: '98XXXXX222',
      overduePaise: 650000,
      daysOverdue: 120,
      invoiceCount: 2,
      oldestDueDate: '2026-07-02',
      drill: { reportKey: 'finance.ageing_by_unit', params: { unitId: 204 } },
    },
    {
      unitLabel: 'C-302',
      ownerName: 'Anil Shah',
      ownerMobile: '98XXXXX333',
      overduePaise: 540000,
      daysOverdue: 91,
      invoiceCount: 1,
      oldestDueDate: '2026-07-31',
      drill: { reportKey: 'finance.ageing_by_unit', params: { unitId: 302 } },
    },
  ],
  totals: { flats: 3, overduePaise: 2390000 },
  warnings: [],
  pagination: { page: 1, limit: 20, total: 3, totalPages: 1 },
  ...over,
});

// ---------------------------------------------------------------- 8.5-8.6 exports

export const exportJobRaw = (over: Over = {}) => ({
  jobId: 'rx_01JB3K9X7QH2',
  status: 'QUEUED',
  reportKey: 'finance.payments_register',
  reportName: 'Payments register',
  format: 'XLSX',
  rows: 4180,
  progressPct: 0,
  fileId: null,
  fileName: null,
  sizeBytes: null,
  requestedAt: '2026-10-30T10:06:00.000Z',
  finishedAt: null,
  expiresAt: null,
  errorCode: null,
  failedSections: [],
  ...over,
});

export const doneJobRaw = (over: Over = {}) =>
  exportJobRaw({
    status: 'DONE',
    progressPct: 100,
    fileId: 9001,
    fileName: 'finance.payments_register_20261030_sky-heights.xlsx',
    sizeBytes: 182_400,
    finishedAt: '2026-10-30T10:06:20.000Z',
    expiresAt: '2026-11-06T10:06:20.000Z',
    ...over,
  });

// ---------------------------------------------------------------- 8.7 saved reports

export const savedReportRaw = (over: Over = {}) => ({
  id: 31,
  name: 'Big defaulters',
  reportKey: 'finance.defaulters',
  reportName: 'Defaulters',
  reportVersion: 1,
  params: { minDaysOverdue: 90, minAmountPaise: 1000000 },
  columns: ['unitLabel', 'ownerName', 'overduePaise'],
  sortBy: 'overduePaise',
  sortDir: 'DESC',
  visibility: 'SHARED',
  sharedRoleKeys: ['treasurer', 'chairman'],
  ownerUserId: 7,
  ownerName: 'Meera Shah',
  isMine: true,
  lastRunAt: '2026-10-29T04:00:00.000Z',
  version: 2,
  warnings: [],
  unavailable: false,
  createdAt: '2026-10-01T05:00:00.000Z',
  updatedAt: '2026-10-20T05:00:00.000Z',
  ...over,
});

// ---------------------------------------------------------------- 8.8 schedules

export const scheduleRaw = (over: Over = {}) => ({
  id: 41,
  name: 'Monday defaulters',
  reportKey: 'finance.defaulters',
  reportName: 'Defaulters',
  params: { minDaysOverdue: 90 },
  columns: null,
  sortBy: null,
  sortDir: null,
  savedReportId: null,
  format: 'PDF',
  frequency: 'WEEKLY',
  dayOfWeek: 1,
  dayOfMonth: null,
  timeOfDay: '09:00',
  recipients: [
    { type: 'ROLE', roleKey: 'treasurer' },
    { type: 'USER', userId: 12, name: 'Arun Iyer' },
  ],
  status: 'ACTIVE',
  pauseReason: null,
  nextRunAt: '2026-11-02T03:30:00.000Z',
  nextRuns: ['2026-11-02T03:30:00.000Z', '2026-11-09T03:30:00.000Z', '2026-11-16T03:30:00.000Z'],
  lastRunAt: null,
  lastRunStatus: null,
  lastRunSkipped: 0,
  lastError: null,
  consecutiveFailures: 0,
  lastExportFileId: null,
  lastExportExpiresAt: null,
  ownerUserId: 7,
  ownerName: 'Meera Shah',
  isMine: true,
  version: 1,
  createdAt: '2026-10-01T05:00:00.000Z',
  updatedAt: '2026-10-01T05:00:00.000Z',
  ...over,
});

// ---------------------------------------------------------------- 8.9 reconciliation

export const reconciliationRaw = (over: Over = {}) => ({
  generatedAt: '2026-10-30T10:07:00.000Z',
  asOf: '2026-10-30',
  overall: 'PASS',
  checks: [
    {
      id: 'R1',
      name: 'Society balance equals money ledgers',
      status: 'PASS',
      leftPaise: 123640900,
      rightPaise: 123640900,
      differencePaise: 0,
      owners: { left: 'Module 13 balance', right: 'Module 13 money ledgers' },
      reportKey: 'finance.trial_balance',
    },
    {
      id: 'R6',
      name: 'Ageing equals billing summary',
      status: 'PASS',
      details: [{ bucket: '1_30', leftPaise: 4210000, rightPaise: 4210000 }],
    },
    {
      id: 'R8',
      name: 'Fund statements equal fund balances',
      status: 'SKIPPED',
      reason: 'FEATURE_NOT_IN_PLAN',
    },
  ],
  ...over,
});
