'use client';
import { useState } from 'react';
import { FormDialog } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useLoad } from '@/hooks/useLoad';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { memberRegisterService } from '@/services/documents.registers';
import { CESSATION_REASONS, type CessationReason, type MemberEntryView } from '@/types/documents';
import { CESSATION_LABEL, documentsError, fieldErrorsOf } from '../format';

export interface CeaseForm {
  ceasedOn: string;
  cessationReason: CessationReason | '';
  promoteEntryId: number | null;
  notes: string;
}

/** BR-23-34 client checks: date from admission to today + 30 days, a reason, a joint member to promote. */
export function ceaseErrors(
  f: CeaseForm,
  entry: Pick<MemberEntryView, 'admissionDate'>,
  needsPromote: boolean,
  today = todayIST(),
): Record<string, string> {
  const e: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.ceasedOn)) e.ceasedOn = 'Choose the date of cessation.';
  else if (f.ceasedOn < entry.admissionDate) e.ceasedOn = 'The date cannot be before the admission.';
  else if (f.ceasedOn > addDaysIST(today, 30)) e.ceasedOn = 'Use a date at most 30 days ahead.';
  if (!f.cessationReason) e.cessationReason = 'Choose the reason.';
  if (needsPromote && !f.promoteEntryId) e.promoteEntryId = 'Choose who becomes the ordinary member.';
  if (f.notes.trim().length > 500) e.notes = 'Use at most 500 characters.';
  return e;
}

/**
 * Cease a register entry (8.6 `POST …/cease`, step-up through the API client). Ceasing the ORDINARY member while
 * JOINT members are active needs one of them promoted (BR-23-34, `422 PRIMARY_MEMBER_REQUIRED`); the entry's
 * active nominations are revoked, or left for the transfer when the member died.
 */
export function CeaseDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: MemberEntryView;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayIST();
  const [f, setF] = useState<CeaseForm>({
    ceasedOn: today < entry.admissionDate ? entry.admissionDate : today,
    cessationReason: '',
    promoteEntryId: null,
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const ordinary = entry.memberClass === 'ORDINARY';
  const joints = useLoad(
    () =>
      ordinary
        ? memberRegisterService
            .list({ unitId: entry.unitId, status: 'ACTIVE', memberClass: 'JOINT', limit: 50 })
            .then(r => r.items.filter(j => j.id !== entry.id))
        : Promise.resolve([]),
    `joints-${entry.id}`,
  );
  const options = joints.data ?? [];
  const set = <K extends keyof CeaseForm>(k: K, v: CeaseForm[K]) => setF(x => ({ ...x, [k]: v }));

  return (
    <FormDialog
      title={`Cease ${entry.memberName}`}
      description={`Register no. ${entry.registerNo} · ${entry.unitLabel}. The entry stays in the register with the date and reason.`}
      submitLabel="Cease membership"
      variant="danger"
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        const bad = ceaseErrors(f, entry, options.length > 0, today);
        setErrors(bad);
        if (Object.keys(bad).length) return { error: '' };
        try {
          const r = await memberRegisterService.cease(entry.id, {
            version: entry.version,
            ceasedOn: f.ceasedOn,
            cessationReason: f.cessationReason as CessationReason,
            ...(f.promoteEntryId ? { promoteEntryId: f.promoteEntryId } : {}),
            ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
          });
          return {
            message: r.promoted
              ? `${entry.memberName} ceased. ${r.promoted.memberName} is now the ordinary member.`
              : `${entry.memberName} ceased.`,
          };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <Input
        label="Date of cessation"
        type="date"
        required
        min={entry.admissionDate}
        max={addDaysIST(today, 30)}
        value={f.ceasedOn}
        error={errors.ceasedOn}
        onChange={e => set('ceasedOn', e.target.value)}
      />
      <Select
        label="Reason"
        required
        value={f.cessationReason}
        error={errors.cessationReason}
        onChange={e => set('cessationReason', e.target.value as CessationReason | '')}
        options={[
          { value: '', label: 'Choose the reason' },
          ...CESSATION_REASONS.map(r => ({ value: r, label: CESSATION_LABEL[r] })),
        ]}
      />
      {f.cessationReason === 'CORRECTION' && (
        <div className="mb-3">
          <Alert tone="info">
            A wrong entry is corrected by ceasing it and admitting the member again with the right details.
          </Alert>
        </div>
      )}
      {f.cessationReason === 'DECEASED' && (
        <div className="mb-3">
          <Alert tone="info">The active nomination stays for the transfer of the flat.</Alert>
        </div>
      )}
      {options.length > 0 && (
        <Select
          label="New ordinary member"
          required
          value={f.promoteEntryId ? String(f.promoteEntryId) : ''}
          error={errors.promoteEntryId}
          hint="A joint member takes over the shares."
          onChange={e => set('promoteEntryId', Number(e.target.value) || null)}
          options={[
            { value: '', label: 'Choose a joint member' },
            ...options.map(j => ({ value: String(j.id), label: `${j.memberName} (no. ${j.registerNo})` })),
          ]}
        />
      )}
      <Textarea
        label="Notes"
        maxLength={500}
        value={f.notes}
        error={errors.notes}
        onChange={e => set('notes', e.target.value)}
      />
      <p className="text-[12.5px] text-muted">You will be asked to confirm it is you.</p>
    </FormDialog>
  );
}
