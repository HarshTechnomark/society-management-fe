'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { shortDate } from '@/lib/money';
import { schedulesService, workOrdersService } from '@/services/vendors.assets';
import type { Schedule, ScheduleListQuery, ScheduleStatus, WorkOrder } from '@/types/vendors';
import {
  BOARD_COLUMNS,
  PRIORITY_CHIP,
  SCHEDULE_STATUS_CHIP,
  plainVendorsError,
  recurrenceLabel,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { ScheduleDrawer } from './ScheduleDrawer';
import { occurrencesIn } from './scheduleForm';

type Seg = 'ACTIVE' | 'PAUSED' | 'ARCHIVED';
const SEGMENTS: { key: Seg; label: string }[] = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'PAUSED', label: 'Paused' },
  { key: 'ARCHIVED', label: 'Archived' },
];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** First and last day of a `YYYY-MM` month. */
export function monthRange(ym: string): { from: string; to: string } {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, '0')}` };
}
export function shiftMonth(ym: string, by: number): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y!, m! - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
/** The calendar grid of a month: weeks of 7 cells (Monday first), null outside the month. */
export function monthGrid(ym: string): (string | null)[][] {
  const { from, to } = monthRange(ym);
  const first = new Date(`${from}T00:00:00Z`);
  const lead = (first.getUTCDay() + 6) % 7;
  const days = Number(to.slice(8, 10));
  const cells: (string | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`),
  ];
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

type Entry = { kind: 'schedule'; s: Schedule } | { kind: 'work'; w: WorkOrder };

/** Upcoming schedule dates and open work orders by day (IST date of `dueAt`). */
export function calendarEntries(schedules: Schedule[], works: WorkOrder[], ym: string): Map<string, Entry[]> {
  const { from, to } = monthRange(ym);
  const map = new Map<string, Entry[]>();
  const add = (d: string, e: Entry) => map.set(d, [...(map.get(d) ?? []), e]);
  for (const s of schedules) for (const d of occurrencesIn(s, from, to)) add(d, { kind: 'schedule', s });
  for (const w of works) {
    const d = new Date(new Date(w.dueAt).getTime() + 330 * 60_000).toISOString().slice(0, 10);
    if (d >= from && d <= to) add(d, { kind: 'work', w });
  }
  return map;
}

function Calendar({ tick, onOpen }: { tick: number; onOpen: (id: number) => void }) {
  const today = todayIST();
  const [ym, setYm] = useState(today.slice(0, 7));
  const { from, to } = monthRange(ym);
  const load = useLoad(
    () =>
      Promise.all([
        schedulesService.list({ status: ['ACTIVE'], limit: 100 }),
        workOrdersService.list({ status: BOARD_COLUMNS, from, to, limit: 100 }).catch(() => ({ items: [] })),
      ]).catch(e => {
        throw plainVendorsError(e);
      }),
    `${ym}-${tick}`,
  );
  const [y, m] = ym.split('-').map(Number);
  return (
    <section className="mb-5" aria-label="Maintenance calendar">
      <div className="mb-2 flex items-center justify-between gap-2">
        <Button
          size="xs"
          variant="glass"
          aria-label="Previous month"
          onClick={() => setYm(shiftMonth(ym, -1))}
        >
          ‹
        </Button>
        <h3 className="text-[16px] font-bold" data-testid="calendar-month">
          {MONTHS[m! - 1]} {y}
        </h3>
        <Button size="xs" variant="glass" aria-label="Next month" onClick={() => setYm(shiftMonth(ym, 1))}>
          ›
        </Button>
      </div>
      <LoadState load={load} feature="Maintenance plans" rows={3}>
        {([sch, wos]) => {
          const map = calendarEntries(sch.items, wos.items, ym);
          return (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed text-[12.5px]">
                <thead>
                  <tr>
                    {WEEK.map(d => (
                      <th key={d} scope="col" className="py-1 text-left font-semibold text-muted">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {monthGrid(ym).map((week, i) => (
                    <tr key={i}>
                      {week.map((d, j) => (
                        <td
                          key={j}
                          className={`h-20 border border-[var(--line)] p-1 align-top ${d === today ? 'bg-[#d8ebf3]/60' : ''}`}
                          data-date={d ?? undefined}
                        >
                          {d && (
                            <>
                              <span className="font-semibold">{Number(d.slice(8, 10))}</span>
                              <ul className="mt-0.5 space-y-0.5">
                                {(map.get(d) ?? []).map((e, k) =>
                                  e.kind === 'schedule' ? (
                                    <li key={k}>
                                      <button
                                        type="button"
                                        className="w-full truncate rounded bg-white/70 px-1 text-left hover:bg-white"
                                        onClick={() => onOpen(e.s.id)}
                                      >
                                        {e.s.title}
                                      </button>
                                    </li>
                                  ) : (
                                    <li key={k}>
                                      <Link
                                        href={`/admin/assets?tab=work-orders&open=${e.w.id}`}
                                        className={`block truncate rounded px-1 ${e.w.priority === 'P1' ? 'bg-[#f6dcda] text-[#8a1d17]' : 'bg-[#f6e6c9] text-[#6f4200]'}`}
                                      >
                                        {e.w.workOrderNo}
                                      </Link>
                                    </li>
                                  ),
                                )}
                              </ul>
                            </>
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }}
      </LoadState>
    </section>
  );
}

/** Admin › Assets › Maintenance (S10): month calendar, schedules by status, schedule drawer. */
export function MaintenanceTab() {
  const caps = useVendorsCaps();
  const params = useSearchParams();
  const asked = Number(params?.get('open'));
  const [open, setOpen] = useState<number | 'new' | null>(
    Number.isSafeInteger(asked) && asked > 0 ? asked : null,
  );
  const [seg, setSeg] = useState<Seg>('ACTIVE');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const query: ScheduleListQuery = { status: [seg as ScheduleStatus], page, limit: 20 };
  const load = useLoad(
    () =>
      schedulesService.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const add = caps.schedules.create ? (
    <Button onClick={() => setOpen('new')}>New schedule</Button>
  ) : undefined;

  return (
    <div>
      <div className="mb-2 flex justify-end">{add}</div>
      <Calendar tick={tick} onOpen={setOpen} />
      <Segments
        label="Schedule status"
        options={SEGMENTS}
        value={seg}
        onChange={k => (setSeg(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Maintenance plans"
        isEmpty={d => d.items.length === 0}
        empty={
          seg === 'ACTIVE'
            ? {
                title: 'No maintenance plans',
                text: 'Plan the monthly lift service, DG service and fire system checks.',
                action: add,
              }
            : { title: `No ${seg.toLowerCase()} schedules` }
        }
      >
        {data => (
          <>
            <Table
              cards
              caption="Maintenance schedules"
              head={['Schedule', 'For', 'Repeats', 'Next due', 'Assignee', 'Status', '']}
            >
              {data.items.map(s => (
                <tr key={s.id} className={tr}>
                  <td data-label="Schedule" className={td}>
                    <span className="font-semibold">{s.title}</span>
                    <span className="ml-1.5">
                      <Chip tone={PRIORITY_CHIP[s.priority][1]}>{PRIORITY_CHIP[s.priority][0]}</Chip>
                    </span>
                  </td>
                  <td data-label="For" className={td}>
                    {s.asset ? `${s.asset.assetCode} · ${s.asset.name}` : (s.locationLabel ?? '-')}
                  </td>
                  <td data-label="Repeats" className={td}>
                    {s.triggerType === 'CALENDAR'
                      ? recurrenceLabel(s)
                      : s.triggerType === 'METER'
                        ? 'By meter reading'
                        : `${recurrenceLabel(s)} or by meter`}
                  </td>
                  <td data-label="Next due" className={td}>
                    {shortDate(s.nextDueDate)}
                  </td>
                  <td data-label="Assignee" className={td}>
                    {s.assignee?.name ?? 'Not assigned'}
                  </td>
                  <td data-label="Status" className={td}>
                    <Chip tone={SCHEDULE_STATUS_CHIP[s.status][1]}>{SCHEDULE_STATUS_CHIP[s.status][0]}</Chip>
                  </td>
                  <td data-label="" className={`${td} text-right`}>
                    <Button
                      size="xs"
                      variant="glass"
                      aria-label={`Open ${s.title}`}
                      onClick={() => setOpen(s.id)}
                    >
                      Open
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of schedules"
            />
          </>
        )}
      </LoadState>
      {open != null && (
        <ScheduleDrawer
          key={String(open)}
          id={open === 'new' ? null : open}
          onClose={() => setOpen(null)}
          onChanged={id => {
            setTick(t => t + 1);
            if (open === 'new' && id) setOpen(id);
          }}
        />
      )}
    </div>
  );
}
