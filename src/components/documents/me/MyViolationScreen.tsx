'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { inr } from '@/lib/money';
import { meViolationsService } from '@/services/documents.rulebook';
import type { ResidentViolationView } from '@/types/documents';
import { DECISION_LABEL, VIOLATION_STATUS_CHIP, documentsError } from '../format';
import { useDocumentsCaps, useMyViolation } from '../hooks';
import { TextDialog } from '../rules/ViolationDialogs';
import { RuleLoad, StepTracker, dateTime, dayText, openDownload } from '../rules/parts';

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-b border-[var(--line)] py-1.5 text-[14px] last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}

function Detail({ v, reload }: { v: ResidentViolationView; reload: () => void }) {
  const caps = useDocumentsCaps();
  const [dialog, setDialog] = useState<'respond' | 'appeal' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, tone] = VIOLATION_STATUS_CHIP[v.status] ?? [v.status, 'neutral'];
  const canRespond = caps.me.act && v.canRespond;
  const canAppeal = caps.me.act && v.canAppeal;
  const download = async (fileId: number) => {
    setError(null);
    try {
      openDownload(await meViolationsService.evidenceUrl(v.id, fileId));
    } catch (e) {
      setError(documentsError(e));
    }
  };
  const done = () => (setDialog(null), reload());
  return (
    <>
      <PageHead
        title={v.rule.title}
        sub={`${v.unitLabel} · happened on ${dayText(v.occurredOn)}`}
        actions={<Chip tone={tone}>{label}</Chip>}
      />
      <p className="-mt-3 mb-4 text-[14px]">
        <Link href="/resident/violations" className="font-semibold text-navy underline">
          Back to my violations
        </Link>
      </p>
      <StepTracker violation={v} />
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {canRespond && (
        <div className="mb-3">
          <Alert tone="warn">
            Please reply{v.responseDueOn ? ` by ${dayText(v.responseDueOn)}` : ''}.{' '}
            <Button size="xs" className="ml-1" onClick={() => setDialog('respond')}>
              Reply to the notice
            </Button>
          </Alert>
        </div>
      )}
      {canAppeal && (
        <div className="mb-3">
          <Alert tone="info">
            You can appeal this fine{v.appealUntil ? ` until ${dayText(v.appealUntil)}` : ''}.{' '}
            <Button size="xs" variant="glass" className="ml-1" onClick={() => setDialog('appeal')}>
              Appeal
            </Button>
          </Alert>
        </div>
      )}
      <div className="flex flex-col gap-4">
        <Card title="What happened">
          <dl>
            <KV label="Flat">{v.unitLabel}</KV>
            <KV label="Rule">{v.rule.title}</KV>
            <KV label="Date">{dayText(v.occurredOn)}</KV>
            {v.location && <KV label="Where">{v.location}</KV>}
          </dl>
          <p className="mt-3 whitespace-pre-line text-[14px]">{v.description}</p>
          {v.evidence.length > 0 && (
            <ul aria-label="Evidence" className="mt-3 flex flex-col gap-1 text-[14px]">
              {v.evidence.map(f => (
                <li key={f.fileId}>
                  <button
                    type="button"
                    className="font-semibold text-navy underline"
                    onClick={() => void download(f.fileId)}
                  >
                    {f.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {v.noticeIssuedAt && (
          <Card title="Notice">
            <dl>
              <KV label="Sent">{dateTime(v.noticeIssuedAt)}</KV>
              {v.responseDueOn && <KV label="Reply by">{dayText(v.responseDueOn)}</KV>}
              {v.hearingAt && (
                <KV label="Hearing">
                  {dateTime(v.hearingAt)}
                  {v.hearingVenue ? `, ${v.hearingVenue}` : ''}
                </KV>
              )}
            </dl>
            {v.noticeMessage && <p className="mt-3 whitespace-pre-line text-[14px]">{v.noticeMessage}</p>}
            {v.respondedAt && (
              <>
                <h3 className="mt-4 text-[13px] font-bold uppercase tracking-wide text-muted">
                  Your reply ({dateTime(v.respondedAt)})
                </h3>
                <p className="whitespace-pre-line text-[14px]">{v.responseText}</p>
              </>
            )}
          </Card>
        )}
        {v.decision && (
          <Card title="Decision">
            <dl>
              <KV label="Decision">{DECISION_LABEL[v.decision] ?? v.decision}</KV>
              <KV label="Decided on">{dayText(v.decidedOn)}</KV>
              {v.finePaise != null && <KV label="Fine">{inr(v.finePaise)}</KV>}
              {v.waivedPaise > 0 && <KV label="Waived">{inr(v.waivedPaise)}</KV>}
              {v.invoiceId && (
                <KV label="Invoice">
                  <Link href={`/resident/bills/${v.invoiceId}`} className="text-navy underline">
                    {v.invoiceNo ?? 'View bill'}
                  </Link>
                  {v.fineDueOn ? `, due ${dayText(v.fineDueOn)}` : ''}
                </KV>
              )}
            </dl>
            {v.decisionNote && <p className="mt-3 whitespace-pre-line text-[14px]">{v.decisionNote}</p>}
          </Card>
        )}
        {v.appealFiledAt && (
          <Card title="Your appeal">
            <dl>
              <KV label="Filed">{dateTime(v.appealFiledAt)}</KV>
              <KV label="Outcome">
                {v.appealOutcome === 'ALLOWED'
                  ? 'Allowed'
                  : v.appealOutcome === 'REJECTED'
                    ? 'Rejected'
                    : 'Waiting for a decision'}
              </KV>
            </dl>
            {v.appealText && <p className="mt-3 whitespace-pre-line text-[14px]">{v.appealText}</p>}
          </Card>
        )}
      </div>
      {dialog === 'respond' && (
        <TextDialog
          title="Reply to the notice"
          description="The committee reads your reply before deciding."
          label="Your reply"
          submitLabel="Send reply"
          min={5}
          max={2000}
          send={text => meViolationsService.respond(v.id, { text })}
          doneMessage="Your reply was sent."
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog === 'appeal' && (
        <TextDialog
          title="Appeal this fine"
          description="You can appeal once. Someone other than the person who fined you decides."
          label="Why the fine should be withdrawn"
          submitLabel="Send appeal"
          min={10}
          max={2000}
          send={text => meViolationsService.appeal(v.id, { text })}
          doneMessage="Your appeal was sent."
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
    </>
  );
}

/**
 * Resident app › My violations › detail (spec 11.2, BR-23-53, BR-23-57, BR-23-60): the notice and hearing, my reply
 * (`canRespond`), the decision with the fine invoice, my appeal (`canAppeal`) and the evidence once the notice is
 * sent. Never the reporter, the decider or the suggested fine (the mapper drops them).
 */
export function MyViolationScreen({ violationId }: { violationId: number }) {
  const load = useMyViolation(violationId);
  return (
    <Page>
      <RuleLoad load={load} feature="My violations" rows={5}>
        {v => <Detail key={`${v.id}-${v.version}`} v={v} reload={load.reload} />}
      </RuleLoad>
    </Page>
  );
}
