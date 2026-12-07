'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import { POLL_STATUS_CHIP } from '../format';
import { useMyPolls } from '../hooks';
import { LoadError, Loading, Pager, Row, Segments, whenText } from './meShared';

type View = 'open' | 'past';
export const MY_POLL_STATUSES: Record<View, string> = {
  open: 'SCHEDULED,OPEN',
  // spec 8.6: `/me/polls` lists SCHEDULED, OPEN and recent CLOSED polls; CANCELLED is not a list filter there
  past: 'CLOSED,CLOSED_INVALID',
};

/** Resident app › Polls and votes (spec 11.2, 8.6): open and past polls I am on the roll of, with a voted badge. */
export function MyPollsScreen() {
  const [view, setView] = useState<View>('open');
  const [page, setPage] = useState(1);
  const list = useMyPolls({ status: MY_POLL_STATUSES[view], page, limit: 20 });
  const rows = list.data?.items ?? [];
  return (
    <Page>
      <PageHead
        title="Polls and votes"
        sub="Polls you can vote in. Your choice stays secret on anonymous polls."
      />
      <Segments
        label="Polls"
        value={view}
        onChange={v => {
          setView(v);
          setPage(1);
        }}
        items={[
          ['open', 'Open'],
          ['past', 'Past'],
        ]}
      />
      <Card>
        {list.loading && !list.data ? (
          <Loading />
        ) : list.error ? (
          <LoadError error={list.error} retry={list.reload} />
        ) : rows.length === 0 ? (
          <EmptyState
            title={view === 'open' ? 'No open polls' : 'No past polls'}
            text={
              view === 'open' ? 'Polls you can vote in show here.' : 'Closed polls show here for a while.'
            }
          />
        ) : (
          <>
            <ul className="-mx-3 divide-y divide-black/5" aria-label="Polls">
              {rows.map(p => (
                <Row key={p.id} href={`/resident/polls/${p.id}`}>
                  <span className="font-semibold">{p.title}</span>
                  <span className="text-[13px] text-muted">
                    {p.status === 'SCHEDULED'
                      ? `Opens ${whenText(p.opensAt)}`
                      : p.status === 'OPEN'
                        ? `Closes ${whenText(p.closesAt)}`
                        : `Closed ${whenText(p.closesAt)}`}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Chip tone={POLL_STATUS_CHIP[p.status][1]}>{POLL_STATUS_CHIP[p.status][0]}</Chip>
                    {p.pollKind === 'FORMAL' && <Chip tone="info">Formal</Chip>}
                    {p.isAnonymous && <Chip>Secret ballot</Chip>}
                    {p.hasVoted ? (
                      <Chip tone="ok">Voted</Chip>
                    ) : (
                      p.status === 'OPEN' && <Chip tone="gold">Not voted</Chip>
                    )}
                  </span>
                </Row>
              ))}
            </ul>
            <Pager page={page} totalPages={list.data?.pagination?.totalPages} onPage={setPage} />
          </>
        )}
      </Card>
    </Page>
  );
}
