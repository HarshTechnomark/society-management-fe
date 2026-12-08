'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page } from '@/components/common/PageHead';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { SUBSCRIPTION_PATH } from '@/components/subscription/planLock';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useIsPhone } from '@/hooks/useMediaQuery';
import { featureTitle } from '@/constants/features';
import { ApiError } from '@/lib/apiClient';
import { billingDuesService } from '@/services/billingDues.service';
import { filterLabel } from '@/services/reportsMappers';
import type { ReportDefinition, ReportResult, SortDir } from '@/types/reports';
import { ColumnPicker } from '../saved/ColumnPicker';
import { SaveReportDialog } from '../saved/SaveReportDialog';
import { ScheduleEditorDrawer } from '../schedules/ScheduleEditorDrawer';
import { ExportMenu } from '../exports/ExportMenu';
import {
  FILTER_DEBOUNCE_MS,
  REPORTS_ROUTES,
  REPORT_SET_FEATURES,
  compactMoney,
  dataAsOf,
  dateText,
  enumLabel,
  freshnessLabel,
  isNotFound,
  isPermissionError,
  isPlanError,
  isTimeout,
  monthLabel,
  paramsQuery,
  plainReportsError,
  reportsError,
} from '../format';
import { useCatalogue, useReportDefinition, useReportRun, useReportsCaps, useSavedReport } from '../hooks';
import { planName } from '../hub/CatalogueTab';
import { DrillBars } from './DrillBars';
import { FilterFields } from './FilterFields';
import { ResultTable } from './ResultTable';
import {
  parseView,
  rowLinks,
  runQueryOf,
  setupOf,
  todayIn,
  totalChip,
  viewParams,
  type ViewState,
} from './viewState';

/** Module 13 statutory statements listed by module 24 (spec 5.3 "Delegated statutory reports"). */
export const DELEGATED_REPORTS = [
  'finance.trial_balance',
  'finance.income_expenditure',
  'finance.balance_sheet',
  'finance.receipts_payments',
  'finance.general_ledger',
  'finance.gst_summary',
  'finance.tds_register',
];
const ACCOUNTS_REPORTS = '/admin/accounts/reports';

/** Reports with a chart above the table: label column, money measure (the rows of the current page). */
export const VIEWER_CHART: Record<string, { label: string; value: string; title: string }> = {
  'finance.collection_summary': { label: 'group', value: 'collectedPaise', title: 'Collected' },
  'finance.expense_by_head': { label: 'headName', value: 'amountPaise', title: 'Spent by head' },
  'finance.income_vs_expense': { label: 'month', value: 'moneyOutPaise', title: 'Money out' },
};

const sameView = (a: ViewState, b: ViewState) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Filters a report cannot run without (the API answers 400 VALIDATION_FAILED): the fund of a fund statement and the
 * account of a general ledger. Known here so the first open waits for the pick instead of running before the
 * definition arrives; the definition's `required` filters are added once it is in.
 */
export const REQUIRED_PICKS: Record<string, string[]> = {
  'finance.fund_statement': ['fundId'],
  'finance.general_ledger': ['ledgerAccountId'],
};

/** Required filters (without a default) that have no value yet; the report does not run until they are chosen. */
export function missingRequired(
  reportKey: string,
  def: Pick<ReportDefinition, 'filters'> | null,
  filters: Record<string, string>,
): string[] {
  const names = new Set(REQUIRED_PICKS[reportKey] ?? []);
  for (const f of def?.filters ?? [])
    if (f.required && (f.default === null || f.default === undefined || f.default === '')) names.add(f.name);
  return [...names].filter(n => !filters[n]);
}

/**
 * Whether the run shows a view with its own columns (`ops.helpdesk_sla` monthly, recurring, assignees): the API checks a
 * `columns` choice against the definition's columns and ignores it for such a view, so no column choice is offered.
 */
export const isOwnColumnsView = (
  result: Pick<ReportResult, 'columns'> | null,
  def: Pick<ReportDefinition, 'columns'>,
) => !!result && result.columns.some(c => !def.columns.some(d => d.key === c.key));

/** Client checks before a run (the server checks again, BR-24-7): a custom range needs both dates, in order. */
export function viewErrors(v: ViewState, today: string): Record<string, string> {
  const f = v.filters;
  const e: Record<string, string> = {};
  if (f.preset === 'CUSTOM') {
    if (!f.from) e.from = 'Pick a start date.';
    if (!f.to) e.to = 'Pick an end date.';
    if (f.from && f.to && f.to < f.from) e.to = 'The end date is before the start date.';
  }
  for (const k of ['from', 'to', 'asOf'])
    if (f[k] && f[k] > today) e[k] = 'Pick a date that is not in the future.';
  return e;
}

/** "1 Apr 2026 to 30 Oct 2026" or "As of 30 Oct 2026" from the resolved range (BR-24-6). */
export function periodText(
  r: Pick<ReportResult, 'from' | 'to' | 'asOf'>,
  def: Pick<ReportDefinition, 'dateMode'>,
) {
  if (r.from && r.to) return `${dateText(r.from)} to ${dateText(r.to)}`;
  if (def.dateMode === 'AS_OF' && r.asOf) return `As of ${dateText(r.asOf)}`;
  return '';
}

/**
 * What a 402 says is missing: the plan feature (`errors[0].message`, e.g. saved reports) and the plans that have it
 * (`availableIn`). The report's own set (`reports.standard_*_reports`) means the report itself is locked.
 */
export function planLockOf(error: unknown): { feature: string | null; plans: string[] } {
  if (!(error instanceof ApiError)) return { feature: null, plans: [] };
  const d = error.entry('entitlementKey') ?? error.errors?.[0];
  const feature = d && typeof d.message === 'string' && d.message.includes('.') ? d.message : null;
  const plans = Array.isArray(d?.availableIn) ? (d.availableIn as unknown[]).map(String) : [];
  return { feature, plans };
}

/** "the Standard plan", "the Premium or Enterprise plan". */
const plansText = (plans: string[]) =>
  plans.length ? `the ${plans.map(p => enumLabel(p)).join(' or ')} plan` : 'a higher plan';

function PlanLockedReport({ reportKey, error }: { reportKey: string; error: unknown }) {
  const caps = useReportsCaps();
  const cat = useCatalogue(caps.reports.showLocked);
  const entry = (cat.data ?? []).flatMap(g => g.reports).find(r => r.key === reportKey);
  const lock = planLockOf(error);
  if (!caps.reports.showLocked)
    return (
      <div role="status" className="glass flex flex-col items-center gap-2 p-6 text-center">
        <h2 className="text-[17px] font-bold">Not available</h2>
        <p className="max-w-sm text-[14px] text-muted">This report is not available for your society.</p>
      </div>
    );
  // A feature other than the report's own set (saved reports, column picker): name the feature, not the report.
  const otherFeature = lock.feature && !REPORT_SET_FEATURES.some(f => f === lock.feature);
  const text = otherFeature
    ? `This view uses ${featureTitle(lock.feature!).toLowerCase()}, part of ${plansText(lock.plans)}.`
    : entry
      ? `${entry.name} needs ${lock.plans.length ? plansText(lock.plans) : `the ${planName(entry.plan)}`}.`
      : lock.plans.length
        ? `This report needs ${plansText(lock.plans)}.`
        : 'This report is not part of your current plan.';
  return (
    <div role="status" className="glass flex flex-col items-center gap-2 p-6 text-center">
      <h2 className="text-[17px] font-bold">Not in your plan</h2>
      <p className="max-w-sm text-[14px] text-muted">{text} Compare plans to unlock it.</p>
      <a href={SUBSCRIPTION_PATH} className={buttonClasses('primary', 'sm')}>
        See plans
      </a>
    </div>
  );
}

/** Run errors that replace the whole page (plan, permission, unknown report, PDF only); others stay in the card. */
const blocksPage = (e: unknown) =>
  isPlanError(e) ||
  isPermissionError(e) ||
  (e instanceof ApiError && (e.code === 'REPORT_NOT_FOUND' || e.code === 'REPORT_NOT_RUNNABLE'));

/** Full-page states for a definition (or run) that cannot be shown at all. */
function Blocked({ error, reportKey, onRetry }: { error: unknown; reportKey: string; onRetry: () => void }) {
  if (isPlanError(error)) return <PlanLockedReport reportKey={reportKey} error={error} />;
  if (error instanceof ApiError && error.code === 'REPORT_NOT_RUNNABLE') return <PdfOnly />;
  if (isPermissionError(error))
    return <ErrorState error={plainReportsError(error)} title="No access to this report" />;
  return (
    <ErrorState
      error={plainReportsError(error)}
      title={isNotFound(error) ? 'Report not found' : 'Could not open this report'}
      notFoundAction={
        <Link href={REPORTS_ROUTES.hub} className="underline">
          Back to reports
        </Link>
      }
      action={
        <button className="underline" onClick={onRetry}>
          Try again
        </button>
      }
    />
  );
}

function PdfOnly() {
  const caps = useReportsCaps();
  return (
    <EmptyState
      title="This report is a PDF only"
      text={
        caps.pack.read
          ? 'Make it from the Reports page with Committee pack.'
          : 'It is made as a PDF with Committee pack, which you cannot open.'
      }
      action={
        caps.pack.read ? (
          <Link href={`${REPORTS_ROUTES.hub}?pack=1`} className={buttonClasses('primary', 'sm')}>
            Open committee pack
          </Link>
        ) : undefined
      }
    />
  );
}

/**
 * Spec 11.3 report viewer (`/admin/reports/[reportKey]`). The URL query is the view (drill links and shared links
 * open it; `savedReportId` opens a saved one, explicit params override it). Filters rerun after 400 ms and update the
 * URL; sort (whitelist only) and pages rerun at once. Shows totals chips, an optional chart, the rows (cards on a
 * phone, filters in a bottom sheet), "Data as of …" with the freshness label, warnings, extras, the masking note and
 * drill links. Actions host part c (Export, Save, Columns, Schedule) with a `ReportSetup`; defaulters add "Remind all
 * listed" (module 11 bulk reminder). States: skeleton, empty, error with requestId, timeout, plan-locked, PDF only.
 */
export function ReportViewerScreen({ reportKey }: { reportKey: string }) {
  const caps = useReportsCaps();
  const search = useSearchParams();
  const router = useRouter();
  const phone = useIsPhone();
  const toast = useToast();

  const [view, setView] = useState<ViewState>(() => parseView(search));
  const [applied, setApplied] = useState<ViewState>(view);
  const def = useReportDefinition(reportKey);
  const pdfOnly = def.data?.runnable === false;
  const query = useMemo(() => runQueryOf(applied), [applied]);
  const missing = missingRequired(reportKey, def.data, applied.filters);
  const run = useReportRun(pdfOnly || missing.length ? null : reportKey, query);
  const saved = useSavedReport(caps.saved.read ? applied.savedReportId : null);

  // Keep the last answer on screen while the next one loads, so the table does not blink.
  const [kept, setKept] = useState<ReportResult | null>(null);
  if (run.data && run.data !== kept) setKept(run.data);
  const result = missing.length ? null : (run.data ?? (run.loading ? kept : null));
  const tz = result?.timezone;
  const today = todayIn(tz);
  const errors = viewErrors(view, today);
  const valid = Object.keys(errors).length === 0;

  // Filters apply after 400 ms of quiet; an invalid custom range waits for a fix.
  useEffect(() => {
    if (sameView(view, applied) || !valid) return;
    const t = setTimeout(() => setApplied(view), FILTER_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [view, applied, valid]);

  // The URL follows the applied view, so it can be shared as a link.
  const url = useRef(paramsQuery(viewParams(applied)));
  useEffect(() => {
    const q = paramsQuery(viewParams(applied));
    if (q === url.current) return;
    url.current = q;
    router.replace(`${REPORTS_ROUTES.report(reportKey)}${q ? `?${q}` : ''}`, { scroll: false });
  }, [applied, reportKey, router]);

  const editFilters = (patch: Record<string, string | null>) =>
    setView(v => {
      const filters = { ...v.filters };
      for (const [k, val] of Object.entries(patch)) {
        if (val === null) delete filters[k];
        else filters[k] = val;
      }
      return { ...v, filters, page: 1 };
    });
  const now = (patch: Partial<ViewState>) => {
    const next = { ...view, ...patch };
    setView(next);
    if (valid) setApplied(next);
  };
  const reset = () => now({ filters: {}, page: 1 });

  const [sheet, setSheet] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [colsOpen, setColsOpen] = useState(false);
  const [schedOpen, setSchedOpen] = useState(false);
  const [remind, setRemind] = useState(false);

  if (def.error)
    return (
      <Page>
        <Blocked error={def.error} reportKey={reportKey} onRetry={def.reload} />
      </Page>
    );
  if (blocksPage(run.error))
    return (
      <Page>
        <Blocked error={run.error} reportKey={reportKey} onRetry={run.reload} />
      </Page>
    );

  const d = def.data;
  const title = d?.name || result?.title || 'Report';
  const setup = setupOf(reportKey, applied, result?.params ?? null);
  const sort = applied.sortBy
    ? { sortBy: applied.sortBy, sortDir: applied.sortDir ?? 'DESC' }
    : (d?.defaultSort ?? null);
  const filterCount = Object.values(applied.filters).filter(Boolean).length;
  const hasPii = !!result?.columns.some(c => c.type === 'PHONE' || c.type === 'EMAIL');
  const delegated = DELEGATED_REPORTS.includes(reportKey);
  const chart = VIEWER_CHART[reportKey];
  const p = result?.pagination;
  const links = (row: Parameters<typeof rowLinks>[0]) =>
    caps.reports.drill ? rowLinks(row, d?.drill ?? [], result?.columns ?? []) : { row: null, cells: {} };

  // "Remind all listed" reminds exactly the flats listed on screen: module 11 has no list-scoped bulk reminder
  // (POST /billing/reminders reaches every overdue flat, ignoring this report's thresholds), so each listed flat goes
  // through module 11's per-flat flow (its overdue invoices, POST /invoices/:id/remind; 24 h rule = skipped).
  const listedUnits = [
    ...new Set(
      (result?.rows ?? [])
        .map(r => Number(r.unitId ?? (r.drill?.type === 'REPORT' ? r.drill.params.unitId : undefined)))
        .filter(n => Number.isInteger(n) && n > 0),
    ),
  ];
  const flats = listedUnits.length;
  const moreThanListed = Number(result?.totals.flats ?? p?.total ?? flats) > flats;

  const sendReminders = async () => {
    setRemind(false);
    let sent = 0;
    let reached = 0;
    let failed = 0;
    let firstError: unknown = null;
    for (const unitId of listedUnits) {
      try {
        const r = await billingDuesService.remindFlat(unitId);
        sent += r.sent;
        if (r.sent > 0) reached += 1;
        if (r.failed > 0) {
          failed += 1;
          firstError ??= r.firstError;
        }
      } catch (e) {
        failed += 1;
        firstError ??= e;
      }
    }
    if (failed > 0)
      toast.show(
        `${reached} of ${flats} ${flats === 1 ? 'flat' : 'flats'} reminded. ${reportsError(firstError)}`,
        'error',
      );
    else
      toast.show(
        sent === 0
          ? 'No listed flat had a bill to remind (bills reminded in the last 24 hours are skipped).'
          : `Reminders sent to ${reached} ${reached === 1 ? 'flat' : 'flats'} (${sent} ${sent === 1 ? 'bill' : 'bills'}).`,
      );
  };

  const fields = d && (
    <FilterFields
      def={d}
      values={view.filters}
      resolved={result?.params ?? {}}
      today={today}
      errors={errors}
      onChange={editFilters}
    />
  );
  const hasFields = !!d && (d.dateMode !== 'NONE' || d.filters.length > 0);

  return (
    <Page>
      <nav aria-label="Breadcrumb" className="mb-2 text-[13px]">
        <Link href={REPORTS_ROUTES.hub} className="text-muted hover:underline">
          Reports
        </Link>
      </nav>
      <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[26px] font-bold tracking-tight max-[700px]:text-[22px]">{title}</h1>
          {saved.data && <p className="text-[14px] font-semibold">Saved view: {saved.data.name}</p>}
          {result && (
            <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
              <span>{dataAsOf(result.generatedAt, result.timezone)}</span>
              <Chip tone={result.freshness.mode === 'LIVE' ? 'ok' : 'neutral'}>
                {freshnessLabel(result.freshness, result.timezone)}
              </Chip>
              {d && periodText(result, d) && <span>{periodText(result, d)}</span>}
            </p>
          )}
        </div>
        {d && !pdfOnly && (
          <div className="flex flex-wrap items-center gap-2">
            {caps.exports.start && d.exportFormats.length > 0 && !missing.length && (
              <ExportMenu setup={setup} formats={d.exportFormats} />
            )}
            {caps.saved.create && (
              <Button variant="glass" size="sm" onClick={() => setSaveOpen(true)}>
                Save report
              </Button>
            )}
            {caps.saved.columns && d.columns.length > 1 && !isOwnColumnsView(result, d) && (
              <Button variant="glass" size="sm" onClick={() => setColsOpen(true)}>
                Columns
              </Button>
            )}
            {caps.schedules.edit && !missing.length && (
              <Button variant="glass" size="sm" onClick={() => setSchedOpen(true)}>
                Schedule
              </Button>
            )}
            {reportKey === 'finance.defaulters' && caps.reports.remind && flats > 0 && (
              <Button variant="glass" size="sm" onClick={() => setRemind(true)}>
                Remind all listed
              </Button>
            )}
          </div>
        )}
      </header>

      {pdfOnly ? (
        <Card>
          <PdfOnly />
        </Card>
      ) : (
        <>
          {hasFields &&
            (phone ? (
              <div className="mb-3 flex items-center gap-2">
                <Button variant="glass" size="sm" onClick={() => setSheet(true)}>
                  {filterCount ? `Filters (${filterCount})` : 'Filters'}
                </Button>
                {filterCount > 0 && (
                  <button type="button" className="text-[13px] underline" onClick={reset}>
                    Reset
                  </button>
                )}
              </div>
            ) : (
              <Card className="mb-4">
                <form
                  aria-label="Filters"
                  onSubmit={e => e.preventDefault()}
                  className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4"
                >
                  {fields}
                </form>
                {Object.keys(view.filters).length > 0 && (
                  <button type="button" className="text-[13px] underline" onClick={reset}>
                    Reset filters
                  </button>
                )}
              </Card>
            ))}

          {result?.warnings.map(w => (
            <Alert key={w} tone="warn">
              {w}
            </Alert>
          ))}
          {delegated && (
            <p className="mb-3 text-[13px] text-muted">
              This statement comes from Accounts.{' '}
              <Link href={ACCOUNTS_REPORTS} className="underline">
                Open it in Accounts
              </Link>
            </p>
          )}
          {hasPii && (
            <p className="mb-3 text-[13px] text-muted" data-testid="mask-note">
              {caps.reports.contacts
                ? 'Exports hide phone numbers and emails unless you choose to show them.'
                : 'Phone numbers and emails are partly hidden.'}
            </p>
          )}

          {result && Object.keys(result.totals).length > 0 && (
            <ul aria-label="Totals" className="mb-4 flex flex-wrap gap-2">
              {Object.entries(result.totals).map(([k, v]) => {
                const t = totalChip(k, v, [...result.columns, ...(d?.columns ?? [])], result.timezone);
                return (
                  <li
                    key={k}
                    className="rounded-full bg-white/70 px-3 py-1 text-[13px]"
                    data-testid="total-chip"
                  >
                    <span className="text-muted">{t.label}</span> <b className="tabular-nums">{t.text}</b>
                  </li>
                );
              })}
            </ul>
          )}

          <Card>
            {missing.length ? (
              <EmptyState
                title={`Choose ${missing.map(n => pickName(d, n)).join(' and ')} to see this report`}
                text="This report shows one at a time."
                action={
                  phone ? (
                    <Button variant="glass" size="sm" onClick={() => setSheet(true)}>
                      Choose
                    </Button>
                  ) : undefined
                }
              />
            ) : run.error ? (
              <ErrorState
                error={plainReportsError(run.error)}
                title={isTimeout(run.error) ? 'This is taking too long' : 'Could not run this report'}
                action={
                  <button className="underline" onClick={run.reload}>
                    Try again
                  </button>
                }
              />
            ) : !result ? (
              <div aria-busy="true" aria-label="Loading report">
                {Array.from({ length: 5 }, (_, i) => (
                  <div key={i} className="skeleton mb-3 h-10 w-full" data-testid="skeleton-row" />
                ))}
              </div>
            ) : result.rows.length === 0 ? (
              <EmptyState
                title="Nothing matches these filters"
                text={filterCount ? 'Change or reset the filters to see more.' : undefined}
                action={
                  filterCount ? (
                    <Button variant="glass" size="sm" onClick={reset}>
                      Reset filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                {chart && (
                  <div className="mb-4">
                    <DrillBars
                      title={chart.title}
                      items={result.rows.map((r, i) => ({
                        label: monthLabel(r[chart.label] ?? i + 1),
                        value: Number(r[chart.value] ?? 0) || 0,
                        text: compactMoney(Number(r[chart.value] ?? 0) || 0),
                        href: links(r).row,
                      }))}
                    />
                  </div>
                )}
                <ResultTable
                  result={result}
                  sortWhitelist={d?.sortWhitelist ?? []}
                  sort={sort}
                  onSort={(sortBy: string, sortDir: SortDir) => now({ sortBy, sortDir, page: 1 })}
                  links={links}
                  phone={phone}
                  busy={run.loading}
                />
                {p && p.totalPages > 1 && (
                  <nav
                    aria-label="Pagination"
                    className="flex flex-wrap items-center justify-between gap-3 px-1 pt-3 text-[13px] text-muted"
                  >
                    <span>
                      {(p.page - 1) * p.limit + 1} to {Math.min(p.page * p.limit, p.total)} of {p.total}
                    </span>
                    <span className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={p.page <= 1 || run.loading}
                        onClick={() => now({ page: p.page - 1 })}
                      >
                        Previous
                      </Button>
                      <span aria-current="page">
                        Page {p.page} of {p.totalPages}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={p.page >= p.totalPages || run.loading}
                        onClick={() => now({ page: p.page + 1 })}
                      >
                        Next
                      </Button>
                    </span>
                  </nav>
                )}
              </>
            )}
          </Card>

          {result?.extras && <Extras extras={result.extras} />}
        </>
      )}

      {phone && d && (
        <Modal
          open={sheet}
          onClose={() => setSheet(false)}
          title="Filters"
          footer={
            <>
              <Button variant="ghost" onClick={reset}>
                Reset
              </Button>
              <Button onClick={() => setSheet(false)} disabled={!valid}>
                Done
              </Button>
            </>
          }
        >
          {fields}
        </Modal>
      )}
      {d && caps.saved.create && (
        <SaveReportDialog
          open={saveOpen}
          onClose={() => setSaveOpen(false)}
          setup={setup}
          saved={saved.data?.isMine ? saved.data : null}
          onSaved={s => {
            setSaveOpen(false);
            now({ savedReportId: s.id });
          }}
        />
      )}
      {d && caps.saved.columns && (
        <ColumnPicker
          open={colsOpen}
          onClose={() => setColsOpen(false)}
          columns={d.columns}
          value={applied.columns}
          onChange={columns => {
            setColsOpen(false);
            now({ columns, page: 1 });
          }}
        />
      )}
      {d && caps.schedules.edit && (
        <ScheduleEditorDrawer
          open={schedOpen}
          onClose={() => setSchedOpen(false)}
          setup={setup}
          onSaved={() => setSchedOpen(false)}
        />
      )}
      <ConfirmDialog
        open={remind}
        title={`Remind ${flats} ${flats === 1 ? 'flat' : 'flats'}?`}
        description={`Billing sends a reminder for every overdue bill of the ${flats === 1 ? 'flat' : 'flats'} listed${moreThanListed ? ' on this page (other pages are not reminded)' : ''}. A bill reminded in the last 24 hours is skipped.`}
        confirmLabel="Send reminders"
        variant="primary"
        onCancel={() => setRemind(false)}
        onConfirm={sendReminders}
      />
    </Page>
  );
}

/** "a fund", "an account": the name of a required filter in the prompt. */
function pickName(def: ReportDefinition | null, name: string): string {
  if (name === 'fundId') return 'a fund';
  if (name === 'ledgerAccountId') return 'an account';
  const label = (def?.filters.find(f => f.name === name)?.label ?? filterLabel(name)).toLowerCase();
  return /^[aeiou]/.test(label) ? `an ${label}` : `a ${label}`;
}

const cellValue = (v: unknown): number | string | null =>
  v === null || v === undefined ? null : typeof v === 'number' ? v : String(v);

/** Extras that are flags or already shown in the header (risk `advisory` / `asOf`, attendance `month`). */
const EXTRAS_HIDDEN = new Set(['advisory', 'asOf', 'month']);
/** Row keys of an extras list that are ids or links, not text to read. */
const hiddenKey = (k: string) => k === 'drill' || /Id$/.test(k);
const isScalar = (v: unknown) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

/**
 * Report-specific extra blocks (`extras`): lists of rows as small tables (helpdesk `topCategories`, ids and drills
 * left out) and objects as label / value pairs (attendance `today`).
 */
function Extras({ extras }: { extras: Record<string, unknown> }) {
  return (
    <>
      {Object.entries(extras)
        .filter(([k, v]) => !EXTRAS_HIDDEN.has(k) && typeof v !== 'boolean')
        .map(([k, v]) => {
          if (Array.isArray(v)) {
            const rows = v.filter(x => x && typeof x === 'object') as Record<string, unknown>[];
            const keys = rows.length ? Object.keys(rows[0]).filter(x => !hiddenKey(x)) : [];
            return (
              <Card key={k} title={filterLabel(k)} className="mt-4">
                {rows.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[14px]">
                      <thead>
                        <tr className="text-[12px] uppercase text-muted">
                          {keys.map(x => (
                            <th key={x} scope="col" className="px-2 py-1.5 font-semibold">
                              {filterLabel(x)}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r, i) => (
                          <tr key={i} className="border-t border-[var(--line)]">
                            {keys.map(x => (
                              <td key={x} className="px-2 py-1.5">
                                {totalChip(x, cellValue(r[x]), []).text}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-[14px] text-muted">Nothing to show.</p>
                )}
              </Card>
            );
          }
          if (v && typeof v === 'object') {
            const pairs = Object.entries(v as Record<string, unknown>).filter(
              ([x, y]) => !hiddenKey(x) && isScalar(y) && typeof y !== 'boolean',
            );
            return (
              <Card key={k} title={filterLabel(k)} className="mt-4">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-[14px] sm:grid-cols-4">
                  {pairs.map(([x, y]) => (
                    <div key={x} className="min-w-0">
                      <dt className="text-[12px] text-muted">{filterLabel(x)}</dt>
                      <dd className="font-semibold tabular-nums">
                        {x === 'date' && typeof y === 'string'
                          ? dateText(y)
                          : totalChip(x, cellValue(y), []).text}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            );
          }
          return (
            <Card key={k} title={filterLabel(k)} className="mt-4">
              <p className="text-[14px]">{totalChip(k, cellValue(v), []).text}</p>
            </Card>
          );
        })}
    </>
  );
}
