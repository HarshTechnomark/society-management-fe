'use client';
import { useState } from 'react';
import { Pager, useServerList } from '@/components/billing/useServerList';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { useMe } from '@/lib/auth';
import { leaveService } from '@/services/staff.roster';
import type { Leave, LeaveStatus, PersonType } from '@/types/staff';
import { LEAVE_STATUS_CHIP, LEAVE_TYPE_LABEL, affectedText, staffError } from '../format';
import { useStaffCaps } from '../hooks';
import { dateLabel, todayIST } from '../roster/time';
import { AddLeaveDialog, DecideLeaveDialog } from './LeaveDialogs';

type Scope = 'PENDING' | 'APPROVED' | 'ALL';
const STATUSES: Record<Scope, LeaveStatus[] | undefined> = {
  PENDING: ['PENDING'],
  APPROVED: ['APPROVED'],
  ALL: undefined,
};
type Action = { kind: 'add' } | { kind: 'approve' | 'reject' | 'cancel'; leave: Leave };

const VIA_LABEL = { WORK_APP: 'staff app', ADMIN: 'admin', RESIDENT: 'resident' } as const;

/** Who may still cancel (6.5, BR-20-43 admin at any time; BR-20-37 help absences while `toDate` ≥ today). */
const cancellable = (l: Leave, today: string) =>
  l.leaveStatus === 'PENDING' ||
  (l.leaveStatus === 'APPROVED' && (l.personType === 'STAFF' || l.leaveTo >= today));

/**
 * Admin › Staff › Leave (spec 11.1, 8.18, 6.5): segments Pending, Approved, All; staff leave or help absences;
 * cards with dates, days and affected shifts; Approve, Reject (note), Cancel (reason), Add leave.
 */
export function LeaveTab() {
  const caps = useStaffCaps();
  const canEdit = caps.leave.edit;
  const toast = useToast();
  const { me } = useMe(false);
  const myId = me?.user.id ?? null;
  const today = todayIST();
  const [scope, setScope] = useState<Scope>('PENDING');
  const [personType, setPersonType] = useState<PersonType>('STAFF');
  const [action, setAction] = useState<Action | null>(null);
  const list = useServerList(
    page =>
      leaveService
        .list({
          leaveStatus: STATUSES[scope],
          personType,
          sortBy: scope === 'PENDING' ? 'leaveFrom' : 'createdAt',
          sortOrder: scope === 'PENDING' ? 'asc' : 'desc',
          page,
          limit: 20,
        })
        .then(r => ({ items: r.items, pagination: r.pagination ?? null })),
    `${scope}:${personType}`,
  );
  /** BR-20-42 maker-checker: the requester never decides (the server still answers MAKER_CHECKER_VIOLATION). */
  const mine = (l: Leave) => myId !== null && l.requestedByUserId === myId;
  /** The staff member never decides their own leave either. */
  const ownLeave = (l: Leave) => myId !== null && l.staffUserId === myId;
  const blocked = (l: Leave) => mine(l) || ownLeave(l);
  const close = () => setAction(null);
  const done = () => {
    setAction(null);
    list.reload();
  };

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap gap-3">
          <Segments
            label="Leave status"
            value={scope}
            onChange={setScope}
            options={[
              { key: 'PENDING', label: 'Pending' },
              { key: 'APPROVED', label: 'Approved' },
              { key: 'ALL', label: 'All' },
            ]}
          />
          <Segments
            label="Whose leave"
            value={personType}
            onChange={setPersonType}
            options={[
              { key: 'STAFF', label: 'Society staff' },
              { key: 'HELP', label: 'Help absences' },
            ]}
          />
        </div>
        {canEdit && (
          <Button size="sm" onClick={() => setAction({ kind: 'add' })}>
            Add leave
          </Button>
        )}
      </div>

      {list.error ? (
        <ErrorState
          error={list.error}
          action={
            <Button size="sm" onClick={list.reload}>
              Try again
            </Button>
          }
        />
      ) : list.loading ? (
        <div aria-busy="true" aria-label="Loading">
          {[0, 1, 2].map(i => (
            <div key={i} className="skeleton mb-3 h-24 w-full" />
          ))}
        </div>
      ) : list.rows.length === 0 ? (
        <EmptyState
          title={scope === 'PENDING' ? 'No leave waiting for a decision' : 'No leave here'}
          text={
            personType === 'STAFF'
              ? 'Staff ask for leave in the staff app, or add it here.'
              : 'Residents and admins tell when a help is away.'
          }
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2" aria-label="Leave">
          {list.rows.map(l => {
            const [label, tone] = LEAVE_STATUS_CHIP[l.leaveStatus];
            const oneDay = l.leaveFrom === l.leaveTo;
            return (
              <li
                key={l.id}
                data-testid={`leave-${l.id}`}
                className="rounded-[18px] border border-white/80 bg-white/60 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[15px] font-semibold">{l.name}</p>
                    <p className="text-[13px] text-muted">{LEAVE_TYPE_LABEL[l.leaveType]}</p>
                  </div>
                  <Chip tone={tone}>{label}</Chip>
                </div>
                <p className="mt-2 text-[14px]">
                  {dateLabel(l.leaveFrom)}
                  {oneDay ? '' : ` to ${dateLabel(l.leaveTo)}`}
                  {l.isHalfDay ? ' (half day)' : ''} · {l.leaveDays} {l.leaveDays === '1.0' ? 'day' : 'days'}
                </p>
                {l.personType === 'STAFF' && (
                  <p className="text-[13px] text-muted">{affectedText(l.leaveStatus, l.affectedShifts)}</p>
                )}
                {l.leaveReason && <p className="mt-1 text-[13.5px]">“{l.leaveReason}”</p>}
                <p className="mt-1 text-[12.5px] text-muted">
                  {[
                    l.requestedByName && `Asked by ${l.requestedByName}`,
                    l.requestedVia && `via ${VIA_LABEL[l.requestedVia]}`,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  {l.decidedByName &&
                    ` · ${l.leaveStatus === 'REJECTED' ? 'Rejected' : l.leaveStatus === 'CANCELLED' ? 'Cancelled' : 'Decided'} by ${l.decidedByName}`}
                  {l.decisionNote && `: ${l.decisionNote}`}
                </p>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {l.leaveStatus === 'PENDING' && l.personType === 'STAFF' && blocked(l) && (
                      <p className="text-[12.5px] text-muted">
                        {ownLeave(l)
                          ? 'This is your own leave; another admin decides it.'
                          : 'You asked for this leave; another admin decides it.'}
                      </p>
                    )}
                    {l.leaveStatus === 'PENDING' && l.personType === 'STAFF' && !blocked(l) && (
                      <>
                        <Button
                          size="xs"
                          aria-label={`Approve leave of ${l.name}`}
                          onClick={() => setAction({ kind: 'approve', leave: l })}
                        >
                          Approve
                        </Button>
                        <Button
                          size="xs"
                          variant="danger-soft"
                          aria-label={`Reject leave of ${l.name}`}
                          onClick={() => setAction({ kind: 'reject', leave: l })}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                    {cancellable(l, today) && (
                      <Button
                        size="xs"
                        variant="ghost"
                        aria-label={`Cancel leave of ${l.name}`}
                        onClick={() => setAction({ kind: 'cancel', leave: l })}
                      >
                        Cancel leave
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager pagination={list.pagination} page={list.page} onPage={list.setPage} />

      {action?.kind === 'add' && <AddLeaveDialog onClose={close} onDone={done} />}
      {(action?.kind === 'approve' || action?.kind === 'reject') && (
        <DecideLeaveDialog leave={action.leave} decision={action.kind} onClose={close} onDone={done} />
      )}
      {action?.kind === 'cancel' && (
        <ConfirmReason
          open
          title={`Cancel the leave of ${action.leave.name}?`}
          description={
            action.leave.leaveStatus === 'APPROVED' && action.leave.personType === 'STAFF'
              ? 'Shifts from now on go back to the roster; past days stay on leave.'
              : undefined
          }
          confirmLabel="Cancel leave"
          maxLength={300}
          onCancel={close}
          onConfirm={async reason => {
            try {
              await leaveService.cancel(action.leave.id, { reason, version: action.leave.version });
              toast.show('Leave cancelled.');
              done();
            } catch (e) {
              toast.show(staffError(e), 'error');
            }
          }}
        />
      )}
    </div>
  );
}
