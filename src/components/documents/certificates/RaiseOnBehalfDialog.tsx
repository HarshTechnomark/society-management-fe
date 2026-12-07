'use client';
import { useState } from 'react';
import { FlatPicker, FormDialog, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useLoad } from '@/hooks/useLoad';
import { inr } from '@/lib/money';
import { societyToday } from '@/services/documentsMappers';
import { certificateRequestsService } from '@/services/documents.certificates';
import { residentsService } from '@/services/residents.service';
import type { CertificateType } from '@/types/documents';
import type { Relation } from '@/types/residents';
import { CERTIFICATE_TYPE_LABEL, DUES_POLICY_LABEL, documentsError } from '../format';
import { useCertificateTypes } from '../hooks';
import { buildDetails, type DetailValues } from './certificateDetails';
import { DetailsFields, detailErrorsOf } from './DetailsFields';

const REQUESTER_RELATIONS: Relation[] = ['OWNER', 'CO_OWNER', 'TENANT'];

/**
 * "Raise on behalf" (BR-23-31): a flat, an active owner or tenant of it, an enabled type and its details. The same
 * eligibility, dues, fee and approval rules apply; the admin becomes the approval requester, so someone else
 * approves. Calls `onCreated` with the new request id.
 */
export function RaiseOnBehalfDialog({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const types = useCertificateTypes();
  const [unit, setUnit] = useState<{ id: number; label: string } | null>(null);
  const [residentId, setResidentId] = useState('');
  const [type, setType] = useState<CertificateType | ''>('');
  const [purpose, setPurpose] = useState('');
  const [values, setValues] = useState<DetailValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const uploads = useUploadsPending();
  const people = useLoad(
    () =>
      unit
        ? residentsService.residents({ unitId: unit.id, status: 'ACTIVE', limit: 50 }).then(r =>
            r.items.flatMap(p => {
              const link = p.links.find(
                l => l.unitId === unit.id && REQUESTER_RELATIONS.includes(l.relation) && !l.toDate,
              );
              return link ? [{ id: p.id, name: p.name, relation: link.relation }] : [];
            }),
          )
        : Promise.resolve(null),
    unit?.id ?? 0,
  );
  const enabled = (types.data ?? []).filter(t => t.enabled);
  const chosen = enabled.find(t => t.certificateType === type) ?? null;
  const person = people.data?.find(p => String(p.id) === residentId) ?? null;
  // BR-23-17: owner-only types always have `requesters` OWNER; only ADDRESS_PROOF may allow tenants.
  const tenantBlocked = !!chosen && person?.relation === 'TENANT' && chosen.requesters === 'OWNER';

  return (
    <FormDialog
      title="Raise a certificate on behalf"
      description="For a resident who asked at the office. Someone else approves it in Approvals."
      submitLabel="Raise request"
      wide
      onClose={onClose}
      onDone={onClose}
      onSubmit={async () => {
        const bad: Record<string, string> = {};
        if (!unit) bad.unitId = 'Pick the flat.';
        if (!residentId) bad.requesterResidentId = 'Pick who is asking.';
        if (!type) bad.certificateType = 'Pick a certificate.';
        if (purpose.trim().length > 300) bad.purposeText = 'Use at most 300 characters.';
        const built = type ? buildDetails(type, values, societyToday()) : { details: {}, errors: {} };
        Object.assign(bad, built.errors);
        if (tenantBlocked) bad.requesterResidentId = 'Only an owner can ask for this certificate.';
        if (uploads.uploading) bad.indemnityFileId = 'Wait for the file to finish uploading.';
        setErrors(bad);
        if (Object.keys(bad).length || !unit || !type) return { error: '' };
        try {
          const created = await certificateRequestsService.create({
            unitId: unit.id,
            certificateType: type,
            requesterResidentId: Number(residentId),
            ...(purpose.trim() ? { purposeText: purpose.trim() } : {}),
            details: built.details,
          });
          onCreated(created.id);
          return { message: `Request raised for ${unit.label}.` };
        } catch (e) {
          setErrors(detailErrorsOf(e));
          return { error: documentsError(e) };
        }
      }}
    >
      <FlatPicker
        value={unit?.id ?? null}
        error={errors.unitId}
        onChange={(id, label) => {
          setUnit(id ? { id, label } : null);
          setResidentId('');
        }}
      />
      {unit && (
        <Select
          label="Requested by"
          value={residentId}
          error={errors.requesterResidentId}
          disabled={people.loading}
          onChange={e => setResidentId(e.target.value)}
          options={[
            {
              value: '',
              label: people.loading
                ? 'Loading residents…'
                : people.data?.length
                  ? 'Choose an owner or tenant'
                  : 'No active owner or tenant',
            },
            ...(people.data ?? []).map(p => ({
              value: String(p.id),
              label: `${p.name} (${p.relation === 'TENANT' ? 'tenant' : 'owner'})`,
            })),
          ]}
        />
      )}
      <Select
        label="Certificate"
        value={type}
        error={errors.certificateType}
        onChange={e => {
          setType(e.target.value as CertificateType | '');
          setValues({});
          setErrors({});
        }}
        options={[
          { value: '', label: types.loading ? 'Loading…' : 'Choose a certificate' },
          ...enabled.map(t => ({
            value: t.certificateType,
            label: t.label || CERTIFICATE_TYPE_LABEL[t.certificateType],
          })),
        ]}
      />
      {chosen && (
        <div className="mb-3">
          <Alert tone="info">
            {chosen.feePaise > 0 ? `Fee ${inr(chosen.feePaise)}, billed to the flat.` : 'No fee.'}{' '}
            {DUES_POLICY_LABEL[chosen.duesPolicy]}.
          </Alert>
        </div>
      )}
      {type && (
        <DetailsFields
          type={type}
          values={values}
          errors={errors}
          onUploading={uploads.track}
          onChange={(k, v) => setValues(s => ({ ...s, [k]: v }))}
        />
      )}
      <Textarea
        label="Purpose (optional)"
        rows={2}
        maxLength={300}
        value={purpose}
        error={errors.purposeText}
        onChange={e => setPurpose(e.target.value)}
      />
    </FormDialog>
  );
}
