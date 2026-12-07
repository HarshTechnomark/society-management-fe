'use client';
import { useRef, useState } from 'react';
import { FileField, FlatPicker, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { memberRegisterService, shareCertificatesService } from '@/services/documents.registers';
import {
  DUPLICATE_REASONS,
  type DuplicateReason,
  type ShareCertificateDetail,
  type ShareInput,
  type SharePatch,
} from '@/types/documents';
import {
  DOCUMENT_MAX_BYTES,
  DUPLICATE_REASON_LABEL,
  MEMBER_CLASS_LABEL,
  documentsError,
  fieldErrorsOf,
  isStale,
} from '../format';
import { intOf, paiseOf } from './regShared';

export interface ShareForm {
  sharesCount: string;
  faceValue: string;
  paidUp: string;
  issueDate: string;
}

/** BR-23-37 checks: shares 1-1000, face value ₹1-₹1,00,000, paid up 0…total, issue date not in the future. */
export function shareErrors(
  f: ShareForm,
  today = todayIST(),
  faceValuePaise?: number,
): Record<string, string> {
  const e: Record<string, string> = {};
  const n = intOf(f.sharesCount);
  if (n !== undefined && (Number.isNaN(n) || n < 1 || n > 1000)) e.sharesCount = 'Enter 1 to 1,000 shares.';
  const face = faceValuePaise ?? paiseOf(f.faceValue);
  if (face !== undefined && (Number.isNaN(face) || face < 100 || face > 10_000_000))
    e.faceValuePaise = 'Enter ₹1 to ₹1,00,000 a share.';
  const paid = paiseOf(f.paidUp);
  if (paid !== undefined && Number.isNaN(paid)) e.paidUpPaise = 'Enter an amount in rupees.';
  else if (paid !== undefined && n !== undefined && face !== undefined && !e.sharesCount && !e.faceValuePaise)
    if (paid > n * face) e.paidUpPaise = `Paid up cannot be above the total ${inr(n * face)}.`;
  if (f.issueDate && f.issueDate > today) e.issueDate = 'The issue date cannot be in the future.';
  return e;
}

/**
 * Registers › Share certificates › New draft (8.7 POST, Idem). The flat needs an active ORDINARY member
 * (`422 MEMBER_ENTRY_REQUIRED`) and no live certificate (`409 SHARE_CERTIFICATE_EXISTS`); holders default to the
 * flat's active ordinary and joint members, shares and face value to the society settings; the distinctive numbers
 * are given by the server.
 */
export function ShareDraftDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const today = todayIST();
  const [unitId, setUnitId] = useState<number | null>(null);
  const [f, setF] = useState<ShareForm>({ sharesCount: '', faceValue: '', paidUp: '', issueDate: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const created = useRef(0);
  const set = (k: keyof ShareForm, v: string) => setF(x => ({ ...x, [k]: v }));
  return (
    <FormDialog
      title="New share certificate"
      description="A draft for the flat's members. Blank fields take the society's defaults."
      submitLabel="Create draft"
      onClose={onClose}
      onDone={() => onCreated(created.current)}
      onSubmit={async () => {
        const bad = shareErrors(f, today);
        if (!unitId) bad.unitId = 'Choose the flat.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        const body: ShareInput = { unitId: unitId! };
        const n = intOf(f.sharesCount);
        const face = paiseOf(f.faceValue);
        const paid = paiseOf(f.paidUp);
        if (n !== undefined) body.sharesCount = n;
        if (face !== undefined) body.faceValuePaise = face;
        if (paid !== undefined) body.paidUpPaise = paid;
        if (f.issueDate) body.issueDate = f.issueDate;
        try {
          const r = await shareCertificatesService.create(body);
          created.current = r.id;
          return { message: `Draft created: shares ${r.shareNoFrom} to ${r.shareNoTo}.` };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <FlatPicker value={unitId} error={errors.unitId} onChange={id => setUnitId(id)} />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Number of shares"
          inputMode="numeric"
          value={f.sharesCount}
          error={errors.sharesCount}
          onChange={e => set('sharesCount', e.target.value)}
        />
        <Input
          label="Face value a share (₹)"
          inputMode="decimal"
          value={f.faceValue}
          error={errors.faceValuePaise}
          onChange={e => set('faceValue', e.target.value)}
        />
        <Input
          label="Paid up (₹)"
          inputMode="decimal"
          hint="Blank means fully paid."
          value={f.paidUp}
          error={errors.paidUpPaise}
          onChange={e => set('paidUp', e.target.value)}
        />
        <Input
          label="Issue date"
          type="date"
          max={today}
          hint="Blank means the approval day."
          value={f.issueDate}
          error={errors.issueDate}
          onChange={e => set('issueDate', e.target.value)}
        />
      </div>
    </FormDialog>
  );
}

/**
 * Edit a DRAFT (8.7 PATCH): holders (1-6 active ordinary and joint entries of the flat), shares, paid up, issue
 * date. Sends only what changed with `version`.
 */
export function EditShareDraftDialog({
  cert,
  onClose,
  onDone,
}: {
  cert: ShareCertificateDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayIST();
  const [f, setF] = useState<ShareForm>({
    sharesCount: String(cert.sharesCount),
    faceValue: String(cert.faceValuePaise / 100),
    paidUp: String(cert.paidUpPaise / 100),
    issueDate: cert.issueDate ?? '',
  });
  const [holders, setHolders] = useState<number[]>(cert.holders.map(h => h.registerEntryId));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const members = useLoad(
    () =>
      memberRegisterService
        .list({ unitId: cert.unitId, status: 'ACTIVE', limit: 50 })
        .then(r => r.items.filter(m => m.memberClass !== 'NOMINAL')),
    `share-holders-${cert.unitId}`,
  );
  const set = (k: keyof ShareForm, v: string) => setF(x => ({ ...x, [k]: v }));
  const toggle = (id: number) => setHolders(h => (h.includes(id) ? h.filter(x => x !== id) : [...h, id]));
  return (
    <FormDialog
      title="Edit the draft"
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad = shareErrors(f, today, cert.faceValuePaise);
        if (holders.length < 1 || holders.length > 6) bad.holders = 'Choose 1 to 6 holders.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: bad.holders ?? '' };
        const body: SharePatch = { version: cert.version };
        const n = intOf(f.sharesCount);
        const paid = paiseOf(f.paidUp);
        const before = cert.holders.map(h => h.registerEntryId);
        if (holders.length !== before.length || holders.some(h => !before.includes(h)))
          body.holders = holders;
        if (n !== undefined && n !== cert.sharesCount) body.sharesCount = n;
        if (paid !== undefined && paid !== cert.paidUpPaise) body.paidUpPaise = paid;
        if (f.issueDate && f.issueDate !== cert.issueDate) body.issueDate = f.issueDate;
        if (Object.keys(body).length === 1) return { message: 'Nothing changed.' };
        try {
          await shareCertificatesService.update(cert.id, body);
          return { message: 'Draft saved.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return {
            error: isStale(e)
              ? 'Someone else changed this draft. Close and open it again.'
              : documentsError(e),
          };
        }
      }}
    >
      <fieldset className="mb-3">
        <legend className="mb-2 text-[13px] font-semibold">Holders</legend>
        {members.loading && <p className="text-[13px] text-muted">Loading members…</p>}
        {(members.data ?? []).map(m => (
          <Checkbox
            key={m.id}
            label={`${m.memberName} (${MEMBER_CLASS_LABEL[m.memberClass]}, no. ${m.registerNo})`}
            checked={holders.includes(m.id)}
            onChange={() => toggle(m.id)}
          />
        ))}
        {errors.holders && (
          <p role="alert" className="text-[12.5px] font-medium text-bad">
            {errors.holders}
          </p>
        )}
      </fieldset>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Number of shares"
          inputMode="numeric"
          disabled={cert.certificateType !== 'ORIGINAL'}
          value={f.sharesCount}
          error={errors.sharesCount}
          onChange={e => set('sharesCount', e.target.value)}
        />
        <Input
          label="Paid up (₹)"
          inputMode="decimal"
          value={f.paidUp}
          error={errors.paidUpPaise}
          onChange={e => set('paidUp', e.target.value)}
        />
        <Input
          label="Issue date"
          type="date"
          max={today}
          value={f.issueDate}
          error={errors.issueDate}
          onChange={e => set('issueDate', e.target.value)}
        />
      </div>
    </FormDialog>
  );
}

/**
 * Ask for a duplicate of an ISSUED certificate (8.7 `POST …/duplicate`, Idem; BR-23-39): reason LOST, DAMAGED or
 * DEFACED; LOST needs the indemnity bond (`422 INDEMNITY_REQUIRED`). Returns the new duplicate's id.
 */
export function DuplicateDialog({
  cert,
  onClose,
  onCreated,
}: {
  cert: ShareCertificateDetail;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const [reason, setReason] = useState<DuplicateReason | ''>('');
  const [fileId, setFileId] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const uploads = useUploadsPending();
  const created = useRef(0);
  return (
    <FormDialog
      title="Issue a duplicate"
      description={`A duplicate of ${cert.certificateNo ?? 'this certificate'} with the same holders and numbers goes for approval. The original is superseded when it is approved.`}
      submitLabel={uploads.uploading ? 'Uploading…' : 'Ask for approval'}
      onClose={onClose}
      onDone={() => onCreated(created.current)}
      onSubmit={async () => {
        if (uploads.uploading) return { error: 'Wait for the file to finish uploading.' };
        const bad: Record<string, string> = {};
        if (!reason) bad.reason = 'Choose the reason.';
        if (reason === 'LOST' && !fileId) bad.indemnityFileId = 'Attach the indemnity bond.';
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          const r = await shareCertificatesService.duplicate(cert.id, {
            reason: reason as DuplicateReason,
            ...(fileId ? { indemnityFileId: fileId } : {}),
          });
          created.current = r.id;
          return { message: 'Duplicate sent for approval.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <Select
        label="Reason"
        required
        value={reason}
        error={errors.reason}
        onChange={e => setReason(e.target.value as DuplicateReason | '')}
        options={[
          { value: '', label: 'Choose the reason' },
          ...DUPLICATE_REASONS.map(r => ({ value: r, label: DUPLICATE_REASON_LABEL[r] })),
        ]}
      />
      {reason === 'LOST' && (
        <>
          <FileField
            label="Indemnity bond"
            purpose="DOCUMENT"
            accept="application/pdf,image/png,image/jpeg"
            maxBytes={DOCUMENT_MAX_BYTES}
            onBusyChange={uploads.track}
            onChange={setFileId}
          />
          {errors.indemnityFileId && (
            <p role="alert" className="-mt-2 mb-3 text-[12.5px] font-medium text-bad">
              {errors.indemnityFileId}
            </p>
          )}
        </>
      )}
    </FormDialog>
  );
}
