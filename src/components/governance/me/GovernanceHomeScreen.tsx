'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Chip } from '@/components/ui/Chip';
import type { GovernanceHome } from '@/types/governance';
import {
  ACTION_STATUS_CHIP,
  ELECTION_STATUS_CHIP,
  MEETING_MODE_LABEL,
  MEETING_TYPE_SHORT,
  RESOLUTION_STATUS_CHIP,
  RSVP_CHIP,
} from '../format';
import { useGovernanceHome } from '../hooks';
import { BlockError, LoadError, Loading, Row, dayText, whenText } from './meShared';

type Key = Exclude<keyof GovernanceHome, 'blockErrors'>;

/** One home block: its own error (8.8, a block fails alone), empty text or rows, and a "See all" link. */
function Block({
  title,
  k,
  home,
  empty,
  more,
  children,
}: {
  title: string;
  k: Key;
  home: GovernanceHome;
  empty: string;
  more?: string;
  children: ReactNode;
}) {
  const code = home.blockErrors[k];
  const value = home[k];
  const none = value == null || (Array.isArray(value) && value.length === 0);
  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[17px] font-bold">{title}</h2>
        {more && !code && (
          <Link href={more} className="text-[13.5px] font-semibold text-navy hover:underline">
            See all
          </Link>
        )}
      </div>
      <div aria-label={title} role="region">
        {code ? (
          <BlockError code={code} />
        ) : none ? (
          <p className="py-3 text-[14px] text-muted">{empty}</p>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}

/**
 * Resident app › Governance (spec 11.2, 8.8): upcoming meetings with my RSVP, open polls, the election status and
 * its next deadline, the latest resolutions and my action items. Each block has its own empty and error state.
 */
export function GovernanceHomeScreen() {
  const home = useGovernanceHome();
  const h = home.data;
  return (
    <Page>
      <PageHead title="Governance" sub="Meetings, polls and elections of your society." />
      {home.loading && !h ? (
        <Loading />
      ) : home.error ? (
        <LoadError error={home.error} retry={home.reload} />
      ) : !h ? (
        <EmptyState title="Nothing here yet" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <Block
            title="Upcoming meetings"
            k="upcomingMeetings"
            home={h}
            empty="No meetings are scheduled."
            more="/resident/meetings"
          >
            <ul className="-mx-3">
              {h.upcomingMeetings?.map(m => (
                <Row key={m.id} href={`/resident/meetings/${m.id}`}>
                  <span className="font-semibold">{m.title}</span>
                  <span className="text-[13px] text-muted">
                    {MEETING_TYPE_SHORT[m.meetingType]} · {MEETING_MODE_LABEL[m.mode]} ·{' '}
                    {whenText(m.scheduledStartAt)}
                  </span>
                  <span>
                    <Chip tone={RSVP_CHIP[m.myRsvp][1]}>{RSVP_CHIP[m.myRsvp][0]}</Chip>
                  </span>
                </Row>
              ))}
            </ul>
          </Block>

          <Block title="Open polls" k="openPolls" home={h} empty="No polls are open." more="/resident/polls">
            <ul className="-mx-3">
              {h.openPolls?.map(p => (
                <Row key={p.id} href={`/resident/polls/${p.id}`}>
                  <span className="font-semibold">{p.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    {p.closesAt && <>Closes {whenText(p.closesAt)}</>}
                    {p.hasVoted ? <Chip tone="ok">Voted</Chip> : <Chip tone="gold">Vote now</Chip>}
                  </span>
                </Row>
              ))}
            </ul>
          </Block>

          <Block
            title="Election"
            k="election"
            home={h}
            empty="No election is running."
            more="/resident/elections"
          >
            {h.election && (
              <ul className="-mx-3">
                <Row href={`/resident/elections/${h.election.id}`}>
                  <span className="font-semibold">{h.election.title}</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <Chip tone={ELECTION_STATUS_CHIP[h.election.status][1]}>
                      {ELECTION_STATUS_CHIP[h.election.status][0]}
                    </Chip>
                    {h.election.hasVoted ? (
                      <Chip tone="ok">Voted</Chip>
                    ) : h.election.canVote ? (
                      <Chip tone="gold">Vote now</Chip>
                    ) : null}
                  </span>
                  {h.election.nextDeadlineAt && (
                    <span className="text-[13px] text-muted">
                      Next deadline {whenText(h.election.nextDeadlineAt)}
                    </span>
                  )}
                </Row>
              </ul>
            )}
          </Block>

          <Block
            title="Latest resolutions"
            k="latestResolutions"
            home={h}
            empty="No resolutions to show yet."
          >
            <ul className="divide-y divide-black/5">
              {h.latestResolutions?.map(r => (
                <li key={r.resolutionNo} className="py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold">{r.resolutionNo}</span>
                    <Chip tone={RESOLUTION_STATUS_CHIP[r.status][1]}>
                      {RESOLUTION_STATUS_CHIP[r.status][0]}
                    </Chip>
                    <span className="text-[12.5px] text-muted">{dayText(r.decidedAt)}</span>
                  </div>
                  <p className="mt-1 text-[14px]">{r.text}</p>
                </li>
              ))}
            </ul>
          </Block>

          <Block title="My action items" k="myActionItems" home={h} empty="You have no open action items.">
            <ul className="divide-y divide-black/5">
              {h.myActionItems?.map(a => (
                <li key={a.id} className="py-2.5">
                  <p className="font-semibold">{a.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    Due {dayText(a.dueDate)}
                    <Chip tone={ACTION_STATUS_CHIP[a.status][1]}>{ACTION_STATUS_CHIP[a.status][0]}</Chip>
                    {a.isOverdue && <Chip tone="bad">Overdue</Chip>}
                  </div>
                </li>
              ))}
            </ul>
          </Block>
        </div>
      )}
    </Page>
  );
}
