'use client';
import { useState } from 'react';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { todayIST } from '@/lib/indiaDate';
import { domesticHelpService } from '@/services/staff.helps';
import { staffService, staffVerificationsService } from '@/services/staff.people';
import {
  ID_DOCUMENT_TYPES,
  VERIFICATION_TYPES,
  type PersonType,
  type Verification,
  type VerificationType,
} from '@/types/staff';
import {
  CATEGORY_LABEL,
  HELP_TYPE_LABEL,
  ID_DOCUMENT_LABEL,
  STAFF_DOC_ACCEPT,
  STAFF_DOC_MAX_BYTES,
  VERIFICATION_TYPE_LABEL,
  fieldErrorsOf,
  staffError,
} from '../format';
import { useStaffCaps } from '../hooks';
import {
  emptyVerificationForm,
  needsIdDocument,
  verificationBody,
  verificationErrors,
  type VerificationForm,
} from './verificationForm';

export interface PersonRef {
  personType: PersonType;
  personId: number;
  name: string;
}

/** Search staff or help by name (8.2 / 8.9 `q`) and pick one. */
function PersonSearch({
  personType,
  value,
  onPick,
  error,
}: {
  personType: PersonType;
  value: PersonRef | null;
  onPick: (p: PersonRef | null) => void;
  error?: string;
}) {
  const [q, setQ] = useState('');
  const text = q.trim();
  const found = useLoad(async () => {
    if (text.length < 2) return [];
    if (personType === 'STAFF') {
      const r = await staffService.list({ q: text, limit: 8 });
      return r.items.map(s => ({ id: s.id, name: s.name, label: CATEGORY_LABEL[s.category] }));
    }
    const r = await domesticHelpService.list({ q: text, limit: 8 });
    return r.items.map(h => ({ id: h.id, name: h.name, label: HELP_TYPE_LABEL[h.helpType] }));
  }, `${personType}-${text}`);
  if (value)
    return (
      <div className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-white/60 px-3 py-2 text-[14px]">
        <span>
          <span className="text-muted">Person: </span>
          <span className="font-semibold">{value.name}</span>
        </span>
        <Button size="xs" variant="ghost" onClick={() => onPick(null)}>
          Change
        </Button>
      </div>
    );
  return (
    <div className="mb-2">
      <Input
        label={personType === 'STAFF' ? 'Staff member' : 'Domestic help'}
        type="search"
        placeholder="Type at least 2 letters of the name"
        value={q}
        maxLength={60}
        error={error}
        onChange={e => setQ(e.target.value)}
      />
      {text.length >= 2 && (
        <ul aria-label="Matching people" className="-mt-2 mb-3 rounded-xl bg-white/60 text-[14px]">
          {found.loading && <li className="px-3 py-2 text-muted">Searching...</li>}
          {!found.loading && (found.data ?? []).length === 0 && (
            <li className="px-3 py-2 text-muted">Nobody found.</li>
          )}
          {(found.data ?? []).map(p => (
            <li key={p.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-black/5"
                onClick={() => onPick({ personType, personId: p.id, name: p.name })}
              >
                <span className="font-semibold">{p.name}</span>{' '}
                <span className="text-muted">· {p.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * Add a verification record (8.15, Idem): person, type (POLICE needs the police key, the others the document key),
 * status SUBMITTED or VERIFIED, dates, ID document with only the last 4 characters, and the scan (`STAFF_DOCUMENT`)
 * with the Aadhaar masking warning (BR-20-48).
 */
export function AddVerificationDialog({
  person,
  onClose,
  onDone,
}: {
  /** Fixed person (from a drawer); absent = pick one. */
  person?: PersonRef;
  onClose: () => void;
  onDone: (v: Verification) => void;
}) {
  const caps = useStaffCaps();
  const toast = useToast();
  const v = caps.verifications;
  const typesAllowed: PersonType[] = person
    ? [person.personType]
    : ([v.editStaff && caps.staff.read ? 'STAFF' : null, v.editHelp && caps.help.read ? 'HELP' : null].filter(
        Boolean,
      ) as PersonType[]);
  const [f, setF] = useState<VerificationForm>(() =>
    emptyVerificationForm(person?.personType ?? typesAllowed[0] ?? 'STAFF', person?.personId ?? null),
  );
  const [picked, setPicked] = useState<PersonRef | null>(person ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const set = (p: Partial<VerificationForm>) => setF(prev => ({ ...prev, ...p }));
  const kinds = VERIFICATION_TYPES.filter(t => (t === 'POLICE' ? v.police : v.docs));
  const t = f.verificationType;

  const submit = async () => {
    setError(null);
    const e = verificationErrors(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const saved = await staffVerificationsService.create(verificationBody(f));
      toast.show('Verification record added.');
      onDone(saved);
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={person ? `Add a verification record for ${person.name}` : 'Add verification record'}
      description="A new record replaces the current record of the same type."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {uploads.uploading ? 'Uploading...' : 'Add record'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {!person && (
        <>
          {typesAllowed.length > 1 && (
            <Select
              label="Person type"
              value={f.personType}
              onChange={e => {
                setPicked(null);
                set({ personType: e.target.value as PersonType, personId: null });
              }}
              options={typesAllowed.map(p => ({
                value: p,
                label: p === 'STAFF' ? 'Society staff' : 'Domestic help',
              }))}
            />
          )}
          <PersonSearch
            personType={f.personType}
            value={picked}
            error={errors.personId}
            onPick={p => {
              setPicked(p);
              set({ personId: p?.personId ?? null });
            }}
          />
        </>
      )}
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Select
          label="Type"
          required
          value={t}
          error={errors.verificationType}
          onChange={e => set({ verificationType: e.target.value as VerificationType | '' })}
          options={[
            { value: '', label: 'Pick a type' },
            ...kinds.map(k => ({ value: k, label: VERIFICATION_TYPE_LABEL[k] })),
          ]}
        />
        <Select
          label="Status"
          value={f.status}
          onChange={e => set({ status: e.target.value as VerificationForm['status'] })}
          options={[
            { value: 'SUBMITTED', label: 'Submitted, waiting for the result' },
            { value: 'VERIFIED', label: 'Verified' },
          ]}
        />
        {needsIdDocument(t) && (
          <>
            <Select
              label="ID document"
              required
              value={f.idDocumentType}
              error={errors.idDocumentType}
              onChange={e => set({ idDocumentType: e.target.value as VerificationForm['idDocumentType'] })}
              options={[
                { value: '', label: 'Pick a document' },
                ...ID_DOCUMENT_TYPES.map(d => ({ value: d, label: ID_DOCUMENT_LABEL[d] })),
              ]}
            />
            <Input
              label="Last 4 characters of the ID number"
              value={f.idLast4}
              maxLength={4}
              error={errors.idLast4}
              hint="Only the last 4 are stored. Never type the full number."
              onChange={e => set({ idLast4: e.target.value.toUpperCase() })}
            />
          </>
        )}
        {t === 'OTHER' && (
          <Input
            label="Document name"
            required
            value={f.title}
            maxLength={80}
            error={errors.title}
            onChange={e => set({ title: e.target.value })}
          />
        )}
        {t === 'POLICE' && (
          <Input
            label="Police station (optional)"
            value={f.policeStation}
            maxLength={120}
            error={errors.policeStation}
            onChange={e => set({ policeStation: e.target.value })}
          />
        )}
        <Input
          label="Reference or certificate number (optional)"
          value={f.referenceNo}
          maxLength={60}
          error={errors.referenceNo}
          onChange={e => set({ referenceNo: e.target.value })}
        />
        <Input
          label="Submitted on"
          type="date"
          required
          max={todayIST()}
          value={f.submittedOn}
          error={errors.submittedOn}
          onChange={e => set({ submittedOn: e.target.value })}
        />
        {f.status === 'VERIFIED' && (
          <Input
            label="Verified on"
            type="date"
            required
            max={todayIST()}
            value={f.verifiedOn}
            error={errors.verifiedOn}
            onChange={e => set({ verifiedOn: e.target.value })}
          />
        )}
        <Input
          label="Expires on (optional)"
          type="date"
          value={f.expiresOn}
          error={errors.expiresOn}
          hint={t === 'POLICE' ? 'Left empty, the society default validity is used.' : undefined}
          onChange={e => set({ expiresOn: e.target.value })}
        />
      </div>
      <div className="mb-3" data-testid="aadhaar-warning">
        <Alert tone="warn">
          For Aadhaar, upload a masked copy: only the last 4 digits may be visible. A full Aadhaar number is
          never stored.
        </Alert>
      </div>
      <FileField
        label={f.status === 'VERIFIED' ? 'Document' : 'Document (optional)'}
        purpose="STAFF_DOCUMENT"
        camera
        onChange={id => set({ documentFileId: id })}
        onBusyChange={uploads.track}
        accept={STAFF_DOC_ACCEPT}
        maxBytes={STAFF_DOC_MAX_BYTES}
        hint="PDF, PNG, JPEG or WebP, up to 10 MB."
      />
      {errors.documentFileId && (
        <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
          {errors.documentFileId}
        </p>
      )}
      {needsIdDocument(t) && (
        <FileField
          label="Back side (optional)"
          purpose="STAFF_DOCUMENT"
          camera
          onChange={id => set({ backFileId: id })}
          onBusyChange={uploads.track}
          accept={STAFF_DOC_ACCEPT}
          maxBytes={STAFF_DOC_MAX_BYTES}
        />
      )}
    </Modal>
  );
}

/** Verify a SUBMITTED record (8.15 `/verify`): verified date, optional expiry, the document if none is attached. */
export function VerifyDialog({
  record,
  onClose,
  onDone,
  onError,
}: {
  record: Verification;
  onClose: () => void;
  onDone: (v: Verification) => void;
  onError?: (e: unknown) => void;
}) {
  const [verifiedOn, setVerifiedOn] = useState(todayIST());
  const [expiresOn, setExpiresOn] = useState('');
  const [documentFileId, setDocumentFileId] = useState<number | null>(null);
  const uploads = useUploadsPending();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needDoc = !record.documentFileId;
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!verifiedOn || verifiedOn > todayIST() || verifiedOn < record.submittedOn)
      e.verifiedOn = 'The verified date must be between the submitted date and today.';
    if (expiresOn && expiresOn <= verifiedOn) e.expiresOn = 'The expiry must be after the verified date.';
    if (needDoc && !documentFileId) e.documentFileId = 'Attach the document.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    setError(null);
    try {
      onDone(
        await staffVerificationsService.verify(record.id, {
          verifiedOn,
          ...(expiresOn ? { expiresOn } : {}),
          ...(documentFileId ? { documentFileId } : {}),
          version: record.version,
        }),
      );
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(staffError(x));
      onError?.(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Verify ${VERIFICATION_TYPE_LABEL[record.verificationType].toLowerCase()}`}
      description={record.personName ?? undefined}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {uploads.uploading ? 'Uploading...' : 'Mark verified'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Input
        label="Verified on"
        type="date"
        required
        min={record.submittedOn}
        max={todayIST()}
        value={verifiedOn}
        error={errors.verifiedOn}
        onChange={e => setVerifiedOn(e.target.value)}
      />
      <Input
        label="Expires on (optional)"
        type="date"
        value={expiresOn}
        error={errors.expiresOn}
        hint={
          record.verificationType === 'POLICE'
            ? 'Left empty, the society default validity is used.'
            : undefined
        }
        onChange={e => setExpiresOn(e.target.value)}
      />
      {needDoc && (
        <>
          <FileField
            label="Document"
            purpose="STAFF_DOCUMENT"
            camera
            onChange={setDocumentFileId}
            onBusyChange={uploads.track}
            accept={STAFF_DOC_ACCEPT}
            maxBytes={STAFF_DOC_MAX_BYTES}
          />
          {errors.documentFileId && (
            <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
              {errors.documentFileId}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
