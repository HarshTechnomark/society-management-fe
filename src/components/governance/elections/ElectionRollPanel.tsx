'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Segments } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { Kpi, Pager } from '@/components/visitors/common';
import type { ElectionRollRow, ElectionStatus, RollQuery, RollState } from '@/types/governance';
import { turnoutLabel } from '../format';
import { useElectionRoll, useEvery } from '../hooks';
import { GovLoad, RollTable } from './parts';

type Filter = 'all' | RollState;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'ELIGIBLE', label: 'Not voted yet' },
  { key: 'VOTED', label: 'Voted' },
  { key: 'INELIGIBLE', label: 'Not eligible' },
  { key: 'REMOVED', label: 'Removed' },
];
/** Turnout refresh while polling (the FE has no realtime client yet). */
export const ROLL_POLL_MS = 15_000;

/**
 * The election voter roll (8.7 `GET /elections/:id/roll`): turnout and states only, never a choice (BR-22-74).
 * The officer desk passes `actions` for roll edits and proxy checks. Nothing loads for a draft.
 */
export function ElectionRollPanel({
  electionId,
  status,
  actions,
  reloadSignal = 0,
}: {
  electionId: number;
  status: ElectionStatus;
  actions?: (r: ElectionRollRow) => ReactNode;
  /** Bump to reload after a write elsewhere on the page. */
  reloadSignal?: number;
}) {
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query: RollQuery = {
    state: filter === 'all' ? undefined : filter,
    q: q.trim() || undefined,
    page,
    limit: 50,
  };
  const load = useElectionRoll(status === 'DRAFT' ? null : electionId, query);
  const { reload } = load;
  useEffect(() => {
    if (reloadSignal) reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload only when the signal changes
  }, [reloadSignal]);
  useEvery(load.reload, ROLL_POLL_MS, status === 'POLLING');
  if (status === 'DRAFT')
    return (
      <p className="text-[14px] text-muted">
        The voter list is built and frozen when the election is announced.
      </p>
    );
  return (
    <div>
      {load.data && (
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <Kpi label="On the roll" value={String(load.data.turnout.eligible)} />
          <Kpi label="Turnout" value={turnoutLabel(load.data.turnout.voted, load.data.turnout.eligible)} />
        </div>
      )}
      <div className="max-w-[320px]">
        <Input
          label="Search the roll"
          type="search"
          value={q}
          placeholder="Flat or name"
          onChange={e => (setQ(e.target.value), setPage(1))}
        />
      </div>
      <Segments
        label="Roll state"
        options={FILTERS}
        value={filter}
        onChange={k => (setFilter(k), setPage(1))}
      />
      <GovLoad
        load={load}
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'Nobody here', text: 'No voter matches this filter.' }}
      >
        {d => (
          <>
            <RollTable rows={d.items} actions={actions} />
            <Pager
              page={page}
              totalPages={d.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of the voter roll"
            />
          </>
        )}
      </GovLoad>
    </div>
  );
}
