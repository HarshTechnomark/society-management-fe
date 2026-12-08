'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { cx } from '@/components/ui/cx';
import type { ReportResult, ReportResultColumn, ReportRow, SortDir } from '@/types/reports';
import { cellText, isNumericColumn, riskBandOf } from '../format';
import { RiskBand } from '../risk/RiskBand';
import type { RowLinks } from './viewState';

/** Report whose `score` column is the advisory risk score (F22, BR-24-45), drawn by part d's `RiskBand`. */
export const RISK_REPORT = 'advanced.default_risk';

interface Props {
  result: ReportResult;
  sortWhitelist: string[];
  sort: { sortBy: string; sortDir: SortDir } | null;
  onSort: (sortBy: string, sortDir: SortDir) => void;
  links: (row: ReportRow) => RowLinks;
  phone: boolean;
  busy: boolean;
}

function Cell({ row, col, result }: { row: ReportRow; col: ReportResultColumn; result: ReportResult }) {
  const v = row[col.key];
  if (result.reportKey === RISK_REPORT && col.key === 'score' && v !== null && v !== undefined) {
    const score = Number(v);
    const band = typeof row.band === 'string' ? row.band : null;
    return (
      <RiskBand
        score={score}
        band={band === 'HIGH' || band === 'MEDIUM' || band === 'LOW' ? band : riskBandOf(score)}
      />
    );
  }
  if (col.type === 'LINK') return <>{v && typeof v === 'object' ? 'Open' : cellText(v, 'TEXT')}</>;
  return <>{cellText(v, col.type, result.timezone)}</>;
}

function Linked({
  href,
  children,
  label,
}: {
  href: string | undefined | null;
  children: ReactNode;
  label?: string;
}) {
  return href ? (
    <Link
      href={href}
      aria-label={label}
      className="font-semibold text-navy underline-offset-2 hover:underline"
    >
      {children}
    </Link>
  ) : (
    <>{children}</>
  );
}

/**
 * The result rows (spec 11.3): a table on desktop with sort arrows only on whitelisted columns (BR-24-8), right-aligned
 * numbers, row and cell drill links; on phones a list of cards with the first two columns and a "Sort by" select.
 */
export function ResultTable({ result, sortWhitelist, sort, onSort, links, phone, busy }: Props) {
  const cols = result.columns;
  const sortable = cols.filter(c => sortWhitelist.includes(c.key));
  const rowName = (r: ReportRow) => cellText(r[cols[0]?.key], cols[0]?.type ?? 'TEXT', result.timezone);

  if (phone) {
    const [a, b] = cols;
    return (
      <div aria-busy={busy || undefined}>
        {sortable.length > 0 && (
          <label className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
            Sort by
            <select
              className="h-9 min-w-0 flex-1 rounded-full border-[1.5px] border-[rgba(20,35,44,0.16)] bg-white/80 px-3 text-[13px]"
              value={sort ? `${sort.sortBy}:${sort.sortDir}` : ''}
              onChange={e => {
                const [k, d] = e.target.value.split(':');
                if (k) onSort(k, d as SortDir);
              }}
            >
              {!sort && <option value="">Report default</option>}
              {sortable.flatMap(c => [
                <option key={`${c.key}:DESC`} value={`${c.key}:DESC`}>
                  {c.label}, high to low
                </option>,
                <option key={`${c.key}:ASC`} value={`${c.key}:ASC`}>
                  {c.label}, low to high
                </option>,
              ])}
            </select>
          </label>
        )}
        <ul aria-label={`${result.title} rows`} className="flex flex-col gap-2">
          {result.rows.map((r, i) => {
            const l = links(r);
            const body = (
              <>
                {a && (
                  <span className="block text-[15px] font-bold">
                    <Cell row={r} col={a} result={result} />
                  </span>
                )}
                {b && (
                  <span className="mt-0.5 flex justify-between gap-2 text-[13px] text-muted">
                    <span>{b.label}</span>
                    <span className="font-semibold tabular-nums text-ink">
                      <Cell row={r} col={b} result={result} />
                    </span>
                  </span>
                )}
              </>
            );
            return (
              <li key={i} data-testid="result-card">
                {l.row ? (
                  <Link
                    href={l.row}
                    className="block rounded-[14px] border border-[var(--line)] bg-white/60 p-3"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="rounded-[14px] border border-[var(--line)] bg-white/60 p-3">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  return (
    <div className="relative overflow-x-auto" data-testid="table-scroll">
      <table
        className="w-full min-w-[560px] border-collapse text-left text-[14px]"
        aria-busy={busy || undefined}
      >
        <caption className="sr-only">{result.title}</caption>
        <thead>
          <tr className="border-b border-[var(--line)] text-[12px] font-semibold uppercase tracking-wide text-muted">
            {cols.map(c => {
              const on = sort?.sortBy === c.key ? sort.sortDir : null;
              const num = isNumericColumn(c.type);
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={on ? (on === 'ASC' ? 'ascending' : 'descending') : undefined}
                  className={cx('px-3 py-2.5 font-semibold', num && 'text-right')}
                >
                  {sortWhitelist.includes(c.key) ? (
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 uppercase"
                      onClick={() =>
                        onSort(c.key, on === 'DESC' ? 'ASC' : on === 'ASC' ? 'DESC' : num ? 'DESC' : 'ASC')
                      }
                    >
                      {c.label}
                      <span aria-hidden="true">{on === 'ASC' ? '↑' : on === 'DESC' ? '↓' : '↕'}</span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r, i) => {
            const l = links(r);
            return (
              <tr key={i} className="border-b border-[var(--line)] last:border-0">
                {cols.map((c, j) => (
                  <td
                    key={c.key}
                    className={cx(
                      'px-3 py-3 align-middle',
                      isNumericColumn(c.type) && 'text-right tabular-nums',
                    )}
                  >
                    <Linked
                      href={l.cells[c.key] ?? (j === 0 ? l.row : null)}
                      label={j === 0 && !l.cells[c.key] && l.row ? `Open ${rowName(r)}` : undefined}
                    >
                      <Cell row={r} col={c} result={result} />
                    </Linked>
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
