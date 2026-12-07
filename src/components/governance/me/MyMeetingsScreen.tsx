'use client';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import {
  ATTENDANCE_CHIP,
  MEETING_MODE_LABEL,
  MEETING_STATUS_CHIP,
  MEETING_TYPE_SHORT,
  RSVP_CHIP,
} from '../format';
import { useMyMeetings } from '../hooks';
import { LoadError, Loading, Pager, Row, Segments, whenText } from './meShared';

type View = 'upcoming' | 'past';
/** Status lists of the two views (comma list filter of 8.2). */
export const MY_MEETING_STATUSES: Record<View, string> = {
  upcoming: 'PUBLISHED,IN_PROGRESS',
  past: 'CLOSED,ADJOURNED,CANCELLED',
};

/** Resident app › Meetings (spec 11.2): upcoming and past meetings I am invited to, with my RSVP. */
export function MyMeetingsScreen() {
  const [view, setView] = useState<View>('upcoming');
  const [page, setPage] = useState(1);
  const list = useMyMeetings({ status: MY_MEETING_STATUSES[view], page, limit: 20 });
  const rows = list.data?.items ?? [];
  return (
    <Page>
      <PageHead title="Meetings" sub="General body and committee meetings you are invited to." />
      <Segments
        label="Meetings"
        value={view}
        onChange={v => {
          setView(v);
          setPage(1);
        }}
        items={[
          ['upcoming', 'Upcoming'],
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
            title={view === 'upcoming' ? 'No upcoming meetings' : 'No past meetings'}
            text={
              view === 'upcoming'
                ? 'Meetings show here once the notice is issued.'
                : 'Meetings you were invited to show here after they end.'
            }
          />
        ) : (
          <>
            <ul className="-mx-3 divide-y divide-black/5" aria-label="Meetings">
              {rows.map(m => (
                <Row key={m.id} href={`/resident/meetings/${m.id}`}>
                  <span className="font-semibold">{m.title}</span>
                  <span className="text-[13px] text-muted">
                    {MEETING_TYPE_SHORT[m.meetingType]} · {MEETING_MODE_LABEL[m.mode]} ·{' '}
                    {whenText(m.scheduledStartAt)}
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Chip tone={MEETING_STATUS_CHIP[m.status][1]}>{MEETING_STATUS_CHIP[m.status][0]}</Chip>
                    {view === 'upcoming' ? (
                      <Chip tone={RSVP_CHIP[m.myRsvp][1]}>{RSVP_CHIP[m.myRsvp][0]}</Chip>
                    ) : (
                      m.myAttendance !== 'NOT_MARKED' && (
                        <Chip tone={ATTENDANCE_CHIP[m.myAttendance][1]}>
                          {ATTENDANCE_CHIP[m.myAttendance][0]}
                        </Chip>
                      )
                    )}
                    {m.minutesAvailable && <Chip tone="ok">Minutes available</Chip>}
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
