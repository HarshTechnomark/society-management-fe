'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { financialYearOfIST } from '@/lib/indiaDate';
import {
  MEETING_TYPES,
  type MeetingListQuery,
  type MeetingStatus,
  type MeetingType,
} from '@/types/governance';
import { MEETING_MODE_LABEL, MEETING_STATUS_CHIP, MEETING_TYPE_SHORT, MINUTES_STATUS_CHIP } from '../format';
import { useGovernanceCaps, useMeetingList } from '../hooks';
import { GovLoad, dateTime, meetingHref } from './parts';

export type MeetingSegment = 'all' | 'drafts' | 'upcoming' | 'live' | 'past' | 'cancelled';
export const MEETING_SEGMENTS: { key: MeetingSegment; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'drafts', label: 'Drafts' },
  { key: 'upcoming', label: 'Notice issued' },
  { key: 'live', label: 'In progress' },
  { key: 'past', label: 'Held' },
  { key: 'cancelled', label: 'Cancelled' },
];
const SEGMENT_STATUS: Record<MeetingSegment, MeetingStatus[] | undefined> = {
  all: undefined,
  drafts: ['DRAFT'],
  upcoming: ['PUBLISHED'],
  live: ['IN_PROGRESS'],
  past: ['CLOSED', 'ADJOURNED'],
  cancelled: ['CANCELLED'],
};

/** "2026-27" for a starting year. */
export const fyLabel = (start: number) => `${start}-${String((start + 1) % 100).padStart(2, '0')}`;

/** 8.2 GET /meetings query of the screen filters. */
export function meetingQuery(
  segment: MeetingSegment,
  type: MeetingType | '',
  fy: string,
  q: string,
  page: number,
): MeetingListQuery {
  return {
    status: SEGMENT_STATUS[segment],
    meetingType: type || undefined,
    financialYear: fy || undefined,
    q: q.trim() || undefined,
    page,
    limit: 20,
    sortBy: 'scheduledStartAt',
    sortOrder: 'desc',
  };
}

/**
 * Governance › Meetings (spec 11.1): status chips, type and financial year filters, search on number or title and
 * "New meeting". A row opens the meeting detail.
 */
export function MeetingsScreen() {
  const caps = useGovernanceCaps();
  const [segment, setSegment] = useState<MeetingSegment>('all');
  const [type, setType] = useState<MeetingType | ''>('');
  const [fy, setFy] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const load = useMeetingList(meetingQuery(segment, type, fy, q, page));
  const thisFy = financialYearOfIST();
  const filtered = segment !== 'all' || !!type || !!fy || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Meetings"
        sub="Committee, sub-committee and general meetings: notice, agenda, attendance, resolutions and minutes."
        actions={
          caps.meetings.create && (
            <Link href="/admin/governance/meetings/new" className={buttonClasses('primary', 'md')}>
              New meeting
            </Link>
          )
        }
      />
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[220px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Number or title"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label="Type"
            value={type}
            onChange={e => (setType(e.target.value as MeetingType | ''), setPage(1))}
            options={[
              { value: '', label: 'All types' },
              ...MEETING_TYPES.map(t => ({ value: t, label: MEETING_TYPE_SHORT[t] })),
            ]}
          />
        </div>
        <div className="min-w-[160px]">
          <Select
            label="Financial year"
            value={fy}
            onChange={e => (setFy(e.target.value), setPage(1))}
            options={[
              { value: '', label: 'All years' },
              ...[thisFy + 1, thisFy, thisFy - 1, thisFy - 2].map(y => ({
                value: fyLabel(y),
                label: fyLabel(y),
              })),
            ]}
          />
        </div>
      </div>
      <Segments
        label="Meeting status"
        options={MEETING_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <GovLoad
        load={load}
        feature="Meetings"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No meetings yet',
          text: filtered
            ? 'No meeting matches these filters.'
            : 'Schedule a committee meeting or the AGM to send the notice and keep the minutes.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Meetings" head={['Meeting', 'Type', 'Date', 'Status', 'Minutes']}>
              {data.items.map(m => {
                const [label, tone] = MEETING_STATUS_CHIP[m.status];
                const [ml, mt] = MINUTES_STATUS_CHIP[m.minutesStatus];
                return (
                  <tr key={m.id} className={tr}>
                    <td data-label="Meeting" className={td}>
                      <Link href={meetingHref(m.id)} className="block font-semibold text-navy">
                        {m.title}
                      </Link>
                      <span className="block text-[12.5px] text-muted">
                        {m.meetingNo ?? 'Draft, not numbered yet'} · {MEETING_MODE_LABEL[m.mode]}
                        {m.venue ? ` · ${m.venue}` : ''}
                      </span>
                    </td>
                    <td data-label="Type" className={td}>
                      {MEETING_TYPE_SHORT[m.meetingType]}
                      {m.parentMeetingId && (
                        <span className="block text-[12.5px] text-muted">Adjourned meeting</span>
                      )}
                    </td>
                    <td data-label="Date" className={td}>
                      {dateTime(m.scheduledStartAt)}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                    </td>
                    <td data-label="Minutes" className={td}>
                      {['CLOSED', 'ADJOURNED'].includes(m.status) ? <Chip tone={mt}>{ml}</Chip> : '-'}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of meetings"
            />
          </>
        )}
      </GovLoad>
    </Page>
  );
}
