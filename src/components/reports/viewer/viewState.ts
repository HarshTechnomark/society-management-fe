/**
 * Report viewer state (part b): the URL query is the shareable view (spec 11.3). Filters are kept as the strings the
 * URL carries; the run query adds paging; dates and financial years are offered in the society time zone, but date
 * presets are resolved by the server (BR-24-6).
 */
import type {
  DrillRule,
  ReportColumnDef,
  ReportResultColumn,
  ReportRow,
  ReportRunQuery,
  ReportTotal,
  ReportSetup,
  SortDir,
} from '@/types/reports';
import { filterLabel } from '@/services/reportsMappers';
import {
  DEFAULT_TZ,
  PAGE_SIZE,
  cellText,
  count,
  drillHref,
  enumLabel,
  money,
  monthLabel,
  percent,
} from '../format';

/** Query keys that are not report filters. */
export const RESERVED_KEYS = ['page', 'limit', 'sortBy', 'sortDir', 'columns', 'savedReportId', 'fresh'];

export interface ViewState {
  /** Date params (`preset`, `from`, `to`, `asOf`, `financialYear`, `month`) and the report's own filters. */
  filters: Record<string, string>;
  sortBy: string | null;
  sortDir: SortDir | null;
  page: number;
  columns: string[] | null;
  savedReportId: number | null;
}

const posInt = (v: string | null) => (v && /^[1-9]\d{0,9}$/.test(v) ? Number(v) : null);

/** The view from the URL query (drill links and shared links put report params there). */
export function parseView(
  sp: { forEach: URLSearchParams['forEach']; get: (k: string) => string | null } | null,
) {
  const filters: Record<string, string> = {};
  sp?.forEach((v, k) => {
    if (!RESERVED_KEYS.includes(k) && v !== '') filters[k] = v;
  });
  const dir = sp?.get('sortDir')?.toUpperCase();
  const cols = sp?.get('columns');
  return {
    filters,
    sortBy: sp?.get('sortBy') || null,
    sortDir: dir === 'ASC' || dir === 'DESC' ? dir : null,
    page: posInt(sp?.get('page') ?? null) ?? 1,
    columns: cols ? cols.split(',').filter(Boolean) : null,
    savedReportId: posInt(sp?.get('savedReportId') ?? null),
  } satisfies ViewState;
}

/** The URL query of a view (page 1 and empty values left out). */
export function viewParams(v: ViewState): Record<string, unknown> {
  return {
    ...v.filters,
    sortBy: v.sortBy,
    sortDir: v.sortBy ? v.sortDir : null,
    page: v.page > 1 ? v.page : null,
    columns: v.columns,
    savedReportId: v.savedReportId,
  };
}

/** The run query (8.4): filters plus paging of 20, sort, columns and the saved report. */
export function runQueryOf(v: ViewState): ReportRunQuery {
  return {
    ...v.filters,
    page: v.page,
    limit: PAGE_SIZE,
    sortBy: v.sortBy ?? undefined,
    sortDir: v.sortBy ? (v.sortDir ?? undefined) : undefined,
    columns: v.columns ?? undefined,
    savedReportId: v.savedReportId ?? undefined,
  };
}

/** What Export / Save / Columns / Schedule receive: explicit filters over the resolved params of the last run. */
export function setupOf(
  reportKey: string,
  v: ViewState,
  resolved: Record<string, unknown> | null,
): ReportSetup {
  const params: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(resolved ?? {}))
    if (val !== null && val !== undefined) params[k] = val;
  for (const [k, val] of Object.entries(v.filters)) if (val !== '') params[k] = val;
  return {
    reportKey,
    params,
    columns: v.columns,
    sortBy: v.sortBy,
    sortDir: v.sortBy ? v.sortDir : null,
    savedReportId: v.savedReportId,
  };
}

/** Today as `YYYY-MM-DD` in the society time zone (max of date inputs; the server still checks, BR-24-7). */
export function todayIn(tz = DEFAULT_TZ, now = new Date()): string {
  try {
    return now.toLocaleDateString('en-CA', { timeZone: tz });
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

/** Financial years `2026-27`, newest first, from April (BR-24-5), the current one included and none in the future. */
export function fyOptions(today: string, n = 5, startMonth = 4): string[] {
  const [y, m] = today.split('-').map(Number);
  const first = m >= startMonth ? y : y - 1;
  return Array.from({ length: n }, (_, i) => {
    const s = first - i;
    return `${s}-${String((s + 1) % 100).padStart(2, '0')}`;
  });
}

/** Rupees typed by a person → integer paise as text, with no float maths ("1,234.5" → "123450"); bad input → null. */
export function rupeesToPaise(text: string): string | null {
  const t = text.replace(/[,\s₹]/g, '');
  if (t === '') return '';
  const m = /^(\d{1,12})(?:\.(\d{0,2}))?$/.exec(t);
  if (!m) return null;
  return String(BigInt(m[1]) * BigInt(100) + BigInt((m[2] ?? '').padEnd(2, '0') || '0'));
}

/** Paise → rupees for an input ("500000" → "5000", "123450" → "1234.5"). */
export function paiseToRupees(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const s = String(v);
  if (!/^-?\d+$/.test(s)) return s;
  const n = BigInt(s);
  const r = n / BigInt(100);
  const p = (n < 0 ? -n : n) % BigInt(100);
  return p === BigInt(0) ? String(r) : `${r}.${String(p).padStart(2, '0').replace(/0$/, '')}`;
}

/** A totals chip: the label of the matching column (else from the key) and the value by its type. */
export function totalChip(
  key: string,
  value: ReportTotal,
  columns: (ReportResultColumn | ReportColumnDef)[],
  tz = DEFAULT_TZ,
): { label: string; text: string } {
  const col = columns.find(c => c.key === key);
  const label = col?.label ?? filterLabel(key);
  if (value !== null && typeof value === 'object') {
    // A breakdown (`byType`, `bySeverity`): "Guest 5 · Cab 2"; money keys in rupees.
    const parts = Object.entries(value).map(([k, v]) => `${enumLabel(k)} ${totalChip(k, v, [], tz).text}`);
    return { label, text: parts.length ? parts.join(' · ') : '-' };
  }
  if (col) return { label, text: cellText(value, col.type, tz) };
  if (value === null || value === undefined) return { label, text: '-' };
  if (/Paise$/.test(key)) return { label, text: money(Number(value)) };
  if (/Pct$/.test(key)) return { label, text: percent(String(value)) };
  return {
    label,
    text:
      typeof value === 'number'
        ? count(value)
        : /^-?\d+$/.test(value)
          ? count(Number(value))
          : monthLabel(value),
  };
}

/**
 * A drill route with its `:param` placeholders taken from the row (`/billing/dues?unitId=:unitId` → `…?unitId=101`);
 * null when a placeholder has no value, so a half-filled address is never linked.
 */
export function fillRoute(route: string, params: Record<string, unknown>): string | null {
  let missing = false;
  const out = route.replace(/:([A-Za-z_]\w*)/g, (_, k: string) => {
    const v = params[k];
    if (v === null || v === undefined || v === '') {
      missing = true;
      return '';
    }
    return encodeURIComponent(String(v));
  });
  return missing ? null : out;
}

export interface RowLinks {
  /** Where the whole row leads. */
  row: string | null;
  /** Cell links by column key. */
  cells: Record<string, string>;
}

/**
 * Drill links of a row (F08): the row's own `drill` (8.4), then the definition rules (BE README 4.2 #6) with their
 * params taken from the row (a rule is skipped when a param is missing); LINK columns that carry a drill or an app
 * route. Everything goes through `drillHref`, so no outside address is ever linked.
 */
export function rowLinks(
  row: ReportRow,
  rules: DrillRule[],
  columns: { key: string; type: string }[],
): RowLinks {
  const out: RowLinks = { row: drillHref(row.drill ?? null), cells: {} };
  for (const r of rules) {
    const params: Record<string, unknown> = {};
    if (r.params.some(p => row[p] === null || row[p] === undefined || row[p] === '')) continue;
    for (const p of r.params) params[p] = row[p];
    const route = r.route ? fillRoute(r.route, { ...row, ...params }) : null;
    const href = r.reportKey
      ? drillHref({ type: 'REPORT', reportKey: r.reportKey, params })
      : route
        ? drillHref({ type: 'ROUTE', route })
        : null;
    if (!href) continue;
    if (r.column) out.cells[r.column] ??= href;
    else out.row ??= href;
  }
  for (const c of columns) {
    if (c.type !== 'LINK' || out.cells[c.key]) continue;
    const v = row[c.key];
    const href =
      typeof v === 'string'
        ? drillHref({ type: 'ROUTE', route: v })
        : v && typeof v === 'object' && 'reportKey' in v
          ? drillHref({
              type: 'REPORT',
              reportKey: String((v as { reportKey: unknown }).reportKey),
              params: ((v as { params?: Record<string, unknown> }).params ?? {}) as Record<string, unknown>,
            })
          : null;
    if (href) out.cells[c.key] = href;
  }
  return out;
}
