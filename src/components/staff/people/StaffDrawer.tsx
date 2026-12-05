'use client';
import { useState, type ReactNode } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { staffService } from '@/services/staff.people';
import type { StaffDetail, StaffExitResult } from '@/types/staff';
import {
  CATEGORY_LABEL,
  EMPLOYER_LABEL,
  EXIT_REASON_LABEL,
  LOGIN_ROLE_LABEL,
  LOGIN_STATUS_CHIP,
  SHIFT_STATUS_CHIP,
  STAFF_STATUS_CHIP,
  VERIFICATION_CHIP,
  VERIFICATION_TYPE_LABEL,
  isPlanError,
  isStale,
  maskLabel,
  minutesLabel,
  plainStaffError,
  slotLabel,
  staffError,
} from '../format';
import { useStaffCaps } from '../hooks';
import { AddVerificationDialog } from '../verifications/AddVerificationDialog';
import { CredentialCard, ExitDialog, InviteDialog } from './StaffDialogs';
import { StaffFormDialog } from './StaffFormDialog';
import { Avatar, dayText } from './staffView';

type Dialog =
  | 'EDIT'
  | 'SUSPEND'
  | 'BLACKLIST'
  | 'UNBLACKLIST'
  | 'EXIT'
  | 'DELETE'
  | 'INVITE'
  | 'END_LOGIN'
  | 'VERIFICATION'
  | null;

/** "4 present of 26" lines of the BR-20-44 month summary. */
function MonthSummary({ s }: { s: NonNullable<StaffDetail['thisMonth']> }) {
  return (
    <dl>
      <KV label="Scheduled shifts">{s.scheduledShifts}</KV>
      <KV label="Present">
        {s.presentShifts}
        {s.lateShifts ? ` (${s.lateShifts} late)` : ''}
      </KV>
      <KV label="Absent">{s.absentShifts}</KV>
      <KV label="On leave">
        {s.onLeaveShifts} shifts, {s.leaveDays} days
      </KV>
      <KV label="Upcoming">{s.upcomingShifts}</KV>
      <KV label="Worked">{minutesLabel(s.workedMinutes)}</KV>
      {s.missingExits > 0 && (
        <KV label="Missing exits">
          <span className="text-[#6f4200]">{s.missingExits}</span>
        </KV>
      )}
      {s.unscheduledVisits > 0 && <KV label="Unscheduled visits">{s.unscheduledVisits}</KV>}
    </dl>
  );
}

/**
 * Staff drawer (spec 11.1): header with photo, name, category and status chips; Details (masked phone, Show contact),
 * Employer, Default shift and weekly off, This month, Upcoming shifts, Verifications, Login, Credential card; footer
 * Edit, Suspend / Reactivate, Blacklist / Unblacklist, Exit, Delete.
 */
export function StaffDrawer({
  id,
  onClose,
  onChanged,
  onOpen,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
  /** Open another staff record (mobile clash on edit). */
  onOpen?: (id: number) => void;
}) {
  const caps = useStaffCaps();
  const toast = useToast();
  const [reveal, setReveal] = useState(false);
  const load = useLoad(
    () =>
      staffService.detail(id, reveal).catch(e => {
        throw plainStaffError(e);
      }),
    `${id}-${reveal}`,
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const after = (message: string) => {
    toast.show(message);
    setDialog(null);
    setStale(false);
    load.reload();
    onChanged();
  };
  const failed = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    } else toast.show(staffError(e), 'error');
  };
  /** For dialogs that show their own error: only STALE_VERSION closes them. */
  const staleOnly = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    }
  };
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    try {
      await fn();
      after(done);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(null);
    }
  };

  const s: StaffDetail | null = load.data;
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Staff" />
    ) : (
      <ErrorState
        error={load.error}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
        notFoundAction={
          <Button size="sm" variant="glass" onClick={onClose}>
            Close
          </Button>
        }
      />
    );
  } else if (!s) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const [statusLabel, statusTone] = STAFF_STATUS_CHIP[s.status];
    const [verLabel, verTone] = VERIFICATION_CHIP[s.verificationStatus];
    const loginKey = s.login?.status ?? 'NONE';
    const [loginLabel, loginTone] = LOGIN_STATUS_CHIP[loginKey];
    const editable = caps.staff.edit && s.status !== 'EXITED';
    body = (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this staff member.{' '}
              <Button size="xs" variant="glass" onClick={() => (setStale(false), load.reload())}>
                Reload
              </Button>
            </Alert>
          </div>
        )}
        <div className="mb-4 flex items-center gap-3">
          <Avatar name={s.name} size={56} />
          <div className="min-w-0">
            <p className="text-[20px] font-bold leading-tight">{s.name}</p>
            <p className="text-[14px] text-muted">
              {CATEGORY_LABEL[s.category]}
              {s.designation ? ` · ${s.designation}` : ''}
              {s.employeeCode ? ` · ${s.employeeCode}` : ''}
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Chip tone={statusTone}>{statusLabel}</Chip>
              <Chip tone={verTone}>Police: {verLabel}</Chip>
              {s.insideNow && <Chip tone="info">Inside now</Chip>}
            </div>
          </div>
        </div>
        {s.statusReason && s.status !== 'ACTIVE' && (
          <div className="mb-3">
            <Alert tone={s.status === 'BLACKLISTED' ? 'bad' : 'warn'}>
              {s.status === 'EXITED' && s.exitDate
                ? `Exited on ${dayText(s.exitDate)}${s.exitReason ? ` (${EXIT_REASON_LABEL[s.exitReason]})` : ''}: `
                : 'Reason: '}
              {s.statusReason}
            </Alert>
          </div>
        )}
        <Section
          title="Details"
          action={
            caps.staff.reveal && !reveal ? (
              <Button size="xs" variant="glass" onClick={() => setReveal(true)}>
                Show contact
              </Button>
            ) : undefined
          }
        >
          <dl>
            <KV label="Mobile">{s.mobile}</KV>
            <KV label="Joined">{dayText(s.joiningDate)}</KV>
            {s.emergencyContactName && (
              <KV label="Emergency contact">
                {s.emergencyContactName}
                {s.emergencyContactMobile ? `, ${s.emergencyContactMobile}` : ''}
              </KV>
            )}
            {s.address && <KV label="Address">{s.address}</KV>}
            {s.notes && <KV label="Notes">{s.notes}</KV>}
          </dl>
        </Section>
        <Section title="Employer">
          <dl>
            <KV label="Employer">{EMPLOYER_LABEL[s.employerType]}</KV>
            {s.vendor && <KV label="Agency">{s.vendor.name}</KV>}
            {s.agencyStaffRef && <KV label="Agency's id">{s.agencyStaffRef}</KV>}
          </dl>
        </Section>
        <Section title="Default shift and weekly off">
          <dl>
            <KV label="Shift">
              {s.defaultShiftStart
                ? `${s.defaultShiftName ?? 'General'} ${slotLabel(s.defaultShiftStart, s.defaultShiftEnd)}`
                : 'Not set'}
            </KV>
            <KV label="Weekly off">{maskLabel(s.weeklyOffMask)}</KV>
          </dl>
        </Section>
        <Section title="This month">
          {s.thisMonth ? (
            <MonthSummary s={s.thisMonth} />
          ) : (
            <p className="text-[14px] text-muted">No attendance this month.</p>
          )}
        </Section>
        <Section title="Upcoming shifts">
          {s.upcomingShifts.length === 0 ? (
            <p className="text-[14px] text-muted">No upcoming shifts.</p>
          ) : (
            <ul className="text-[14px]">
              {s.upcomingShifts.map(sh => (
                <li key={sh.id} className="flex items-center justify-between gap-2 py-1">
                  <span>
                    {dayText(sh.dutyDate)} · {sh.shiftName} {slotLabel(sh.startTime, sh.endTime)}
                    {sh.postLabel ? ` · ${sh.postLabel}` : ''}
                  </span>
                  <Chip tone={SHIFT_STATUS_CHIP[sh.status][1]}>{SHIFT_STATUS_CHIP[sh.status][0]}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section
          title="Verifications"
          action={
            caps.verifications.editStaff &&
            (caps.verifications.police || caps.verifications.docs) &&
            s.status !== 'EXITED' ? (
              <Button size="xs" variant="glass" onClick={() => setDialog('VERIFICATION')}>
                Add record
              </Button>
            ) : undefined
          }
        >
          {s.currentVerifications.length === 0 ? (
            <p className="text-[14px] text-muted">No verification records.</p>
          ) : (
            <ul className="text-[14px]">
              {s.currentVerifications.map(v => (
                <li
                  key={`${v.verificationType}-${v.id}`}
                  className="flex items-center justify-between gap-2 py-1"
                >
                  <span>
                    {VERIFICATION_TYPE_LABEL[v.verificationType]}
                    {v.expiresOn ? ` · expires ${dayText(v.expiresOn)}` : ''}
                  </span>
                  <Chip tone={VERIFICATION_CHIP[v.status][1]}>{VERIFICATION_CHIP[v.status][0]}</Chip>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Login">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
            <span className="flex items-center gap-2">
              <Chip tone={loginTone}>{loginLabel}</Chip>
              {s.login?.status && <span>{LOGIN_ROLE_LABEL[s.login.roleKey]}</span>}
            </span>
            {loginKey === 'NONE' && caps.staff.invite && s.status === 'ACTIVE' && (
              <Button size="xs" variant="glass" onClick={() => setDialog('INVITE')}>
                Invite to log in
              </Button>
            )}
            {(loginKey === 'ACTIVE' || loginKey === 'SUSPENDED') && caps.staff.endLogin && (
              <Button size="xs" variant="danger-soft" onClick={() => setDialog('END_LOGIN')}>
                End login
              </Button>
            )}
          </div>
          {loginKey === 'INVITED' && (
            <p className="mt-1 text-[13px] text-muted">
              The invitation is pending. To withdraw it, revoke it in Team.
            </p>
          )}
        </Section>
        <Section title="Credential card">
          <CredentialCard
            staff={s}
            canEdit={editable}
            onRegenerated={() => {
              toast.show('New gate card created.');
              load.reload();
            }}
            onError={staleOnly}
          />
        </Section>
      </>
    );
  }

  const footer =
    s && !load.loading && load.error == null ? (
      <div className="flex flex-wrap justify-end gap-2">
        {caps.staff.delete && !s.login?.status && s.status !== 'EXITED' && (
          <Button variant="ghost" onClick={() => setDialog('DELETE')}>
            Delete
          </Button>
        )}
        {caps.staff.edit && s.status !== 'EXITED' && (
          <Button variant="danger-soft" onClick={() => setDialog('EXIT')}>
            Exit
          </Button>
        )}
        {caps.staff.blacklist && (s.status === 'ACTIVE' || s.status === 'SUSPENDED') && (
          <Button variant="danger-soft" onClick={() => setDialog('BLACKLIST')}>
            Blacklist
          </Button>
        )}
        {caps.staff.blacklist && s.status === 'BLACKLISTED' && (
          <Button variant="glass" onClick={() => setDialog('UNBLACKLIST')}>
            Unblacklist
          </Button>
        )}
        {caps.staff.edit && s.status === 'ACTIVE' && (
          <Button variant="glass" onClick={() => setDialog('SUSPEND')}>
            Suspend
          </Button>
        )}
        {caps.staff.edit && s.status === 'SUSPENDED' && (
          <Button
            variant="glass"
            loading={busy === 'reactivate'}
            onClick={() =>
              void run(
                'reactivate',
                () => staffService.reactivate(s.id, { version: s.version }),
                `${s.name} is active again.`,
              )
            }
          >
            Reactivate
          </Button>
        )}
        {caps.staff.edit && s.status !== 'EXITED' && <Button onClick={() => setDialog('EDIT')}>Edit</Button>}
      </div>
    ) : undefined;

  const reasonDialog = (
    key: Dialog,
    title: string,
    description: string,
    label: string,
    fn: (reason: string) => Promise<unknown>,
    done: string,
  ) => (
    <ConfirmReason
      open={dialog === key}
      title={title}
      description={description}
      confirmLabel={label}
      maxLength={300}
      onCancel={() => setDialog(null)}
      onConfirm={reason => run(String(key), () => fn(reason), done)}
    />
  );

  return (
    <>
      <Drawer open onClose={onClose} title="Staff member" size={640} footer={footer}>
        {body}
      </Drawer>
      {s && (
        <>
          {reasonDialog(
            'SUSPEND',
            `Suspend ${s.name}`,
            'Suspended staff cannot enter, check in or be rostered until reactivated.',
            'Suspend',
            reason => staffService.suspend(s.id, { reason, version: s.version }),
            `${s.name} suspended.`,
          )}
          {reasonDialog(
            'BLACKLIST',
            `Blacklist ${s.name}`,
            'The gate refuses entry and security is alerted on every attempt.',
            'Blacklist',
            reason => staffService.blacklist(s.id, { reason, version: s.version }),
            `${s.name} blacklisted.`,
          )}
          {reasonDialog(
            'UNBLACKLIST',
            `Unblacklist ${s.name}`,
            'The person becomes Suspended; reactivate them to let them in again.',
            'Unblacklist',
            reason => staffService.unblacklist(s.id, { reason, version: s.version }),
            `${s.name} removed from the blacklist.`,
          )}
          {reasonDialog(
            'END_LOGIN',
            `End the login of ${s.name}`,
            'They can no longer sign in to the guard console or staff app.',
            'End login',
            reason => staffService.endLogin(s.id, { reason, version: s.version }),
            `Login of ${s.name} ended.`,
          )}
          {reasonDialog(
            'DELETE',
            `Delete ${s.name}`,
            'Only a record without attendance or documents can be deleted. Otherwise record an exit.',
            'Delete',
            reason => staffService.remove(s.id, { reason, version: s.version }),
            `${s.name} deleted.`,
          )}
          {dialog === 'EDIT' && (
            <StaffFormDialog
              staff={s}
              onClose={() => setDialog(null)}
              onDone={() => {
                setDialog(null);
                load.reload();
                onChanged();
              }}
              onOpenOther={onOpen}
            />
          )}
          {dialog === 'EXIT' && (
            <ExitDialog
              staff={s}
              onClose={() => setDialog(null)}
              onError={staleOnly}
              onDone={(r: StaffExitResult) =>
                after(
                  `${s.name} exited. ${r.cancelledShifts} shifts and ${r.cancelledLeave} leave cancelled` +
                    `${r.closedVisit ? ', open visit closed' : ''}${r.loginEnded ? ', login ended' : ''}.`,
                )
              }
            />
          )}
          {dialog === 'INVITE' && (
            <InviteDialog
              staff={s}
              onClose={() => setDialog(null)}
              onError={staleOnly}
              onDone={() => after(`Invitation sent to ${s.name}.`)}
            />
          )}
          {dialog === 'VERIFICATION' && (
            <AddVerificationDialog
              person={{ personType: 'STAFF', personId: s.id, name: s.name }}
              onClose={() => setDialog(null)}
              onDone={() => after('Verification record added.')}
            />
          )}
        </>
      )}
    </>
  );
}
