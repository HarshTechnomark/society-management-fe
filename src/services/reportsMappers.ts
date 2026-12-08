/**
 * Module 24 mappers: raw API shapes of the BE RESPONSE CONTRACT (`src/modules/reports/README.md` section 4 on
 * `tmp/24-prep-be`; spec 24 section 8) → the typed shapes of `@/types/reports`. They tolerate the usual
 * variants (0/1 switches, JSON columns as text, `items` / `rows` or a bare array, numbers as strings, a nested owner or
 * a flat `ownerUserId` + `ownerName`) so a screen never reads a raw field. Fix a field name here, never in a screen.
 */
import type {
  CatalogueGroup,
  CatalogueReport,
  CheckDetail,
  DateMode,
  DatePreset,
  DownloadUrl,
  Drill,
  ExportFormat,
  ExportJob,
  ExportStatus,
  Freshness,
  KpiAnomaly,
  KpiTrend,
  KpiUnit,
  KpiView,
  LockedTile,
  PlatformKpiTrend,
  Reconciliation,
  ReconciliationCheck,
  ReportColumnDef,
  ReportDefinition,
  ReportFilterDef,
  ReportResult,
  ReportTotal,
  ReportResultColumn,
  ReportRow,
  SavedReport,
  Schedule,
  ScheduleRecipient,
  SortDir,
  TileSecondary,
  TodayBalance,
  TodayLayout,
  TodayTile,
  TodayView,
  TrendPoint,
} from '@/types/reports';
import { EXPORT_FORMATS, TODAY_LAYOUTS } from '@/types/reports';
import { arr, bool, num, numOrNull, obj, str, strOrNull } from './visitorsMappers';

type Obj = Record<string, unknown>;
const as = <T extends string>(v: unknown, d: T): T => str(v, d) as T;
const asOrNull = <T extends string>(v: unknown): T | null => strOrNull(v) as T | null;

// ---------------------------------------------------------------- helpers

/** A JSON column sent as text, or the value itself. */
export function json(v: unknown): unknown {
  if (typeof v !== 'string') return v ?? null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}
/** An object (or a JSON object as text); `{}` otherwise. */
export const record = (v: unknown): Obj => obj(json(v));
/** A list of strings from an array, a JSON array as text or a comma list. */
export function strList(v: unknown): string[] {
  const j = typeof v === 'string' && v.trim().startsWith('[') ? json(v) : v;
  if (Array.isArray(j)) return j.map(x => String(x)).filter(Boolean);
  if (typeof j === 'string')
    return j
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  return [];
}
/** `{ items: [...] }`, `{ rows: [...] }`, `{ data: [...] }` or a bare array. */
export const listOf = (d: unknown): unknown[] => {
  if (Array.isArray(d)) return d;
  const o = obj(d);
  return arr(o.items ?? o.rows ?? o.data);
};
/** A percent as the API sends it: a string with one decimal, or null (BR-24-4). Numbers are formatted. */
export function pctStr(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v.toFixed(1) : null;
  return String(v);
}
/** Paise, counts: numbers; percent: a string; null stays null. */
export function tileValue(v: unknown, unit: KpiUnit): number | string | null {
  if (v == null || v === '') return null;
  if (unit === 'PERCENT') return pctStr(v);
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
const unitOf = (v: unknown, d: KpiUnit = 'COUNT'): KpiUnit => {
  const u = str(v).toUpperCase();
  if (u === 'PCT') return 'PERCENT';
  return (['PAISE', 'COUNT', 'PERCENT', 'BASIS_POINTS'] as const).includes(u as KpiUnit) ? (u as KpiUnit) : d;
};
const formats = (v: unknown, d: ExportFormat[] = []): ExportFormat[] => {
  const l = strList(v).map(s => s.toUpperCase()) as ExportFormat[];
  return l.length ? l.filter(f => EXPORT_FORMATS.includes(f)) : d;
};
const sortDir = (v: unknown): SortDir | null => {
  const s = str(v).toUpperCase();
  return s === 'ASC' || s === 'DESC' ? s : null;
};

/** `{ type: 'REPORT', reportKey, params }` / `{ type: 'ROUTE', route }`; a row drill without `type` is a report. */
export function mapDrill(raw: unknown): Drill | null {
  const d = obj(raw);
  if (!Object.keys(d).length) return null;
  const type = str(d.type).toUpperCase();
  if (type === 'ROUTE' || (!type && d.route && !d.reportKey)) {
    const route = strOrNull(d.route);
    return route ? { type: 'ROUTE', route } : null;
  }
  const reportKey = strOrNull(d.reportKey);
  return reportKey ? { type: 'REPORT', reportKey, params: record(d.params) } : null;
}

// ---------------------------------------------------------------- 8.1 Today

export function mapTodayBalance(raw: unknown): TodayBalance | null {
  const b = obj(raw);
  if (!Object.keys(b).length) return null;
  return {
    totalPaise: num(b.totalPaise),
    inBankPaise: num(b.inBankPaise),
    clearingPaise: num(b.clearingPaise),
    cashPaise: num(b.cashPaise),
    chequesPaise: num(b.chequesPaise),
    lastChangedAt: strOrNull(b.lastChangedAt),
    freshness: str(b.freshness).toUpperCase() === 'CACHED' ? 'CACHED' : 'LIVE',
    drill: mapDrill(b.drill),
  };
}

function mapSecondary(raw: unknown): TileSecondary | null {
  const s = obj(raw);
  if (!Object.keys(s).length) return null;
  const unit = unitOf(s.unit);
  return { label: str(s.label), value: tileValue(s.value, unit), unit, of: numOrNull(s.of) };
}

export function mapTile(raw: unknown): TodayTile {
  const t = obj(raw);
  const unit = unitOf(t.unit);
  const error = str(t.state).toUpperCase() === 'ERROR';
  return {
    key: str(t.key),
    label: str(t.label),
    state: error ? 'ERROR' : 'OK',
    value: error ? null : tileValue(t.value, unit),
    unit,
    secondary: error ? null : mapSecondary(t.secondary),
    drill: mapDrill(t.drill),
    errorCode: error ? str(t.errorCode, 'INTERNAL_ERROR') : null,
  };
}

export function mapToday(raw: unknown): TodayView {
  const d = obj(raw);
  const layout = str(d.layout).toUpperCase() as TodayLayout;
  return {
    asOf: str(d.asOf),
    timezone: str(d.timezone, 'Asia/Kolkata'),
    layout: TODAY_LAYOUTS.includes(layout) ? layout : 'ADMIN',
    balance: mapTodayBalance(d.balance),
    tiles: listOf(d.tiles).map(mapTile),
    locked: listOf(d.locked).map((l): LockedTile => ({
      key: str(obj(l).key),
      featureKey: str(obj(l).featureKey),
    })),
  };
}

// ---------------------------------------------------------------- 8.2 KPIs

export function mapAnomaly(raw: unknown): KpiAnomaly | null {
  const a = obj(raw);
  if (!Object.keys(a).length) return null;
  // BE sends a signed number with 2 decimals.
  const z =
    typeof a.zScore === 'number' && Number.isFinite(a.zScore) ? a.zScore.toFixed(2) : strOrNull(a.zScore);
  return { flagged: bool(a.flagged), zScore: z, text: str(a.text) };
}

export function mapKpi(raw: unknown): KpiView {
  const k = obj(raw);
  const unit = unitOf(k.unit);
  return {
    key: str(k.key),
    label: str(k.label),
    unit,
    definition: str(k.definition),
    drill: mapDrill(k.drill),
    anomaly: bool(k.anomaly) || str(k.anomaly).toLowerCase() === 'yes',
    value: tileValue(k.value, unit),
    asOf: strOrNull(k.asOf),
    dimensions: Array.isArray(k.dimensions) ? strList(k.dimensions).map(d => d.toLowerCase()) : null,
  };
}

const mapPoints = (v: unknown): TrendPoint[] =>
  listOf(v)
    .map(p => ({ date: str(obj(p).date).slice(0, 10), value: numOrNull(obj(p).value) }))
    .sort((a, b) => a.date.localeCompare(b.date));

export function mapKpiTrend(raw: unknown): KpiTrend {
  const d = obj(raw);
  return {
    kpiKey: str(d.kpiKey),
    unit: unitOf(d.unit),
    dimensionKey: str(d.dimensionKey, 'ALL'),
    points: mapPoints(d.points),
    anomaly: mapAnomaly(d.anomaly),
  };
}

export function mapPlatformTrend(raw: unknown): PlatformKpiTrend {
  const d = obj(raw);
  return { kpiKey: str(d.kpiKey), unit: unitOf(d.unit), points: mapPoints(d.points) };
}

// ---------------------------------------------------------------- 8.3 catalogue and definition

export function mapCatalogueReport(raw: unknown): CatalogueReport {
  const r = obj(raw);
  const available = r.available === undefined ? true : bool(r.available);
  return {
    key: str(r.key),
    name: str(r.name),
    description: str(r.description),
    set: str(r.set),
    plan: str(r.plan, 'STARTER').toUpperCase(),
    exportFormats: formats(r.exportFormats),
    runnable: r.runnable === undefined ? true : bool(r.runnable),
    delegated: bool(r.delegated),
    available,
    lockedReason: available ? null : str(r.lockedReason, 'FEATURE_NOT_IN_PLAN'),
  };
}

export function mapCatalogue(raw: unknown): CatalogueGroup[] {
  const d = obj(raw);
  const groups = Array.isArray(raw) ? raw : arr(d.groups);
  return groups.map(g => ({
    group: str(obj(g).group),
    label: str(obj(g).label),
    reports: listOf(obj(g).reports).map(mapCatalogueReport),
  }));
}

/** "minAmountPaise" → "Min amount", "buildingId" → "Building". */
/** Keys whose words alone read badly ("Q", "Csat count", "Expiring30"). */
const KEY_LABEL: Record<string, string> = {
  q: 'Search',
  csatCount: 'CSAT responses',
  avgCsat: 'Average CSAT',
  avgReadPct: 'Average read',
  avgAckPct: 'Average acknowledged',
  expiring30: 'Expiring in 30 days',
  expiring60: 'Expiring in 60 days',
  expiring90: 'Expiring in 90 days',
  byType: 'By type',
  bySeverity: 'By severity',
  byStatus: 'By status',
};
const KEY_WORD: Record<string, string> = {
  avg: 'average',
  csat: 'CSAT',
  sla: 'SLA',
  tds: 'TDS',
  gst: 'GST',
  upi: 'UPI',
  kyc: 'KYC',
  fy: 'FY',
  sos: 'SOS',
  pct: '%',
};

/**
 * A readable label from an API key: `minAmountPaise` → "Min amount", `avgReadPct` → "Average read",
 * `expiring30` → "Expiring in 30 days", `q` → "Search". The last part of a dotted key is used.
 */
export function filterLabel(name: string): string {
  if (KEY_LABEL[name]) return KEY_LABEL[name];
  const last = name.split('.').filter(Boolean).at(-1) ?? name;
  if (KEY_LABEL[last]) return KEY_LABEL[last];
  const words = last
    .replace(/(Paise|Ids?|Pct)$/, '')
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([a-z])(\d+)$/, '$1 $2')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(w => KEY_WORD[w] ?? w);
  const w = words.join(' ') || last;
  return w.charAt(0).toUpperCase() + w.slice(1);
}

export function mapFilterDef(raw: unknown): ReportFilterDef {
  const f = obj(raw);
  const name = str(f.name);
  const e = strList(f.enum);
  return {
    name,
    type: str(f.type, 'TEXT').toUpperCase(),
    required: bool(f.required),
    enum: e.length ? e : null,
    min: numOrNull(f.min),
    max: numOrNull(f.max),
    default: f.default ?? null,
    label: str(f.label) || filterLabel(name),
  };
}

export function mapColumnDef(raw: unknown): ReportColumnDef {
  const c = obj(raw);
  return {
    key: str(c.key),
    label: str(c.label) || filterLabel(str(c.key)),
    type: str(c.type, 'TEXT').toUpperCase(),
    sortable: bool(c.sortable),
    defaultVisible: c.defaultVisible === undefined ? true : bool(c.defaultVisible),
    pii: bool(c.pii),
  };
}

export function mapDefinition(raw: unknown): ReportDefinition {
  const d = obj(raw);
  const sw = strList(d.sortWhitelist);
  const ds = obj(d.defaultSort);
  const sortBy = strOrNull(ds.sortBy);
  const columns = listOf(d.columns).map(mapColumnDef);
  const limits = record(d.rowLimits);
  const fmts = formats(d.exportFormats);
  return {
    key: str(d.key),
    name: str(d.name),
    version: num(d.version, 1),
    dateMode: as<DateMode>(str(d.dateMode, 'NONE').toUpperCase(), 'NONE'),
    presets: strList(d.presets).map(p => p.toUpperCase()) as DatePreset[],
    defaultPreset: asOrNull<DatePreset>(d.defaultPreset ?? d.preset),
    maxRangeDays: numOrNull(d.maxRangeDays),
    filters: listOf(d.filters).map(mapFilterDef),
    // A column is sortable when the definition says so or it is in the whitelist.
    columns: columns.map(c => ({ ...c, sortable: c.sortable || sw.includes(c.key) })),
    sortWhitelist: sw,
    defaultSort: sortBy ? { sortBy, sortDir: sortDir(ds.sortDir) ?? 'DESC' } : null,
    exportFormats: fmts,
    rowLimits: Object.fromEntries(
      Object.entries(limits)
        .filter(([k]) => EXPORT_FORMATS.includes(k.toUpperCase() as ExportFormat))
        .map(([k, v]) => [k.toUpperCase(), num(v)]),
    ),
    drill: arr(d.drill).map(x => {
      const r = obj(x);
      return {
        column: strOrNull(r.column),
        reportKey: strOrNull(r.reportKey ?? r.to),
        route: strOrNull(r.route),
        params: strList(r.params),
      };
    }),
    runnable: d.runnable === undefined ? true : bool(d.runnable),
  };
}

// ---------------------------------------------------------------- 8.4 run

export function mapFreshness(raw: unknown): Freshness {
  const f = obj(raw);
  return {
    mode: str(f.mode).toUpperCase() === 'CACHED' ? 'CACHED' : 'LIVE',
    cachedAt: strOrNull(f.cachedAt),
    lagSeconds: numOrNull(f.lagSeconds),
  };
}

export function mapRow(raw: unknown): ReportRow {
  const r = { ...obj(raw) } as ReportRow;
  if ('drill' in r) r.drill = mapDrill(r.drill);
  return r;
}

/** `GET /reports/:reportKey/run` data (pagination sits inside `data` in 8.4; a top-level one is passed in). */
/** A total: a number or text, or a breakdown such as `byType: { GUEST: 5, CAB: 2 }` kept as an object. */
function totalValue(v: unknown): ReportTotal {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number' || typeof v === 'string') return v;
  if (typeof v === 'object' && !Array.isArray(v))
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).map(([k, x]) => [
        k,
        x == null ? null : typeof x === 'number' || typeof x === 'string' ? x : String(x),
      ]),
    );
  return String(v);
}

export function mapReportResult(raw: unknown, outerPagination?: unknown): ReportResult {
  const d = obj(raw);
  const p = obj(d.pagination ?? outerPagination);
  return {
    reportKey: str(d.reportKey),
    title: str(d.title),
    version: num(d.version, 1),
    generatedAt: str(d.generatedAt),
    asOf: strOrNull(d.asOf),
    timezone: str(d.timezone, 'Asia/Kolkata'),
    from: strOrNull(d.from),
    to: strOrNull(d.to),
    params: record(d.params),
    freshness: mapFreshness(d.freshness),
    columns: listOf(d.columns).map((c): ReportResultColumn => ({
      key: str(obj(c).key),
      label: str(obj(c).label) || filterLabel(str(obj(c).key)),
      type: str(obj(c).type, 'TEXT').toUpperCase(),
    })),
    rows: arr(d.rows).map(mapRow),
    totals: Object.fromEntries(Object.entries(record(d.totals)).map(([k, v]) => [k, totalValue(v)])),
    warnings: strList(d.warnings),
    extras: Object.keys(record(d.extras)).length ? record(d.extras) : null,
    pagination: Object.keys(p).length
      ? {
          page: num(p.page, 1),
          limit: num(p.limit, 20),
          total: num(p.total),
          totalPages: num(p.totalPages, 1),
        }
      : undefined,
  };
}

// ---------------------------------------------------------------- 8.5-8.6 exports

export function mapExportJob(raw: unknown): ExportJob {
  const j = obj(raw);
  const status = as<ExportStatus>(str(j.status, 'QUEUED').toUpperCase(), 'QUEUED');
  return {
    jobId: str(j.jobId ?? j.id),
    status,
    reportKey: str(j.reportKey),
    reportName: str(j.reportName),
    format: as<ExportFormat>(str(j.format, 'CSV').toUpperCase(), 'CSV'),
    rows: numOrNull(j.rows),
    progressPct: status === 'DONE' ? 100 : Math.max(0, Math.min(100, num(j.progressPct))),
    fileId: numOrNull(j.fileId),
    fileName: strOrNull(j.fileName),
    sizeBytes: numOrNull(j.sizeBytes),
    requestedAt: strOrNull(j.requestedAt),
    finishedAt: strOrNull(j.finishedAt),
    expiresAt: strOrNull(j.expiresAt),
    errorCode: strOrNull(j.errorCode),
    failedSections: strList(j.failedSections),
  };
}

export const mapDownloadUrl = (raw: unknown): DownloadUrl => ({
  url: str(obj(raw).url),
  expiresAt: strOrNull(obj(raw).expiresAt),
});

// ---------------------------------------------------------------- 8.7 saved reports

const owner = (r: Obj) => {
  const o = obj(r.owner);
  return {
    ownerUserId: numOrNull(r.ownerUserId ?? o.id),
    ownerName: strOrNull(r.ownerName ?? o.name),
  };
};
const columnsOrNull = (v: unknown): string[] | null => {
  const l = strList(v);
  return l.length ? l : null;
};

export function mapSavedReport(raw: unknown): SavedReport {
  const r = obj(raw);
  return {
    id: num(r.id),
    name: str(r.name),
    reportKey: str(r.reportKey),
    reportName: str(r.reportName),
    reportVersion: num(r.reportVersion, 1),
    params: record(r.params ?? r.paramsJson),
    columns: columnsOrNull(r.columns ?? r.columnsJson),
    sortBy: strOrNull(r.sortBy),
    sortDir: sortDir(r.sortDir),
    visibility: str(r.visibility).toUpperCase() === 'SHARED' ? 'SHARED' : 'PRIVATE',
    sharedRoleKeys: strList(r.sharedRoleKeys ?? r.sharedRoleKeysJson),
    ...owner(r),
    isMine: bool(r.isMine),
    lastRunAt: strOrNull(r.lastRunAt),
    version: num(r.version, 1),
    warnings: strList(r.warnings),
    unavailable: bool(r.unavailable),
    createdAt: strOrNull(r.createdAt),
    updatedAt: strOrNull(r.updatedAt),
  };
}

// ---------------------------------------------------------------- 8.8 schedules

export function mapRecipient(raw: unknown): ScheduleRecipient | null {
  const r = obj(raw);
  const type = str(r.type).toUpperCase();
  const name = strOrNull(r.name ?? r.label);
  if (type === 'ROLE' || (!type && r.roleKey)) {
    const roleKey = strOrNull(r.roleKey);
    return roleKey ? { type: 'ROLE', roleKey, name } : null;
  }
  const userId = numOrNull(r.userId);
  return userId ? { type: 'USER', userId, name } : null;
}

export function mapSchedule(raw: unknown): Schedule {
  const s = obj(raw);
  return {
    id: num(s.id),
    name: str(s.name),
    reportKey: str(s.reportKey),
    reportName: str(s.reportName),
    params: record(s.params ?? s.paramsJson),
    columns: columnsOrNull(s.columns ?? s.columnsJson),
    sortBy: strOrNull(s.sortBy),
    sortDir: sortDir(s.sortDir),
    savedReportId: numOrNull(s.savedReportId),
    format: as<ExportFormat>(str(s.format, 'PDF').toUpperCase(), 'PDF'),
    frequency: as(str(s.frequency, 'WEEKLY').toUpperCase(), 'WEEKLY'),
    dayOfWeek: numOrNull(s.dayOfWeek),
    dayOfMonth: numOrNull(s.dayOfMonth),
    timeOfDay: str(s.timeOfDay).slice(0, 5),
    recipients: arr(json(s.recipients ?? s.recipientsJson))
      .map(mapRecipient)
      .filter((r): r is ScheduleRecipient => !!r),
    status: as(str(s.status, 'ACTIVE').toUpperCase(), 'ACTIVE'),
    pauseReason: strOrNull(s.pauseReason),
    nextRunAt: strOrNull(s.nextRunAt),
    nextRuns: strList(s.nextRuns),
    lastRunAt: strOrNull(s.lastRunAt),
    lastRunStatus: strOrNull(s.lastRunStatus),
    lastRunSkipped: num(s.lastRunSkipped),
    lastError: strOrNull(s.lastError),
    consecutiveFailures: num(s.consecutiveFailures),
    lastExportFileId: numOrNull(s.lastExportFileId),
    lastExportExpiresAt: strOrNull(s.lastExportExpiresAt),
    ...owner(s),
    isMine: bool(s.isMine),
    version: num(s.version, 1),
    createdAt: strOrNull(s.createdAt),
    updatedAt: strOrNull(s.updatedAt),
  };
}

// ---------------------------------------------------------------- 8.9 reconciliation

const ownersOf = (v: unknown) => {
  const o = obj(v);
  return o.left || o.right ? { left: str(o.left), right: str(o.right) } : null;
};

export function mapCheck(raw: unknown): ReconciliationCheck {
  const c = obj(raw);
  const left = numOrNull(c.leftPaise);
  const right = numOrNull(c.rightPaise);
  return {
    id: str(c.id),
    name: str(c.name),
    status: as(str(c.status, 'ERROR').toUpperCase(), 'ERROR'),
    leftPaise: left,
    rightPaise: right,
    // Signed left − right (8.9); computed when the API leaves it out.
    differencePaise: numOrNull(c.differencePaise) ?? (left !== null && right !== null ? left - right : null),
    reason: strOrNull(c.reason ?? c.errorCode),
    owners: ownersOf(c.owners),
    reportKey: strOrNull(c.reportKey),
    details: arr(c.details).map((x): CheckDetail => {
      const d = obj(x);
      return {
        ...d,
        // R6 bucket, R9 tile, R8 fund name (its id only when the name is missing).
        label: str(d.label ?? d.bucket ?? d.tile ?? d.name ?? d.fundName ?? d.fundId ?? d.key),
        bucket: strOrNull(d.bucket) ?? undefined,
        fundId: numOrNull(d.fundId) ?? undefined,
        tile: strOrNull(d.tile) ?? undefined,
        leftPaise: numOrNull(d.leftPaise),
        rightPaise: numOrNull(d.rightPaise),
      };
    }),
  };
}

export function mapReconciliation(raw: unknown): Reconciliation {
  const d = obj(raw);
  const checks = arr(d.checks).map(mapCheck);
  const failed = checks.some(c => c.status === 'FAIL' || c.status === 'ERROR');
  const overall = str(d.overall).toUpperCase();
  return {
    generatedAt: str(d.generatedAt),
    asOf: strOrNull(d.asOf),
    overall: overall === 'PASS' || overall === 'FAIL' ? overall : failed ? 'FAIL' : 'PASS',
    checks,
  };
}
