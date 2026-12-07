'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { LoadState } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { workOrdersService } from '@/services/vendors.assets';
import { PRIORITIES, type Priority, type WorkOrder, type WorkOrderListQuery } from '@/types/vendors';
import {
  BOARD_COLUMNS,
  PRIORITY_CHIP,
  PRIORITY_LABEL,
  WORK_ORDER_STATUS_CHIP,
  plainVendorsError,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { dateTimeText } from '../assets/partC';
import { NewWorkOrderDialog } from './WorkOrderDialogs';
import { WorkOrderDrawer } from './WorkOrderDrawer';

/** The 8.7.1 query of the S11 board filters. */
export function boardQuery(f: { q: string; priority: Priority | ''; overdue: boolean }): WorkOrderListQuery {
  const text = f.q.trim();
  return {
    status: BOARD_COLUMNS,
    ...(f.priority ? { priority: f.priority } : {}),
    ...(f.overdue ? { overdue: true } : {}),
    ...(text.length >= 2 ? { q: text.slice(0, 60) } : {}),
    sortBy: 'dueAt',
    sortOrder: 'asc',
    limit: 100,
  };
}

function Card({ w, sla, onOpen }: { w: WorkOrder; sla: boolean; onOpen: () => void }) {
  const p1 = w.priority === 'P1';
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${w.workOrderNo}`}
        data-priority={w.priority}
        className={`w-full rounded-2xl border p-3 text-left text-[13px] hover:bg-white/90 ${
          p1 ? 'border-[#c0392b] bg-[#f6dcda]/70' : 'border-white/80 bg-white/60'
        }`}
      >
        <span className="flex items-center justify-between gap-2">
          <span className="font-semibold text-muted">{w.workOrderNo}</span>
          <Chip tone={PRIORITY_CHIP[w.priority][1]}>{PRIORITY_CHIP[w.priority][0]}</Chip>
        </span>
        <span className="mt-1 block text-[14px] font-bold">{w.title}</span>
        <span className="block text-muted">
          {w.asset ? `${w.asset.assetCode} · ${w.asset.name}` : (w.locationLabel ?? '-')}
        </span>
        <span className="block">{w.assignee?.name ?? 'Not assigned'}</span>
        <span className="mt-1 flex flex-wrap items-center gap-1">
          <span className={w.isOverdue ? 'font-semibold text-bad' : 'text-muted'}>
            Due {dateTimeText(w.dueAt)}
          </span>
          {w.isOverdue && <Chip tone="bad">Overdue</Chip>}
          {sla && w.slaBreached && <Chip tone="bad">SLA breached</Chip>}
        </span>
      </button>
    </li>
  );
}

/** Admin › Assets › Work orders (S11): board by status, P1 in red, overdue badge, filters, New work order. */
export function WorkOrdersTab() {
  const caps = useVendorsCaps();
  const toast = useToast();
  const params = useSearchParams();
  const asked = Number(params?.get('open'));
  const [open, setOpen] = useState<number | null>(Number.isSafeInteger(asked) && asked > 0 ? asked : null);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [overdue, setOverdue] = useState(false);
  const [tick, setTick] = useState(0);
  const query = boardQuery({ q, priority, overdue });
  const load = useLoad(
    () =>
      workOrdersService.list(query).catch(e => {
        throw plainVendorsError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const add = caps.workOrders.create ? (
    <Button onClick={() => setAdding(true)}>New work order</Button>
  ) : undefined;
  const filtered = !!q.trim() || !!priority || overdue;

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[200px] flex-1">
          <Input
            label="Search"
            type="search"
            placeholder="Work order number or title"
            value={q}
            maxLength={60}
            onChange={e => setQ(e.target.value)}
          />
        </div>
        <div className="min-w-[160px]">
          <Select
            label="Priority"
            value={priority}
            onChange={e => setPriority(e.target.value as Priority | '')}
            options={[
              { value: '', label: 'Any' },
              ...PRIORITIES.map(p => ({ value: p, label: PRIORITY_LABEL[p] })),
            ]}
          />
        </div>
        <div className="pb-1">
          <Checkbox label="Overdue only" checked={overdue} onChange={e => setOverdue(e.target.checked)} />
        </div>
        {add && <div className="pb-4">{add}</div>}
      </div>
      <LoadState
        load={load}
        feature="Work orders"
        isEmpty={d => d.items.length === 0}
        empty={
          filtered
            ? { title: 'No work orders match', text: 'Try another filter or search.' }
            : { title: 'Nothing pending', text: 'Nothing pending.', action: add }
        }
      >
        {data => (
          <div className="grid gap-3 overflow-x-auto md:grid-cols-5" aria-label="Work order board">
            {BOARD_COLUMNS.map(col => {
              const cards = data.items.filter(w => w.status === col);
              return (
                <section key={col} aria-label={WORK_ORDER_STATUS_CHIP[col][0]} className="min-w-[200px]">
                  <h3 className="mb-2 flex items-center justify-between text-[13px] font-bold uppercase tracking-wide text-muted">
                    {WORK_ORDER_STATUS_CHIP[col][0]}
                    <span className="rounded-full bg-white/70 px-2 text-[12px]">{cards.length}</span>
                  </h3>
                  <ul className="space-y-2">
                    {cards.map(w => (
                      <Card key={w.id} w={w} sla={caps.workOrders.sla} onOpen={() => setOpen(w.id)} />
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </LoadState>
      {open != null && (
        <WorkOrderDrawer
          key={open}
          id={open}
          onClose={() => setOpen(null)}
          onChanged={() => setTick(t => t + 1)}
        />
      )}
      {adding && (
        <NewWorkOrderDialog
          onClose={() => setAdding(false)}
          onDone={w => {
            setAdding(false);
            toast.show(`Work order ${w.workOrderNo} created`);
            setTick(t => t + 1);
            setOpen(w.id);
          }}
        />
      )}
    </div>
  );
}
