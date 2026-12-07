'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FileField, FormDialog, KV, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { complianceService } from '@/services/documents.compliance';
import { OPEN_OCCURRENCE_STATUSES, type OccurrenceView } from '@/types/documents';
import {
  COMPLIANCE_CATEGORY_LABEL,
  DOCUMENT_MAX_BYTES,
  ESCALATION_LABEL,
  OCCURRENCE_STATUS_CHIP,
  VERIFY_LOCALLY_TEXT,
  guidanceText,
  documentsError,
  fieldErrorsOf,
} from '../format';
import { useComplianceItem, useDocumentsCaps, useOccurrence } from '../hooks';
import { DOCUMENT_ACCEPT } from '../library/documentForm';
import { DocLoad, dateTime, dayText, useDocActions } from '../library/parts';
import { completeErrors, type CompleteForm } from './itemForm';

export const itemHref = (id: number) => `/admin/compliance/items/${id}`;
export const libraryDocHref = (id: number) => `/admin/documents/library?documentId=${id}`;
export const isOpenOccurrence = (o: OccurrenceView) => OPEN_OCCURRENCE_STATUSES.includes(o.status);

/** "Due in 13 days" / "Due today" / "13 days overdue". */
export function dueText(o: OccurrenceView): string {
  if (!isOpenOccurrence(o)) return '';
  if (o.daysLeft === 0) return 'Due today';
  if (o.daysLeft > 0) return `Due in ${o.daysLeft} day${o.daysLeft === 1 ? '' : 's'}`;
  const n = -o.daysLeft;
  return `${n} day${n === 1 ? '' : 's'} overdue`;
}

/**
 * Complete drawer form (BR-23-67, POST …/complete, Idem): date done (≤ today, ≥ due − 365 days), 1-5 evidence files
 * (purpose `DOCUMENT`, required when the item needs evidence), certificate number, valid until, note. The evidence
 * becomes a document in the COMPLIANCE folder.
 */
function CompleteDialog({
  occ,
  evidenceRequired,
  onClose,
  onDone,
}: {
  occ: OccurrenceView;
  evidenceRequired: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayIST();
  const minDate = addDaysIST(occ.dueDate, -365);
  const [f, setF] = useState<CompleteForm>({
    completedOn: today,
    fileIds: [null],
    certificateNo: '',
    validUntil: '',
    note: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { uploading, track } = useUploadsPending();
  const set = <K extends keyof CompleteForm>(k: K, v: CompleteForm[K]) => setF(x => ({ ...x, [k]: v }));
  const setFile = (i: number, id: number | null) =>
    setF(x => ({ ...x, fileIds: x.fileIds.map((v, j) => (j === i ? id : v)) }));
  return (
    <FormDialog
      title="Mark as done"
      description={`${occ.itemTitle} · ${occ.periodLabel}`}
      submitLabel={uploading ? 'Uploading…' : 'Mark done'}
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (uploading) return { error: 'Wait for the files to finish uploading.' };
        const bad = completeErrors(f, { dueDate: occ.dueDate, today, evidenceRequired, minDate });
        setErrors(bad);
        if (Object.keys(bad).length) return { error: bad.evidenceFileIds ?? '' };
        const files = f.fileIds.filter((x): x is number => x != null);
        try {
          await complianceService.complete(occ.id, {
            version: occ.version,
            completedOn: f.completedOn,
            ...(files.length ? { evidenceFileIds: files } : {}),
            ...(f.certificateNo.trim() ? { certificateNo: f.certificateNo.trim() } : {}),
            ...(f.validUntil ? { validUntil: f.validUntil } : {}),
            ...(f.note.trim() ? { note: f.note.trim() } : {}),
          });
          return { message: 'Marked as done. The evidence is filed in the library.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <Input
        label="Done on"
        type="date"
        required
        min={minDate}
        max={today}
        value={f.completedOn}
        error={errors.completedOn}
        onChange={e => set('completedOn', e.target.value)}
      />
      <p className="mb-2 text-[13px] font-semibold">
        {evidenceRequired ? 'Evidence (required)' : 'Evidence (optional)'}
      </p>
      {f.fileIds.map((_, i) => (
        <FileField
          key={i}
          label={`File ${i + 1}`}
          purpose="DOCUMENT"
          accept={DOCUMENT_ACCEPT}
          maxBytes={DOCUMENT_MAX_BYTES}
          onChange={id => setFile(i, id)}
          onBusyChange={track}
        />
      ))}
      {f.fileIds.length < 5 && (
        <Button
          size="xs"
          variant="ghost"
          className="-mt-2 mb-3"
          onClick={() => set('fileIds', [...f.fileIds, null])}
        >
          Add another file
        </Button>
      )}
      {errors.evidenceFileIds && (
        <p role="alert" className="mb-3 text-[12.5px] font-medium text-bad">
          {errors.evidenceFileIds}
        </p>
      )}
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Certificate number (optional)"
          maxLength={60}
          value={f.certificateNo}
          error={errors.certificateNo}
          onChange={e => set('certificateNo', e.target.value)}
        />
        <Input
          label="Valid until (optional)"
          type="date"
          value={f.validUntil}
          error={errors.validUntil}
          hint="For renewals the next due date moves to this date."
          onChange={e => set('validUntil', e.target.value)}
        />
      </div>
      <Textarea
        label="Note (optional)"
        rows={2}
        maxLength={500}
        value={f.note}
        error={errors.note}
        onChange={e => set('note', e.target.value)}
      />
    </FormDialog>
  );
}

function OccurrenceBody({
  occ,
  reload,
  onChanged,
  showItemLink,
}: {
  occ: OccurrenceView;
  reload: () => void;
  onChanged: () => void;
  showItemLink: boolean;
}) {
  const caps = useDocumentsCaps();
  const refresh = () => (reload(), onChanged());
  const act = useDocActions(refresh);
  const item = useComplianceItem(occ.itemId);
  const [dialog, setDialog] = useState<'complete' | 'na' | null>(null);
  const [sl, st] = OCCURRENCE_STATUS_CHIP[occ.status];
  const open = isOpenOccurrence(occ);
  // BE `canComplete`: open, item not closed, and `.edit` or the owner / backup (README D19, 23.5 C4).
  const canComplete = open && occ.canComplete;
  const escalation = ESCALATION_LABEL[occ.escalationLevel];
  return (
    <>
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {open && <Chip tone={st}>{dueText(occ)}</Chip>}
        {caps.compliance.escalations && escalation && <Chip tone="bad">{escalation}</Chip>}
        {occ.closedBySource && <Chip tone="info">Closed by the linked record</Chip>}
      </div>
      {item.data?.verifyLocally && (
        <div className="mb-3">
          <Alert tone="info">{VERIFY_LOCALLY_TEXT}</Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        {canComplete && (
          <Button size="sm" onClick={() => setDialog('complete')}>
            Mark done
          </Button>
        )}
        {open && caps.compliance.edit && (
          <Button size="sm" variant="glass" onClick={() => setDialog('na')}>
            Not applicable
          </Button>
        )}
        {showItemLink && (
          <Link href={itemHref(occ.itemId)} className="self-center text-[14px] font-semibold text-navy">
            Open the item
          </Link>
        )}
      </div>
      <dl className="mb-3">
        <KV label="Category">{COMPLIANCE_CATEGORY_LABEL[occ.category]}</KV>
        <KV label="Period">{occ.periodLabel}</KV>
        <KV label="Due">{dayText(occ.dueDate)}</KV>
        <KV label="Owner">{occ.owner?.name ?? 'Nobody yet'}</KV>
        {occ.completedOn && (
          <KV label="Done on">
            {dayText(occ.completedOn)}
            {occ.completedBy ? ` by ${occ.completedBy.name}` : ''}
          </KV>
        )}
        {occ.certificateNo && <KV label="Certificate number">{occ.certificateNo}</KV>}
        {occ.validUntil && <KV label="Valid until">{dayText(occ.validUntil)}</KV>}
        {occ.evidenceDocumentId && (
          <KV label="Evidence">
            <Link href={libraryDocHref(occ.evidenceDocumentId)} className="text-navy">
              Open in the library
            </Link>
          </KV>
        )}
        <KV label="Added">{dateTime(occ.createdAt)}</KV>
      </dl>
      {occ.completionNote && <p className="mb-3 text-[14px]">Note: {occ.completionNote}</p>}
      {occ.notApplicableReason && <Alert tone="info">Not applicable: {occ.notApplicableReason}</Alert>}
      {item.data && guidanceText(item.data) && (
        <p className="mt-3 text-[13.5px] text-muted">{guidanceText(item.data)}</p>
      )}
      {dialog === 'complete' && (
        <CompleteDialog
          occ={occ}
          evidenceRequired={occ.evidenceRequired}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), refresh())}
        />
      )}
      <ConfirmReason
        open={dialog === 'na'}
        title="Mark as not applicable"
        description="This cannot be undone. Say why it does not apply this time."
        confirmLabel="Not applicable"
        minLength={10}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'na',
            () => complianceService.notApplicable(occ.id, { version: occ.version, reason }),
            'Marked as not applicable.',
          );
        }}
      />
    </>
  );
}

/**
 * One due date of a compliance item (6.8): status, due text, escalation, details, evidence link; "Mark done" for the
 * owner / backup (`canComplete`) or `documents.compliance.edit`, "Not applicable" (reason 10-300, final).
 */
export function OccurrenceDrawer({
  id,
  onClose,
  onChanged,
  showItemLink = true,
}: {
  id: number | null;
  onClose: () => void;
  onChanged: () => void;
  showItemLink?: boolean;
}) {
  const load = useOccurrence(id);
  if (!id) return null;
  return (
    <Drawer open onClose={onClose} title={load.data?.itemTitle ?? 'Due date'}>
      <DocLoad load={load} feature="Compliance calendar" rows={3}>
        {o => (
          <OccurrenceBody occ={o} reload={load.reload} onChanged={onChanged} showItemLink={showItemLink} />
        )}
      </DocLoad>
    </Drawer>
  );
}
