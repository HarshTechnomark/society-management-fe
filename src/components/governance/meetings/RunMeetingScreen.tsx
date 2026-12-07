'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { FormDialog } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { agendaService, attendeesService, meetingsService } from '@/services/governance.meetings';
import {
  AGENDA_OUTCOMES,
  type AgendaItem,
  type AgendaOutcome,
  type MeetingDetail,
  type Quorum,
} from '@/types/governance';
import { ActionItemFormDialog } from '../actionItems/ActionItemFormDialog';
import { AGENDA_OUTCOME_CHIP, MEETING_STATUS_CHIP, MEETING_TYPE_LABEL, governanceError } from '../format';
import {
  useAgenda,
  useAttendees,
  useGovernanceCaps,
  useMeetingDetail,
  useMeetingResolutions,
  useQuorum,
} from '../hooks';
import { ActionItemsList } from './AgendaTab';
import { AttendancePanel } from './AttendancePanel';
import { quorumRuleText } from './MeetingDetailScreen';
import { RecordResolutionDrawer } from './RecordResolutionDrawer';
import { GovLoad, dateTime, localToIso, meetingHref, timeOf, useActions } from './parts';

/** A meeting may start from 30 minutes before its time (BR-22-10). */
export const startsFrom = (iso: string) => new Date(Date.parse(iso) - 30 * 60_000).toISOString();
/** Ask for a fresh QR this long before the current one expires. */
export const QR_LEAD_MS = 5000;

/** The live quorum meter (BR-22-16, BR-22-17): present against required, green once reached. */
export function QuorumMeter({ quorum }: { quorum: Quorum }) {
  const pct =
    quorum.quorumRequired > 0 ? Math.min(100, (quorum.presentCount * 100) / quorum.quorumRequired) : 100;
  const unit = quorum.countBasis === 'UNIT' ? 'flats' : 'members';
  return (
    <div aria-label="Quorum" role="group">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[15px]">
          <strong data-testid="quorum-present">{quorum.presentCount}</strong> of{' '}
          <strong>{quorum.quorumRequired}</strong> {unit} needed
          <span className="text-muted"> · {quorum.eligibleCount} can vote</span>
        </p>
        <Chip tone={quorum.reached ? 'ok' : 'warn'}>
          {quorum.reached ? 'Quorum present' : 'No quorum yet'}
        </Chip>
      </div>
      <div
        role="meter"
        aria-valuemin={0}
        aria-valuemax={quorum.quorumRequired}
        aria-valuenow={quorum.presentCount}
        aria-label="Present against quorum"
        className="h-3 w-full overflow-hidden rounded-full bg-white/70"
      >
        <div
          className={`h-full rounded-full ${quorum.reached ? 'bg-[#2f8f5b]' : 'bg-[#d49a2a]'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      {quorum.reachedAt && (
        <p className="mt-1 text-[12.5px] text-muted">Reached at {timeOf(quorum.reachedAt)}</p>
      )}
    </div>
  );
}

/** The venue QR (BR-22-14): fetched while the meeting runs and fetched again shortly before `validUntil`. */
export function VenueQr({ meetingId }: { meetingId: number }) {
  const load = useLoad(() => attendeesService.qr(meetingId), `qr-${meetingId}`);
  const until = load.data?.validUntil;
  const { reload } = load;
  useEffect(() => {
    if (!until) return;
    const wait = Math.max(1000, Date.parse(until) - Date.now() - QR_LEAD_MS);
    const t = setTimeout(reload, wait);
    return () => clearTimeout(t);
  }, [until, reload]);
  if (load.error)
    return (
      <div>
        <p className="mb-2 text-[13.5px] text-bad">{governanceError(load.error)}</p>
        <Button size="sm" variant="glass" onClick={reload}>
          Try again
        </Button>
      </div>
    );
  if (!load.data) return <div aria-busy="true" className="skeleton h-[192px] w-[192px]" />;
  return (
    <div className="flex flex-col items-center gap-1">
      <QrCode value={load.data.url} label="Check-in QR code for this meeting" />
      <p className="text-[12.5px] text-muted">Members scan it in the app. It changes every few seconds.</p>
    </div>
  );
}

function AgendaRow({
  meetingId,
  item,
  canEdit,
  canRecord,
  onRecord,
  onSaved,
}: {
  meetingId: number;
  item: AgendaItem;
  canEdit: boolean;
  canRecord: boolean;
  onRecord: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [notes, setNotes] = useState(item.notes ?? '');
  const [outcome, setOutcome] = useState<AgendaOutcome>(item.outcome);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = notes !== (item.notes ?? '') || outcome !== item.outcome;
  const [ol, ot] = AGENDA_OUTCOME_CHIP[item.outcome];
  return (
    <li className="rounded-[14px] bg-white/60 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="font-semibold">
          {item.seq}. {item.title}
        </p>
        <span className="flex flex-wrap gap-1">
          {item.requiresResolution && (
            <Chip tone={item.resolutionId ? 'ok' : 'info'}>
              {item.resolutionId ? 'Resolution recorded' : 'Needs a resolution'}
            </Chip>
          )}
          <Chip tone={ot}>{ol}</Chip>
        </span>
      </div>
      {item.draftResolutionText && (
        <p className="mt-1 text-[13px] italic">Draft: {item.draftResolutionText}</p>
      )}
      {canEdit ? (
        <div className="mt-2">
          <Textarea
            label={`Notes for item ${item.seq}`}
            rows={2}
            maxLength={5000}
            value={notes}
            onChange={e => setNotes(e.target.value)}
          />
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[180px]">
              <Select
                label={`Outcome of item ${item.seq}`}
                value={outcome}
                onChange={e => setOutcome(e.target.value as AgendaOutcome)}
                options={AGENDA_OUTCOMES.map(o => ({ value: o, label: AGENDA_OUTCOME_CHIP[o][0] }))}
              />
            </div>
            <div className="mb-4 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="glass"
                disabled={!dirty}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  setError(null);
                  try {
                    await agendaService.update(meetingId, item.id, { version: item.version, notes, outcome });
                    toast.show(`Item ${item.seq} saved.`);
                    onSaved();
                  } catch (e) {
                    setError(governanceError(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Save notes
              </Button>
              {canRecord && !item.resolutionId && (
                <Button size="sm" onClick={onRecord}>
                  Record resolution
                </Button>
              )}
            </div>
          </div>
          {error && (
            <p role="alert" className="text-[12.5px] font-medium text-bad">
              {error}
            </p>
          )}
        </div>
      ) : (
        item.notes && <p className="mt-1 text-[13.5px]">Notes: {item.notes}</p>
      )}
    </li>
  );
}

function AdjournDialog({
  meeting,
  onClose,
  onDone,
}: {
  meeting: MeetingDetail;
  onClose: () => void;
  onDone: (child: number | null) => void;
}) {
  const [reason, setReason] = useState('');
  const [start, setStart] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const child = useRef<number | null>(null);
  return (
    <FormDialog
      title="Adjourn for want of quorum"
      description="The meeting ends as adjourned and a draft continuation is made with the same agenda. Publish it as usual."
      submitLabel="Adjourn"
      variant="danger"
      onClose={onClose}
      onDone={() => onDone(child.current)}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        const r = reason.trim();
        if (r.length < 10 || r.length > 300) bad.reason = 'Enter 10 to 300 characters.';
        const iso = localToIso(start);
        if (!iso) bad.newStartAt = 'Choose the new date and time.';
        else if (Date.parse(iso) <= Date.now()) bad.newStartAt = 'The new date must be in the future.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          const res = await meetingsService.adjourn(meeting.id, {
            version: meeting.version,
            reason: r,
            newStartAt: iso!,
          });
          child.current = res.childMeetingId;
          return { message: 'Meeting adjourned. The continuation is saved as a draft.' };
        } catch (e) {
          return { error: governanceError(e) };
        }
      }}
    >
      <Textarea
        label="Reason"
        rows={3}
        maxLength={300}
        value={reason}
        error={errors.reason}
        onChange={e => setReason(e.target.value)}
      />
      <Input
        label="New date and time"
        type="datetime-local"
        value={start}
        error={errors.newStartAt}
        hint="Society time (India). The adjourned meeting needs its own notice."
        onChange={e => setStart(e.target.value)}
      />
    </FormDialog>
  );
}

/**
 * Run meeting (spec 11.1, 8.2-8.4): Start (from 30 minutes before), then the live view: quorum meter refreshed every
 * 3 seconds, venue QR, attendance with bulk marking and proxy checks, agenda notes and outcome, Record resolution,
 * action items, Adjourn (no quorum, after the waiting time) and Close.
 */
export function RunMeetingScreen({ meetingId }: { meetingId: number }) {
  const load = useMeetingDetail(meetingId);
  return (
    <Page>
      <GovLoad load={load} feature="Meetings" rows={4}>
        {m => <Run m={m} reload={load.reload} />}
      </GovLoad>
    </Page>
  );
}

function Run({ m, reload }: { m: MeetingDetail; reload: () => void }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const live = m.status === 'IN_PROGRESS';
  const quorum = useQuorum(live && caps.meetings.quorum ? m.id : null, live);
  const agenda = useAgenda(live && caps.agenda.read ? m.id : null);
  const present = useAttendees(live ? m.id : null, { attendance: 'PRESENT', limit: 100 });
  const resolutions = useMeetingResolutions(live && caps.resolutions.read ? m.id : null);
  const after = () => {
    reload();
    quorum.reload();
    agenda.reload();
    resolutions.reload();
  };
  const act = useActions(after);
  const [dialog, setDialog] = useState<
    | { kind: 'record'; itemId: number | null }
    | { kind: 'adjourn' }
    | { kind: 'close' }
    | { kind: 'action' }
    | null
  >(null);
  const [label, tone] = MEETING_STATUS_CHIP[m.status];
  const items = (agenda.data?.items ?? []).filter(i => i.kind === 'AGENDA').sort((a, b) => a.seq - b.seq);
  const q = quorum.data;

  const head = (
    <PageHead
      title={m.title}
      sub={`${m.meetingNo ?? ''} · ${MEETING_TYPE_LABEL[m.meetingType]} · ${dateTime(m.scheduledStartAt)}`}
      actions={
        <Link href={meetingHref(m.id)} className="text-[13px] font-semibold text-navy">
          Meeting details
        </Link>
      }
    />
  );

  if (m.status !== 'PUBLISHED' && m.status !== 'IN_PROGRESS')
    return (
      <>
        {head}
        <Card>
          <p className="mb-2 text-[14px]">
            This meeting is <Chip tone={tone}>{label}</Chip>, so there is nothing to run.
          </p>
          <Link href={meetingHref(m.id)} className="font-semibold text-navy">
            Back to the meeting
          </Link>
        </Card>
      </>
    );

  if (m.status === 'PUBLISHED')
    return (
      <>
        {head}
        {act.banner}
        <Card title="Start the meeting">
          <p className="mb-3 text-[14px]">
            The meeting can start from {dateTime(startsFrom(m.scheduledStartAt))}. Starting fixes the quorum
            needed and turns on the check-in QR.
          </p>
          {caps.meetings.run ? (
            <Button
              loading={act.busy === 'start'}
              onClick={() =>
                act.run(
                  'start',
                  () => meetingsService.start(m.id, { version: m.version }),
                  'Meeting started.',
                )
              }
            >
              Start meeting
            </Button>
          ) : (
            <p className="text-[13.5px] text-muted">You do not have permission to run meetings.</p>
          )}
        </Card>
      </>
    );

  return (
    <>
      {head}
      {act.banner}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        {m.startedAt && <span className="text-[13px] text-muted">Started {timeOf(m.startedAt)}</span>}
        {caps.meetings.run && (
          <span className="ml-auto flex flex-wrap gap-2">
            {q && !q.reached && (
              <Button size="sm" variant="danger-soft" onClick={() => setDialog({ kind: 'adjourn' })}>
                Adjourn
              </Button>
            )}
            <Button size="sm" onClick={() => setDialog({ kind: 'close' })}>
              Close meeting
            </Button>
          </span>
        )}
      </div>
      <div className="mb-4 grid gap-4 lg:grid-cols-[1fr_260px]">
        <Card title="Quorum" sub={m.quorumRule ? quorumRuleText(m.quorumRule) : undefined}>
          {caps.meetings.quorum ? (
            <GovLoad load={quorum} feature="Live quorum meter" rows={1}>
              {data => <QuorumMeter quorum={data} />}
            </GovLoad>
          ) : (
            <p className="text-[13.5px] text-muted">
              {m.quorumRequired != null ? `${m.quorumRequired} needed. ` : ''}The live meter is not part of
              your plan.
            </p>
          )}
        </Card>
        {caps.meetings.qr && m.mode !== 'ONLINE' && (
          <Card title="Venue check-in">
            <VenueQr meetingId={m.id} />
          </Card>
        )}
      </div>
      <div className="grid gap-4">
        <Card title="Attendance">
          <AttendancePanel
            meeting={m}
            onMarked={() => {
              quorum.reload();
              present.reload();
            }}
          />
        </Card>
        {caps.agenda.read && (
          <Card title="Agenda">
            <GovLoad load={agenda} feature="Agenda builder">
              {data => (
                <>
                  <ol aria-label="Agenda" className="mb-4 flex flex-col gap-2">
                    {items.map(i => (
                      <AgendaRow
                        key={`${i.id}-${i.version}`}
                        meetingId={m.id}
                        item={i}
                        canEdit={caps.meetings.run}
                        canRecord={caps.resolutions.record && i.requiresResolution}
                        onRecord={() => setDialog({ kind: 'record', itemId: i.id })}
                        onSaved={agenda.reload}
                      />
                    ))}
                  </ol>
                  <ActionItemsList
                    items={data.actionItems}
                    canAdd={caps.actionItems.create}
                    onAdd={() => setDialog({ kind: 'action' })}
                  />
                </>
              )}
            </GovLoad>
          </Card>
        )}
        {caps.resolutions.read && (
          <Card title="Resolutions">
            <div className="mb-2 flex justify-end">
              {caps.resolutions.record && (
                <Button size="sm" onClick={() => setDialog({ kind: 'record', itemId: null })}>
                  Record resolution
                </Button>
              )}
            </div>
            <GovLoad
              load={resolutions}
              feature="Resolutions register"
              isEmpty={d => d.length === 0}
              empty={{ title: 'None recorded yet' }}
            >
              {list => (
                <ul className="divide-y divide-[var(--line)]" aria-label="Resolutions recorded">
                  {list.map(r => (
                    <li
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-[14px]"
                    >
                      <span>
                        <span className="font-semibold">{r.resolutionNo}</span>{' '}
                        <span className="text-muted">
                          {r.votesFor} for · {r.votesAgainst} against · {r.votesAbstain} abstain
                        </span>
                      </span>
                      <Chip tone={r.status === 'PASSED' ? 'ok' : r.status === 'FAILED' ? 'bad' : 'neutral'}>
                        {r.status === 'PASSED' ? 'Passed' : r.status === 'FAILED' ? 'Failed' : 'Withdrawn'}
                      </Chip>
                    </li>
                  ))}
                </ul>
              )}
            </GovLoad>
          </Card>
        )}
      </div>

      {dialog?.kind === 'record' && (
        <RecordResolutionDrawer
          meeting={m}
          items={items}
          present={present.data?.items ?? []}
          quorum={q}
          itemId={dialog.itemId}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), after())}
        />
      )}
      {dialog?.kind === 'action' && (
        <ActionItemFormDialog
          meetingId={m.id}
          parents={items}
          people={(present.data?.items ?? []).map(a => ({
            userId: a.userId,
            name: a.personName,
            detail: a.unitLabel,
          }))}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), agenda.reload())}
        />
      )}
      {dialog?.kind === 'adjourn' && (
        <AdjournDialog
          meeting={m}
          onClose={() => setDialog(null)}
          onDone={child => {
            setDialog(null);
            router.push(meetingHref(child ?? m.id));
          }}
        />
      )}
      <Modal
        open={dialog?.kind === 'close'}
        onClose={() => setDialog(null)}
        title="Close the meeting?"
        description="Every item that needs a resolution must have one, or be deferred or not taken up. Minutes are then due."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep running
            </Button>
            <Button
              loading={act.busy === 'close'}
              onClick={async () => {
                setDialog(null);
                const okay = await act.run(
                  'close',
                  () => meetingsService.close(m.id, { version: m.version }),
                  'Meeting closed. Write the minutes next.',
                );
                if (okay) router.push(meetingHref(m.id, 'minutes'));
              }}
            >
              Close meeting
            </Button>
          </>
        }
      >
        <p className="text-[14px]">
          {
            items.filter(
              i => i.requiresResolution && !i.resolutionId && !['DEFERRED', 'NOT_TAKEN'].includes(i.outcome),
            ).length
          }{' '}
          item(s) still need a resolution or an outcome.
        </p>
      </Modal>
    </>
  );
}
