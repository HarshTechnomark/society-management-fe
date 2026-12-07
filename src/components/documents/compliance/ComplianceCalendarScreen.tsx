'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip, type Tone } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Select } from '@/components/ui/Select';
import { Kpi, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { monthIST } from '@/lib/indiaDate';
import {
  COMPLIANCE_CATEGORIES,
  type ComplianceCategory,
  type ComplianceItemStatus,
  type ComplianceSummary,
  type OccurrenceQuery,
  type OccurrenceView,
} from '@/types/documents';
import {
  COMPLIANCE_CATEGORY_LABEL,
  ITEM_STATUS_CHIP,
  ITEM_TYPE_LABEL,
  OCCURRENCE_STATUS_CHIP,
  RECURRENCE_LABEL,
  routeId,
  scoreTone,
} from '../format';
import { useComplianceItems, useComplianceSummary, useDocumentsCaps, useOccurrences } from '../hooks';
import { DocLoad, dayText } from '../library/parts';
import { ItemEditorDialog } from './ItemEditorDialog';
import { OccurrenceDrawer, dueText, itemHref } from './OccurrenceDrawer';

const BASE = '/admin/compliance';
export type CalendarView = 'month' | 'list' | 'items';
export type ListFilter = 'open' | 'overdue' | 'completed' | 'na' | 'all';
const LIST_FILTERS: { key: ListFilter; label: string }[] = [
  { key: 'open', label: 'Open' },
  { key: 'overdue', label: 'Overdue' },
  { key: 'completed', label: 'Completed' },
  { key: 'na', label: 'Not applicable' },
  { key: 'all', label: 'All' },
];

/** `2026-12` → first and last day of the month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}
/** `2026-12` moved by `n` months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
/** Weeks (Monday first) of the month: each day `YYYY-MM-DD` or null for padding. */
export function monthGrid(month: string): (string | null)[][] {
  const { to } = monthRange(month);
  const days = Number(to.slice(8));
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
const monthName = (month: string) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** 8.10 GET /compliance/occurrences query of the list view. */
export function occurrenceQuery(
  filter: ListFilter,
  category: ComplianceCategory | '',
  page: number,
): OccurrenceQuery {
  return {
    status:
      filter === 'open'
        ? ['UPCOMING', 'DUE', 'OVERDUE']
        : filter === 'overdue'
          ? 'OVERDUE'
          : filter === 'completed'
            ? 'COMPLETED'
            : filter === 'na'
              ? 'NOT_APPLICABLE'
              : undefined,
    category: category || undefined,
    page,
    limit: 20,
    sortBy: 'dueDate',
    sortOrder: filter === 'completed' || filter === 'na' ? 'desc' : 'asc',
  };
}

const DOT: Record<Tone, string> = {
  info: 'bg-[#d8ebf3] text-[#0a4a63]',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  bad: 'bg-[#f6dcda] text-[#8a1d17]',
  ok: 'bg-[#dcefe5] text-[#14583a]',
  neutral: 'bg-[rgba(20,35,44,0.08)] text-ink',
  gold: 'bg-[rgba(201,169,97,0.3)] text-gold-ink',
};

function SummaryTiles({ s, health }: { s: ComplianceSummary; health: boolean }) {
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Kpi label="Upcoming" value={s.upcoming} />
      <Kpi label="Due" value={s.due} tone={s.due ? 'warn' : undefined} />
      <Kpi label="Overdue" value={s.overdue} tone={s.overdue ? 'bad' : 'ok'} />
      <Kpi label="Done in the last year" value={s.completedLast365} />
      {health && (
        <div className="glass p-4" data-testid="health-score">
          {s.score == null ? (
            <>
              <p className="text-[15px] font-bold leading-tight">Not enough history</p>
              <p className="text-[13px] text-muted">Health score</p>
            </>
          ) : (
            <>
              <p className="flex items-center gap-2 text-[26px] font-bold leading-tight">
                {s.score}
                <Chip tone={scoreTone(s.score)}>
                  {s.score >= 90 ? 'Good' : s.score >= 70 ? 'Fair' : 'Needs work'}
                </Chip>
              </p>
              <p className="text-[13px] text-muted">
                Health score
                {s.scoreBreakdown
                  ? ` · ${s.scoreBreakdown.onTime} on time, ${s.scoreBreakdown.late} late of ${s.scoreBreakdown.eligible}`
                  : ''}
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function OccurrenceChip({ o, onOpen }: { o: OccurrenceView; onOpen: (id: number) => void }) {
  const [label, tone] = OCCURRENCE_STATUS_CHIP[o.status];
  return (
    <button
      type="button"
      onClick={() => onOpen(o.id)}
      title={`${o.itemTitle}: ${label}`}
      aria-label={`${o.itemTitle}, ${label}, ${dayText(o.dueDate)}`}
      className={cx('mb-0.5 block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[12px]', DOT[tone])}
    >
      {o.itemTitle}
    </button>
  );
}

function MonthView({
  month,
  setMonth,
  onOpen,
}: {
  month: string;
  setMonth: (m: string) => void;
  onOpen: (id: number) => void;
}) {
  const range = monthRange(month);
  const load = useOccurrences({ ...range, limit: 100, sortBy: 'dueDate', sortOrder: 'asc' });
  return (
    <Card>
      <div className="mb-3 flex items-center justify-between gap-2">
        <Button
          size="sm"
          variant="glass"
          aria-label="Previous month"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          ‹
        </Button>
        <h2 className="text-[17px] font-bold" aria-live="polite">
          {monthName(month)}
        </h2>
        <Button
          size="sm"
          variant="glass"
          aria-label="Next month"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          ›
        </Button>
      </div>
      <DocLoad load={load} feature="Compliance calendar" rows={4}>
        {d => {
          const byDay = new Map<string, OccurrenceView[]>();
          for (const o of d.items) byDay.set(o.dueDate, [...(byDay.get(o.dueDate) ?? []), o]);
          return (
            <>
              <table className="w-full table-fixed text-[13px] max-md:hidden" aria-label={monthName(month)}>
                <thead>
                  <tr className="text-[12px] uppercase tracking-wide text-muted">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(w => (
                      <th key={w} scope="col" className="py-1 font-semibold">
                        {w}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthGrid(month).map((week, wi) => (
                    <tr key={wi}>
                      {week.map((day, di) => (
                        <td key={di} className="h-24 border border-[var(--line)] p-1 align-top">
                          {day && (
                            <>
                              <span className="block text-[12px] text-muted">{Number(day.slice(8))}</span>
                              {(byDay.get(day) ?? []).map(o => (
                                <OccurrenceChip key={o.id} o={o} onOpen={onOpen} />
                              ))}
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <ul className="divide-y divide-[var(--line)] md:hidden" aria-label="Due this month">
                {d.items.length === 0 && (
                  <li className="py-3 text-[14px] text-muted">Nothing due this month.</li>
                )}
                {d.items.map(o => {
                  const [label, tone] = OCCURRENCE_STATUS_CHIP[o.status];
                  return (
                    <li key={o.id} className="flex items-center justify-between gap-2 py-2">
                      <button
                        type="button"
                        className="min-w-0 text-left text-[14px] font-semibold text-navy"
                        onClick={() => onOpen(o.id)}
                      >
                        {o.itemTitle}
                        <span className="block text-[12.5px] font-normal text-muted">
                          {dayText(o.dueDate)}
                        </span>
                      </button>
                      <Chip tone={tone}>{label}</Chip>
                    </li>
                  );
                })}
              </ul>
            </>
          );
        }}
      </DocLoad>
    </Card>
  );
}

interface ListState {
  filter: ListFilter;
  category: ComplianceCategory | '';
  page: number;
}

function ListView({
  state,
  setState,
  onOpen,
}: {
  state: ListState;
  setState: (s: ListState) => void;
  onOpen: (id: number) => void;
}) {
  const { filter, category, page } = state;
  const setFilter = (f: ListFilter) => setState({ ...state, filter: f, page: 1 });
  const setCategory = (c: ComplianceCategory | '') => setState({ ...state, category: c, page: 1 });
  const setPage = (n: number) => setState({ ...state, page: n });
  const load = useOccurrences(occurrenceQuery(filter, category, page));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Segments label="Due dates" options={LIST_FILTERS} value={filter} onChange={setFilter} />
        <div className="w-56">
          <Select
            label="Category"
            value={category}
            onChange={e => setCategory(e.target.value as ComplianceCategory | '')}
            options={[
              { value: '', label: 'All categories' },
              ...COMPLIANCE_CATEGORIES.map(c => ({ value: c, label: COMPLIANCE_CATEGORY_LABEL[c] })),
            ]}
          />
        </div>
      </div>
      <DocLoad
        load={load}
        feature="Compliance calendar"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filter === 'overdue' ? 'Nothing overdue' : 'No due dates here',
          text: 'Due dates come from the compliance items.',
        }}
      >
        {d => (
          <>
            <Table cards caption="Due dates" head={['Obligation', 'Due', 'Status', 'Owner']}>
              {d.items.map(o => {
                const [label, tone] = OCCURRENCE_STATUS_CHIP[o.status];
                return (
                  <tr key={o.id} className={tr}>
                    <td data-label="Obligation" className={td}>
                      <button
                        type="button"
                        className="text-left font-semibold text-navy"
                        onClick={() => onOpen(o.id)}
                      >
                        {o.itemTitle}
                      </button>
                      <span className="block text-[12.5px] text-muted">
                        {COMPLIANCE_CATEGORY_LABEL[o.category]} · {o.periodLabel}
                      </span>
                    </td>
                    <td data-label="Due" className={td}>
                      {dayText(o.dueDate)}
                      {dueText(o) && <span className="block text-[12.5px] text-muted">{dueText(o)}</span>}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                    <td data-label="Owner" className={td}>
                      {o.owner?.name ?? '-'}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={d.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of due dates"
            />
          </>
        )}
      </DocLoad>
    </>
  );
}

function ItemsView({
  state,
  setState,
}: {
  state: { status: ComplianceItemStatus; page: number };
  setState: (s: { status: ComplianceItemStatus; page: number }) => void;
}) {
  const { status, page } = state;
  const setPage = (n: number) => setState({ status, page: n });
  const load = useComplianceItems({ status, page, limit: 20 });
  return (
    <>
      <Segments
        label="Item status"
        options={[
          { key: 'ACTIVE' as const, label: 'Active' },
          { key: 'PAUSED' as const, label: 'Paused' },
          { key: 'CLOSED' as const, label: 'Closed' },
        ]}
        value={status}
        onChange={k => setState({ status: k, page: 1 })}
      />
      <DocLoad
        load={load}
        feature="Compliance calendar"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'No items here', text: 'Add an item from a template or your own.' }}
      >
        {d => (
          <>
            <Table cards caption="Compliance items" head={['Item', 'Repeats', 'Next due', 'Owner', 'Status']}>
              {d.items.map(i => {
                const [sl, st] = ITEM_STATUS_CHIP[i.status];
                return (
                  <tr key={i.id} className={tr}>
                    <td data-label="Item" className={td}>
                      <Link href={itemHref(i.id)} className="font-semibold text-navy">
                        {i.title}
                      </Link>
                      <span className="block text-[12.5px] text-muted">{ITEM_TYPE_LABEL[i.itemType]}</span>
                    </td>
                    <td data-label="Repeats" className={td}>
                      {RECURRENCE_LABEL[i.recurrence]}
                    </td>
                    <td data-label="Next due" className={td}>
                      {i.nextOccurrence ? (
                        <span className="flex flex-wrap items-center gap-1">
                          {dayText(i.nextOccurrence.dueDate)}
                          <Chip tone={OCCURRENCE_STATUS_CHIP[i.nextOccurrence.status][1]}>
                            {OCCURRENCE_STATUS_CHIP[i.nextOccurrence.status][0]}
                          </Chip>
                        </span>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td data-label="Owner" className={td}>
                      {i.owner?.name ?? '-'}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={st}>{sl}</Chip>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={d.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of compliance items"
            />
          </>
        )}
      </DocLoad>
    </>
  );
}

/**
 * Compliance › Calendar (spec 11.1): counts and the health tile (`documents.compliance_health_score`), month and list
 * views of due dates with status colours (upcoming blue, due amber, overdue red, done green, not applicable grey),
 * the items list, the item editor from a template or custom, and the due-date drawer (mark done with evidence, not
 * applicable). `?open=<occurrenceId>` opens a due date (deep link `/compliance/occurrences/<id>`).
 */
export function ComplianceCalendarScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const caps = useDocumentsCaps();
  const [view, setView] = useState<CalendarView>('month');
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const [editor, setEditor] = useState(false);
  const [tick, setTick] = useState(0);
  const [month, setMonth] = useState(monthIST());
  const [listState, setListState] = useState<ListState>({ filter: 'open', category: '', page: 1 });
  const [itemsState, setItemsState] = useState<{ status: ComplianceItemStatus; page: number }>({
    status: 'ACTIVE',
    page: 1,
  });
  const summary = useComplianceSummary();
  const open = (id: number | null) => {
    setOpenId(id);
    router.replace(id ? `${BASE}?open=${id}` : BASE);
  };
  const changed = () => (summary.reload(), setTick(t => t + 1));

  return (
    <Page>
      <PageHead
        title="Compliance calendar"
        sub="AGM, audit, returns, licences and renewals with their due dates, owners and evidence."
        actions={
          caps.compliance.create && (
            <Button size="sm" onClick={() => setEditor(true)}>
              New item
            </Button>
          )
        }
      />
      <DocLoad load={summary} feature="Compliance calendar" rows={1}>
        {s => <SummaryTiles s={s} health={caps.compliance.healthScore} />}
      </DocLoad>
      <Segments
        label="Calendar view"
        options={[
          { key: 'month' as const, label: 'Month' },
          { key: 'list' as const, label: 'List' },
          { key: 'items' as const, label: 'Items' },
        ]}
        value={view}
        onChange={setView}
      />
      <div key={tick}>
        {view === 'month' && <MonthView month={month} setMonth={setMonth} onOpen={open} />}
        {view === 'list' && <ListView state={listState} setState={setListState} onOpen={open} />}
        {view === 'items' && <ItemsView state={itemsState} setState={setItemsState} />}
      </div>
      <OccurrenceDrawer id={openId} onClose={() => open(null)} onChanged={changed} />
      {editor && (
        <ItemEditorDialog
          onClose={() => setEditor(false)}
          onDone={id => {
            setEditor(false);
            changed();
            if (id) router.push(itemHref(id));
          }}
        />
      )}
    </Page>
  );
}
