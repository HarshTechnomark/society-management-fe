'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { useMe } from '@/lib/auth';
import { inr } from '@/lib/money';
import { workOrdersService } from '@/services/vendors.assets';
import type { WorkOrderDetail } from '@/types/vendors';
import {
  PRIORITY_CHIP,
  SOURCE_LABEL,
  WORK_ORDER_STATUS_CHIP,
  WORK_TYPE_LABEL,
  isPlanError,
  isStale,
  milliText,
  minutesLabel,
  plainVendorsError,
  vendorsError,
} from '../format';
import { useVendorsCaps } from '../hooks';
import { StaleNote, dateTimeText } from '../assets/partC';
import {
  AssignDialog,
  CancelDialog,
  CompleteDialog,
  CostsDialog,
  HoldDialog,
  VerifyDialog,
} from './WorkOrderDialogs';

type Dialog = 'ASSIGN' | 'HOLD' | 'COMPLETE' | 'APPROVE' | 'REOPEN' | 'CANCEL' | 'COSTS' | null;

const CHECKLIST_LABEL = {
  PASS: ['Passed', 'ok'],
  FAIL: ['Failed', 'bad'],
  PARTIAL: ['Partly passed', 'warn'],
} as const;

/** "vendors.work_order.started" → "Started". */
export const timelineLabel = (action: string) => {
  const last = action.split('.').at(-1) ?? action;
  const s = last.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Which actions the office may take on a work order now (6.8). */
export function workOrderActions(w: WorkOrderDetail, edit: boolean, meId: number | null) {
  const open = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'].includes(w.status);
  const mine = w.completedBy != null && meId != null && w.completedBy.id === meId;
  return {
    assign: edit && open,
    start: edit && w.status === 'ASSIGNED',
    hold: edit && w.status === 'IN_PROGRESS',
    resume: edit && w.status === 'ON_HOLD',
    complete: edit && w.status === 'IN_PROGRESS',
    verify: edit && w.status === 'COMPLETED' && !mine,
    /** The member completed it, so someone else signs off (BR-21-59). */
    ownCompletion: edit && w.status === 'COMPLETED' && mine,
    reopenLimit: w.reopenCount >= 5,
    cancel: edit && open,
    costs: edit && w.status !== 'VERIFIED' && w.status !== 'CANCELLED',
  };
}

/** S12 work order drawer: details, ticket link, assignee, SLA, photos, checklist, costs, actions, sign-off. */
export function WorkOrderDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const caps = useVendorsCaps();
  const { me } = useMe();
  const toast = useToast();
  const load = useLoad(
    () =>
      workOrdersService.detail(id).catch(e => {
        throw plainVendorsError(e);
      }),
    id,
  );
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);

  const onStale = () => {
    setDialog(null);
    setStale(true);
  };
  const done = (message: string) => {
    toast.show(message);
    setDialog(null);
    setStale(false);
    load.reload();
    onChanged();
  };
  const failed = (e: unknown) => {
    if (isStale(e)) onStale();
    else {
      setDialog(null);
      toast.show(vendorsError(e), 'error');
    }
  };
  const quick = async (action: 'START' | 'RESUME', w: WorkOrderDetail) => {
    setBusy(true);
    try {
      await workOrdersService.act(w.id, { action, version: w.version });
      done(action === 'START' ? 'Work started' : 'Work resumed');
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };

  const w = load.data;
  let body: ReactNode;
  let footer: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Work orders" />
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
  } else if (!w) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const can = workOrderActions(w, caps.workOrders.edit, me?.user.id ?? null);
    const [sLabel, sTone] = WORK_ORDER_STATUS_CHIP[w.status];
    const showSla = caps.workOrders.sla && (w.responseDueAt != null || w.slaBreached);
    const readingNeeded =
      w.meterReadingRequired === true &&
      w.meterReadingMilli == null &&
      ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'].includes(w.status);
    body = (
      <>
        {stale && <StaleNote what="work order" onReload={() => (setStale(false), load.reload())} />}
        <div className="mb-3 flex flex-wrap gap-1.5">
          <Chip tone={sTone}>{sLabel}</Chip>
          <Chip tone={PRIORITY_CHIP[w.priority][1]}>{PRIORITY_CHIP[w.priority][0]}</Chip>
          <Chip tone="neutral">{WORK_TYPE_LABEL[w.workType]}</Chip>
          {w.isOverdue && <Chip tone="bad">Overdue</Chip>}
          {showSla && w.slaBreached && <Chip tone="bad">SLA breached</Chip>}
        </div>
        {can.ownCompletion && (
          <div className="mb-3">
            <Alert tone="info">You recorded the completion, so someone else must sign it off.</Alert>
          </div>
        )}
        {readingNeeded && (
          <div className="mb-3">
            <Alert tone="info">
              Meter reading needed: enter the meter reading when you complete this work.
            </Alert>
          </div>
        )}
        {w.status === 'ON_HOLD' && w.holdReason && (
          <div className="mb-3">
            <Alert tone="warn">On hold: {w.holdReason}</Alert>
          </div>
        )}
        <Section title="Details">
          <dl>
            <KV label="Title">{w.title}</KV>
            {w.description && <KV label="Description">{w.description}</KV>}
            <KV label="Source">
              {SOURCE_LABEL[w.source]}
              {w.schedule && ` · ${w.schedule.title}`}
            </KV>
            {w.ticketId != null && (
              <KV label="Ticket">
                <Link className="text-navy underline" href={`/admin/issues/${w.ticketId}`}>
                  {w.ticket?.title ?? `Ticket ${w.ticketId}`}
                </Link>
              </KV>
            )}
            <KV label="For">
              {w.asset ? (
                <Link className="text-navy underline" href={`/admin/assets/${w.asset.id}`}>
                  {w.asset.assetCode} · {w.asset.name}
                </Link>
              ) : (
                (w.unitLabel ?? w.locationLabel ?? '-')
              )}
            </KV>
            {w.asset && w.locationLabel && <KV label="Where">{w.locationLabel}</KV>}
            <KV label="Due">{dateTimeText(w.dueAt)}</KV>
          </dl>
        </Section>
        <Section
          title="Assignee"
          action={
            can.assign && (
              <Button size="xs" variant="glass" onClick={() => setDialog('ASSIGN')}>
                {w.assignee ? 'Reassign' : 'Assign'}
              </Button>
            )
          }
        >
          <dl>
            <KV label="Assigned to">{w.assignee?.name ?? 'Not assigned'}</KV>
            {w.assignedAt && <KV label="Assigned at">{dateTimeText(w.assignedAt)}</KV>}
            {showSla && <KV label="Respond by (SLA)">{dateTimeText(w.responseDueAt)}</KV>}
            {w.startedAt && <KV label="Started">{dateTimeText(w.startedAt)}</KV>}
            {w.completedAt && (
              <KV label="Completed">
                {dateTimeText(w.completedAt)}
                {w.completedBy && ` by ${w.completedBy.name}`}
              </KV>
            )}
            {w.completionNote && <KV label="Completion note">{w.completionNote}</KV>}
            {w.verifiedAt && (
              <KV label="Signed off">
                {dateTimeText(w.verifiedAt)}
                {w.verifiedBy && ` by ${w.verifiedBy.name}`}
              </KV>
            )}
            {w.signOffNote && <KV label="Sign-off note">{w.signOffNote}</KV>}
            {w.rating != null && <KV label="Rating">{'★'.repeat(w.rating)}</KV>}
            {w.reopenCount > 0 && <KV label="Reopened">{w.reopenCount} times</KV>}
          </dl>
        </Section>
        <Section title="Proof">
          <dl>
            <KV label="Photos">
              {w.photos.length
                ? w.photos.map(p => p.name ?? `File ${p.id}`).join(', ')
                : w.photoRequired
                  ? 'Needed at completion'
                  : 'None'}
            </KV>
            {w.checklist.templateId != null && (
              <KV label="Checklist">
                {w.checklist.result ? (
                  <Chip tone={CHECKLIST_LABEL[w.checklist.result][1]}>
                    {CHECKLIST_LABEL[w.checklist.result][0]}
                  </Chip>
                ) : (
                  'Not done yet'
                )}
              </KV>
            )}
            {w.meterReadingMilli != null ? (
              <KV label="Meter reading">{milliText(w.meterReadingMilli)}</KV>
            ) : (
              w.meterReadingRequired && <KV label="Meter reading">Needed at completion</KV>
            )}
            {w.downtimeMinutes != null && <KV label="Downtime">{minutesLabel(w.downtimeMinutes)}</KV>}
          </dl>
        </Section>
        <Section
          title="Costs"
          action={
            can.costs && (
              <Button size="xs" variant="glass" onClick={() => setDialog('COSTS')}>
                Edit costs
              </Button>
            )
          }
        >
          <dl>
            <KV label="Labour">{inr(w.labourCostPaise)}</KV>
            <KV label="Material">{inr(w.materialCostPaise)}</KV>
            <KV label="Other">{inr(w.otherCostPaise)}</KV>
            <KV label="Total">{inr(w.totalCostPaise)}</KV>
          </dl>
        </Section>
        {w.cancelReason && (
          <Section title="Cancelled">
            <p className="text-[14px]">{w.cancelReason}</p>
          </Section>
        )}
        {w.timeline.length > 0 && (
          <Section title="Timeline">
            <ol className="space-y-1 text-[13px]">
              {w.timeline.map((t, i) => (
                <li key={i}>
                  <span className="font-semibold">{timelineLabel(t.action)}</span> · {dateTimeText(t.at)}
                  {t.actor && ` · ${t.actor.name}`}
                  {t.note && ` · ${t.note}`}
                </li>
              ))}
            </ol>
          </Section>
        )}
        {dialog === 'ASSIGN' && (
          <AssignDialog
            wo={w}
            onClose={() => setDialog(null)}
            onDone={() => done('Assignee saved')}
            onStale={onStale}
          />
        )}
        {dialog === 'HOLD' && (
          <HoldDialog
            wo={w}
            onClose={() => setDialog(null)}
            onDone={() => done('Put on hold')}
            onError={failed}
          />
        )}
        {dialog === 'COMPLETE' && (
          <CompleteDialog
            wo={w}
            onClose={() => setDialog(null)}
            onDone={() => done('Work order completed')}
            onStale={onStale}
          />
        )}
        {(dialog === 'APPROVE' || dialog === 'REOPEN') && (
          <VerifyDialog
            wo={w}
            decision={dialog}
            canRate={caps.workOrders.rate}
            onClose={() => setDialog(null)}
            onDone={() => done(dialog === 'APPROVE' ? 'Work order signed off' : 'Work order reopened')}
            onStale={onStale}
          />
        )}
        {dialog === 'CANCEL' && (
          <CancelDialog
            wo={w}
            onClose={() => setDialog(null)}
            onDone={() => done('Work order cancelled')}
            onError={failed}
          />
        )}
        {dialog === 'COSTS' && (
          <CostsDialog
            wo={w}
            onClose={() => setDialog(null)}
            onDone={() => done('Costs saved')}
            onStale={onStale}
          />
        )}
      </>
    );
    footer = (
      <>
        {can.cancel && (
          <Button variant="danger-soft" onClick={() => setDialog('CANCEL')}>
            Cancel work order
          </Button>
        )}
        {can.start && (
          <Button loading={busy} onClick={() => void quick('START', w)}>
            Start
          </Button>
        )}
        {can.hold && (
          <Button variant="glass" onClick={() => setDialog('HOLD')}>
            Hold
          </Button>
        )}
        {can.resume && (
          <Button loading={busy} onClick={() => void quick('RESUME', w)}>
            Resume
          </Button>
        )}
        {can.complete && <Button onClick={() => setDialog('COMPLETE')}>Complete</Button>}
        {can.verify && !can.reopenLimit && (
          <Button variant="glass" onClick={() => setDialog('REOPEN')}>
            Reopen
          </Button>
        )}
        {can.verify && <Button onClick={() => setDialog('APPROVE')}>Sign off</Button>}
      </>
    );
  }

  return (
    <Drawer
      open
      size={640}
      onClose={onClose}
      title={w ? w.workOrderNo : 'Work order'}
      description={w?.title}
      footer={footer}
    >
      {body}
    </Drawer>
  );
}
