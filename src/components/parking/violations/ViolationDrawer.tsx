'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { inr } from '@/lib/money';
import { parkingViolationsService as svc } from '@/services/parking.violations';
import type { ViolationDetail } from '@/types/parking.violations';
import {
  FEATURE,
  LIMITS,
  SOURCE_LABEL,
  STATUS_CHIP,
  TYPE_LABEL,
  isFinal,
  placeText,
  plateProblem,
  violationError,
  whenIST,
} from './format';

const P = PERMISSIONS.parking.violations;

/** BR-19-50: a resolved, confirmed violation of a known flat that is not fined yet. */
export const fineable = (
  v: Pick<ViolationDetail, 'status' | 'isConfirmed' | 'offenderUnit' | 'ruleViolationId'>,
) => v.status === 'RESOLVED' && v.isConfirmed === true && !!v.offenderUnit && !v.ruleViolationId;

type Dialog = 'identify' | 'resolve' | 'dismiss' | 'fine' | null;

/** 11.1 Violations: the detail drawer (photos, timeline) with Identify plate, Resolve, Dismiss and Fine. */
export function ViolationDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: number | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const r = useLoad(() => (id ? svc.detail(id) : Promise.resolve(null)), id);
  const canEdit = usePermission(P.edit);
  const canFine = usePermission(P.approve);
  const writable = useFeature(FEATURE.fines);
  const [dialog, setDialog] = useState<Dialog>(null);
  const toast = useToast();
  const v = r.data;
  const done = (msg: string) => {
    setDialog(null);
    toast.show(msg, 'success');
    r.reload();
    onChanged();
  };

  const open = !!v && !isFinal(v.status);
  const footer = v && writable && (
    <div className="flex flex-wrap justify-end gap-2">
      {canEdit && open && !v.offenderUnit && (v.status === 'OPEN' || v.status === 'ESCALATED') && (
        <Button variant="glass" onClick={() => setDialog('identify')}>
          Identify plate
        </Button>
      )}
      {canEdit && open && (
        <Button variant="danger-soft" onClick={() => setDialog('dismiss')}>
          Dismiss
        </Button>
      )}
      {canEdit && open && <Button onClick={() => setDialog('resolve')}>Resolve</Button>}
      {canFine && fineable(v) && (
        <Button variant="gold" onClick={() => setDialog('fine')}>
          Fine
        </Button>
      )}
    </div>
  );

  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title={v ? v.violationNo : 'Violation'}
      footer={footer || undefined}
    >
      {r.loading && !v ? (
        <div className="skeleton h-48 w-full" />
      ) : r.error ? (
        <ErrorState error={r.error} action={<Button onClick={r.reload}>Try again</Button>} />
      ) : v ? (
        <Body v={v} />
      ) : null}
      {v && dialog === 'identify' && (
        <IdentifyDialog v={v} onClose={() => setDialog(null)} onDone={() => done('Vehicle identified')} />
      )}
      {v && dialog === 'resolve' && (
        <ResolveDialog v={v} onClose={() => setDialog(null)} onDone={() => done('Resolved')} />
      )}
      {v && (
        <ConfirmReason
          open={dialog === 'dismiss'}
          title="Dismiss this report"
          description="Say why. The reporter is told it was dismissed."
          confirmLabel="Dismiss"
          maxLength={LIMITS.reasonMax}
          disableUntilValid
          onCancel={() => setDialog(null)}
          onConfirm={async reason => {
            try {
              await svc.dismiss(v.id, { version: v.version, reason });
              done('Dismissed');
            } catch (e) {
              toast.show(violationError(e), 'error');
            }
          }}
        />
      )}
      {v && dialog === 'fine' && (
        <FineDialog v={v} onClose={() => setDialog(null)} onDone={p => done(`Fine of ${inr(p)} levied`)} />
      )}
    </Drawer>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 border-b border-black/5 py-1.5 text-[14px]">
      <dt className="text-muted">{k}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

function Body({ v }: { v: ViolationDetail }) {
  const [label, tone] = STATUS_CHIP[v.status];
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        <span className="text-[15px] font-bold">{TYPE_LABEL[v.violationType]}</span>
        {v.duplicateCount > 0 && <Chip tone="neutral">{`Reported ${v.duplicateCount + 1} times`}</Chip>}
      </div>
      {v.photos.length > 0 && (
        <ul aria-label="Photos" className="mb-3 grid grid-cols-3 gap-2">
          {v.photos.map((p, i) => (
            <li key={p.fileId} className="overflow-hidden rounded-xl bg-black/5">
              {p.url ? (
                // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                <img src={p.url} alt={`Photo ${i + 1}`} className="h-24 w-full object-cover" />
              ) : (
                <p className="p-3 text-[12px] text-muted">File not available</p>
              )}
            </li>
          ))}
        </ul>
      )}
      <dl className="mb-4">
        <Row k="Vehicle">{v.regNoDisplay ?? v.regNo ?? 'Plate not read'}</Row>
        <Row k="Place">{placeText(v)}</Row>
        <Row k="Offender flat">{v.offenderUnit?.label ?? 'Not known yet'}</Row>
        {v.reporter && (
          <Row k="Reported by">
            {[v.reporter.name, v.reporter.unitLabel].filter(Boolean).join(' · ') ||
              SOURCE_LABEL[v.reporter.source]}
            {` (${SOURCE_LABEL[v.reporter.source]})`}
          </Row>
        )}
        <Row k="Reported">{whenIST(v.createdAt)}</Row>
        {v.ownerNotifiedAt && <Row k="Owner told">{whenIST(v.ownerNotifiedAt)}</Row>}
        {v.acknowledgedAt && <Row k="Moving now">{whenIST(v.acknowledgedAt)}</Row>}
        {v.escalatedAt && <Row k="Escalated">{whenIST(v.escalatedAt)}</Row>}
        {v.resolvedAt && <Row k="Closed">{whenIST(v.resolvedAt)}</Row>}
        {v.isConfirmed !== null && <Row k="Confirmed">{v.isConfirmed ? 'Yes' : 'No'}</Row>}
        {v.resolutionNote && <Row k="Resolution">{v.resolutionNote}</Row>}
        {v.finePaise !== null && (
          <Row k="Fine">
            {inr(v.finePaise)}
            {v.fineLeviedAt ? ` · ${whenIST(v.fineLeviedAt)}` : ''}
          </Row>
        )}
        {v.warningSentAt && <Row k="Repeat warning sent">{whenIST(v.warningSentAt)}</Row>}
      </dl>
      {v.note && <p className="mb-4 rounded-xl bg-white/60 p-3 text-[14px]">{v.note}</p>}
      {v.timeline.length > 0 && (
        <>
          <h3 className="mb-2 text-[14px] font-bold">Timeline</h3>
          <ol aria-label="Timeline" className="grid gap-1.5">
            {v.timeline.map((t, i) => (
              <li key={i} className="text-[13.5px]">
                <span className="text-muted">{whenIST(t.at)}</span> · {t.label}
                {t.byName ? ` · ${t.byName}` : ''}
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}

interface DialogProps {
  v: ViolationDetail;
  onClose: () => void;
}

function IdentifyDialog({ v, onClose, onDone }: DialogProps & { onDone: () => void }) {
  const [plate, setPlate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    const p = plate.trim() ? plateProblem(plate) : 'Enter the vehicle number.';
    if (p) return setError(p);
    setBusy(true);
    try {
      await svc.identify(v.id, { version: v.version, regNo: plate.trim() });
      onDone();
    } catch (e) {
      setError(violationError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Identify plate"
      description="The vehicle is matched to its flat and the owner is told."
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Identify
          </Button>
        </>
      }
    >
      <Input
        label="Vehicle number"
        required
        value={plate}
        maxLength={LIMITS.regNoMax}
        autoCapitalize="characters"
        error={error}
        onChange={e => setPlate(e.target.value.toUpperCase())}
      />
    </Modal>
  );
}

function ResolveDialog({ v, onClose, onDone }: DialogProps & { onDone: () => void }) {
  const [confirmed, setConfirmed] = useState(true);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (note.trim().length > LIMITS.resolutionNoteMax) return setError('Use at most 300 characters.');
    setBusy(true);
    try {
      await svc.resolve(v.id, {
        version: v.version,
        isConfirmed: confirmed,
        resolutionNote: note.trim() || null,
      });
      onDone();
    } catch (e) {
      setError(violationError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Resolve"
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Resolve
          </Button>
        </>
      }
    >
      <Checkbox
        label="The violation really happened (counts for repeat offenders and fines)"
        checked={confirmed}
        onChange={e => setConfirmed(e.target.checked)}
      />
      <Textarea
        label="Resolution note (optional)"
        value={note}
        maxLength={LIMITS.resolutionNoteMax}
        error={error}
        onChange={e => setNote(e.target.value)}
      />
    </Modal>
  );
}

/** Fine (BR-19-50): amount prefilled from `parking.defaultFinePaise`; the API asks for step-up, the client retries. */
export function FineDialog({ v, onClose, onDone }: DialogProps & { onDone: (paise: number) => void }) {
  const def = useLoad(() => svc.defaultFinePaise(), 'parking-default-fine');
  const [amount, setAmount] = useState<string | null>(null);
  const [description, setDescription] = useState(`Parking violation ${v.violationNo}`);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const shown = amount ?? (def.data ? String(def.data / 100) : '');
  const submit = async () => {
    const e: Record<string, string> = {};
    const rupees = Number(shown);
    const paise = Math.round(rupees * 100);
    if (
      !shown.trim() ||
      !Number.isFinite(rupees) ||
      paise < LIMITS.fineMinPaise ||
      paise > LIMITS.fineMaxPaise
    )
      e.amount = 'Enter ₹1 to ₹10,000.';
    const d = description.trim();
    if (d.length < LIMITS.fineDescriptionMin || d.length > LIMITS.fineDescriptionMax)
      e.description = 'Describe the fine in 5 to 300 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const r = await svc.fine(v.id, { version: v.version, finePaise: paise, description: d });
      onDone(r.finePaise);
    } catch (err) {
      setErrors({ form: violationError(err) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Fine flat ${v.offenderUnit?.label ?? ''}`.trim()}
      description="The fine is raised on the flat’s bill by the rules register. You may be asked to confirm it is you."
      footer={
        <>
          <Button variant="glass" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="gold"
            loading={busy}
            disabled={def.loading && amount === null}
            onClick={() => void submit()}
          >
            Levy fine
          </Button>
        </>
      }
    >
      <Input
        label="Amount (₹)"
        inputMode="decimal"
        required
        value={shown}
        error={errors.amount}
        onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
      />
      <Textarea
        label="Description"
        required
        value={description}
        maxLength={LIMITS.fineDescriptionMax}
        error={errors.description}
        onChange={e => setDescription(e.target.value)}
      />
      {errors.form && (
        <p role="alert" className="text-[13px] text-bad">
          {errors.form}
        </p>
      )}
    </Modal>
  );
}
