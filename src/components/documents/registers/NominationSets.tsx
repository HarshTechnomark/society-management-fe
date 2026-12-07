'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { FileField, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { todayIST } from '@/lib/indiaDate';
import { nominationsService } from '@/services/documents.registers';
import {
  NOMINEE_RELATIONSHIPS,
  type MemberEntryView,
  type NominationInput,
  type NominationSetView,
  type NomineeRelationship,
} from '@/types/documents';
import {
  DOCUMENT_MAX_BYTES,
  NOMINATION_STATUS_CHIP,
  RELATIONSHIP_LABEL,
  documentsError,
  fieldErrorsOf,
  isMinorOn,
  nomineeTotal,
} from '../format';
import { useDocumentsCaps, useNominations } from '../hooks';
import { RegLoad, dayText, useRegActions } from './regShared';

export interface NomineeForm {
  nomineeName: string;
  relationship: NomineeRelationship | '';
  nomineeDateOfBirth: string;
  nomineeAddress: string;
  nomineeMobile: string;
  sharePercent: string;
  guardianName: string;
}
export interface NominationForm {
  nominationDate: string;
  witnessName: string;
  formFileId: number | null;
  nominees: NomineeForm[];
}
export const emptyNominee = (sharePercent = ''): NomineeForm => ({
  nomineeName: '',
  relationship: '',
  nomineeDateOfBirth: '',
  nomineeAddress: '',
  nomineeMobile: '',
  sharePercent,
  guardianName: '',
});
const MOBILE = /^[6-9]\d{9}$/;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/**
 * 8.6 nomination body and BR-23-43 client checks: 1-3 nominees, names 2-150 and not the member's own, address
 * 5-300, mobile `[6-9]` + 9 digits, percentages 0.01-100 with 2 decimals adding up to exactly 100.00, a guardian
 * for a nominee under 18 on the nomination date, dates not in the future. Errors use the API field names.
 */
export function nominationBody(
  f: NominationForm,
  memberName: string,
  today = todayIST(),
): { body: NominationInput; errors: null } | { body: null; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.nominationDate)) e.nominationDate = 'Choose the nomination date.';
  else if (f.nominationDate > today) e.nominationDate = 'The date cannot be in the future.';
  if (f.witnessName.trim().length > 150) e.witnessName = 'Use at most 150 characters.';
  if (f.nominees.length < 1 || f.nominees.length > 3) e.nominees = 'Name one to three nominees.';
  f.nominees.forEach((n, i) => {
    const k = (x: string) => `nominees.${i}.${x}`;
    const name = n.nomineeName.trim();
    if (name.length < 2 || name.length > 150) e[k('nomineeName')] = 'Enter 2 to 150 characters.';
    else if (name.toLowerCase() === memberName.trim().toLowerCase())
      e[k('nomineeName')] = 'A member cannot nominate themselves.';
    if (!n.relationship) e[k('relationship')] = 'Choose the relationship.';
    const addr = n.nomineeAddress.trim().length;
    if (addr < 5 || addr > 300) e[k('nomineeAddress')] = 'Enter 5 to 300 characters.';
    if (n.nomineeMobile.trim() && !MOBILE.test(n.nomineeMobile.trim()))
      e[k('nomineeMobile')] = 'Enter a 10-digit mobile number.';
    if (n.nomineeDateOfBirth && n.nomineeDateOfBirth > today)
      e[k('nomineeDateOfBirth')] = 'The date of birth cannot be in the future.';
    const p = n.sharePercent.trim();
    if (!PERCENT.test(p) || Number(p) < 0.01 || Number(p) > 100)
      e[k('sharePercent')] = 'Enter 0.01 to 100 with at most 2 decimals.';
    const minor = isMinorOn(n.nomineeDateOfBirth || null, f.nominationDate || today);
    const g = n.guardianName.trim().length;
    if (minor && g === 0) e[k('guardianName')] = 'A nominee under 18 needs a guardian.';
    else if (g > 0 && (g < 2 || g > 150)) e[k('guardianName')] = 'Enter 2 to 150 characters.';
  });
  const total = nomineeTotal(f.nominees.map(n => n.sharePercent));
  if (!total.ok && !e.nominees) e.nominees = `The shares add up to ${total.total} %, not 100 %.`;
  if (Object.keys(e).length) return { body: null, errors: e };
  return {
    body: {
      nominationDate: f.nominationDate,
      ...(f.witnessName.trim() ? { witnessName: f.witnessName.trim() } : {}),
      ...(f.formFileId ? { formFileId: f.formFileId } : {}),
      nominees: f.nominees.map(n => ({
        nomineeName: n.nomineeName.trim(),
        relationship: n.relationship as NomineeRelationship,
        nomineeAddress: n.nomineeAddress.trim(),
        sharePercent: Number(n.sharePercent),
        ...(n.nomineeDateOfBirth ? { nomineeDateOfBirth: n.nomineeDateOfBirth } : {}),
        ...(n.nomineeMobile.trim() ? { nomineeMobile: n.nomineeMobile.trim() } : {}),
        ...(n.guardianName.trim() ? { guardianName: n.guardianName.trim() } : {}),
      })),
    },
    errors: null,
  };
}

/** Record a new nomination set (8.6 POST, Idem); the active set becomes SUPERSEDED. */
export function NominationDialog({
  entry,
  onClose,
  onDone,
}: {
  entry: Pick<MemberEntryView, 'id' | 'memberName' | 'unitLabel'>;
  onClose: () => void;
  onDone: () => void;
}) {
  const today = todayIST();
  const [f, setF] = useState<NominationForm>({
    nominationDate: today,
    witnessName: '',
    formFileId: null,
    nominees: [emptyNominee('100')],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const uploads = useUploadsPending();
  const setN = (i: number, patch: Partial<NomineeForm>) =>
    setF(x => ({ ...x, nominees: x.nominees.map((n, j) => (j === i ? { ...n, ...patch } : n)) }));
  const total = nomineeTotal(f.nominees.map(n => n.sharePercent));

  return (
    <FormDialog
      title="Record a nomination"
      description={`${entry.memberName} · ${entry.unitLabel}. The current set, if any, is replaced.`}
      submitLabel={uploads.uploading ? 'Uploading…' : 'Record'}
      wide
      onClose={onClose}
      onDone={onDone}
      onSubmit={async () => {
        if (uploads.uploading) return { error: 'Wait for the form to finish uploading.' };
        const r = nominationBody(f, entry.memberName, today);
        setErrors(r.errors ?? {});
        if (!r.body) return { error: r.errors.nominees ?? '' };
        try {
          await nominationsService.record(entry.id, r.body);
          return { message: 'Nomination recorded.' };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Nomination date"
          type="date"
          required
          max={today}
          value={f.nominationDate}
          error={errors.nominationDate}
          onChange={e => setF(x => ({ ...x, nominationDate: e.target.value }))}
        />
        <Input
          label="Witness"
          maxLength={150}
          value={f.witnessName}
          error={errors.witnessName}
          onChange={e => setF(x => ({ ...x, witnessName: e.target.value }))}
        />
      </div>
      {f.nominees.map((n, i) => {
        const err = (k: string) => errors[`nominees.${i}.${k}`];
        const minor = isMinorOn(n.nomineeDateOfBirth || null, f.nominationDate || today);
        return (
          <fieldset key={i} className="mb-3 rounded-[14px] border border-[var(--line)] p-3">
            <legend className="px-1 text-[13px] font-semibold">Nominee {i + 1}</legend>
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Input
                label="Name"
                required
                maxLength={150}
                value={n.nomineeName}
                error={err('nomineeName')}
                onChange={e => setN(i, { nomineeName: e.target.value })}
              />
              <Select
                label="Relationship"
                required
                value={n.relationship}
                error={err('relationship')}
                onChange={e => setN(i, { relationship: e.target.value as NomineeRelationship | '' })}
                options={[
                  { value: '', label: 'Choose' },
                  ...NOMINEE_RELATIONSHIPS.map(r => ({ value: r, label: RELATIONSHIP_LABEL[r] })),
                ]}
              />
              <Input
                label="Date of birth"
                type="date"
                max={today}
                value={n.nomineeDateOfBirth}
                error={err('nomineeDateOfBirth')}
                onChange={e => setN(i, { nomineeDateOfBirth: e.target.value })}
              />
              <Input
                label="Mobile"
                inputMode="numeric"
                maxLength={10}
                value={n.nomineeMobile}
                error={err('nomineeMobile')}
                onChange={e => setN(i, { nomineeMobile: e.target.value })}
              />
              <Input
                label="Share (%)"
                required
                inputMode="decimal"
                value={n.sharePercent}
                error={err('sharePercent')}
                onChange={e => setN(i, { sharePercent: e.target.value })}
              />
              {(minor || n.guardianName) && (
                <Input
                  label="Guardian"
                  required={minor}
                  maxLength={150}
                  hint={minor ? 'The nominee is under 18.' : undefined}
                  value={n.guardianName}
                  error={err('guardianName')}
                  onChange={e => setN(i, { guardianName: e.target.value })}
                />
              )}
            </div>
            <Input
              label="Address"
              required
              maxLength={300}
              value={n.nomineeAddress}
              error={err('nomineeAddress')}
              onChange={e => setN(i, { nomineeAddress: e.target.value })}
            />
            {f.nominees.length > 1 && (
              <Button
                size="xs"
                variant="ghost"
                onClick={() => setF(x => ({ ...x, nominees: x.nominees.filter((_, j) => j !== i) }))}
              >
                Remove nominee {i + 1}
              </Button>
            )}
          </fieldset>
        );
      })}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p
          className={`text-[13px] font-semibold ${total.ok ? 'text-[#14583a]' : 'text-bad'}`}
          data-testid="nominee-total"
        >
          Total {total.total} %{total.ok ? '' : ' (must be 100 %)'}
        </p>
        {f.nominees.length < 3 && (
          <Button
            size="sm"
            variant="glass"
            onClick={() => setF(x => ({ ...x, nominees: [...x.nominees, emptyNominee()] }))}
          >
            Add nominee
          </Button>
        )}
      </div>
      {errors.nominees && (
        <div className="mb-3">
          <Alert tone="bad">{errors.nominees}</Alert>
        </div>
      )}
      <FileField
        label="Signed nomination form (optional)"
        purpose="DOCUMENT"
        accept="application/pdf,image/png,image/jpeg"
        maxBytes={DOCUMENT_MAX_BYTES}
        onBusyChange={uploads.track}
        onChange={id => setF(x => ({ ...x, formFileId: id }))}
      />
    </FormDialog>
  );
}

/** One nomination set with its nominees (mobiles arrive masked without `residents.contacts.view`). */
export function NominationSetCard({ set, masked }: { set: NominationSetView; masked: boolean }) {
  const [sl, st] = NOMINATION_STATUS_CHIP[set.status];
  return (
    <article
      className="mb-3 rounded-[14px] bg-white/50 p-3"
      aria-label={`Nomination set ${set.setNo}`}
      data-testid="nomination-set"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">
          Set {set.setNo} · {dayText(set.nominationDate)}
        </p>
        <Chip tone={st}>{sl}</Chip>
      </div>
      <ul className="space-y-1.5 text-[14px]">
        {set.nominees.map(n => (
          <li key={n.id} className="flex flex-wrap justify-between gap-x-3">
            <span>
              <span className="font-semibold">{n.nomineeName}</span> ({RELATIONSHIP_LABEL[n.relationship]})
              {n.guardianName && <span className="text-muted"> · guardian {n.guardianName}</span>}
            </span>
            <span className="text-muted">
              {n.sharePercent} %{n.nomineeMobile ? ` · ${n.nomineeMobile}` : ''}
            </span>
          </li>
        ))}
      </ul>
      {masked && set.nominees.some(n => n.nomineeMobile?.includes('*')) && (
        <p className="mt-1 text-[12px] text-muted">Mobile numbers are hidden without contact access.</p>
      )}
      {set.witnessName && <p className="mt-1 text-[12.5px] text-muted">Witness: {set.witnessName}</p>}
      {set.formFileId && <p className="mt-1 text-[12.5px] text-muted">Signed form on file.</p>}
      {set.status === 'REVOKED' && (
        <p className="mt-1 text-[12.5px] text-muted">
          Revoked {dayText(set.revokedOn)}
          {set.revokeReason ? `: ${set.revokeReason}` : ''}
        </p>
      )}
      {set.status === 'EFFECTED' && (
        <p className="mt-1 text-[12.5px] text-muted">Effected {dayText(set.effectedOn)}</p>
      )}
    </article>
  );
}

/**
 * The nomination sets of a register entry, newest first (8.6 `GET …/nominations`), with Record and Revoke for
 * `documents.registers.edit` while the entry is an ACTIVE ORDINARY or JOINT member (BR-23-43).
 */
export function NominationSets({
  entry,
  onChanged,
}: {
  entry: Pick<MemberEntryView, 'id' | 'memberName' | 'unitLabel' | 'memberClass' | 'status'>;
  onChanged?: () => void;
}) {
  const caps = useDocumentsCaps();
  const load = useNominations(entry.id);
  const [dialog, setDialog] = useState<'record' | 'revoke' | null>(null);
  const reload = () => (load.reload(), onChanged?.());
  const act = useRegActions(reload);
  const eligible = entry.status === 'ACTIVE' && entry.memberClass !== 'NOMINAL';
  const canEdit = caps.registers.edit && eligible;
  const active = load.data?.find(s => s.status === 'ACTIVE');

  return (
    <div>
      {act.banner}
      {canEdit && (
        <div className="mb-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setDialog('record')}>
            {active ? 'Record a new set' : 'Record a nomination'}
          </Button>
          {active && (
            <Button size="sm" variant="danger-soft" onClick={() => setDialog('revoke')}>
              Revoke the active set
            </Button>
          )}
        </div>
      )}
      {!eligible && entry.memberClass === 'NOMINAL' && (
        <p className="mb-3 text-[13px] text-muted">Nominal members do not nominate.</p>
      )}
      <RegLoad
        load={load}
        feature="Nominations"
        isEmpty={d => d.length === 0}
        empty={{ title: 'No nomination yet', text: 'Sets recorded for this member show here.' }}
      >
        {sets => (
          <div>
            {sets.map(s => (
              <NominationSetCard key={s.setNo} set={s} masked={!caps.registers.contacts} />
            ))}
          </div>
        )}
      </RegLoad>
      {dialog === 'record' && (
        <NominationDialog
          entry={entry}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), reload())}
        />
      )}
      <ConfirmReason
        open={dialog === 'revoke'}
        title="Revoke the nomination"
        description="The active set is revoked and kept in the history. The member can nominate again later."
        confirmLabel="Revoke"
        minLength={5}
        maxLength={300}
        onCancel={() => setDialog(null)}
        onConfirm={async reason => {
          setDialog(null);
          await act.run(
            'revoke',
            () => nominationsService.revoke(entry.id, { reason }),
            'Nomination revoked.',
          );
        }}
      />
    </div>
  );
}
