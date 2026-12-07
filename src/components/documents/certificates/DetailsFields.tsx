'use client';
import { FileField } from '@/components/residents/common';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { DUPLICATE_REASONS, type CertificateType } from '@/types/documents';
import { DOCUMENT_MAX_BYTES, DUPLICATE_REASON_LABEL, fieldErrorsOf } from '../format';
import { DETAIL_FIELDS, type DetailValues } from './certificateDetails';

/** Server field errors of a create call (`details.buyerName`, `purposeText`) keyed by the form's field names. */
export function detailErrorsOf(e: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fieldErrorsOf(e)).map(([k, m]) => [k.replace(/^details\./, ''), m]),
  );
}

/** The spec 8.5 fields of one certificate type (wizard and "raise on behalf"). */
export function DetailsFields({
  type,
  values,
  errors,
  onChange,
  onUploading,
}: {
  type: CertificateType;
  values: DetailValues;
  errors: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onUploading?: (busy: boolean) => void;
}) {
  return (
    <>
      {DETAIL_FIELDS[type].map(f => {
        if (f.kind === 'reason')
          return (
            <Select
              key={f.key}
              label={f.label}
              value={values[f.key] ?? ''}
              error={errors[f.key]}
              onChange={e => onChange(f.key, e.target.value)}
              options={[
                { value: '', label: 'Choose a reason' },
                ...DUPLICATE_REASONS.map(r => ({ value: r, label: DUPLICATE_REASON_LABEL[r] })),
              ]}
            />
          );
        if (f.kind === 'file')
          return (
            <div key={f.key}>
              <FileField
                label={f.label}
                purpose="DOCUMENT"
                hint={values[f.key] ? 'A file is attached. Pick another one to replace it.' : f.hint}
                maxBytes={DOCUMENT_MAX_BYTES}
                onBusyChange={onUploading}
                onChange={id => onChange(f.key, id ? String(id) : '')}
              />
              {errors[f.key] && (
                <p role="alert" className="-mt-3 mb-3 text-[12.5px] font-medium text-bad">
                  {errors[f.key]}
                </p>
              )}
            </div>
          );
        return (
          <Input
            key={f.key}
            label={f.label}
            type={f.kind === 'date' ? 'date' : 'text'}
            inputMode={
              f.kind === 'money'
                ? 'decimal'
                : f.kind === 'mobile' || f.kind === 'number'
                  ? 'numeric'
                  : undefined
            }
            maxLength={f.max}
            hint={f.hint}
            value={values[f.key] ?? ''}
            error={errors[f.key]}
            onChange={e => onChange(f.key, e.target.value)}
          />
        );
      })}
    </>
  );
}
