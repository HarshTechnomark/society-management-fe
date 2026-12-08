'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Alert } from '@/components/ui/Alert';
import { Page, PageHead } from '@/components/common/PageHead';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import {
  CHECK_IDS,
  type CheckDetail,
  type CheckReason,
  type Reconciliation,
  type ReconciliationCheck,
} from '@/types/reports';
import {
  CHECK_SIDES,
  CHECK_STATUS_CHIP,
  REPORTS_ERROR_TEXT,
  REPORTS_ROUTES,
  dateText,
  dateTimeText,
  enumLabel,
  money,
  plainReportsError,
  reportsError,
} from '../format';
import { useReconciliation } from '../hooks';
import { HubTabs } from '../hub/ReportsHubScreen';
import { tileLabel } from '../today/tiles';

/** Why a check was skipped, errored or failed, in plain words: the closed `CHECK_REASONS` list of BE 24.5. */
export const CHECK_REASON_TEXT: Record<CheckReason, string> = {
  FEATURE_NOT_IN_PLAN: 'Not part of your plan, so this check does not apply.',
  NO_FUNDS: 'There are no active funds to compare.',
  REPORT_TIMEOUT: 'A source did not answer in time. Run again.',
  SOURCE_ERROR: 'One side could not be read. Run again; if it keeps happening, tell support.',
  BALANCE_PARTS_MISMATCH:
    'Both sides agree, but the balance is not equal to bank + clearing + cash + cheques in hand.',
};
export const reasonText = (r: string | null) =>
  r ? (CHECK_REASON_TEXT[r as CheckReason] ?? REPORTS_ERROR_TEXT[r] ?? enumLabel(r)) : '';

/** R6 bucket `1_30` → "1 to 30 days", `91_plus` → "91 days or more"; R9 tile keys → the tile name; fund names pass through. */
export function detailLabel(label: string): string {
  const range = /^(\d+)_(\d+)$/.exec(label);
  if (range) return `${range[1]} to ${range[2]} days`;
  const plus = /^(\d+)_?(plus|\+)$/i.exec(label);
  if (plus) return `${plus[1]} days or more`;
  if (label === 'current') return 'Not yet due';
  if (R9_DETAIL[label]) return R9_DETAIL[label];
  const bare = label.replace(/_paise$/i, '');
  const tile = tileLabel(bare);
  if (tile !== bare) return tile;
  if (!label.includes('.') && !label.includes('_')) return label;
  const w = bare.replace(/[._]+/g, ' ').trim().toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1);
}

/** R9 rows are keyed by the tile figure they compare. */
const R9_DETAIL: Record<string, string> = {
  'collection.month_collected_paise': 'Collected this month',
  'dues.outstanding_paise': 'Outstanding dues',
};

/** R9 `issues.open` carries a count in its `…Paise` fields. */
const isCountDetail = (d: CheckDetail) => d.tile === 'issues.open';
const amountText = (d: CheckDetail, v: number | null) =>
  isCountDetail(d) ? (v === null ? '-' : String(v)) : money(v);

const order = (id: string) => {
  const i = (CHECK_IDS as readonly string[]).indexOf(id);
  return i < 0 ? 99 : i;
};
const needsLook = (c: ReconciliationCheck) => c.status === 'FAIL' || c.status === 'ERROR';

/** Owners of each side and the report to open: from the API, else the spec 5.9 table (`CHECK_SIDES`). */
function sidesOf(c: ReconciliationCheck) {
  const fb = CHECK_SIDES[c.id];
  return {
    left: c.owners?.left || fb?.[0] || 'Left side',
    right: c.owners?.right || fb?.[1] || 'Right side',
    reportKey: c.reportKey ?? fb?.[2] ?? null,
  };
}

function Amount({ label, paise, diff }: { label: string; paise: number | null; diff?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-muted">{label}</dt>
      <dd
        className={`text-[14.5px] tabular-nums ${diff ? 'font-bold' : 'font-semibold'} ${
          diff && paise ? 'text-bad' : ''
        }`}
      >
        {diff && paise !== null && paise > 0 ? '+' : ''}
        {money(paise)}
      </dd>
    </div>
  );
}

function Details({ rows }: { rows: CheckDetail[] }) {
  return (
    <ul className="mt-2 divide-y divide-[var(--line)] rounded-[12px] bg-white/45 px-3 text-[13px]">
      {rows.map((d, i) => {
        const diff = d.leftPaise !== null && d.rightPaise !== null ? d.leftPaise - d.rightPaise : null;
        return (
          <li
            key={`${d.label}-${i}`}
            className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5"
          >
            <span className="font-medium">{detailLabel(d.label)}</span>
            <span className="tabular-nums text-muted">
              {amountText(d, d.leftPaise)} vs {amountText(d, d.rightPaise)}
              {diff ? <span className="ml-1.5 font-semibold text-bad">({amountText(d, diff)})</span> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function CheckRow({ check }: { check: ReconciliationCheck }) {
  const [label, tone] = CHECK_STATUS_CHIP[check.status] ?? CHECK_STATUS_CHIP.ERROR;
  const sides = sidesOf(check);
  const look = needsLook(check);
  const hasAmounts = check.leftPaise !== null || check.rightPaise !== null;
  return (
    <li
      data-testid={`check-${check.id}`}
      className={`glass p-4 ${look ? 'border-l-4 border-l-[#b3261e]' : ''}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12px] font-bold tracking-wide text-muted">{check.id}</p>
          <h2 className="text-[15.5px] font-bold leading-snug">{check.name || check.id}</h2>
        </div>
        <Chip tone={tone} className="shrink-0">
          {label}
        </Chip>
      </div>

      {hasAmounts && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 min-[560px]:grid-cols-3">
          <Amount label={sides.left} paise={check.leftPaise} />
          <Amount label={sides.right} paise={check.rightPaise} />
          <Amount label="Difference" paise={check.differencePaise} diff />
        </dl>
      )}

      {check.reason && check.status !== 'PASS' && (
        <p className="mt-2 text-[13px] text-muted" data-testid={`reason-${check.id}`}>
          {reasonText(check.reason)}
        </p>
      )}

      {check.details.length > 0 && <Details rows={check.details} />}

      {look && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--line)] pt-3 text-[13px]">
          <p className="min-w-0">
            <span className="text-muted">Owned by </span>
            <span className="font-semibold">
              {sides.left}, {sides.right}
            </span>
          </p>
          {sides.reportKey && (
            <Link
              href={REPORTS_ROUTES.report(sides.reportKey)}
              aria-label={`Open the report for ${check.id}`}
              className="font-semibold text-navy underline underline-offset-2"
            >
              Open the report
            </Link>
          )}
        </div>
      )}
    </li>
  );
}

/**
 * Spec 11.5 Checks (`/admin/reports/checks`, F23, BR-24-46): R1-R9 run now on the primary database. Each check shows
 * its status chip, both sides in rupees under the owner of each side and the signed difference (left − right), the
 * per-bucket / per-fund `details`, and the reason of a skipped or errored check; a Fail or Error row names the modules
 * that own each side and links to the report. "Run again" re-runs all checks (never cached). Phone first: one card
 * per check, two columns on wide screens. Nothing is corrected here; module 11 and 13 jobs correct their own data.
 */
export function ChecksScreen() {
  const run = useReconciliation();
  // A failed "Run again" (429, timeout) keeps the last good results on screen with a note.
  const [good, setGood] = useState<Reconciliation | null>(null);
  if (run.data && run.data !== good) setGood(run.data);
  const r = run.data ?? good;
  const checks = [...(r?.checks ?? [])].sort((a, b) => order(a.id) - order(b.id));
  const bad = checks.filter(needsLook).length;

  return (
    <Page>
      <PageHead
        title="Checks"
        sub="Each check adds up the same money two ways and compares them to the paisa. Nothing is changed here."
        actions={
          <Button variant="glass" size="sm" loading={run.loading} onClick={run.reload}>
            Run again
          </Button>
        }
      />

      <div className="mb-4">
        <HubTabs value="checks" />
      </div>

      {r && (
        <p className="-mt-2 mb-4 text-[13px] text-muted" data-testid="checks-last-run">
          Last run {dateTimeText(r.generatedAt)}
          {r.asOf ? ` · figures as of ${dateText(r.asOf)}` : ''}
        </p>
      )}

      {run.error != null && r && (
        <div role="status" data-testid="checks-rerun-error">
          <Alert tone="warn">
            The checks could not run again: {reportsError(run.error)} Showing the results from{' '}
            {dateTimeText(r.generatedAt)}.
          </Alert>
        </div>
      )}

      {run.error != null && !r ? (
        <section className="glass">
          <ErrorState
            error={plainReportsError(run.error)}
            title="The checks could not run"
            action={
              <Button variant="glass" size="sm" onClick={run.reload}>
                Try again
              </Button>
            }
          />
        </section>
      ) : !r ? (
        <ul aria-busy="true" aria-label="Loading checks" className="grid gap-3">
          {Array.from({ length: 4 }, (_, i) => (
            <li key={i} data-testid="check-skeleton" className="skeleton h-28" />
          ))}
        </ul>
      ) : checks.length === 0 ? (
        <section className="glass">
          <EmptyState title="No checks to show" text="None of the checks apply to this society yet." />
        </section>
      ) : (
        <>
          {bad > 0 ? (
            <Alert tone="bad">
              {bad === 1 ? '1 check needs a look.' : `${bad} checks need a look.`} The difference stays until
              the module that owns the figure is corrected.
            </Alert>
          ) : (
            <Alert tone="ok">All checks agree.</Alert>
          )}
          <ul className="grid gap-3 min-[900px]:grid-cols-2" aria-label="Reconciliation checks">
            {checks.map(c => (
              <CheckRow key={c.id} check={c} />
            ))}
          </ul>
        </>
      )}
    </Page>
  );
}
