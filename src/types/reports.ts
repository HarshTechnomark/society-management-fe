/**
 * Module 24 (Reports and dashboards) types: the response shapes of spec 24 section 8 (8.1-8.10) after the mappers in
 * `@/services/reportsMappers`, plus request bodies and list queries. Money is integer paise; percentages are strings
 * with one decimal or null (BR-24-4); dates are society-local `YYYY-MM-DD`, timestamps ISO UTC (BR-24-5).
 */
import type { Pagination } from '@/lib/apiClient';

// ---------------------------------------------------------------- enums

export const TODAY_LAYOUTS = ['TREASURER', 'CHAIRMAN', 'SECURITY', 'ADMIN'] as const;
export type TodayLayout = (typeof TODAY_LAYOUTS)[number];

/** Units of tiles and KPIs. Tiles send `PERCENT` (string value); KPI snapshots `BASIS_POINTS`. */
export const KPI_UNITS = ['PAISE', 'COUNT', 'PERCENT', 'BASIS_POINTS'] as const;
export type KpiUnit = (typeof KPI_UNITS)[number];

/** The eight Today tiles of spec 2.1 / 8.1 (screen order is decided by `layout`). */
export const TILE_KEYS = [
  'collection.today',
  'collection.month',
  'dues.outstanding',
  'issues.open',
  'approvals.pending',
  'visitors.today',
  'staff.present',
  'compliance.expiring',
] as const;
export type TileKey = (typeof TILE_KEYS)[number];

export const FRESHNESS_MODES = ['LIVE', 'CACHED'] as const;
export type FreshnessMode = (typeof FRESHNESS_MODES)[number];

/** Catalogue groups (BE README 4.2 #5 sends `operations`; `ops` is the report key prefix). */
export const REPORT_GROUPS = ['finance', 'operations', 'security', 'advanced'] as const;
export type ReportGroup = (typeof REPORT_GROUPS)[number];

/** F, O, S and A of spec 5.3. */
export const REPORT_SETS = ['F', 'O', 'S', 'A'] as const;
export type ReportSet = (typeof REPORT_SETS)[number];

export const PLAN_TIERS = ['STARTER', 'STANDARD', 'PREMIUM', 'ENTERPRISE'] as const;
export type PlanTier = (typeof PLAN_TIERS)[number];

export const EXPORT_FORMATS = ['CSV', 'XLSX', 'PDF'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const DATE_MODES = ['RANGE', 'AS_OF', 'MONTH', 'FY', 'NONE'] as const;
export type DateMode = (typeof DATE_MODES)[number];

/** BR-24-6: resolved by the server, never by the browser. */
export const RANGE_PRESETS = [
  'TODAY',
  'YESTERDAY',
  'THIS_WEEK',
  'LAST_7_DAYS',
  'LAST_30_DAYS',
  'THIS_MONTH',
  'LAST_MONTH',
  'THIS_QUARTER',
  'LAST_QUARTER',
  'THIS_FY',
  'LAST_FY',
  'CUSTOM',
] as const;
export const AS_OF_PRESETS = ['TODAY', 'LAST_MONTH_END', 'LAST_FY_END'] as const;
export type DatePreset = (typeof RANGE_PRESETS)[number] | (typeof AS_OF_PRESETS)[number];

export const COLUMN_TYPES = [
  'TEXT',
  'INT',
  'MONEY',
  'PCT',
  'DATE',
  'DATETIME',
  'DURATION',
  'ENUM',
  'PHONE',
  'EMAIL',
  'LINK',
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

/** BE README 4.2 #6. */
export const FILTER_TYPES = [
  'INT',
  'MONEY',
  'DATE',
  'MONTH',
  'FY',
  'ENUM',
  'ENUM_LIST',
  'TEXT',
  'BOOL',
  'ID',
] as const;
export type FilterType = (typeof FILTER_TYPES)[number] | (string & {});

export const SORT_DIRS = ['ASC', 'DESC'] as const;
export type SortDir = (typeof SORT_DIRS)[number];

export const EXPORT_STATUSES = ['QUEUED', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED', 'EXPIRED'] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

export const SAVED_VISIBILITIES = ['PRIVATE', 'SHARED'] as const;
export type SavedVisibility = (typeof SAVED_VISIBILITIES)[number];

export const SCHEDULE_FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY'] as const;
export type ScheduleFrequency = (typeof SCHEDULE_FREQUENCIES)[number];

/** Spec 6.3. */
export const SCHEDULE_STATUSES = ['ACTIVE', 'PAUSED', 'AUTO_PAUSED'] as const;
export type ScheduleStatus = (typeof SCHEDULE_STATUSES)[number];

/** Last run of a schedule (spec 11.4: Success, Partial, Failed). */
export const SCHEDULE_RUN_STATUSES = ['SUCCESS', 'PARTIAL', 'FAILED', 'SKIPPED'] as const;
export type ScheduleRunStatus = (typeof SCHEDULE_RUN_STATUSES)[number] | (string & {});

/** Job-only result codes of spec 12 seen in `pauseReason` and `lastError`. */
export const PAUSE_REASONS = ['NO_RECIPIENTS', 'OWNER_LOST', 'PLAN_LOST', 'SOCIETY_SUSPENDED'] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number] | (string & {});

export const CHECK_IDS = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7', 'R8', 'R9'] as const;
export type CheckId = (typeof CHECK_IDS)[number];
export const CHECK_STATUSES = ['PASS', 'FAIL', 'SKIPPED', 'ERROR'] as const;
export type CheckStatus = (typeof CHECK_STATUSES)[number];
/**
 * Closed `Check.reason` list (BE `CHECK_REASONS`): SKIPPED `FEATURE_NOT_IN_PLAN` | `NO_FUNDS`; ERROR `REPORT_TIMEOUT` |
 * `SOURCE_ERROR`; FAIL (R1 only) `BALANCE_PARTS_MISMATCH`.
 */
export const CHECK_REASONS = [
  'FEATURE_NOT_IN_PLAN',
  'NO_FUNDS',
  'REPORT_TIMEOUT',
  'SOURCE_ERROR',
  'BALANCE_PARTS_MISMATCH',
] as const;
export type CheckReason = (typeof CHECK_REASONS)[number];

export const RISK_BANDS = ['HIGH', 'MEDIUM', 'LOW'] as const;
export type RiskBand = (typeof RISK_BANDS)[number];

/** Committee pack sections (spec 5.3.1 `advanced.committee_pack`). */
export const PACK_SECTIONS = [
  'balance',
  'collection',
  'ageing',
  'defaulters_top10',
  'expense_by_head',
  'helpdesk',
  'visitors',
  'compliance',
] as const;
export type PackSection = (typeof PACK_SECTIONS)[number];

export const PLATFORM_KPI_KEYS = ['platform.active_societies', 'platform.mrr_paise'] as const;
export type PlatformKpiKey = (typeof PLATFORM_KPI_KEYS)[number];
export const TREND_DAYS = [30, 90, 365] as const;
export type TrendDays = (typeof TREND_DAYS)[number];

/** Report keys match `^[a-z]+(\.[a-z_]+)+$` (spec 5.3). */
export const COMMITTEE_PACK_KEY = 'advanced.committee_pack';

// ---------------------------------------------------------------- shared shapes

/** Where a tile, row or chart bar leads: a report with params, or an app route (spec 8.1). */
export type Drill =
  { type: 'REPORT'; reportKey: string; params: Record<string, unknown> } | { type: 'ROUTE'; route: string };

export interface Paged<T> {
  items: T[];
  pagination: Pagination | undefined;
}

export interface PageQuery {
  page?: number;
  limit?: number;
}

// ---------------------------------------------------------------- 8.1 Today

export interface TodayBalance {
  totalPaise: number;
  inBankPaise: number;
  clearingPaise: number;
  cashPaise: number;
  chequesPaise: number;
  lastChangedAt: string | null;
  freshness: FreshnessMode;
  drill: Drill | null;
}

export interface TileSecondary {
  label: string;
  /** Paise, a count or a percent string. */
  value: number | string | null;
  unit: KpiUnit;
  /** "₹x of ₹y": the y (paise). */
  of: number | null;
}

export interface TodayTile {
  key: TileKey | (string & {});
  label: string;
  state: 'OK' | 'ERROR';
  /** Paise or count as a number, percent as a string, null when there is no data (spec 8.1). */
  value: number | string | null;
  unit: KpiUnit;
  secondary: TileSecondary | null;
  drill: Drill | null;
  /** Only with `state: ERROR`. */
  errorCode: string | null;
}

export interface LockedTile {
  key: string;
  featureKey: string;
}

export interface TodayView {
  asOf: string;
  timezone: string;
  layout: TodayLayout;
  /** Null when the viewer lacks `finance.accounts.view`. */
  balance: TodayBalance | null;
  tiles: TodayTile[];
  locked: LockedTile[];
}

// ---------------------------------------------------------------- 8.2 KPIs

export interface KpiAnomaly {
  flagged: boolean;
  zScore: string | null;
  text: string;
}

export interface KpiView {
  key: string;
  label: string;
  unit: KpiUnit;
  definition: string;
  drill: Drill | null;
  /** Whether the KPI takes part in anomaly flags (registry column), not the flag itself. */
  anomaly: boolean;
  value: number | string | null;
  asOf: string | null;
  /** Dimensions the trend can be split by (`['building']`), when the API sends them; null when it does not say. */
  dimensions: string[] | null;
}

export interface TrendPoint {
  date: string;
  value: number | null;
}

export interface KpiTrend {
  kpiKey: string;
  unit: KpiUnit;
  dimensionKey: string;
  points: TrendPoint[];
  anomaly: KpiAnomaly | null;
}

export interface KpiTrendQuery {
  days?: TrendDays;
  /** `ALL` or `building:<id>`. */
  dimensionKey?: string;
}

/** 8.10 platform series for module 07. */
export interface PlatformKpiTrend {
  kpiKey: string;
  unit: KpiUnit;
  points: TrendPoint[];
}

// ---------------------------------------------------------------- 8.3 catalogue and definition

export interface CatalogueReport {
  key: string;
  name: string;
  description: string;
  set: ReportSet | (string & {});
  plan: PlanTier | (string & {});
  exportFormats: ExportFormat[];
  /** False for PDF-only reports (committee pack). */
  runnable: boolean;
  /** Module 13 statutory reports listed here. */
  delegated: boolean;
  available: boolean;
  lockedReason: string | null;
}

export interface CatalogueGroup {
  group: ReportGroup | (string & {});
  label: string;
  reports: CatalogueReport[];
}

export interface ReportFilterDef {
  name: string;
  type: FilterType;
  required: boolean;
  enum: string[] | null;
  min: number | null;
  max: number | null;
  default: unknown;
  label: string;
}

/** A drill rule of the definition (BE README 4.2 #6): which column links where, with which row keys as params. */
export interface DrillRule {
  column: string | null;
  reportKey: string | null;
  route: string | null;
  params: string[];
}

export interface ReportColumnDef {
  key: string;
  label: string;
  type: ColumnType | (string & {});
  sortable: boolean;
  defaultVisible: boolean;
  pii: boolean;
}

export interface ReportDefinition {
  key: string;
  name: string;
  version: number;
  dateMode: DateMode;
  presets: DatePreset[];
  defaultPreset: DatePreset | null;
  maxRangeDays: number | null;
  filters: ReportFilterDef[];
  columns: ReportColumnDef[];
  sortWhitelist: string[];
  defaultSort: { sortBy: string; sortDir: SortDir } | null;
  exportFormats: ExportFormat[];
  rowLimits: Partial<Record<ExportFormat, number>>;
  drill: DrillRule[];
  runnable: boolean;
}

// ---------------------------------------------------------------- 8.4 run

export interface Freshness {
  mode: FreshnessMode;
  cachedAt: string | null;
  lagSeconds: number | null;
}

export interface ReportResultColumn {
  key: string;
  label: string;
  type: ColumnType | (string & {});
}

/** A totals value: a figure, or a breakdown by enum value (`byType: { GUEST: 5, CAB: 2 }`). */
export type ReportTotal = number | string | null | Record<string, number | string | null>;

export type ReportRow = Record<string, unknown> & { drill?: Drill | null };

export interface ReportResult {
  reportKey: string;
  title: string;
  version: number;
  generatedAt: string;
  asOf: string | null;
  timezone: string;
  /** Resolved range (BR-24-6); null for as-of and undated reports. */
  from: string | null;
  to: string | null;
  /** Resolved params. */
  params: Record<string, unknown>;
  freshness: Freshness;
  columns: ReportResultColumn[];
  rows: ReportRow[];
  totals: Record<string, ReportTotal>;
  /** Run warnings (saved report upgraded, delegated report note). */
  warnings: string[];
  /** Report-specific extra blocks, e.g. `ops.helpdesk_sla` `topCategories` (render when present). */
  extras: Record<string, unknown> | null;
  pagination: Pagination | undefined;
}

/** Common run query of 8.4 plus the report's own filters (any extra key). */
export interface ReportRunQuery extends PageQuery {
  preset?: DatePreset;
  from?: string;
  to?: string;
  asOf?: string;
  financialYear?: string;
  sortBy?: string;
  sortDir?: SortDir;
  /** Sent as a comma list. */
  columns?: string[];
  savedReportId?: number;
  fresh?: boolean;
  [filter: string]: unknown;
}

// ---------------------------------------------------------------- 8.5-8.6 exports

export interface ExportInput {
  format: ExportFormat;
  params?: Record<string, unknown>;
  columns?: string[];
  sortBy?: string;
  sortDir?: SortDir;
  unmasked?: boolean;
  savedReportId?: number;
}

export interface ExportJob {
  jobId: string;
  status: ExportStatus;
  reportKey: string;
  reportName: string;
  format: ExportFormat;
  rows: number | null;
  progressPct: number;
  fileId: number | null;
  fileName: string | null;
  sizeBytes: number | null;
  requestedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
  errorCode: string | null;
  /** Committee pack sections replaced by "Data unavailable". */
  failedSections: string[];
}

export interface ExportJobQuery extends PageQuery {
  status?: ExportStatus;
}

export interface DownloadUrl {
  url: string;
  expiresAt: string | null;
}

// ---------------------------------------------------------------- 8.7 saved reports

export interface SavedReport {
  id: number;
  name: string;
  reportKey: string;
  reportName: string;
  reportVersion: number;
  params: Record<string, unknown>;
  columns: string[] | null;
  sortBy: string | null;
  sortDir: SortDir | null;
  visibility: SavedVisibility;
  sharedRoleKeys: string[];
  ownerUserId: number | null;
  ownerName: string | null;
  isMine: boolean;
  lastRunAt: string | null;
  version: number;
  warnings: string[];
  unavailable: boolean;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface SavedReportInput {
  name: string;
  reportKey: string;
  params: Record<string, unknown>;
  columns?: string[];
  sortBy?: string;
  sortDir?: SortDir;
  visibility?: SavedVisibility;
  sharedRoleKeys?: string[];
}

export type SavedReportPatch = Partial<Omit<SavedReportInput, 'reportKey'>> & { version: number };

export interface SavedReportQuery extends PageQuery {
  scope?: 'mine' | 'shared' | 'all';
  reportKey?: string;
  q?: string;
  sortBy?: 'name' | 'updatedAt' | 'lastRunAt';
  sortDir?: SortDir;
}

// ---------------------------------------------------------------- 8.8 schedules

export type ScheduleRecipient =
  | { type: 'ROLE'; roleKey: string; name?: string | null }
  | { type: 'USER'; userId: number; name?: string | null };

export interface Schedule {
  id: number;
  name: string;
  reportKey: string;
  reportName: string;
  params: Record<string, unknown>;
  columns: string[] | null;
  sortBy: string | null;
  sortDir: SortDir | null;
  savedReportId: number | null;
  format: ExportFormat;
  frequency: ScheduleFrequency;
  /** 1 = Monday ... 7 = Sunday. */
  dayOfWeek: number | null;
  dayOfMonth: number | null;
  /** `HH:mm`, society time. */
  timeOfDay: string;
  recipients: ScheduleRecipient[];
  status: ScheduleStatus;
  pauseReason: PauseReason | null;
  nextRunAt: string | null;
  /** Next three UTC slots, for the editor preview (BE README 4.5). */
  nextRuns: string[];
  lastRunAt: string | null;
  lastRunStatus: ScheduleRunStatus | null;
  lastRunSkipped: number;
  lastError: string | null;
  consecutiveFailures: number;
  lastExportFileId: number | null;
  lastExportExpiresAt: string | null;
  ownerUserId: number | null;
  ownerName: string | null;
  isMine: boolean;
  version: number;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface ScheduleInput {
  name: string;
  reportKey: string;
  params: Record<string, unknown>;
  columns?: string[];
  sortBy?: string;
  sortDir?: SortDir;
  savedReportId?: number;
  format: ExportFormat;
  frequency: ScheduleFrequency;
  dayOfWeek?: number;
  dayOfMonth?: number;
  timeOfDay: string;
  recipients: ({ type: 'ROLE'; roleKey: string } | { type: 'USER'; userId: number })[];
}

export type SchedulePatch = Partial<Omit<ScheduleInput, 'reportKey'>> & { version: number };

export interface ScheduleQuery extends PageQuery {
  status?: ScheduleStatus;
  reportKey?: string;
  q?: string;
}

/** Usage meter "7 of 20 schedules" (`limit.scheduled_reports`, null limit = unlimited). */
export interface ScheduleUsage {
  used: number;
  limit: number | null;
}

// ---------------------------------------------------------------- 8.9 reconciliation

/**
 * A detail row of a check: R6 `{ bucket: '1_30'|'31_60'|'61_90'|'91_plus' }`, R8 `{ fundId, name }`, R9 `{ tile }`
 * (`issues.open` is a count in the `…Paise` fields), each with `leftPaise` / `rightPaise`. `label` is the bucket, fund
 * name or tile key.
 */
export interface CheckDetail {
  label: string;
  bucket?: string;
  fundId?: number;
  tile?: string;
  leftPaise: number | null;
  rightPaise: number | null;
  [extra: string]: unknown;
}

export interface ReconciliationCheck {
  id: CheckId | (string & {});
  name: string;
  status: CheckStatus;
  leftPaise: number | null;
  rightPaise: number | null;
  differencePaise: number | null;
  reason: string | null;
  details: CheckDetail[];
  /** Owner of each side ("Module 13 balance"); fall back to `CHECK_SIDES` when the API leaves it out. */
  owners: { left: string; right: string } | null;
  /** Report to open on a FAIL. */
  reportKey: string | null;
}

export interface Reconciliation {
  generatedAt: string;
  asOf: string | null;
  overall: 'PASS' | 'FAIL';
  checks: ReconciliationCheck[];
}

// ---------------------------------------------------------------- screen hand-offs between parts

/**
 * What the viewer (part b) hands to Export, Save, Columns and Schedule (part c): the report and its current setup.
 * `params` are the filters as the run query sends them (preset or dates plus the report's own filters, no paging).
 */
export interface ReportSetup {
  reportKey: string;
  params: Record<string, unknown>;
  columns: string[] | null;
  sortBy: string | null;
  sortDir: SortDir | null;
  savedReportId: number | null;
}
