'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Tabs } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { shortDate } from '@/lib/money';
import { meetingsService } from '@/services/governance.meetings';
import type { MeetingDetail, QuorumRule } from '@/types/governance';
import {
  MEETING_MODE_LABEL,
  MEETING_STATUS_CHIP,
  MEETING_TYPE_LABEL,
  bpLabel,
  earliestDateOf,
  governanceError,
  isPlanError,
  plainGovernanceError,
} from '../format';
import { useGovernanceCaps, useMeetingDetail } from '../hooks';
import { AgendaTab } from './AgendaTab';
import { AttendancePanel } from './AttendancePanel';
import { InviteesTab } from './InviteesTab';
import { MeetingResolutionsTab } from './MeetingResolutionsTab';
import { MinutesTab } from './MinutesTab';
import { dateTime, localDateOf, meetingHref, runHref, useActions } from './parts';

export type MeetingTab = 'agenda' | 'invitees' | 'attendance' | 'resolutions' | 'minutes';
const TABS: { key: MeetingTab; label: string }[] = [
  { key: 'agenda', label: 'Agenda' },
  { key: 'invitees', label: 'Invitees' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'resolutions', label: 'Resolutions' },
  { key: 'minutes', label: 'Minutes' },
];
const isTab = (t: string | null): t is MeetingTab => TABS.some(x => x.key === t);

const RULE_TEXT: Record<string, (r: QuorumRule) => string> = {
  MAJORITY: () => 'More than half',
  FRACTION: r => `${bpLabel(r.fractionBp)} of those who can vote`,
  FIXED: r => `${r.fixed} present`,
  LOWER_OF: r => `The lower of ${bpLabel(r.fractionBp)} or ${r.fixed}`,
  HIGHER_OF: r => `The higher of ${bpLabel(r.fractionBp)} or ${r.fixed}`,
};
export const quorumRuleText = (r: QuorumRule | null) => (r ? (RULE_TEXT[r.rule]?.(r) ?? r.rule) : '-');

/** BR-22-2 / BR-22-3: would publishing today be too soon for the meeting date? */
export const tooSoon = (m: Pick<MeetingDetail, 'earliestValidDate' | 'scheduledStartAt'>) =>
  !!m.earliestValidDate && localDateOf(m.scheduledStartAt) < m.earliestValidDate;
export const committeeType = (m: Pick<MeetingDetail, 'meetingType'>) =>
  m.meetingType === 'COMMITTEE' || m.meetingType === 'SUB_COMMITTEE';

/**
 * Issue the notice (spec 11.1, 8.2 publish, BR-22-2 to BR-22-5): shows the earliest valid date if published today,
 * asks for a short-notice reason (committee types only, 10-300 characters) when the date is too close, and shows
 * the server's `422 NOTICE_PERIOD_TOO_SHORT` with its earliest date.
 */
function PublishDialog({
  meeting,
  onClose,
  onDone,
}: {
  meeting: MeetingDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [showReason, setShowReason] = useState(tooSoon(meeting) && committeeType(meeting));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const general = !committeeType(meeting);
  const publish = async () => {
    const r = reason.trim();
    if (showReason && (r.length < 10 || r.length > 300)) {
      setError('Give the reason for short notice in 10 to 300 characters.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const m = await meetingsService.publish(meeting.id, {
        version: meeting.version,
        ...(showReason && r ? { shortNoticeReason: r } : {}),
      });
      toast.show(`Notice issued${m.meetingNo ? ` as ${m.meetingNo}` : ''}.`);
      onDone();
    } catch (e) {
      setError(governanceError(e));
      if (earliestDateOf(e) && !general) setShowReason(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Issue the notice"
      description={
        general
          ? 'Every member gets the notice through society notices, email and WhatsApp. The meeting gets its number.'
          : 'Invitees are notified and the meeting gets its number.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button loading={busy} onClick={publish}>
            Issue notice
          </Button>
        </>
      }
    >
      <p className="mb-2 text-[14px]">
        Meeting on <strong>{dateTime(meeting.scheduledStartAt)}</strong>.
      </p>
      {meeting.earliestValidDate && (
        <p className="mb-3 text-[14px]">
          Published today, the earliest valid date is <strong>{shortDate(meeting.earliestValidDate)}</strong>
          {meeting.noticeDaysRequired
            ? ` (${meeting.noticeDaysRequired} clear ${meeting.noticeDaysRequired === 1 ? 'day' : 'days'})`
            : ''}
          .
        </p>
      )}
      {tooSoon(meeting) && general && (
        <div className="mb-3">
          <Alert tone="warn">
            The date is inside the notice period. Short notice is not allowed for a general meeting;
            reschedule it.
          </Alert>
        </div>
      )}
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {showReason && (
        <Textarea
          label="Reason for short notice"
          rows={3}
          maxLength={300}
          value={reason}
          hint="Printed on the notice and kept in the audit trail. Allowed only when the society setting permits it."
          onChange={e => setReason(e.target.value)}
        />
      )}
    </Modal>
  );
}

/**
 * Governance › Meeting detail (spec 11.1): status and facts, Edit, Issue the notice, Run meeting, Cancel (step-up),
 * Delete draft, and the tabs Agenda, Invitees, Attendance, Resolutions, Minutes (`?tab=`).
 */
export function MeetingDetailScreen({ meetingId }: { meetingId: number }) {
  const load = useMeetingDetail(meetingId);
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Meetings" />;
    const gone = load.error instanceof ApiError && load.error.status === 404;
    return (
      <Page>
        {gone ? (
          <Card title="Meeting not found">
            <p className="mb-3 text-[14px] text-muted">
              It may have been deleted, or it belongs to another society.
            </p>
            <Link href="/admin/governance/meetings" className="font-semibold text-navy">
              Back to meetings
            </Link>
          </Card>
        ) : (
          <ErrorState
            error={plainGovernanceError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
          />
        )}
      </Page>
    );
  }
  if (!load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  return <Detail m={load.data} reload={load.reload} />;
}

function Detail({ m, reload }: { m: MeetingDetail; reload: () => void }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const act = useActions(reload);
  const asked = params.get('tab');
  const [tab, setTab] = useState<MeetingTab>(isTab(asked) ? asked : 'agenda');
  const [dialog, setDialog] = useState<'publish' | 'cancel' | 'delete' | null>(null);
  const [label, tone] = MEETING_STATUS_CHIP[m.status];
  const s = m.status;
  const tabs = TABS.filter(
    t =>
      (t.key !== 'agenda' || caps.agenda.read) &&
      (t.key !== 'resolutions' || caps.resolutions.read) &&
      (t.key !== 'minutes' || caps.minutes.read),
  );
  const shown = tabs.some(t => t.key === tab) ? tab : (tabs[0]?.key ?? 'invitees');
  const choose = (k: MeetingTab) => {
    setTab(k);
    router.replace(meetingHref(m.id, k));
  };

  const actions = (
    <>
      {(s === 'DRAFT' || s === 'PUBLISHED') && caps.meetings.edit && (
        <Link href={`/admin/governance/meetings/${m.id}/edit`} className={buttonClasses('glass', 'sm')}>
          {s === 'PUBLISHED' ? 'Edit or reschedule' : 'Edit'}
        </Link>
      )}
      {s === 'DRAFT' && caps.meetings.publish && (
        <Button size="sm" onClick={() => setDialog('publish')}>
          Issue notice
        </Button>
      )}
      {(s === 'PUBLISHED' || s === 'IN_PROGRESS') && caps.meetings.run && (
        <Link href={runHref(m.id)} className={buttonClasses(s === 'IN_PROGRESS' ? 'primary' : 'glass', 'sm')}>
          {s === 'IN_PROGRESS' ? 'Open the live meeting' : 'Run meeting'}
        </Link>
      )}
      {s === 'PUBLISHED' && caps.meetings.cancel && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('cancel')}>
          Cancel meeting
        </Button>
      )}
      {s === 'DRAFT' && caps.meetings.delete && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
          Delete draft
        </Button>
      )}
    </>
  );

  return (
    <Page>
      <PageHead
        title={m.title}
        sub={`${m.meetingNo ?? 'Draft, not numbered yet'} · ${MEETING_TYPE_LABEL[m.meetingType]} · ${dateTime(m.scheduledStartAt)}`}
        actions={actions}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        <Chip tone="neutral">{MEETING_MODE_LABEL[m.mode]}</Chip>
        {m.agendaRevision > 0 && <Chip tone="warn">Agenda revised {m.agendaRevision}×</Chip>}
        <Link href="/admin/governance/meetings" className="ml-auto text-[13px] font-semibold text-navy">
          All meetings
        </Link>
      </div>
      {act.banner}
      {s === 'CANCELLED' && (
        <div className="mb-3">
          <Alert tone="info">
            Cancelled {shortDate(m.cancelledAt)}
            {m.cancelReason ? `: ${m.cancelReason}` : '.'}
          </Alert>
        </div>
      )}
      {s === 'ADJOURNED' && (
        <div className="mb-3">
          <Alert tone="warn">
            Adjourned for want of quorum{m.adjournReason ? `: ${m.adjournReason}` : '.'}{' '}
            {m.childMeetingId && (
              <Link href={meetingHref(m.childMeetingId)} className="font-semibold underline">
                Open the adjourned meeting
              </Link>
            )}
          </Alert>
        </div>
      )}
      {m.parentMeetingId && (
        <p className="mb-3 text-[13.5px]">
          Continues an adjourned meeting.{' '}
          <Link href={meetingHref(m.parentMeetingId)} className="font-semibold text-navy">
            Open the first meeting
          </Link>
        </p>
      )}
      {m.shortNoticeReason && (
        <div className="mb-3">
          <Alert tone="info">Issued at short notice: {m.shortNoticeReason}</Alert>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
        <Card>
          <Tabs label="Meeting" tabs={tabs} value={shown} onChange={choose} />
          <div role="tabpanel" id={`panel-${shown}`} aria-labelledby={`tab-${shown}`}>
            {shown === 'agenda' && <AgendaTab meeting={m} onChanged={reload} />}
            {shown === 'invitees' && <InviteesTab meeting={m} onChanged={reload} />}
            {shown === 'attendance' &&
              (s === 'DRAFT' || s === 'PUBLISHED' || s === 'CANCELLED' ? (
                <p className="text-[14px] text-muted">Attendance is marked once the meeting starts.</p>
              ) : (
                <AttendancePanel meeting={m} />
              ))}
            {shown === 'resolutions' && <MeetingResolutionsTab meeting={m} />}
            {shown === 'minutes' && <MinutesTab meeting={m} />}
          </div>
        </Card>
        <Card title="Details">
          <dl>
            <KV label="Starts">{dateTime(m.scheduledStartAt)}</KV>
            {m.scheduledEndAt && <KV label="Ends">{dateTime(m.scheduledEndAt)}</KV>}
            {m.venue && <KV label="Venue">{m.venue}</KV>}
            {m.onlineLink && (
              <KV label="Online link">
                <a href={m.onlineLink} target="_blank" rel="noreferrer" className="break-all text-navy">
                  Join link
                </a>
              </KV>
            )}
            <KV label="Invited">
              {m.inviteeScope === 'COMMITTEE'
                ? 'The committee'
                : m.inviteeScope === 'ALL_MEMBERS'
                  ? 'All members'
                  : 'Chosen members'}
              {m.status === 'DRAFT' && m.inviteeScope !== 'CUSTOM'
                ? ' (the list is fixed when the notice is issued)'
                : m.inviteeCount != null
                  ? ` (${m.inviteeCount})`
                  : ''}
            </KV>
            <KV label="Votes counted">{m.countBasis === 'UNIT' ? 'One per flat' : 'One per member'}</KV>
            <KV label="Financial year">{m.financialYear}</KV>
            {m.noticePublishedAt && <KV label="Notice issued">{dateTime(m.noticePublishedAt)}</KV>}
            {m.noticeDaysRequired != null && (
              <KV label="Notice period">
                {m.noticeDaysRequired} clear {m.noticeDaysRequired === 1 ? 'day' : 'days'}
              </KV>
            )}
            {m.quorumRule && <KV label="Quorum rule">{quorumRuleText(m.quorumRule)}</KV>}
            {m.quorumRequired != null && <KV label="Quorum needed">{m.quorumRequired}</KV>}
            {m.startedAt && <KV label="Started">{dateTime(m.startedAt)}</KV>}
            {m.closedAt && <KV label="Closed">{dateTime(m.closedAt)}</KV>}
            {m.minutesDueBy && <KV label="Minutes due by">{shortDate(m.minutesDueBy)}</KV>}
            {m.createdBy && <KV label="Created by">{m.createdBy.name}</KV>}
          </dl>
          {m.description && <p className="mt-2 whitespace-pre-line text-[13.5px]">{m.description}</p>}
        </Card>
      </div>

      {dialog === 'publish' && (
        <PublishDialog
          meeting={m}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), reload())}
        />
      )}
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel this meeting"
        description={`Invitees are told${m.meetingType === 'AGM' || m.meetingType === 'SGM' ? ' and the society notice is recalled' : ''}. You will be asked to confirm it is you.`}
        confirmLabel="Cancel meeting"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          try {
            await meetingsService.cancel(m.id, { version: m.version, reason });
            toast.show('Meeting cancelled.');
            reload();
          } catch (e) {
            act.fail(e);
          }
        }}
      />
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this draft?"
        description="The draft meeting and its agenda are removed."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={act.busy === 'delete'}
              onClick={async () => {
                setDialog(null);
                try {
                  await meetingsService.remove(m.id, { version: m.version });
                  toast.show('Draft deleted.');
                  router.push('/admin/governance/meetings');
                } catch (e) {
                  act.fail(e);
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{m.title}</p>
      </Modal>
    </Page>
  );
}
