'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ApprovalHistory } from '@/components/approvals/detail/ApprovalHistory';
import { approvalHref } from '@/components/approvals/links';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { inr } from '@/lib/money';
import { amenitiesAdminService } from '@/services/amenitiesAdmin.service';
import { approvalsService } from '@/services/approvals.service';
import type { BookingAction, BookingDetail, CancelResult } from '@/types/amenities';
import {
  ACTION_LABEL,
  DAMAGE_LABEL,
  DEPOSIT_LABEL,
  DEPOSIT_TONE,
  STATUS_LABEL,
  STATUS_TONE,
  amenityError,
  dayText,
  isPlanError,
  isStale,
  pctText,
  plainError,
  shortDateTime,
} from './format';
import { depositSettlement } from '../settlement';

type Dialog =
  'CANCEL' | 'CHECK_IN' | 'NO_SHOW' | 'RECORD_DAMAGE' | 'DECIDE_DAMAGE' | 'RELEASE_DEPOSIT' | null;

const rupeesToPaise = (v: string) => Math.round(Number(v) * 100);

/** Damage form checks (8.16): amount 100–10,000,000 paise, note 5–1000. */
export function damageErrors(f: { amount: string; note: string }): Record<string, string> {
  const e: Record<string, string> = {};
  const p = rupeesToPaise(f.amount);
  if (!f.amount.trim() || !Number.isFinite(p) || p < 100 || p > 10_000_000)
    e.amount = 'Enter an amount from ₹1 to ₹1,00,000.';
  const n = f.note.trim().length;
  if (n < 5 || n > 1000) e.note = 'Note: 5 to 1000 characters.';
  return e;
}

/** Booking detail drawer (spec 11.3): summary, money, approval, timeline and the allowed actions. */
export function BookingDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const B = PERMISSIONS.amenities.bookings;
  const canEdit = usePermission(B.edit);
  const canApprove = usePermission(B.approve);
  const toast = useToast();
  const load = useLoad(() => amenitiesAdminService.booking(id), id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);

  const permitted = (a: BookingAction) => (a === 'DECIDE_DAMAGE' ? canApprove : canEdit);

  /** Runs an action; true when it worked. */
  const run: Run = async (fn, done) => {
    setBusy(true);
    try {
      const r = await fn();
      toast.show(typeof done === 'function' ? done(r) : done);
      setDialog(null);
      setStale(false);
      load.reload();
      onChanged();
      return true;
    } catch (e) {
      if (isStale(e)) {
        setDialog(null);
        setStale(true);
      } else toast.show(amenityError(e), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const b = load.data;
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Amenity bookings" />
    ) : (
      <ErrorState
        error={plainError(load.error)}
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
  } else if (!b || load.loading) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const actions = b.allowedActions.filter(permitted);
    body = (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this booking. Reload{' '}
              <Button
                size="xs"
                variant="glass"
                onClick={() => {
                  setStale(false);
                  load.reload();
                }}
              >
                Reload
              </Button>
            </Alert>
          </div>
        )}
        <Summary b={b} />
        <Money b={b} />
        {b.approval && <ApprovalBlock b={b} />}
        <Settlement b={b} />
        <Section title="Timeline">
          {b.timeline.length === 0 ? (
            <p className="text-[13px] text-muted">No events yet.</p>
          ) : (
            <ol aria-label="Timeline" className="flex flex-col gap-2">
              {b.timeline.map((t, i) => (
                <li key={i} className="text-[13.5px]">
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-muted">
                    {' · '}
                    {shortDateTime(t.at)}
                    {t.byName ? ` · ${t.byName}` : ''}
                  </span>
                  {t.note && <span className="block text-[12.5px] text-muted">{t.note}</span>}
                </li>
              ))}
            </ol>
          )}
        </Section>
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2" aria-label="Actions" role="group">
            {actions.map(a => (
              <Button
                key={a}
                size="sm"
                variant={a === 'CANCEL' || a === 'NO_SHOW' ? 'danger-soft' : 'glass'}
                loading={busy && a === 'CHECK_OUT'}
                onClick={() => {
                  if (a === 'CHECK_OUT')
                    void run(() => amenitiesAdminService.checkOut(b.id, b.version), 'Checked out');
                  else setDialog(a);
                }}
              >
                {ACTION_LABEL[a]}
              </Button>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <Drawer open onClose={onClose} title={b ? b.bookingNo : 'Booking'} size={640}>
      {body}
      {b && dialog === 'CANCEL' && (
        <CancelDialog b={b} busy={busy} onClose={() => setDialog(null)} run={run} />
      )}
      {b && dialog === 'CHECK_IN' && (
        <CheckInDialog b={b} busy={busy} onClose={() => setDialog(null)} run={run} />
      )}
      {b && dialog === 'NO_SHOW' && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title="Mark no-show"
          description="The booking ends as a no-show. Any deposit is settled by the rules."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={busy}
                onClick={() =>
                  void run(() => amenitiesAdminService.noShow(b.id, b.version), 'Marked as no-show')
                }
              >
                Mark no-show
              </Button>
            </>
          }
        >
          <p className="text-[14px]">
            {b.amenityName} · {dayText(b.localDate)} {b.slotLabel}
          </p>
        </Modal>
      )}
      {b && dialog === 'RECORD_DAMAGE' && (
        <DamageDialog b={b} busy={busy} onClose={() => setDialog(null)} run={run} />
      )}
      {b && dialog === 'DECIDE_DAMAGE' && (
        <DecideDialog b={b} busy={busy} onClose={() => setDialog(null)} run={run} />
      )}
      {b && (
        <ConfirmReason
          open={dialog === 'RELEASE_DEPOSIT'}
          title="Release deposit"
          description="The deposit is refunded now instead of by the settlement job."
          confirmLabel="Release deposit"
          variant="primary"
          maxLength={300}
          onCancel={() => setDialog(null)}
          onConfirm={async reason => {
            await run(
              () => amenitiesAdminService.releaseDeposit(b.id, { reason, version: b.version }),
              'Deposit release requested',
            );
          }}
        />
      )}
    </Drawer>
  );
}

function Summary({ b }: { b: BookingDetail }) {
  return (
    <Section title="Booking">
      <dl>
        <KV label="Status">
          <Chip tone={STATUS_TONE[b.status] ?? 'neutral'}>{STATUS_LABEL[b.status] ?? b.status}</Chip>
        </KV>
        <KV label="Amenity">{b.amenity.name || b.amenityName}</KV>
        <KV label="Booked for">
          {b.bookedFor === 'SOCIETY' ? 'Society event' : (b.unit?.label ?? b.unitLabel ?? '-')}
        </KV>
        <KV label="Booked by">{b.bookedBy?.name ?? '-'}</KV>
        <KV label="Date and slot">
          {dayText(b.localDate)} · {b.slotLabel}
        </KV>
        <KV label="Headcount">
          {b.headcount}
          {b.actualHeadcount != null ? ` (arrived ${b.actualHeadcount})` : ''}
          {b.isForGuests ? ' · guests' : ''}
        </KV>
        {b.purpose && <KV label="Purpose">{b.purpose}</KV>}
        {b.rulesOverridden && <KV label="Rules overridden">{b.overrideReason ?? '-'}</KV>}
        {b.cancelReason && <KV label="Cancel reason">{b.cancelReason}</KV>}
      </dl>
    </Section>
  );
}

function Money({ b }: { b: BookingDetail }) {
  return (
    <Section title="Money">
      <dl data-testid="money-block">
        <KV label="Fee">{inr(b.feePaise)}</KV>
        {b.surchargePaise > 0 && <KV label="Weekend surcharge">{inr(b.surchargePaise)}</KV>}
        {b.invoice ? (
          <>
            <KV label="Invoice (with GST)">
              {b.invoice.invoiceNo} · {inr(b.invoice.totalPaise)}
            </KV>
            <KV label="Outstanding">{inr(b.invoice.outstandingPaise)}</KV>
          </>
        ) : (
          b.gstEstimatePaise != null &&
          b.gstEstimatePaise > 0 && <KV label="GST (estimate)">{inr(b.gstEstimatePaise)}</KV>
        )}
        {(b.creditedPaise > 0 || b.refundPct != null) && (
          <KV label="Credited">
            {inr(b.creditedPaise)}
            {b.refundPct != null ? ` (${pctText(b.refundPct)})` : ''}
          </KV>
        )}
        {b.depositPaise > 0 && (
          <KV label="Deposit">
            {inr(b.depositPaise)}{' '}
            <Chip tone={DEPOSIT_TONE[b.depositStatus] ?? 'neutral'}>
              {b.depositStatus === 'NONE'
                ? 'Not collected yet'
                : (DEPOSIT_LABEL[b.depositStatus] ?? b.depositStatus)}
            </Chip>
            {b.deposit && b.deposit.receivedPaise > 0 ? ` · received ${inr(b.deposit.receivedPaise)}` : ''}
          </KV>
        )}
        {b.damageStatus !== 'NONE' && (
          <KV label="Damage">
            {DAMAGE_LABEL[b.damageStatus]} · proposed {inr(b.damageProposedPaise)}
          </KV>
        )}
        {b.damageNote && <KV label="Damage note">{b.damageNote}</KV>}
        {b.damage && b.damage.photos.length > 0 && (
          <KV label="Damage photos">
            <span className="flex flex-wrap gap-2">
              {b.damage.photos.map((p, i) => (
                <a key={p.fileId} href={p.url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={p.url}
                    alt={`Damage photo ${i + 1}`}
                    className="h-20 w-20 rounded-xl object-cover"
                  />
                </a>
              ))}
            </span>
          </KV>
        )}
      </dl>
    </Section>
  );
}

/**
 * Approval status (spec 11.3, BR-18-27): the chip and decision note, the module 14 history of the request and a link to
 * it. History and link need the approvals inbox permission; without it only the status shows.
 */
function ApprovalBlock({ b }: { b: BookingDetail }) {
  const canSeeRequests = usePermission(PERMISSIONS.approvals.inbox.view);
  const reqId = b.approvalRequestId;
  const history = useLoad(
    () => (canSeeRequests && reqId ? approvalsService.get(reqId) : Promise.resolve(null)),
    `${reqId ?? 0}|${canSeeRequests}|${b.version}`,
  );
  const ap = b.approval;
  if (!ap) return null;
  return (
    <Section title="Approval">
      <Chip tone={ap.status === 'APPROVED' ? 'ok' : ap.status === 'REJECTED' ? 'bad' : 'info'}>
        {ap.statusLabel}
      </Chip>
      {b.decisionNote && <p className="mt-1 text-[13px] text-muted">{b.decisionNote}</p>}
      {canSeeRequests && reqId != null && (
        <div className="mt-2 grid gap-2" aria-label="Approval history" role="region">
          {history.loading ? (
            <div className="skeleton h-12 w-full" />
          ) : history.data ? (
            <ApprovalHistory actions={history.data.actions} />
          ) : history.error != null ? (
            <p className="text-[13px] text-muted">The approval history could not be loaded.</p>
          ) : null}
          <Link
            href={approvalHref(reqId, 'BOOKING')}
            className="text-[14px] font-semibold underline underline-offset-2"
          >
            Open the approval request
          </Link>
        </div>
      )}
    </Section>
  );
}

/** Deposit and damage settlement (BR-18-39 to 41): the same rows as the resident detail, worded for the office. */
function Settlement({ b }: { b: BookingDetail }) {
  const s = depositSettlement(b, 'ADMIN');
  if (!s) return null;
  return (
    <Section title="Deposit and damage">
      <div className="mb-1">
        <Chip tone={s.chip[1]}>{s.chip[0]}</Chip>
      </div>
      <dl data-testid="settlement-block">
        {s.lines.map(l => (
          <KV key={l.label} label={l.label}>
            {l.value}
          </KV>
        ))}
      </dl>
    </Section>
  );
}

type Run = (fn: () => Promise<unknown>, done: string | ((result: unknown) => string)) => Promise<boolean>;
interface DialogProps {
  b: BookingDetail;
  busy: boolean;
  onClose: () => void;
  run: Run;
}

function Footer({
  busy,
  label,
  onClose,
  onOk,
  variant = 'primary',
}: {
  busy: boolean;
  label: string;
  onClose: () => void;
  onOk: () => void;
  variant?: 'primary' | 'danger';
}) {
  return (
    <>
      <Button variant="ghost" onClick={onClose}>
        Close
      </Button>
      <Button variant={variant} loading={busy} onClick={onOk}>
        {label}
      </Button>
    </>
  );
}

function CancelDialog({ b, busy, onClose, run }: DialogProps) {
  const [reason, setReason] = useState('');
  const [mode, setMode] = useState<'FULL' | 'POLICY'>('FULL');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const r = reason.trim();
    if (r.length < 5 || r.length > 500) {
      setError('Reason: 5 to 500 characters.');
      return;
    }
    void run(
      () => amenitiesAdminService.cancel(b.id, { reason: r, refundMode: mode, version: b.version }),
      res => {
        const c = res as CancelResult;
        return c.creditedPaise > 0
          ? `Booking cancelled. ${inr(c.creditedPaise)} credited to the flat.`
          : 'Booking cancelled';
      },
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Cancel booking"
      description="The flat is credited by the refund you choose. A held deposit is refunded by the settlement job."
      footer={<Footer busy={busy} label="Cancel booking" variant="danger" onClose={onClose} onOk={submit} />}
    >
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Refund</legend>
        {(
          [
            ['FULL', 'Full refund'],
            ['POLICY', 'As per policy'],
          ] as const
        ).map(([v, l]) => (
          <label key={v} className="mr-4 inline-flex items-center gap-1.5 text-[14px]">
            <input
              type="radio"
              name="refundMode"
              value={v}
              checked={mode === v}
              onChange={() => setMode(v)}
            />
            {l}
          </label>
        ))}
      </fieldset>
      <Input
        label="Reason"
        value={reason}
        onChange={e => setReason(e.target.value)}
        error={error}
        maxLength={500}
        hint="5 to 500 characters."
        required
      />
    </Modal>
  );
}

function CheckInDialog({ b, busy, onClose, run }: DialogProps) {
  const [count, setCount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = () => {
    const n = count.trim() ? Number(count) : undefined;
    if (n !== undefined && (!Number.isInteger(n) || n < 1)) {
      setError('Enter a whole number of people.');
      return;
    }
    void run(
      () =>
        amenitiesAdminService.checkIn(b.id, {
          ...(n !== undefined ? { actualHeadcount: n } : {}),
          version: b.version,
        }),
      'Checked in',
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Check in"
      footer={<Footer busy={busy} label="Check in" onClose={onClose} onOk={submit} />}
    >
      <Input
        label="People who arrived (optional)"
        inputMode="numeric"
        value={count}
        onChange={e => setCount(e.target.value)}
        error={error}
        hint={`Booked for ${b.headcount}.`}
      />
    </Modal>
  );
}

function DamageDialog({ b, busy, onClose, run }: DialogProps) {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<{ fileId: number; name: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = () => {
    const e = damageErrors({ amount, note });
    setErrors(e);
    if (Object.keys(e).length) return;
    void run(
      () =>
        amenitiesAdminService.recordDamage(b.id, {
          amountPaise: rupeesToPaise(amount),
          note: note.trim(),
          ...(files.length ? { fileIds: files.map(f => f.fileId) } : {}),
          version: b.version,
        }),
      'Damage recorded',
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Record damage"
      description="Another approver decides the charge."
      footer={<Footer busy={busy || uploading} label="Record damage" onClose={onClose} onOk={submit} />}
    >
      <Input
        label="Amount (₹)"
        inputMode="decimal"
        value={amount}
        onChange={e => setAmount(e.target.value)}
        error={errors.amount}
        required
      />
      <Textarea
        label="Note"
        value={note}
        onChange={e => setNote(e.target.value)}
        error={errors.note}
        maxLength={1000}
        hint="5 to 1000 characters."
        required
      />
      <div className="mb-2">
        <label htmlFor="damage-photos" className="mb-1.5 block text-[13px] font-semibold">
          Photos (up to 5)
        </label>
        <input
          id="damage-photos"
          type="file"
          accept="image/png,image/jpeg"
          capture="environment"
          multiple
          disabled={!fileUploadAvailable() || files.length >= 5 || uploading}
          className="block w-full text-[14px]"
          onChange={async e => {
            const list = Array.from(e.target.files ?? []);
            setProblem(null);
            setUploading(true);
            const next = [...files];
            try {
              for (const f of list) {
                if (next.length >= 5) {
                  setProblem('You can add up to 5 photos.');
                  break;
                }
                const up = await uploadFile(f, 'BOOKING_DAMAGE_PHOTO');
                next.push({ fileId: up.fileId, name: f.name });
              }
            } catch {
              setProblem('A photo could not be uploaded. Try again.');
            } finally {
              setFiles(next);
              setUploading(false);
            }
          }}
        />
        {!fileUploadAvailable() && (
          <p className="mt-1 text-[12.5px] text-muted">File upload is not available yet.</p>
        )}
        {files.length > 0 && (
          <p className="mt-1 text-[12.5px] text-[#14583a]">Attached: {files.map(f => f.name).join(', ')}</p>
        )}
        {problem && (
          <p role="alert" className="mt-1 text-[12.5px] text-bad">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}

function DecideDialog({ b, busy, onClose, run }: DialogProps) {
  const [decision, setDecision] = useState<'CHARGE' | 'WAIVE'>('CHARGE');
  const [amount, setAmount] = useState(String(b.damageProposedPaise / 100));
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const submit = () => {
    const e: Record<string, string> = {};
    const p = rupeesToPaise(amount);
    if (decision === 'CHARGE' && (!Number.isFinite(p) || p < 100 || p > b.damageProposedPaise))
      e.amount = `Enter ₹1 to ${inr(b.damageProposedPaise)}.`;
    const r = reason.trim();
    if (r.length < 5 || r.length > 500) e.reason = 'Reason: 5 to 500 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    void run(
      () =>
        amenitiesAdminService.decideDamage(b.id, {
          decision,
          ...(decision === 'CHARGE' ? { amountPaise: p } : {}),
          reason: r,
          version: b.version,
        }),
      decision === 'CHARGE' ? 'Damage charged' : 'Damage waived',
    );
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Decide damage"
      description={`Proposed ${inr(b.damageProposedPaise)}. The charge is taken from the deposit first; the rest is billed to the flat.`}
      footer={<Footer busy={busy} label="Save decision" onClose={onClose} onOk={submit} />}
    >
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Decision</legend>
        {(
          [
            ['CHARGE', 'Charge'],
            ['WAIVE', 'Waive'],
          ] as const
        ).map(([v, l]) => (
          <label key={v} className="mr-4 inline-flex items-center gap-1.5 text-[14px]">
            <input
              type="radio"
              name="decision"
              value={v}
              checked={decision === v}
              onChange={() => setDecision(v)}
            />
            {l}
          </label>
        ))}
      </fieldset>
      {decision === 'CHARGE' && (
        <Input
          label="Amount (₹)"
          inputMode="decimal"
          value={amount}
          onChange={e => setAmount(e.target.value)}
          error={errors.amount}
        />
      )}
      <Input
        label="Reason"
        value={reason}
        onChange={e => setReason(e.target.value)}
        error={errors.reason}
        maxLength={500}
        hint="5 to 500 characters."
        required
      />
    </Modal>
  );
}
