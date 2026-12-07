'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import { ELECTION_STATUS_CHIP } from '../format';
import { useMyElections } from '../hooks';
import { LoadError, Loading, Pager, Row, whenText } from './meShared';

/** Resident app › Elections (spec 11.2, 8.7): elections I am on the roll of, with the next deadline. */
export function MyElectionsScreen() {
  const [page, setPage] = useState(1);
  const list = useMyElections({ page, limit: 20 });
  const rows = list.data?.items ?? [];
  return (
    <Page>
      <PageHead title="Elections" sub="Managing committee elections of your society." />
      <Card>
        {list.loading && !list.data ? (
          <Loading />
        ) : list.error ? (
          <LoadError error={list.error} retry={list.reload} />
        ) : rows.length === 0 ? (
          <EmptyState title="No elections" text="Elections you can take part in show here once announced." />
        ) : (
          <>
            <ul className="-mx-3 divide-y divide-black/5" aria-label="Elections">
              {rows.map(e => (
                <Row key={e.id} href={`/resident/elections/${e.id}`}>
                  <span className="font-semibold">{e.title}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <Chip tone={ELECTION_STATUS_CHIP[e.status][1]}>{ELECTION_STATUS_CHIP[e.status][0]}</Chip>
                    {e.hasVoted ? (
                      <Chip tone="ok">Voted</Chip>
                    ) : (
                      e.canVote && <Chip tone="gold">Vote now</Chip>
                    )}
                  </span>
                  {e.nextDeadlineAt && (
                    <span className="text-[13px] text-muted">Next deadline {whenText(e.nextDeadlineAt)}</span>
                  )}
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
