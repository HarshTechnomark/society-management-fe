'use client';
import Link from 'next/link';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { shortDate } from '@/lib/money';
import { approvalHref } from '@/components/approvals/links';
import { minutesService } from '@/services/governance.meetings';
import type { MeetingDetail, Minutes } from '@/types/governance';
import { MINUTES_STATUS_CHIP, governanceError } from '../format';
import { useGovernanceCaps, useMinutes } from '../hooks';
import { GovLoad, dateTime, useActions } from './parts';
import { MinutesText } from '../MinutesText';

export const MINUTES_MAX = 100_000;
/** Minutes exist for a closed or adjourned meeting (BR-22-32). */
export const minutesOpen = (m: Pick<MeetingDetail, 'status'>) =>
  m.status === 'CLOSED' || m.status === 'ADJOURNED';

function PdfButton({ meetingId }: { meetingId: number }) {
  const [state, setState] = useState<{ url?: string; error?: string; busy?: boolean } | null>(null);
  if (state?.url)
    return (
      <a href={state.url} target="_blank" rel="noreferrer" className={buttonClasses('glass', 'sm')}>
        Open the PDF
      </a>
    );
  return (
    <span className="inline-flex flex-col">
      <Button
        size="sm"
        variant="glass"
        loading={state?.busy}
        onClick={async () => {
          setState({ busy: true });
          try {
            setState({ url: (await minutesService.downloadUrl(meetingId)).url });
          } catch (e) {
            setState({ error: governanceError(e) });
          }
        }}
      >
        Download PDF
      </Button>
      {state?.error && (
        <span role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
          {state.error}
        </span>
      )}
    </span>
  );
}

function Editor({
  meeting,
  minutes,
  reload,
}: {
  meeting: MeetingDetail;
  minutes: Minutes;
  reload: () => void;
}) {
  const caps = useGovernanceCaps();
  const act = useActions(reload);
  const [text, setText] = useState(minutes.text ?? '');
  const [asking, setAsking] = useState<'replace' | 'erratum' | null>(null);
  const s = minutes.status;
  const [sl, st] = MINUTES_STATUS_CHIP[s];
  const editable = (s === 'NOT_STARTED' || s === 'DRAFT') && caps.minutes.draft;
  const dirty = text !== (minutes.text ?? '');
  const tooLong = text.length > MINUTES_MAX;

  const generate = (replace: boolean) =>
    act.run(
      'generate',
      async () => {
        const m = await minutesService.generateDraft(meeting.id, replace);
        setText(m.text ?? '');
      },
      'Draft minutes written from the meeting record.',
    );

  return (
    <div>
      {act.banner}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={st}>{sl}</Chip>
        {minutes.dueBy && s !== 'APPROVED' && (
          <span className="text-[13px] text-muted">Approve by {shortDate(minutes.dueBy)}</span>
        )}
        {s === 'APPROVED' && minutes.approvedAt && (
          <span className="text-[13px] text-muted">
            Approved {dateTime(minutes.approvedAt)}
            {minutes.approvedBy ? ` by ${minutes.approvedBy.name}` : ''}
          </span>
        )}
        <span className="ml-auto flex flex-wrap gap-2">
          {editable && (
            <Button
              size="sm"
              variant="glass"
              loading={act.busy === 'generate'}
              onClick={() => (minutes.text?.trim() ? setAsking('replace') : generate(false))}
            >
              Generate draft
            </Button>
          )}
          {s === 'APPROVED' && minutes.documentId != null && <PdfButton meetingId={meeting.id} />}
          {s === 'APPROVED' && caps.minutes.erratum && (
            <Button
              size="sm"
              variant="glass"
              disabled={minutes.errata.length >= 50}
              onClick={() => setAsking('erratum')}
            >
              Add erratum
            </Button>
          )}
        </span>
      </div>
      {s === 'DRAFT' && minutes.returnComment && (
        <div className="mb-3">
          <Alert tone="warn">Sent back by the approver: {minutes.returnComment}</Alert>
        </div>
      )}
      {s === 'IN_APPROVAL' && (
        <div className="mb-3">
          <Alert tone="info">
            Waiting for approval; the text cannot change now.{' '}
            {minutes.approvalRequestId && (
              <Link href={approvalHref(minutes.approvalRequestId)} className="font-semibold underline">
                Open the approval request
              </Link>
            )}
          </Alert>
        </div>
      )}
      {editable ? (
        <>
          <Textarea
            label="Minutes"
            rows={18}
            value={text}
            error={tooLong ? `Use at most ${MINUTES_MAX.toLocaleString('en-IN')} characters.` : null}
            hint="Headings (#), lists, bold and italics are kept; any HTML is removed."
            onChange={e => setText(e.target.value)}
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              variant="glass"
              disabled={!dirty || !text.trim() || tooLong}
              loading={act.busy === 'save'}
              onClick={() =>
                act.run(
                  'save',
                  () => minutesService.save(meeting.id, { version: minutes.version, minutesText: text }),
                  'Minutes saved.',
                )
              }
            >
              Save draft
            </Button>
            {caps.minutes.submit && (
              <Button
                disabled={dirty || !(minutes.text ?? '').trim() || s !== 'DRAFT'}
                title={dirty ? 'Save the draft first.' : undefined}
                loading={act.busy === 'submit'}
                onClick={() =>
                  act.run(
                    'submit',
                    () => minutesService.submit(meeting.id, { version: minutes.version }),
                    'Sent for approval. Someone other than you must approve.',
                  )
                }
              >
                Send for approval
              </Button>
            )}
          </div>
        </>
      ) : (
        <article aria-label="Minutes text" className="rounded-[14px] bg-white/60 p-4 text-[14px]">
          {minutes.text?.trim() ? <MinutesText text={minutes.text} /> : 'No minutes written yet.'}
        </article>
      )}
      {s === 'APPROVED' && minutes.contentHash && (
        <p className="mt-2 break-all text-[12px] text-muted">Fingerprint (SHA-256): {minutes.contentHash}</p>
      )}
      {minutes.errata.length > 0 && (
        <section aria-label="Errata" className="mt-4">
          <h3 className="mb-2 text-[14px] font-bold uppercase tracking-wide text-muted">Errata</h3>
          <ol className="flex flex-col gap-2">
            {minutes.errata.map((x, i) => (
              <li key={i} className="rounded-[14px] bg-white/60 p-3 text-[13.5px]">
                <p>{x.text}</p>
                <p className="text-[12.5px] text-muted">
                  {dateTime(x.at)}
                  {x.by ? ` · ${x.by.name}` : ''}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}
      <Modal
        open={asking === 'replace'}
        onClose={() => setAsking(null)}
        title="Replace the current text?"
        description="The draft is written again from the meeting record. Your edits are lost."
        footer={
          <>
            <Button variant="ghost" onClick={() => setAsking(null)}>
              Keep my text
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setAsking(null);
                void generate(true);
              }}
            >
              Replace
            </Button>
          </>
        }
      >
        <p className="text-[14px]">
          The meeting record has the attendance, agenda notes, resolutions and action items.
        </p>
      </Modal>
      {asking === 'erratum' && (
        <ErratumDialog
          meetingId={meeting.id}
          onClose={() => setAsking(null)}
          onDone={() => (setAsking(null), reload())}
        />
      )}
    </div>
  );
}

function ErratumDialog({
  meetingId,
  onClose,
  onDone,
}: {
  meetingId: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [text, setText] = useState('');
  return (
    <FormDialog
      title="Add an erratum"
      description="Approved minutes never change; an erratum is added below them and the PDF is made again."
      submitLabel="Add erratum"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const t = text.trim();
        if (t.length < 1 || t.length > 1000) return { error: 'Write 1 to 1,000 characters.' };
        try {
          await minutesService.addErratum(meetingId, t);
          return { message: 'Erratum added.' };
        } catch (e) {
          return { error: governanceError(e) };
        }
      }}
    >
      <Textarea
        label="Correction"
        rows={4}
        maxLength={1000}
        value={text}
        onChange={e => setText(e.target.value)}
      />
    </FormDialog>
  );
}

/**
 * Meeting detail › Minutes (spec 11.1, 8.5, 6.2): Generate draft (replacing text only after a confirm), the editor,
 * Send for approval (module 14 `MINUTES`), the status and return comment, errata after approval and the PDF.
 */
export function MinutesTab({ meeting }: { meeting: MeetingDetail }) {
  const load = useMinutes(minutesOpen(meeting) ? meeting.id : null);
  if (!minutesOpen(meeting))
    return (
      <p className="text-[14px] text-muted">
        Minutes can be written once the meeting is closed or adjourned.
      </p>
    );
  return (
    <GovLoad load={load} feature="Minutes" rows={4}>
      {m => <Editor key={`${m.status}-${m.version}`} meeting={meeting} minutes={m} reload={load.reload} />}
    </GovLoad>
  );
}
