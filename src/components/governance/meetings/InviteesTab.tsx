'use client';
import { useState } from 'react';
import { FormDialog, Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { attendeesService } from '@/services/governance.meetings';
import type { AttendeeCapacity, Attendee, AttendeesAddResult, MeetingDetail, Rsvp } from '@/types/governance';
import { CAPACITY_LABEL, RSVP_CHIP, governanceError } from '../format';
import { useAttendees, useGovernanceCaps } from '../hooks';
import { narrow } from './AttendancePanel';
import { GovLoad, MemberSearch, Stat, dateTime, useActions, type MemberPick } from './parts';

type Filter = 'all' | Rsvp;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Everyone' },
  { key: 'YES', label: 'Attending' },
  { key: 'MAYBE', label: 'Maybe' },
  { key: 'NO', label: 'Not attending' },
  { key: 'PENDING', label: 'No reply' },
];

/** Invitees can change until the meeting starts. */
export const inviteesOpen = (m: Pick<MeetingDetail, 'status'>) =>
  m.status === 'DRAFT' || m.status === 'PUBLISHED';
/** Hand-added rows (custom scope, or guests without a vote) can be removed. */
export const removable = (m: Pick<MeetingDetail, 'inviteeScope'>, a: Pick<Attendee, 'hasVote'>) =>
  m.inviteeScope === 'CUSTOM' || !a.hasVote;

const SKIP_REASON: Record<string, string> = {
  ALREADY_INVITED: 'already invited',
  NOT_A_MEMBER: 'not an active member',
};
/** "2 invitees added." plus the people the server skipped and why. */
export function addedMessage(r: AttendeesAddResult, picked: MemberPick[]): string {
  const n = r.added.length;
  const head = `${n} invitee${n === 1 ? '' : 's'} added.`;
  if (!r.skipped.length) return head;
  const who = r.skipped.map(x => {
    const name = picked.find(p => p.userId === x.userId)?.name ?? `Member ${x.userId}`;
    return `${name} (${SKIP_REASON[x.reason] ?? x.reason.toLowerCase().replace(/_/g, ' ')})`;
  });
  return `${head} Not added: ${who.join(', ')}.`;
}

function AddDialog({
  meeting,
  onClose,
  onDone,
}: {
  meeting: MeetingDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const [people, setPeople] = useState<MemberPick[]>([]);
  const [capacity, setCapacity] = useState<AttendeeCapacity>('INVITEE');
  return (
    <FormDialog
      title="Add invitees"
      description="Guests such as the auditor attend without a vote and never count for quorum."
      submitLabel="Add"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (!people.length) return { error: 'Pick at least one member.' };
        try {
          const r = await attendeesService.add(meeting.id, {
            userIds: people.map(p => p.userId),
            capacity,
          });
          return { message: addedMessage(r, people) };
        } catch (e) {
          return { error: governanceError(e) };
        }
      }}
    >
      <Select
        label="Attends as"
        value={capacity}
        onChange={e => setCapacity(e.target.value as AttendeeCapacity)}
        options={[
          { value: 'INVITEE', label: CAPACITY_LABEL.INVITEE },
          { value: 'AUDITOR', label: CAPACITY_LABEL.AUDITOR },
        ]}
      />
      <MemberSearch
        meetingId={meeting.id}
        exclude={people.map(p => p.userId)}
        onPick={m => people.length < 100 && setPeople(p => [...p, m])}
      />
      {people.length > 0 && (
        <ul aria-label="Members to add" className="flex flex-wrap gap-2">
          {people.map(p => (
            <li
              key={p.userId}
              className="flex items-center gap-1 rounded-full bg-white/70 py-1 pl-3 pr-1 text-[13px]"
            >
              {p.name}
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                className="rounded-full px-2 text-muted hover:bg-black/5"
                onClick={() => setPeople(x => x.filter(y => y.userId !== p.userId))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </FormDialog>
  );
}

/** Meeting detail › Invitees (spec 11.1): RSVP counts, the invitee list by reply, add and remove hand-added invitees. */
export function InviteesTab({ meeting, onChanged }: { meeting: MeetingDetail; onChanged: () => void }) {
  const caps = useGovernanceCaps();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Attendee | null>(null);
  const query = { rsvp: filter === 'all' ? undefined : filter, q: q.trim() || undefined };
  const load = useAttendees(meeting.id, { ...query, page, limit: 50 });
  const rows = (d: { items: Attendee[] }) => narrow(d.items, query);
  const after = () => (load.reload(), onChanged());
  const act = useActions(after);
  const canChange = caps.meetings.invitees && inviteesOpen(meeting);
  const c = meeting.rsvpCounts;

  return (
    <div>
      {act.banner}
      <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Replies">
        <Stat label="Attending" value={c.YES} />
        <Stat label="Maybe" value={c.MAYBE} />
        <Stat label="Not attending" value={c.NO} />
        <Stat label="No reply" value={c.PENDING} />
      </div>
      {meeting.status === 'DRAFT' && meeting.inviteeScope !== 'CUSTOM' && (
        <p className="mb-3 text-[13px] text-muted">
          {meeting.inviteeScope === 'COMMITTEE' ? 'The seated committee' : 'Every member'} is added when the
          notice is issued.
        </p>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-[200px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Name or flat"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        {canChange && (
          <div className="pb-4">
            <Button size="sm" onClick={() => setAdding(true)}>
              Add invitees
            </Button>
          </div>
        )}
      </div>
      <Segments label="Reply" options={FILTERS} value={filter} onChange={k => (setFilter(k), setPage(1))} />
      <GovLoad
        load={load}
        feature="Invitees"
        isEmpty={d => rows(d).length === 0}
        empty={{
          title: 'No invitees here',
          text: filter === 'all' ? 'Nobody is invited yet.' : 'Nobody gave this reply.',
        }}
      >
        {data => (
          <>
            <Table cards caption="Invitees" head={['Person', 'Flat', 'Reply', '']}>
              {rows(data).map(a => {
                const [rl, rt] = RSVP_CHIP[a.rsvp];
                return (
                  <tr key={a.id} className={tr}>
                    <td data-label="Person" className={td}>
                      <span className="block font-semibold">{a.personName}</span>
                      <span className="block text-[12.5px] text-muted">
                        {CAPACITY_LABEL[a.capacity]}
                        {a.hasVote ? '' : ' · no vote'}
                      </span>
                    </td>
                    <td data-label="Flat" className={td}>
                      {a.unitLabel ?? '-'}
                    </td>
                    <td data-label="Reply" className={td}>
                      <Chip tone={rt}>{rl}</Chip>
                      {a.rsvpAt && (
                        <span className="block text-[12.5px] text-muted">{dateTime(a.rsvpAt)}</span>
                      )}
                    </td>
                    <td data-label="" className={td}>
                      {canChange && removable(meeting, a) && (
                        <Button size="xs" variant="danger-soft" onClick={() => setRemoving(a)}>
                          Remove
                        </Button>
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
              label="Pages of invitees"
            />
          </>
        )}
      </GovLoad>
      {adding && (
        <AddDialog
          meeting={meeting}
          onClose={() => setAdding(false)}
          onDone={() => (setAdding(false), after())}
        />
      )}
      <Modal
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove this invitee?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setRemoving(null)}>
              Keep
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                const a = removing!;
                setRemoving(null);
                await act.run(
                  'remove',
                  () => attendeesService.remove(meeting.id, a.id),
                  `${a.personName} removed.`,
                );
              }}
            >
              Remove
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{removing?.personName}</p>
      </Modal>
    </div>
  );
}
