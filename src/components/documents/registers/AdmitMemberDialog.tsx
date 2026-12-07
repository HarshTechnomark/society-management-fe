'use client';
import { useRef, useState } from 'react';
import { FlatPicker, FormDialog } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { todayIST } from '@/lib/indiaDate';
import { memberRegisterService } from '@/services/documents.registers';
import { MEMBER_CLASSES, type MemberClass, type MemberInput } from '@/types/documents';
import { MEMBER_CLASS_LABEL, documentsError, fieldErrorsOf } from '../format';
import { CLASS_RELATIONS, intOf, paiseOf, useUnitResidents } from './regShared';

export interface AdmitForm {
  unitId: number | null;
  unitLabel: string;
  residentId: number | null;
  memberClass: MemberClass;
  admissionDate: string;
  entryDate: string;
  fatherOrSpouseName: string;
  address: string;
  occupation: string;
  admissionResolutionNo: string;
  entranceFee: string;
  sharesHeld: string;
  shareNoFrom: string;
  shareNoTo: string;
  amountPaid: string;
  notes: string;
}
export const emptyAdmit = (today = todayIST()): AdmitForm => ({
  unitId: null,
  unitLabel: '',
  residentId: null,
  memberClass: 'ORDINARY',
  admissionDate: today,
  entryDate: '',
  fatherOrSpouseName: '',
  address: '',
  occupation: '',
  admissionResolutionNo: '',
  entranceFee: '',
  sharesHeld: '',
  shareNoFrom: '',
  shareNoTo: '',
  amountPaid: '',
  notes: '',
});

const len = (v: string, min: number, max: number) => {
  const n = v.trim().length;
  return n === 0 || (n >= min && n <= max);
};

/**
 * 8.6 admission body and client checks (BR-23-32): a flat and resident, dates not in the future and entry not
 * before admission, text lengths, shares only for ORDINARY with `to − from + 1 = shares`. Returns the body or the
 * field errors.
 */
export function admitBody(
  f: AdmitForm,
  today = todayIST(),
): { body: MemberInput; errors: null } | { body: null; errors: Record<string, string> } {
  const e: Record<string, string> = {};
  if (!f.unitId) e.unitId = 'Choose the flat.';
  if (!f.residentId) e.residentId = 'Choose the resident.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.admissionDate)) e.admissionDate = 'Choose the date of admission.';
  else if (f.admissionDate > today) e.admissionDate = 'The admission date cannot be in the future.';
  if (f.entryDate) {
    if (f.entryDate > today) e.entryDate = 'The entry date cannot be in the future.';
    else if (f.entryDate < f.admissionDate) e.entryDate = 'The entry date cannot be before the admission.';
  }
  if (!len(f.fatherOrSpouseName, 0, 150)) e.fatherOrSpouseName = 'Use at most 150 characters.';
  if (!len(f.address, 5, 300))
    e.address = 'Enter 5 to 300 characters, or leave it blank for the flat address.';
  if (!len(f.occupation, 0, 100)) e.occupation = 'Use at most 100 characters.';
  if (!len(f.admissionResolutionNo, 0, 40)) e.admissionResolutionNo = 'Use at most 40 characters.';
  if (!len(f.notes, 0, 500)) e.notes = 'Use at most 500 characters.';
  const fee = paiseOf(f.entranceFee);
  if (fee !== undefined && (Number.isNaN(fee) || fee > 100_000_000))
    e.entranceFeePaise = 'Enter an amount in rupees up to ₹10,00,000.';
  const ordinary = f.memberClass === 'ORDINARY';
  const shares = ordinary ? intOf(f.sharesHeld) : undefined;
  const from = ordinary ? intOf(f.shareNoFrom) : undefined;
  const to = ordinary ? intOf(f.shareNoTo) : undefined;
  const paid = ordinary ? paiseOf(f.amountPaid) : undefined;
  if (ordinary) {
    if (Number.isNaN(shares)) e.sharesHeld = 'Enter a whole number.';
    if (Number.isNaN(from) || from === 0) e.shareNoFrom = 'Enter a share number.';
    if (Number.isNaN(to) || to === 0) e.shareNoTo = 'Enter a share number.';
    if (Number.isNaN(paid)) e.amountPaidPaise = 'Enter an amount in rupees.';
    if (!e.shareNoFrom && !e.shareNoTo && (from !== undefined || to !== undefined)) {
      if (from === undefined || to === undefined) e.shareNoTo = 'Enter both share numbers.';
      else if (to < from) e.shareNoTo = 'The last number cannot be below the first.';
      else if (shares !== undefined && !Number.isNaN(shares) && to - from + 1 !== shares)
        e.sharesHeld = `Numbers ${from} to ${to} make ${to - from + 1} shares.`;
    }
  }
  if (Object.keys(e).length) return { body: null, errors: e };
  const t = (v: string) => v.trim() || undefined;
  const body: MemberInput = {
    unitId: f.unitId!,
    residentId: f.residentId!,
    memberClass: f.memberClass,
    admissionDate: f.admissionDate,
    entryDate: f.entryDate || undefined,
    fatherOrSpouseName: t(f.fatherOrSpouseName),
    address: t(f.address),
    occupation: t(f.occupation),
    admissionResolutionNo: t(f.admissionResolutionNo),
    entranceFeePaise: fee,
    notes: t(f.notes),
  };
  if (ordinary) {
    const sharesHeld = shares ?? (from !== undefined && to !== undefined ? to - from + 1 : undefined);
    Object.assign(body, { sharesHeld, shareNoFrom: from, shareNoTo: to, amountPaidPaise: paid });
  }
  for (const k of Object.keys(body) as (keyof MemberInput)[]) if (body[k] === undefined) delete body[k];
  return { body, errors: null };
}

/**
 * Registers › Members › Admit (8.6 POST, Idem). `registerNo` is allocated by the server. ORDINARY and JOINT need an
 * owner or co-owner link on the admission date, NOMINAL a tenant link (`422 MEMBER_LINK_REQUIRED`); the resident
 * list shows the flat's people with the right link first.
 */
export function AdmitMemberDialog({
  onClose,
  onDone,
}: {
  onClose: () => void;
  onDone: (entryId: number) => void;
}) {
  const today = todayIST();
  const [f, setF] = useState<AdmitForm>(() => emptyAdmit(today));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const created = useRef(0);
  const people = useUnitResidents(f.unitId);
  const set = <K extends keyof AdmitForm>(k: K, v: AdmitForm[K]) => setF(x => ({ ...x, [k]: v }));
  const fits = (people.data ?? []).filter(p => CLASS_RELATIONS[f.memberClass].includes(p.relation));
  const ordinary = f.memberClass === 'ORDINARY';

  return (
    <FormDialog
      title="Admit a member"
      description="The register number is given by the system and never reused."
      submitLabel="Admit"
      wide
      onClose={onClose}
      onDone={() => onDone(created.current)}
      onSubmit={async () => {
        const r = admitBody(f, today);
        setErrors(r.errors ?? {});
        if (!r.body) return { error: '' };
        try {
          const entry = await memberRegisterService.admit(r.body);
          created.current = entry.id;
          return { message: `${entry.memberName} admitted as member no. ${entry.registerNo}.` };
        } catch (e) {
          setErrors(fieldErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <FlatPicker
        value={f.unitId}
        error={errors.unitId}
        onChange={(id, label) => setF(x => ({ ...x, unitId: id, unitLabel: label, residentId: null }))}
      />
      <Select
        label="Member class"
        required
        value={f.memberClass}
        hint="Ordinary: the first-named owner. Joint: a co-owner. Nominal: a tenant admitted as nominal member."
        onChange={e => setF(x => ({ ...x, memberClass: e.target.value as MemberClass, residentId: null }))}
        options={MEMBER_CLASSES.map(c => ({ value: c, label: MEMBER_CLASS_LABEL[c] }))}
      />
      <Select
        label="Resident"
        required
        disabled={!f.unitId}
        value={f.residentId ? String(f.residentId) : ''}
        error={errors.residentId}
        onChange={e => set('residentId', Number(e.target.value) || null)}
        options={[
          {
            value: '',
            label: !f.unitId
              ? 'Choose the flat first'
              : people.loading
                ? 'Loading…'
                : fits.length
                  ? 'Choose the resident'
                  : f.memberClass === 'NOMINAL'
                    ? 'No tenant linked to this flat'
                    : 'No owner linked to this flat',
          },
          ...fits.map(p => ({ value: String(p.id), label: p.name })),
        ]}
      />
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Date of admission"
          type="date"
          required
          max={today}
          value={f.admissionDate}
          error={errors.admissionDate}
          onChange={e => set('admissionDate', e.target.value)}
        />
        <Input
          label="Date of entry"
          type="date"
          max={today}
          hint="Blank means today."
          value={f.entryDate}
          error={errors.entryDate}
          onChange={e => set('entryDate', e.target.value)}
        />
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
        <Input
          label="Admission resolution no."
          maxLength={40}
          value={f.admissionResolutionNo}
          error={errors.admissionResolutionNo}
          onChange={e => set('admissionResolutionNo', e.target.value)}
        />
        <Input
          label="Entrance fee (₹)"
          inputMode="decimal"
          value={f.entranceFee}
          error={errors.entranceFeePaise}
          onChange={e => set('entranceFee', e.target.value)}
        />
      </div>
      <Textarea
        label="Address"
        maxLength={300}
        hint="Blank uses the flat and building."
        value={f.address}
        error={errors.address}
        onChange={e => set('address', e.target.value)}
      />
      {ordinary && (
        <fieldset className="mb-2">
          <legend className="mb-2 text-[13px] font-semibold">Shares (ordinary member only)</legend>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Input
              label="Shares held"
              inputMode="numeric"
              value={f.sharesHeld}
              error={errors.sharesHeld}
              onChange={e => set('sharesHeld', e.target.value)}
            />
            <Input
              label="Amount paid (₹)"
              inputMode="decimal"
              value={f.amountPaid}
              error={errors.amountPaidPaise}
              onChange={e => set('amountPaid', e.target.value)}
            />
            <Input
              label="Share no. from"
              inputMode="numeric"
              value={f.shareNoFrom}
              error={errors.shareNoFrom}
              onChange={e => set('shareNoFrom', e.target.value)}
            />
            <Input
              label="Share no. to"
              inputMode="numeric"
              value={f.shareNoTo}
              error={errors.shareNoTo}
              onChange={e => set('shareNoTo', e.target.value)}
            />
          </div>
          <p className="text-[12.5px] text-muted">
            Leave blank when the share certificate is still to be issued: it fills these in.
          </p>
        </fieldset>
      )}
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
