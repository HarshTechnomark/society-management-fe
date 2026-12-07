'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { FormDialog, KV } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { inr } from '@/lib/money';
import { memberRegisterService } from '@/services/documents.registers';
import type { MemberEntryDetail, MemberPatch } from '@/types/documents';
import {
  CESSATION_LABEL,
  MEMBER_CLASS_LABEL,
  MEMBER_STATUS_CHIP,
  SHARE_STATUS_CHIP,
  documentsError,
  fieldErrorsOf,
  isStale,
  shareRange,
} from '../format';
import { useDocumentsCaps, useMemberEntry } from '../hooks';
import { CeaseDialog } from './CeaseDialog';
import { NominationSets } from './NominationSets';
import { RegLoad, StatutoryNote, dayText, paiseOf, whenText } from './regShared';

const SOURCE_LABEL = { MANUAL: 'Entered here', IMPORT: 'Imported', TRANSFER: 'Ownership transfer' } as const;

export interface CorrectForm {
  fatherOrSpouseName: string;
  occupation: string;
  address: string;
  notes: string;
  entranceFee: string;
  admissionResolutionNo: string;
}
export const correctForm = (e: MemberEntryDetail): CorrectForm => ({
  fatherOrSpouseName: e.fatherOrSpouseName ?? '',
  occupation: e.occupation ?? '',
  address: e.address,
  notes: e.notes ?? '',
  entranceFee: e.entranceFeePaise ? String(e.entranceFeePaise / 100) : '',
  admissionResolutionNo: e.admissionResolutionNo ?? '',
});

/**
 * BR-23-33 PATCH: only the six correctable fields, only those that changed, `null` to clear an optional one.
 * Returns the body (null when nothing changed) or field errors.
 */
export function correctBody(
  f: CorrectForm,
  e: MemberEntryDetail,
): { body: MemberPatch | null; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const t = (v: string) => v.trim();
  if (t(f.fatherOrSpouseName).length > 150) errors.fatherOrSpouseName = 'Use at most 150 characters.';
  if (t(f.occupation).length > 100) errors.occupation = 'Use at most 100 characters.';
  if (t(f.address).length < 5 || t(f.address).length > 300) errors.address = 'Enter 5 to 300 characters.';
  if (t(f.notes).length > 500) errors.notes = 'Use at most 500 characters.';
  if (t(f.admissionResolutionNo).length > 40) errors.admissionResolutionNo = 'Use at most 40 characters.';
  const fee = paiseOf(f.entranceFee) ?? 0;
  if (Number.isNaN(fee) || fee > 100_000_000) errors.entranceFeePaise = 'Enter an amount up to ₹10,00,000.';
  if (Object.keys(errors).length) return { body: null, errors };
  const body: MemberPatch = { version: e.version };
  const opt = (v: string) => t(v) || null;
  if (opt(f.fatherOrSpouseName) !== e.fatherOrSpouseName) body.fatherOrSpouseName = opt(f.fatherOrSpouseName);
  if (opt(f.occupation) !== e.occupation) body.occupation = opt(f.occupation);
  if (t(f.address) !== e.address) body.address = t(f.address);
  if (opt(f.notes) !== e.notes) body.notes = opt(f.notes);
  if (opt(f.admissionResolutionNo) !== e.admissionResolutionNo)
    body.admissionResolutionNo = opt(f.admissionResolutionNo);
  if (fee !== e.entranceFeePaise) body.entranceFeePaise = fee;
  return { body: Object.keys(body).length > 1 ? body : null, errors };
}

function CorrectDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: MemberEntryDetail;
  onClose: () => void;
  onDone: () => void;
}) {
  const [f, setF] = useState(() => correctForm(entry));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof CorrectForm, v: string) => setF(x => ({ ...x, [k]: v }));
  return (
    <FormDialog
      title="Correct the entry"
      description="Only these details can be corrected; every change is recorded. For a wrong name, flat, class or date, cease the entry with reason Correction and admit again."
      submitLabel="Save"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const r = correctBody(f, entry);
        setErrors(r.errors);
        if (Object.keys(r.errors).length) return { error: '' };
        if (!r.body) return { message: 'Nothing changed.' };
        try {
          await memberRegisterService.update(entry.id, r.body);
          return { message: 'Entry corrected.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return {
            error: isStale(e)
              ? 'Someone else changed this entry. Close and open it again.'
              : documentsError(e),
          };
        }
      }}
    >
      <Input
        label="Father's or spouse's name"
        maxLength={150}
        value={f.fatherOrSpouseName}
        error={errors.fatherOrSpouseName}
        onChange={e => set('fatherOrSpouseName', e.target.value)}
      />
      <Input
        label="Occupation"
        maxLength={100}
        value={f.occupation}
        error={errors.occupation}
        onChange={e => set('occupation', e.target.value)}
      />
      <Textarea
        label="Address"
        required
        maxLength={300}
        value={f.address}
        error={errors.address}
        onChange={e => set('address', e.target.value)}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Entrance fee (₹)"
          inputMode="decimal"
          value={f.entranceFee}
          error={errors.entranceFeePaise}
          onChange={e => set('entranceFee', e.target.value)}
        />
        <Input
          label="Admission resolution no."
          maxLength={40}
          value={f.admissionResolutionNo}
          error={errors.admissionResolutionNo}
          onChange={e => set('admissionResolutionNo', e.target.value)}
        />
      </div>
      <Textarea
        label="Remarks"
        maxLength={500}
        value={f.notes}
        error={errors.notes}
        onChange={e => set('notes', e.target.value)}
      />
    </FormDialog>
  );
}

function Body({ e }: { e: MemberEntryDetail }) {
  const sc = e.shareCertificate;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Entry">
        <dl>
          <KV label="Register no.">{e.registerNo}</KV>
          <KV label="Flat">{e.unitLabel}</KV>
          <KV label="Class">{MEMBER_CLASS_LABEL[e.memberClass]}</KV>
          <KV label="Father's or spouse's name">{e.fatherOrSpouseName ?? '-'}</KV>
          <KV label="Address">{e.address}</KV>
          <KV label="Occupation">{e.occupation ?? '-'}</KV>
          <KV label="Admitted on">{dayText(e.admissionDate)}</KV>
          <KV label="Entered on">{dayText(e.entryDate)}</KV>
          <KV label="Admission resolution">{e.admissionResolutionNo ?? '-'}</KV>
          <KV label="Entrance fee">{inr(e.entranceFeePaise)}</KV>
          <KV label="Source">{SOURCE_LABEL[e.sourceType]}</KV>
          {e.ceasedOn && <KV label="Ceased on">{dayText(e.ceasedOn)}</KV>}
          {e.cessationReason && <KV label="Reason">{CESSATION_LABEL[e.cessationReason]}</KV>}
          {e.notes && <KV label="Remarks">{e.notes}</KV>}
          <KV label="Recorded">{whenText(e.createdAt)}</KV>
        </dl>
      </Card>
      <Card title="Shares">
        <dl>
          <KV label="Shares held">{e.sharesHeld || '-'}</KV>
          <KV label="Distinctive numbers">{shareRange(e.shareNoFrom, e.shareNoTo)}</KV>
          <KV label="Amount paid">{inr(e.amountPaidPaise)}</KV>
          <KV label="Share certificate">
            {sc ? (
              <Link href={`/admin/registers/share-certificates/${sc.id}`} className="text-navy">
                {sc.certificateNo ?? 'Draft'} ({SHARE_STATUS_CHIP[sc.status][0]})
              </Link>
            ) : (
              'None yet'
            )}
          </KV>
        </dl>
        {e.memberClass !== 'ORDINARY' && (
          <p className="mt-2 text-[12.5px] text-muted">Shares are held under the first-named member.</p>
        )}
      </Card>
    </div>
  );
}

/**
 * Registers › Members › entry (spec 11.1): the Form I fields, correct the allowed fields (BR-23-33), cease (with
 * promote, step-up) and the nomination sets. The entry is a statutory record: there is no delete.
 */
export function MemberEntryScreen({ entryId }: { entryId: number }) {
  const caps = useDocumentsCaps();
  const load = useMemberEntry(entryId);
  const [dialog, setDialog] = useState<'correct' | 'cease' | null>(null);
  const e = load.data;
  const canEdit = caps.registers.edit && e?.status === 'ACTIVE';
  const chip = e ? MEMBER_STATUS_CHIP[e.status] : null;

  return (
    <Page>
      <p className="mb-2 text-[13px]">
        <Link href="/admin/registers/members" className="text-navy">
          ← Register of members
        </Link>
      </p>
      <PageHead
        title={e ? e.memberName : 'Member'}
        sub={e ? `Member no. ${e.registerNo} · ${e.unitLabel}` : undefined}
        actions={
          e && (
            <>
              {chip && <Chip tone={chip[1]}>{chip[0]}</Chip>}
              {canEdit && (
                <Button variant="glass" onClick={() => setDialog('correct')}>
                  Correct
                </Button>
              )}
              {canEdit && (
                <Button variant="danger-soft" onClick={() => setDialog('cease')}>
                  Cease
                </Button>
              )}
            </>
          )
        }
      />
      <StatutoryNote />
      <RegLoad load={load} feature="Register of members" rows={4}>
        {d => (
          <>
            <Body e={d} />
            <div className="mt-4">
              <Card title="Nominations">
                <NominationSets entry={d} onChanged={load.reload} />
              </Card>
            </div>
          </>
        )}
      </RegLoad>
      {e && dialog === 'correct' && (
        <CorrectDialog
          entry={e}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), load.reload())}
        />
      )}
      {e && dialog === 'cease' && (
        <CeaseDialog
          entry={e}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), load.reload())}
        />
      )}
    </Page>
  );
}
