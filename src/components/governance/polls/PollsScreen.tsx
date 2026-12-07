'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { pollsService } from '@/services/governance.polls';
import type { PollKind, PollListQuery, PollStatus } from '@/types/governance';
import {
  AUDIENCE_LABEL,
  POLL_OUTCOME_CHIP,
  POLL_STATUS_CHIP,
  plainGovernanceError,
  turnoutLabel,
} from '../format';
import { useGovernanceCaps } from '../hooks';
import { istDateTime } from './pollForm';

export type PollSegment = 'all' | 'drafts' | 'scheduled' | 'open' | 'closed' | 'cancelled';
export const POLL_SEGMENTS: { key: PollSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'open', label: 'Open' },
  { key: 'closed', label: 'Closed' },
  { key: 'cancelled', label: 'Cancelled' },
];
const SEGMENT_STATUS: Record<PollSegment, PollStatus[] | undefined> = {
  all: undefined,
  drafts: ['DRAFT'],
  scheduled: ['SCHEDULED'],
  open: ['OPEN'],
  closed: ['CLOSED', 'CLOSED_INVALID'],
  cancelled: ['CANCELLED'],
};

export const POLLS_HREF = '/admin/governance/polls';
export const pollHref = (id: number) => `${POLLS_HREF}/${id}`;

/** 8.6 list query of a segment, kind, search and page. */
export function pollQuery(segment: PollSegment, kind: PollKind | '', q: string, page: number): PollListQuery {
  return {
    status: SEGMENT_STATUS[segment],
    pollKind: kind || undefined,
    q: q.trim() || undefined,
    page,
    limit: 20,
  };
}

/** Turnout exists once the roll is frozen (the poll opened). */
export const hasTurnout = (s: PollStatus) => s === 'OPEN' || s === 'CLOSED' || s === 'CLOSED_INVALID';

/**
 * Governance › Polls (spec 11.1): status segments, kind filter (informal / formal), search, turnout of open and
 * closed polls, outcome, "New poll" for `governance.polls.create`. A row opens the poll.
 */
export function PollsScreen() {
  const caps = useGovernanceCaps();
  const [segment, setSegment] = useState<PollSegment>('all');
  const [kind, setKind] = useState<PollKind | ''>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = pollQuery(segment, kind, q, page);
  const load = useLoad(
    () =>
      pollsService.list(query).catch(e => {
        throw plainGovernanceError(e);
      }),
    JSON.stringify(query),
  );
  const filtered = segment !== 'all' || !!kind || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Polls"
        sub="Ask owners, residents or the committee. Results follow the visibility you choose; nobody sees a tally before close unless results are live."
        actions={
          caps.polls.create ? (
            <Link href={`${POLLS_HREF}/new`} className={buttonClasses('primary', 'md')}>
              New poll
            </Link>
          ) : undefined
        }
      />
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[220px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Poll title"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label="Kind"
            value={kind}
            onChange={e => (setKind(e.target.value as PollKind | ''), setPage(1))}
            options={[
              { value: '', label: 'All kinds' },
              { value: 'INFORMAL', label: 'Informal' },
              { value: 'FORMAL', label: 'Formal (sealed)' },
            ]}
          />
        </div>
      </div>
      <Segments
        label="Poll status"
        options={POLL_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Polls"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No polls yet',
          text: filtered
            ? 'No poll matches these filters.'
            : 'Create a poll to ask owners or residents a question.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Polls" head={['Poll', 'Status', 'Voting window', 'Turnout', 'Outcome']}>
              {data.items.map(p => {
                const [label, tone] = POLL_STATUS_CHIP[p.status];
                return (
                  <tr key={p.id} className={tr}>
                    <td data-label="Poll" className={td}>
                      <Link href={pollHref(p.id)} className="block font-semibold text-navy">
                        {p.title}
                      </Link>
                      <span className="block text-[12.5px] text-muted">
                        {AUDIENCE_LABEL[p.audience]} ·{' '}
                        {p.voteBasis === 'UNIT' ? 'one vote per flat' : 'one vote per member'}
                        {p.meetingId ? ' · AGM item' : ''}
                      </span>
                    </td>
                    <td data-label="Status" className={td}>
                      <span className="flex flex-wrap gap-1">
                        <Chip tone={tone}>{label}</Chip>
                        {p.pollKind === 'FORMAL' && <Chip tone="gold">Formal</Chip>}
                        {p.isAnonymous && <Chip tone="neutral">Anonymous</Chip>}
                      </span>
                    </td>
                    <td data-label="Voting window" className={td}>
                      <span className="block">{istDateTime(p.opensAt)}</span>
                      <span className="block text-[12.5px] text-muted">to {istDateTime(p.closesAt)}</span>
                    </td>
                    <td data-label="Turnout" className={td}>
                      {hasTurnout(p.status) ? turnoutLabel(p.ballotsCast, p.eligibleCount) : '-'}
                    </td>
                    <td data-label="Outcome" className={td}>
                      {p.outcome && p.outcome !== 'NO_RULE' ? (
                        <Chip tone={POLL_OUTCOME_CHIP[p.outcome][1]}>{POLL_OUTCOME_CHIP[p.outcome][0]}</Chip>
                      ) : (
                        '-'
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of polls"
            />
          </>
        )}
      </LoadState>
    </Page>
  );
}
