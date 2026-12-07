'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { attendeesService } from '@/services/governance.meetings';
import type { Attendance, AttendanceMark, AttendanceMode, Attendee, MeetingDetail } from '@/types/governance';
import {
  ATTENDANCE_CHIP,
  ATTENDANCE_MODE_LABEL,
  CAPACITY_LABEL,
  PROXY_STATUS_CHIP,
  proxyPending,
} from '../format';
import { useAttendees, useGovernanceCaps } from '../hooks';
import { GovLoad, timeOf, useActions } from './parts';

type Filter = 'all' | Attendance;
const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Everyone' },
  { key: 'NOT_MARKED', label: 'Not marked' },
  { key: 'PRESENT', label: 'Present' },
  { key: 'ABSENT', label: 'Absent' },
  { key: 'APOLOGY', label: 'Apology' },
];

/**
 * Attendance can be marked while the meeting runs and corrected after it closes until the minutes are approved
 * (BR-22-13, then `409 MINUTES_LOCKED`).
 */
export const attendanceEditable = (m: Pick<MeetingDetail, 'status' | 'minutesStatus'>) =>
  m.status === 'IN_PROGRESS' ||
  ((m.status === 'CLOSED' || m.status === 'ADJOURNED') && m.minutesStatus !== 'APPROVED');

/**
 * The API answers the whole invitee list (README 3.1: no paging) and may ignore the filters, so the screen narrows the
 * rows itself as well: by mark or reply and by name or flat.
 */
export function narrow<T extends Pick<Attendee, 'attendance' | 'rsvp' | 'personName' | 'unitLabel'>>(
  rows: T[],
  f: { attendance?: Attendance; rsvp?: Attendee['rsvp']; q?: string },
): T[] {
  const q = f.q?.trim().toLowerCase();
  return rows.filter(
    a =>
      (!f.attendance || a.attendance === f.attendance) &&
      (!f.rsvp || a.rsvp === f.rsvp) &&
      (!q || a.personName.toLowerCase().includes(q) || (a.unitLabel ?? '').toLowerCase().includes(q)),
  );
}

/** 1-300 marks per call (8.3). */
export function marksOf(
  ids: number[],
  attendance: Attendance,
  mode: AttendanceMode | null,
): AttendanceMark[] {
  return ids.slice(0, 300).map(attendeeId => ({
    attendeeId,
    attendance,
    ...(attendance === 'PRESENT' && mode ? { attendanceMode: mode } : {}),
  }));
}

/**
 * The attendance list with bulk marking (Run meeting and the Attendance tab, spec 11.1): filter by mark, search,
 * pick rows, mark Present (in person or online), Absent, Apology or clear; a proxy waiting for checking is verified
 * or rejected with a reason (BR-22-21). `onMarked` lets the run screen refresh the quorum meter.
 */
export function AttendancePanel({ meeting, onMarked }: { meeting: MeetingDetail; onMarked?: () => void }) {
  const caps = useGovernanceCaps();
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<number[]>([]);
  const [mode, setMode] = useState<AttendanceMode>(meeting.mode === 'ONLINE' ? 'ONLINE' : 'IN_PERSON');
  const [rejecting, setRejecting] = useState<Attendee | null>(null);
  const query = { attendance: filter === 'all' ? undefined : filter, q: q.trim() || undefined };
  const load = useAttendees(meeting.id, { ...query, page, limit: 100 });
  const rows = (d: { items: Attendee[] }) => narrow(d.items, query);
  const after = () => {
    load.reload();
    onMarked?.();
  };
  const act = useActions(after);
  const editable = caps.meetings.attendance && attendanceEditable(meeting);
  const mark = (ids: number[], a: Attendance) =>
    act.run(
      'mark',
      () => attendeesService.mark(meeting.id, marksOf(ids, a, mode)),
      () => {
        setPicked([]);
        const n = Math.min(ids.length, 300);
        return `${n} ${n === 1 ? 'person' : 'people'} marked ${ATTENDANCE_CHIP[a][0].toLowerCase()}.`;
      },
    );

  return (
    <div>
      {act.banner}
      {meeting.minutesStatus === 'APPROVED' && (
        <p className="mb-3 text-[13px] text-muted">The minutes are approved, so attendance is read-only.</p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[200px]">
          <Input
            label="Search"
            type="search"
            value={q}
            placeholder="Name or flat"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        {editable && meeting.mode !== 'IN_PERSON' && (
          <div className="min-w-[160px]">
            <Select
              label="Present as"
              value={mode}
              onChange={e => setMode(e.target.value as AttendanceMode)}
              options={[
                { value: 'IN_PERSON', label: 'In person' },
                { value: 'ONLINE', label: 'Online' },
              ]}
            />
          </div>
        )}
      </div>
      <Segments
        label="Attendance"
        options={FILTERS}
        value={filter}
        onChange={k => (setFilter(k), setPage(1), setPicked([]))}
      />
      <GovLoad
        load={load}
        feature="Attendance"
        isEmpty={d => rows(d).length === 0}
        empty={{ title: 'Nobody here', text: 'No invitee matches this filter.' }}
      >
        {data => {
          const list = rows(data);
          const ids = list.map(a => a.id);
          const all = ids.length > 0 && ids.every(id => picked.includes(id));
          return (
            <>
              {editable && (
                <div
                  role="toolbar"
                  aria-label="Mark attendance"
                  className="mb-2 flex flex-wrap items-center gap-2 rounded-[14px] bg-white/60 p-2"
                >
                  <label className="flex items-center gap-2 text-[13.5px]">
                    <input
                      type="checkbox"
                      className="h-[18px] w-[18px] accent-[#143041]"
                      checked={all}
                      onChange={e => setPicked(e.target.checked ? ids : [])}
                    />
                    Select all on this page
                  </label>
                  <span className="text-[13px] text-muted">{picked.length} selected</span>
                  <span className="ml-auto flex flex-wrap gap-1.5">
                    <Button
                      size="sm"
                      disabled={!picked.length}
                      loading={act.busy === 'mark'}
                      onClick={() => mark(picked, 'PRESENT')}
                    >
                      Present
                    </Button>
                    <Button
                      size="sm"
                      variant="glass"
                      disabled={!picked.length || !!act.busy}
                      onClick={() => mark(picked, 'ABSENT')}
                    >
                      Absent
                    </Button>
                    <Button
                      size="sm"
                      variant="glass"
                      disabled={!picked.length || !!act.busy}
                      onClick={() => mark(picked, 'APOLOGY')}
                    >
                      Apology
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={!picked.length || !!act.busy}
                      onClick={() => mark(picked, 'NOT_MARKED')}
                    >
                      Clear
                    </Button>
                  </span>
                </div>
              )}
              <Table
                cards
                caption="Attendance"
                head={[editable ? 'Pick' : '', 'Person', 'Flat', 'Attendance', 'Proxy']}
              >
                {list.map(a => {
                  const [al, at] = ATTENDANCE_CHIP[a.attendance];
                  const [pl, pt] = PROXY_STATUS_CHIP[a.proxy.status];
                  return (
                    <tr key={a.id} className={tr}>
                      <td data-label="Pick" className={td}>
                        {editable && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${a.personName}`}
                            className="h-[18px] w-[18px] accent-[#143041]"
                            checked={picked.includes(a.id)}
                            onChange={e =>
                              setPicked(p => (e.target.checked ? [...p, a.id] : p.filter(x => x !== a.id)))
                            }
                          />
                        )}
                      </td>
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
                      <td data-label="Attendance" className={td}>
                        <Chip tone={at}>{al}</Chip>
                        {a.attendance === 'PRESENT' && (
                          <span className="block text-[12.5px] text-muted">
                            {a.attendanceMode ? ATTENDANCE_MODE_LABEL[a.attendanceMode] : ''}
                            {a.checkedInAt ? ` · ${timeOf(a.checkedInAt)}` : ''}
                            {a.attendanceSource === 'QR' ? ' · QR' : ''}
                          </span>
                        )}
                        {editable && a.attendance !== 'PRESENT' && (
                          <Button
                            size="xs"
                            variant="glass"
                            className="mt-1"
                            disabled={!!act.busy}
                            aria-label={`Mark ${a.personName} present`}
                            onClick={() => mark([a.id], 'PRESENT')}
                          >
                            Present
                          </Button>
                        )}
                      </td>
                      <td data-label="Proxy" className={td}>
                        {a.proxy.status === 'NONE' ? (
                          '-'
                        ) : (
                          <>
                            <Chip tone={pt}>{pl}</Chip>
                            {a.proxy.holderName && (
                              <span className="block text-[12.5px] text-muted">
                                Held by {a.proxy.holderName}
                              </span>
                            )}
                            {a.proxy.rejectReason && (
                              <span className="block text-[12.5px] text-muted">{a.proxy.rejectReason}</span>
                            )}
                            {proxyPending(a.proxy.status) && caps.meetings.proxyVerify && (
                              <span className="mt-1 flex gap-1">
                                <Button
                                  size="xs"
                                  loading={act.busy === `verify-${a.id}`}
                                  onClick={() =>
                                    act.run(
                                      `verify-${a.id}`,
                                      () =>
                                        attendeesService.verifyProxy(meeting.id, a.id, {
                                          decision: 'APPROVE',
                                        }),
                                      'Proxy verified.',
                                    )
                                  }
                                >
                                  Verify
                                </Button>
                                <Button size="xs" variant="danger-soft" onClick={() => setRejecting(a)}>
                                  Reject
                                </Button>
                              </span>
                            )}
                          </>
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
          );
        }}
      </GovLoad>
      <ConfirmReason
        open={!!rejecting}
        title="Reject this proxy"
        description={rejecting ? `${rejecting.personName} is told the reason.` : undefined}
        confirmLabel="Reject proxy"
        minLength={10}
        maxLength={300}
        onCancel={() => setRejecting(null)}
        onConfirm={async reason => {
          const a = rejecting!;
          setRejecting(null);
          await act.run(
            `verify-${a.id}`,
            () => attendeesService.verifyProxy(meeting.id, a.id, { decision: 'REJECT', reason }),
            'Proxy rejected.',
          );
        }}
      />
    </div>
  );
}
