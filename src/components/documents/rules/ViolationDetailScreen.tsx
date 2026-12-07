'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { societyToday } from '@/services/documentsMappers';
import { violationsService } from '@/services/documents.rulebook';
import type { ViolationView } from '@/types/documents';
import { DECISION_LABEL, VIOLATION_STATUS_CHIP, documentsError } from '../format';
import { useDocumentsCaps, useViolation } from '../hooks';
import {
  AppealDecisionDialog,
  DecisionDialog,
  EditViolationDialog,
  HearingDialog,
  NoticeDialog,
  TextDialog,
  WaiveDialog,
} from './ViolationDialogs';
import { RuleLoad, StepTracker, VIOLATIONS_HREF, dateTime, dayText, openDownload, ruleHref } from './parts';

type Dialog = 'edit' | 'notice' | 'response' | 'hearing' | 'decide' | 'appeal' | 'appealDecision' | 'waive';
const OPEN = ['REPORTED', 'NOTICE_SENT', 'HEARING_SCHEDULED'];
const ANSWERABLE = ['NOTICE_SENT', 'HEARING_SCHEDULED'];

/** Which step actions the member may take now (the API checks every guard again). */
export function violationActions(
  v: ViolationView,
  caps: { edit: boolean; decide: boolean },
  today = societyToday(),
): Dialog[] {
  const out: Dialog[] = [];
  const pending = v.approval?.status === 'PENDING';
  if (caps.edit && v.status === 'REPORTED') out.push('edit', 'notice');
  if (caps.edit && ANSWERABLE.includes(v.status) && !v.respondedAt) out.push('response');
  if (caps.edit && ANSWERABLE.includes(v.status)) out.push('hearing');
  if (caps.decide && OPEN.includes(v.status)) out.push('decide');
  if (caps.edit && v.status === 'FINED' && !v.appealFiledAt && !!v.appealUntil && today <= v.appealUntil)
    out.push('appeal');
  if (caps.decide && v.status === 'APPEAL_PENDING' && !pending) out.push('appealDecision');
  if (caps.edit && v.status === 'FINED' && v.invoiceId && Number(v.waivedPercent ?? 0) < 100 && !pending)
    out.push('waive');
  return out;
}

const ACTION_LABEL: Record<Dialog, string> = {
  edit: 'Edit report',
  notice: 'Send notice',
  response: 'Record response',
  hearing: 'Schedule hearing',
  decide: 'Decide',
  appeal: 'Record appeal',
  appealDecision: 'Decide appeal',
  waive: 'Waive fine',
};

function KV({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 border-b border-[var(--line)] py-1.5 text-[14px] last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 text-right font-semibold">{children}</dd>
    </div>
  );
}

function Detail({ v, reload }: { v: ViolationView; reload: () => void }) {
  const caps = useDocumentsCaps();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [label, tone] = VIOLATION_STATUS_CHIP[v.status] ?? [v.status, 'neutral'];
  const actions = violationActions(v, caps.violations);
  const close = () => setDialog(null);
  const done = () => (setDialog(null), reload());
  const download = async (fileId: number) => {
    setError(null);
    try {
      openDownload(await violationsService.evidenceUrl(v.id, fileId));
    } catch (e) {
      setError(documentsError(e));
    }
  };

  return (
    <>
      <PageHead
        title={`${v.unitLabel} · ${v.rule.title}`}
        sub={`Reported ${dateTime(v.reportedAt)}${v.offenceNo ? ` · offence ${v.offenceNo} of this rule` : ''}`}
        actions={
          <>
            <Chip tone={tone}>{label}</Chip>
            {v.isRepeatOffender && <Chip tone="bad">Repeat offender</Chip>}
            {actions.map(a => (
              <Button
                key={a}
                variant={a === 'decide' || a === 'appealDecision' ? 'primary' : 'glass'}
                onClick={() => setDialog(a)}
              >
                {a === 'hearing' && v.status === 'HEARING_SCHEDULED' ? 'Move hearing' : ACTION_LABEL[a]}
              </Button>
            ))}
          </>
        }
      />
      <p className="-mt-3 mb-4 text-[14px]">
        <Link href={VIOLATIONS_HREF} className="font-semibold text-navy underline">
          Back to violations
        </Link>
      </p>
      <StepTracker violation={v} />
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {v.approval?.status === 'PENDING' && (
        <div className="mb-3">
          <Alert tone="info">A waiver is waiting for approval in Approvals.</Alert>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Report">
          <dl>
            <KV label="Flat">{v.unitLabel}</KV>
            {v.offenderName && <KV label="Resident">{v.offenderName}</KV>}
            <KV label="Rule">
              <Link href={ruleHref(v.rule.id)} className="text-navy underline">
                {v.rule.title} (version {v.rule.versionNo})
              </Link>
            </KV>
            <KV label="Happened on">{dayText(v.occurredOn)}</KV>
            {v.location && <KV label="Where">{v.location}</KV>}
            <KV label="Reported by">
              {v.source === 'SYSTEM' ? 'Another module' : (v.reportedBy?.name ?? '-')}
            </KV>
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
        <Card title="Notice and response">
          {v.noticeIssuedAt ? (
            <>
              <dl>
                <KV label="Notice sent">{dateTime(v.noticeIssuedAt)}</KV>
                <KV label="Reply by">{dayText(v.responseDueOn)}</KV>
                {v.hearingAt && (
                  <KV label="Hearing">
                    {dateTime(v.hearingAt)}
                    {v.hearingVenue ? `, ${v.hearingVenue}` : ''}
                  </KV>
                )}
              </dl>
              {v.noticeMessage && <p className="mt-3 whitespace-pre-line text-[14px]">{v.noticeMessage}</p>}
              <h3 className="mt-4 text-[13px] font-bold uppercase tracking-wide text-muted">Response</h3>
              {v.respondedAt ? (
                <>
                  <p className="text-[12.5px] text-muted">{dateTime(v.respondedAt)}</p>
                  <p className="whitespace-pre-line text-[14px]">{v.responseText}</p>
                </>
              ) : (
                <p className="text-[14px] text-muted">No response yet.</p>
              )}
            </>
          ) : (
            <p className="text-[14px] text-muted">
              {OPEN.includes(v.status) ? 'No notice sent yet.' : 'Decided without a notice.'}
            </p>
          )}
        </Card>
        {v.decision && (
          <Card title="Decision">
            <dl>
              <KV label="Decision">{DECISION_LABEL[v.decision] ?? v.decision}</KV>
              <KV label="Decided on">{dayText(v.decidedOn)}</KV>
              {v.decidedBy && <KV label="Decided by">{v.decidedBy.name}</KV>}
              {v.finePaise != null && (
                <KV label="Fine">
                  {inr(v.finePaise)}
                  {v.baseFinePaise != null && v.multiplierPercent != null
                    ? ` (${inr(v.baseFinePaise)} × ${v.multiplierPercent} %)`
                    : ''}
                </KV>
              )}
              {v.waivedPaise > 0 && (
                <KV label="Waived">
                  {inr(v.waivedPaise)}
                  {v.waivedPercent ? ` (${Number(v.waivedPercent)} %)` : ''}
                </KV>
              )}
              {v.invoiceNo && (
                <KV label="Invoice">
                  <Link href={`/admin/billing/invoices?unitId=${v.unitId}`} className="text-navy underline">
                    {v.invoiceNo}
                  </Link>
                  {v.fineDueOn ? `, due ${dayText(v.fineDueOn)}` : ''}
                </KV>
              )}
            </dl>
            {v.decisionNote && <p className="mt-3 whitespace-pre-line text-[14px]">{v.decisionNote}</p>}
          </Card>
        )}
        {(v.appealUntil || v.appealFiledAt) && (
          <Card title="Appeal">
            <dl>
              {v.appealUntil && <KV label="Appeal until">{dayText(v.appealUntil)}</KV>}
              {v.appealFiledAt && <KV label="Filed">{dateTime(v.appealFiledAt)}</KV>}
              {v.appealOutcome && (
                <KV label="Outcome">{v.appealOutcome === 'ALLOWED' ? 'Allowed' : 'Rejected'}</KV>
              )}
            </dl>
            {v.appealText && <p className="mt-3 whitespace-pre-line text-[14px]">{v.appealText}</p>}
          </Card>
        )}
      </div>
      {dialog === 'edit' && <EditViolationDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'notice' && <NoticeDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'hearing' && <HearingDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'decide' && <DecisionDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'appealDecision' && <AppealDecisionDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'waive' && <WaiveDialog v={v} onClose={close} onDone={done} />}
      {dialog === 'response' && (
        <TextDialog
          title="Record the flat's response"
          description="For a reply given on paper or in person."
          label="Response"
          submitLabel="Save response"
          min={5}
          max={2000}
          send={text => violationsService.response(v.id, { text })}
          doneMessage="Response recorded."
          onClose={close}
          onDone={done}
        />
      )}
      {dialog === 'appeal' && (
        <TextDialog
          title="Record an appeal"
          description={`On behalf of ${v.unitLabel}, until ${dayText(v.appealUntil)}.`}
          label="Appeal"
          submitLabel="Save appeal"
          min={10}
          max={2000}
          send={text => violationsService.appeal(v.id, { text })}
          doneMessage="Appeal recorded."
          onClose={close}
          onDone={() => (toast.show('Someone other than the decider decides the appeal.'), done())}
        />
      )}
    </>
  );
}

/**
 * Violations › detail (spec 11.1, 6.7, BR-23-50 to BR-23-60): the step tracker, the report with its evidence (short
 * download links), notice, response, hearing, decision with the fine and its invoice, appeal and waiver. Each step
 * shows only when the member holds its permission and the state allows it; decisions ask for a fresh code.
 */
export function ViolationDetailScreen({ violationId }: { violationId: number }) {
  const load = useViolation(violationId);
  return (
    <Page>
      <RuleLoad load={load} feature="Violations" rows={6}>
        {v => <Detail key={`${v.id}-${v.version}`} v={v} reload={load.reload} />}
      </RuleLoad>
    </Page>
  );
}
