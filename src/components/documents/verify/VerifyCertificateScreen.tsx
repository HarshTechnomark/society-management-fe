'use client';
import type { ReactNode } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/Button';
import type { Tone } from '@/components/ui/Chip';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { publicVerifyService } from '@/services/documents.certificates';
import type { VerifyResult } from '@/types/documents';
import { CERTIFICATE_TYPE_LABEL, VERIFY_STATUS_CHIP, isNotFound, plainDocumentsError } from '../format';
import { PublicShell } from '../DocumentsPlanGate';
import { dayText } from '../certificates/certShared';

/** Status band colours of 11.3: green VALID, red REVOKED / CANCELLED, amber EXPIRED and the other share states. */
const BAND: Record<Tone, string> = {
  ok: 'bg-[#dcefe5] text-[#14583a]',
  bad: 'bg-[#f6dcda] text-[#8a1d17]',
  warn: 'bg-[#f6e6c9] text-[#6f4200]',
  info: 'bg-[#d8ebf3] text-[#0a4a63]',
  neutral: 'bg-white/70 text-ink',
  gold: 'bg-[#f6e6c9] text-[#6f4200]',
};
const STATUS_TEXT: Record<string, string> = {
  VALID: 'This certificate was issued by the society and is valid.',
  REVOKED: 'The society has revoked this certificate. Do not rely on it.',
  EXPIRED: 'This certificate was issued by the society but its validity has ended.',
  CANCELLED: 'This share certificate has been cancelled.',
  SUPERSEDED: 'A newer share certificate replaces this one.',
  TRANSFERRED: 'The shares on this certificate have been transferred.',
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 border-b border-[var(--line)] py-2.5 text-[15px] last:border-0">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold">{children}</dd>
    </div>
  );
}

function ResultCard({ v }: { v: VerifyResult }) {
  const [label, tone] = VERIFY_STATUS_CHIP[v.status];
  const title =
    v.kind === 'SHARE' ? 'Share certificate' : v.typeLabel || CERTIFICATE_TYPE_LABEL[v.certificateType];
  return (
    <section className="glass overflow-hidden" aria-labelledby="verify-title">
      <div className={`px-5 py-4 ${BAND[tone]}`} data-testid="verify-status" data-tone={tone}>
        <p className="text-[13px] font-semibold uppercase tracking-wide">Status</p>
        <p className="text-[26px] font-bold leading-tight">{label}</p>
        <p className="mt-1 text-[14px]">{STATUS_TEXT[v.status]}</p>
      </div>
      <div className="p-5">
        <p className="text-[13px] text-muted">{v.societyName}</p>
        <h1 id="verify-title" className="mb-3 text-[21px] font-bold">
          {title}
        </h1>
        <dl>
          <Row label="Certificate number">{v.certificateNo}</Row>
          <Row label="Flat">{v.unitLabel}</Row>
          <Row label="Holder">{v.holderNameMasked}</Row>
          {v.kind === 'SHARE' && <Row label="Shares">{v.shareCount}</Row>}
          <Row label="Issued on">{dayText(v.issuedOn)}</Row>
          {v.kind === 'CERTIFICATE' && (
            <Row label="Valid until">{v.validUntil ? dayText(v.validUntil) : 'No expiry'}</Row>
          )}
          {v.kind === 'CERTIFICATE' && v.revokedOn && <Row label="Revoked on">{dayText(v.revokedOn)}</Row>}
        </dl>
        {v.pdfSha256 && (
          <p className="mt-4 text-[12px] text-muted">
            PDF fingerprint (SHA-256): <code className="break-all">{v.pdfSha256}</code>
          </p>
        )}
        <p className="mt-3 text-[12.5px] text-muted">
          Only part of the holder’s name is shown. Compare the number and the flat with the paper you hold.
        </p>
      </div>
    </section>
  );
}

/**
 * Public page `my.societyapp.in/verify/<code>` (spec 11.3, BR-23-25): no sign-in, phone first. Asks
 * `GET /public/certificates/<code>/verify` without a session and shows society, number, status (green VALID, red
 * REVOKED, amber EXPIRED), masked holder, issue date and validity. Unknown and malformed codes get the same answer.
 */
export function VerifyCertificateScreen({ code }: { code: string }) {
  const load = useLoad(() => publicVerifyService.verify(code), code);
  const limited = load.error instanceof ApiError && load.error.code === 'RATE_LIMITED';
  return (
    <PublicShell>
      <p className="mb-3 text-center text-[13px] font-semibold uppercase tracking-wide text-muted">
        Certificate check
      </p>
      {load.loading ? (
        <div
          aria-busy="true"
          aria-label="Checking the certificate"
          className="skeleton h-72 w-full rounded-[20px]"
        />
      ) : isNotFound(load.error) ? (
        <section className="glass p-6 text-center" role="alert">
          <h1 className="mb-1 text-[20px] font-bold">No certificate matches this code</h1>
          <p className="text-[14px] text-muted">
            Check the code on the certificate or scan its QR code again. A certificate that is not issued yet
            does not show here.
          </p>
        </section>
      ) : load.error != null ? (
        <section className="glass">
          <ErrorState
            title={limited ? 'Too many checks' : 'Could not check the certificate'}
            error={plainDocumentsError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
          />
        </section>
      ) : load.data ? (
        <ResultCard v={load.data} />
      ) : null}
      <p className="mt-4 text-center text-[12px] text-muted">Verify at my.societyapp.in/verify</p>
    </PublicShell>
  );
}
