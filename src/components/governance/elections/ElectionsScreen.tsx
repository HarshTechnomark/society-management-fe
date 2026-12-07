'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { buttonClasses } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import type { ElectionListQuery, ElectionStatus } from '@/types/governance';
import { turnoutLabel } from '../format';
import { useElectionList, useGovernanceCaps } from '../hooks';
import { ACTIVE_STATUSES, electionHref, istDateTime } from './electionForm';
import { GovLoad, StatusChip } from './parts';

type Segment = 'all' | 'running' | 'declared' | 'cancelled';
const SEGMENTS: { key: Segment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'running', label: 'In progress' },
  { key: 'declared', label: 'Results declared' },
  { key: 'cancelled', label: 'Cancelled' },
];
const SEGMENT_STATUS: Record<Segment, ElectionStatus[] | undefined> = {
  all: undefined,
  running: ACTIVE_STATUSES,
  declared: ['RESULTS_DECLARED'],
  cancelled: ['CANCELLED'],
};

export function electionQuery(segment: Segment, q: string, page: number): ElectionListQuery {
  return { status: SEGMENT_STATUS[segment], q: q.trim() || undefined, page, limit: 20 };
}

/**
 * Governance › Elections (spec 11.1): list with status chips, turnout and polling date; "New election" while no
 * other election is unfinished (BR-22-55, `409 ELECTION_ALREADY_ACTIVE`).
 */
export function ElectionsScreen() {
  const caps = useGovernanceCaps();
  const [segment, setSegment] = useState<Segment>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const load = useElectionList(electionQuery(segment, q, page));
  // One unfinished election at a time: look it up separately so the filter does not hide it.
  const active = useElectionList({ status: ACTIVE_STATUSES, limit: 1 });
  const running = active.data?.items.find(e => ACTIVE_STATUSES.includes(e.status)) ?? null;

  return (
    <Page>
      <PageHead
        title="Elections"
        sub="Managing committee elections: nominations, scrutiny, polling, count and results."
        actions={
          caps.elections.create && !running && !active.loading ? (
            <Link href="/admin/governance/elections/new" className={buttonClasses('primary', 'md')}>
              New election
            </Link>
          ) : undefined
        }
      />
      {running && caps.elections.create && (
        <div className="mb-3">
          <Alert tone="info">
            Only one election can run at a time.{' '}
            <Link href={electionHref(running.id)} className="font-semibold text-navy">
              Open {running.title}
            </Link>
          </Alert>
        </div>
      )}
      <div className="mb-1 max-w-[320px]">
        <Input
          label="Search"
          type="search"
          value={q}
          placeholder="Election title"
          onChange={e => (setQ(e.target.value), setPage(1))}
        />
      </div>
      <Segments
        label="Election status"
        options={SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <GovLoad
        load={load}
        isEmpty={d => d.items.length === 0}
        empty={{
          title: segment === 'all' && !q ? 'No elections yet' : 'Nothing here',
          text: 'Create an election to elect the managing committee with a returning officer.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Elections"
              head={['Election', 'Status', 'Seats', 'Polling', 'Turnout', 'Officer']}
            >
              {data.items.map(e => (
                <tr key={e.id} className={tr}>
                  <td data-label="Election" className={td}>
                    <Link href={electionHref(e.id)} className="font-semibold text-navy">
                      {e.title}
                    </Link>
                  </td>
                  <td data-label="Status" className={td}>
                    <StatusChip status={e.status} />
                    {e.isUnopposed && <span className="block text-[12.5px] text-muted">Unopposed</span>}
                  </td>
                  <td data-label="Seats" className={td}>
                    {e.totalSeats}
                  </td>
                  <td data-label="Polling" className={td}>
                    {e.pollingOpensAt ? istDateTime(e.pollingOpensAt) : '-'}
                  </td>
                  <td data-label="Turnout" className={td}>
                    {e.eligibleCount ? turnoutLabel(e.ballotsCast, e.eligibleCount) : '-'}
                  </td>
                  <td data-label="Officer" className={td}>
                    {e.returningOfficer?.name ?? '-'}
                  </td>
                </tr>
              ))}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of elections"
            />
          </>
        )}
      </GovLoad>
    </Page>
  );
}
