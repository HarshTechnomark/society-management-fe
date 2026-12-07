'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { inr } from '@/lib/money';
import { meCertificatesService } from '@/services/documents.certificates';
import { societyToday } from '@/services/documentsMappers';
import type { ResidentCertificateType } from '@/types/documents';
import { CERTIFICATE_TYPE_LABEL, documentsError, reasonText } from '../format';
import { useMyCertificateTypes } from '../hooks';
import { CertLoad, DetailsList } from '../certificates/certShared';
import { buildDetails, type DetailValues } from '../certificates/certificateDetails';
import { DetailsFields, detailErrorsOf } from '../certificates/DetailsFields';

type Step = 'type' | 'flat' | 'details' | 'review';
const STEPS: Step[] = ['type', 'flat', 'details', 'review'];
const STEP_TITLE: Record<Step, string> = {
  type: 'Which certificate?',
  flat: 'For which flat?',
  details: 'Details',
  review: 'Check and send',
};

const labelOf = (t: ResidentCertificateType) => t.label || CERTIFICATE_TYPE_LABEL[t.certificateType];

function Choice({
  selected,
  disabled,
  onClick,
  title,
  text,
}: {
  selected: boolean;
  disabled?: boolean;
  onClick: () => void;
  title: string;
  text?: string;
}) {
  return (
    <li>
      <button
        type="button"
        aria-pressed={selected}
        disabled={disabled}
        onClick={onClick}
        className={`flex w-full flex-col gap-0.5 rounded-[14px] border px-3 py-3 text-left disabled:opacity-60 ${
          selected ? 'border-navy bg-white/90' : 'border-[var(--line)] bg-white/50 hover:bg-white/80'
        }`}
      >
        <span className="font-semibold">{title}</span>
        {text && <span className="text-[13px] text-muted">{text}</span>}
      </button>
    </li>
  );
}

function Wizard({ types }: { types: ResidentCertificateType[] }) {
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState<Step>('type');
  const [type, setType] = useState<ResidentCertificateType | null>(null);
  const [unitId, setUnitId] = useState<number | null>(null);
  const [values, setValues] = useState<DetailValues>({});
  const [purpose, setPurpose] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const unit = type?.units.find(u => u.unitId === unitId) ?? null;
  const built = type ? buildDetails(type.certificateType, values, societyToday()) : null;
  const at = STEPS.indexOf(step);

  const pickType = (t: ResidentCertificateType) => {
    setType(t);
    setValues({});
    setErrors({});
    const allowed = t.units.filter(u => u.allowed);
    setUnitId(allowed.length === 1 ? allowed[0].unitId : null);
  };
  const next = () => {
    setError(null);
    if (step === 'type') {
      if (!type) return setError('Pick a certificate.');
      return setStep('flat');
    }
    if (step === 'flat') {
      if (!unit?.allowed) return setError('Pick a flat you can ask for.');
      return setStep('details');
    }
    if (step === 'details' && type && built) {
      const bad = { ...built.errors };
      if (purpose.trim().length > 300) bad.purposeText = 'Use at most 300 characters.';
      if (uploads.uploading) bad.indemnityFileId = 'Wait for the file to finish uploading.';
      setErrors(bad);
      if (Object.keys(bad).length) return;
      setStep('review');
    }
  };
  const submit = async () => {
    if (!type || !unit || !built) return;
    setBusy(true);
    setError(null);
    try {
      const r = await meCertificatesService.create({
        unitId: unit.unitId,
        certificateType: type.certificateType,
        ...(purpose.trim() ? { purposeText: purpose.trim() } : {}),
        details: built.details,
      });
      toast.show(
        r.status === 'AWAITING_FEE' ? 'Request sent. Pay the fee to continue.' : 'Request sent for approval.',
      );
      router.replace(`/resident/certificates/${r.id}`);
    } catch (e) {
      const fields = detailErrorsOf(e);
      if (Object.keys(fields).length) {
        setErrors(fields);
        setStep('details');
      }
      setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <p className="mb-1 text-[12.5px] font-semibold uppercase tracking-wide text-muted">
        Step {at + 1} of {STEPS.length}
      </p>
      <h2 className="mb-3 text-[18px] font-bold">{STEP_TITLE[step]}</h2>
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {step === 'type' && (
        <ul aria-label="Certificates" className="grid gap-2">
          {types.map(t => {
            const none = !t.units.some(u => u.allowed);
            return (
              <Choice
                key={t.certificateType}
                selected={type?.certificateType === t.certificateType}
                onClick={() => pickType(t)}
                title={labelOf(t)}
                text={[
                  t.feePaise > 0 ? `Fee ${inr(t.feePaise)}` : 'No fee',
                  t.validityDays ? `valid ${t.validityDays} days` : 'no expiry',
                  none ? 'not available for your flats now' : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              />
            );
          })}
        </ul>
      )}
      {step === 'flat' && type && (
        <ul aria-label="Flats" className="grid gap-2">
          {type.units.map(u => (
            <Choice
              key={u.unitId}
              selected={unitId === u.unitId}
              disabled={!u.allowed}
              onClick={() => setUnitId(u.unitId)}
              title={u.unitLabel}
              text={u.allowed ? undefined : reasonText(u.reasonCode)}
            />
          ))}
        </ul>
      )}
      {step === 'details' && type && (
        <>
          <DetailsFields
            type={type.certificateType}
            values={values}
            errors={errors}
            onUploading={uploads.track}
            onChange={(k, v) => setValues(s => ({ ...s, [k]: v }))}
          />
          <Textarea
            label="Purpose (optional)"
            rows={2}
            maxLength={300}
            value={purpose}
            error={errors.purposeText}
            onChange={e => setPurpose(e.target.value)}
          />
        </>
      )}
      {step === 'review' && type && unit && built && (
        <>
          <dl className="mb-3">
            <div className="flex justify-between gap-3 border-b border-[var(--line)] py-2 text-[14px]">
              <dt className="text-muted">Certificate</dt>
              <dd className="font-semibold">{labelOf(type)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-b border-[var(--line)] py-2 text-[14px]">
              <dt className="text-muted">Flat</dt>
              <dd className="font-semibold">{unit.unitLabel}</dd>
            </div>
            {purpose.trim() && (
              <div className="flex justify-between gap-3 border-b border-[var(--line)] py-2 text-[14px]">
                <dt className="text-muted">Purpose</dt>
                <dd className="font-semibold">{purpose.trim()}</dd>
              </div>
            )}
          </dl>
          <DetailsList details={built.details} />
          <div className="mt-3 grid gap-2">
            <Alert tone={type.feePaise > 0 ? 'warn' : 'info'}>
              {type.feePaise > 0
                ? `A fee of ${inr(type.feePaise)} is billed to ${unit.unitLabel}. Pay it from Bills; the request goes for approval once it is paid. An unpaid fee closes the request after a few days.`
                : 'There is no fee. The request goes straight to the committee for approval.'}
            </Alert>
            {type.blocksOnDues && (
              <Alert tone="warn">
                The dues of {unit.unitLabel} must be clear. The society checks again before approving.
              </Alert>
            )}
          </div>
        </>
      )}
      <div className="mt-4 flex flex-wrap justify-between gap-2">
        {at > 0 ? (
          <Button variant="ghost" onClick={() => (setError(null), setStep(STEPS[at - 1]))}>
            Back
          </Button>
        ) : (
          <Link href="/resident/certificates" className={buttonClasses('ghost')}>
            Cancel
          </Link>
        )}
        {step === 'review' ? (
          <Button loading={busy} onClick={() => void submit()}>
            Send request
          </Button>
        ) : (
          <Button onClick={next}>Next</Button>
        )}
      </div>
    </Card>
  );
}

/**
 * Resident app › New certificate (spec 11.2): type, flat (`units[].allowed` with the reason when not), details per
 * type (spec 8.5 keys), then a review with the fee notice and the dues warning (`blocksOnDues`). The server checks
 * everything again; a dues block answers with the balance due.
 */
export function CertificateWizardScreen() {
  const load = useMyCertificateTypes();
  return (
    <Page>
      <PageHead title="New certificate" sub="Ask the society for a certificate for your flat." />
      <CertLoad
        load={load}
        feature="Certificates"
        isEmpty={d => d.length === 0}
        empty={{
          title: 'No certificate to ask for',
          text: 'The society has no certificate you can ask for on your flats right now.',
        }}
      >
        {types => <Wizard types={types} />}
      </CertLoad>
    </Page>
  );
}
