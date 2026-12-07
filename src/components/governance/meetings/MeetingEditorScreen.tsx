'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { meetingsService } from '@/services/governance.meetings';
import { MEETING_MODES, MEETING_TYPES, type MeetingDetail } from '@/types/governance';
import {
  MEETING_MODE_LABEL,
  MEETING_STATUS_CHIP,
  MEETING_TYPE_LABEL,
  fieldErrorsOf,
  governanceError,
  isStale,
} from '../format';
import { useGovernanceCaps, useMeetingDetail } from '../hooks';
import {
  MEETING_EDITABLE,
  createBody,
  emptyMeetingForm,
  formOfMeeting,
  meetingErrors,
  needsLink,
  needsVenue,
  patchBody,
  type MeetingForm,
} from './meetingForm';
import { GovLoad, MemberSearch, StaleBanner, meetingHref } from './parts';

/** Server field names → form field names. */
const FIELD: Record<string, keyof MeetingForm> = {
  scheduledStartAt: 'start',
  scheduledEndAt: 'end',
  inviteeUserIds: 'invitees',
};

/**
 * Create wizard and edit / reschedule (spec 11.1, 8.2): type, mode, venue or link, date, AGM agenda template and,
 * for a sub-committee, the members to invite. Invitee scope and count basis follow the type (BR-22-1). A new start
 * on a published meeting re-runs the notice rule (BR-22-8).
 */
export function MeetingEditorScreen({ meetingId }: { meetingId?: number }) {
  const load = useMeetingDetail(meetingId ?? null);
  if (!meetingId) return <Editor meeting={null} reload={() => undefined} />;
  return (
    <Page>
      <GovLoad load={load} feature="Meetings" rows={4}>
        {m => <Editor meeting={m} reload={load.reload} />}
      </GovLoad>
    </Page>
  );
}

function Editor({ meeting, reload }: { meeting: MeetingDetail | null; reload: () => void }) {
  const caps = useGovernanceCaps();
  const router = useRouter();
  const toast = useToast();
  const creating = !meeting;
  const [f, setF] = useState<MeetingForm>(() => (meeting ? formOfMeeting(meeting) : emptyMeetingForm()));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof MeetingForm>(k: K, v: MeetingForm[K]) => setF(x => ({ ...x, [k]: v }));

  const allowed = creating ? caps.meetings.create : caps.meetings.edit;
  const locked = meeting && !MEETING_EDITABLE.includes(meeting.status);
  const published = meeting?.status === 'PUBLISHED';
  const rescheduling = published && f.start !== formOfMeeting(meeting).start;
  const back = meeting ? meetingHref(meeting.id) : '/admin/governance/meetings';

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const bad = meetingErrors(f, creating);
    setErrors(bad);
    setFormError(null);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      if (creating) {
        const r = await meetingsService.create(createBody(f));
        toast.show('Draft meeting created. Add the agenda next.');
        router.push(meetingHref(r.id));
      } else {
        await meetingsService.update(meeting.id, patchBody(f, meeting));
        toast.show(rescheduling ? 'Meeting rescheduled. Invitees are told.' : 'Meeting saved.');
        router.push(meetingHref(meeting.id));
      }
    } catch (e) {
      if (isStale(e)) setStale(true);
      else {
        const fe = fieldErrorsOf(e);
        setErrors(Object.fromEntries(Object.entries(fe).map(([k, v]) => [FIELD[k] ?? k, v])));
        setFormError(governanceError(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const body = (
    <>
      <PageHead
        title={creating ? 'New meeting' : `Edit ${meeting.title}`}
        sub={
          creating
            ? 'Save a draft first; the notice goes out only when you publish it.'
            : `${meeting.meetingNo ?? 'Draft, not numbered yet'} · ${MEETING_TYPE_LABEL[meeting.meetingType]}`
        }
        actions={
          <Link href={back} className="text-[13px] font-semibold text-navy">
            Back
          </Link>
        }
      />
      {!allowed ? (
        <Alert tone="warn">You do not have permission to {creating ? 'create' : 'edit'} meetings.</Alert>
      ) : locked ? (
        <Card>
          <p className="mb-2 text-[14px]">
            This meeting is{' '}
            <Chip tone={MEETING_STATUS_CHIP[meeting.status][1]}>
              {MEETING_STATUS_CHIP[meeting.status][0]}
            </Chip>{' '}
            and can no longer be changed.
          </p>
          <Link href={back} className="font-semibold text-navy">
            Back to the meeting
          </Link>
        </Card>
      ) : (
        <Card>
          {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
          {formError && (
            <div className="mb-3">
              <Alert tone="bad">{formError}</Alert>
            </div>
          )}
          <form onSubmit={submit} noValidate aria-label={creating ? 'New meeting' : 'Edit meeting'}>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {creating ? (
                <Select
                  label="Meeting type"
                  required
                  value={f.meetingType}
                  onChange={e => {
                    const t = e.target.value as MeetingForm['meetingType'];
                    setF(x => ({
                      ...x,
                      meetingType: t,
                      agendaTemplate: t === 'AGM' ? x.agendaTemplate : 'NONE',
                    }));
                  }}
                  hint={
                    f.meetingType === 'COMMITTEE'
                      ? 'The seated committee is invited.'
                      : f.meetingType === 'SUB_COMMITTEE'
                        ? 'Invite members by hand below.'
                        : 'Every owner is invited and the notice goes out as a society notice.'
                  }
                  options={MEETING_TYPES.map(t => ({ value: t, label: MEETING_TYPE_LABEL[t] }))}
                />
              ) : (
                <Input label="Meeting type" value={MEETING_TYPE_LABEL[f.meetingType]} readOnly />
              )}
              <Select
                label="Mode"
                required
                value={f.mode}
                onChange={e => set('mode', e.target.value as MeetingForm['mode'])}
                options={MEETING_MODES.map(m => ({ value: m, label: MEETING_MODE_LABEL[m] }))}
              />
            </div>
            <Input
              label="Title"
              required
              maxLength={200}
              value={f.title}
              error={errors.title}
              onChange={e => set('title', e.target.value)}
            />
            <Textarea
              label="Description"
              rows={3}
              maxLength={2000}
              value={f.description}
              error={errors.description}
              onChange={e => set('description', e.target.value)}
            />
            <div className="grid gap-x-4 sm:grid-cols-2">
              {needsVenue(f.mode) && (
                <Input
                  label="Venue"
                  maxLength={200}
                  value={f.venue}
                  error={errors.venue}
                  hint="Needed before the notice is issued."
                  onChange={e => set('venue', e.target.value)}
                />
              )}
              {needsLink(f.mode) && (
                <Input
                  label="Online link"
                  type="url"
                  maxLength={500}
                  placeholder="https://"
                  value={f.onlineLink}
                  error={errors.onlineLink}
                  hint="Needed before the notice is issued."
                  onChange={e => set('onlineLink', e.target.value)}
                />
              )}
            </div>
            <div className="grid gap-x-4 sm:grid-cols-2">
              <Input
                label="Starts at"
                type="datetime-local"
                required
                value={f.start}
                error={errors.start}
                hint="Society time (India)."
                onChange={e => set('start', e.target.value)}
              />
              <Input
                label="Ends at"
                type="datetime-local"
                value={f.end}
                error={errors.end}
                onChange={e => set('end', e.target.value)}
              />
            </div>
            {rescheduling && (
              <div className="mb-3">
                <Alert tone="warn">
                  The notice is already issued. A new date is checked against the notice period from today,
                  every invitee is told and the notice PDF is made again.
                </Alert>
              </div>
            )}
            {creating && f.meetingType === 'AGM' && (
              <Select
                label="Agenda"
                value={f.agendaTemplate}
                error={errors.agendaTemplate}
                onChange={e => set('agendaTemplate', e.target.value as MeetingForm['agendaTemplate'])}
                hint="The standard agenda has the usual AGM items; check it against your bye-laws."
                options={[
                  { value: 'NONE', label: 'Start with an empty agenda' },
                  { value: 'AGM_STANDARD', label: 'Standard AGM agenda' },
                ]}
              />
            )}
            {creating && f.meetingType === 'SUB_COMMITTEE' && (
              <fieldset className="mb-3">
                <legend className="mb-2 text-[14px] font-semibold">Members to invite</legend>
                <MemberSearch
                  exclude={f.invitees.map(i => i.userId)}
                  error={errors.invitees}
                  onPick={m => f.invitees.length < 100 && set('invitees', [...f.invitees, m])}
                />
                {f.invitees.length > 0 && (
                  <ul aria-label="Invited members" className="flex flex-wrap gap-2">
                    {f.invitees.map(i => (
                      <li
                        key={i.userId}
                        className="flex items-center gap-1 rounded-full bg-white/70 py-1 pl-3 pr-1 text-[13px]"
                      >
                        {i.name}
                        <button
                          type="button"
                          aria-label={`Remove ${i.name}`}
                          className="rounded-full px-2 text-muted hover:bg-black/5"
                          onClick={() =>
                            set(
                              'invitees',
                              f.invitees.filter(x => x.userId !== i.userId),
                            )
                          }
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </fieldset>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <Link href={back} className="px-3 py-2 text-[14px] font-semibold text-navy">
                Cancel
              </Link>
              <Button type="submit" loading={busy}>
                {creating ? 'Save draft' : 'Save changes'}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </>
  );
  return creating ? <Page>{body}</Page> : body;
}
