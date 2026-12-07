'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { inr } from '@/lib/money';
import { meCertificatesService } from '@/services/documents.certificates';
import type { CertificateRequestDetail } from '@/types/documents';
import {
  CERTIFICATE_STATUS_CHIP,
  CERTIFICATE_TYPE_LABEL,
  isNotFound,
  plainDocumentsError,
  withStop,
} from '../format';
import { useDocumentsCaps, useEvery, useMyCertificate } from '../hooks';
import {
  CertLoad,
  DetailsList,
  Timeline,
  dayText,
  openDownload,
  useCertActions,
  whenText,
} from '../certificates/certShared';

const BACK = '/resident/certificates';

/** What happens next, in plain words, for each status. */
function StatusNote({ r }: { r: CertificateRequestDetail }) {
  switch (r.status) {
    case 'AWAITING_FEE':
      return (
        <Alert tone="warn">
          Pay the fee of {inr(r.feePaise)}
          {r.feeInvoiceNo ? ` (invoice ${r.feeInvoiceNo})` : ''} to send this request for approval.{' '}
          {r.feeInvoiceId && (
            <Link href={`/resident/bills/${r.feeInvoiceId}`} className="font-semibold underline">
              Pay now
            </Link>
          )}
        </Alert>
      );
    case 'PENDING_APPROVAL':
      return <Alert tone="info">The committee is looking at your request.</Alert>;
    case 'APPROVED':
      return (
        <Alert tone="info">Approved. The certificate is being prepared; it shows here in a moment.</Alert>
      );
    case 'ISSUED':
      return <Alert tone="ok">Your certificate is ready to download.</Alert>;
    case 'REJECTED':
      return (
        <Alert tone="bad">
          Not approved{r.decisionNote ? `: ${withStop(r.decisionNote)}` : '.'} You may ask again.
        </Alert>
      );
    case 'REVOKED':
      return (
        <Alert tone="bad">
          The society revoked this certificate{r.revokeReason ? `: ${withStop(r.revokeReason)}` : '.'} It no
          longer counts as valid.
        </Alert>
      );
    case 'EXPIRED':
      return (
        <Alert tone="info">The fee was not paid in time, so the request closed. You may ask again.</Alert>
      );
    case 'CANCELLED':
      return <Alert tone="info">This request was cancelled.</Alert>;
  }
}

function Detail({ r, reload }: { r: CertificateRequestDetail; reload: () => void }) {
  const caps = useDocumentsCaps();
  const act = useCertActions(reload);
  const [cancel, setCancel] = useState(false);
  const [sl, st] = CERTIFICATE_STATUS_CHIP[r.status];
  // Approved → issued happens in a background job: check again every few seconds (no realtime client yet).
  useEvery(reload, 5000, r.status === 'APPROVED' || r.pdfStatus === 'PENDING');
  return (
    <>
      {act.banner}
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
      </div>
      <div className="mb-4">
        <StatusNote r={r} />
      </div>
      <Card>
        <Section title="Request">
          <dl>
            <KV label="Flat">{r.unitLabel}</KV>
            <KV label="Asked on">{whenText(r.createdAt)}</KV>
            {r.raisedBy === 'ADMIN' && <KV label="Raised by">The society office</KV>}
            {r.purposeText && <KV label="Purpose">{r.purposeText}</KV>}
            <KV label="Fee">{r.feePaise > 0 ? inr(r.feePaise) : 'No fee'}</KV>
            {r.feePaidAt && <KV label="Fee paid">{whenText(r.feePaidAt)}</KV>}
          </dl>
          <DetailsList details={r.details} />
        </Section>
        {r.certificateNo && (
          <Section title="Certificate">
            <dl>
              <KV label="Number">{r.certificateNo}</KV>
              <KV label="Issued on">{dayText(r.issuedOn)}</KV>
              <KV label="Valid until">{r.validUntil ? dayText(r.validUntil) : 'No expiry'}</KV>
            </dl>
          </Section>
        )}
        <Section title="Timeline">
          <Timeline events={r.timeline} />
        </Section>
        <div className="flex flex-wrap justify-end gap-2">
          {r.canCancel && caps.me.requestCertificate && (
            <Button variant="danger-soft" onClick={() => setCancel(true)}>
              Cancel request
            </Button>
          )}
          {r.canDownload && (
            <Button
              loading={act.busy === 'download'}
              onClick={() =>
                void act.run('download', () => openDownload(() => meCertificatesService.downloadUrl(r.id)))
              }
            >
              Download PDF
            </Button>
          )}
        </div>
      </Card>
      <ConfirmReason
        open={cancel}
        title="Cancel this request?"
        description="A paid fee comes back to your flat as advance. You can ask again later."
        confirmLabel="Cancel request"
        minLength={0}
        maxLength={300}
        onCancel={() => setCancel(false)}
        onConfirm={async reason => {
          setCancel(false);
          await act.run(
            'cancel',
            () => meCertificatesService.cancel(r.id, { version: r.version, ...(reason ? { reason } : {}) }),
            'Request cancelled.',
          );
        }}
      />
    </>
  );
}

/**
 * Resident app › Certificate (spec 11.2, deep link `/me/certificates/<id>`): status with what happens next, fee
 * invoice link, details, timeline, cancel (`canCancel`) and download (`canDownload`, ISSUED or REVOKED).
 */
export function MyCertificateScreen({ requestId }: { requestId: number }) {
  const load = useMyCertificate(requestId);
  const r = load.data;
  return (
    <Page>
      <PageHead
        title={r ? r.typeLabel || CERTIFICATE_TYPE_LABEL[r.certificateType] : 'Certificate'}
        sub={r ? `${r.unitLabel}${r.certificateNo ? ` · ${r.certificateNo}` : ''}` : undefined}
        actions={
          <Link href={BACK} className={buttonClasses('ghost', 'sm')}>
            All certificates
          </Link>
        }
      />
      {isNotFound(load.error) ? (
        <ErrorState
          error={plainDocumentsError(load.error)}
          title="Not found"
          notFoundAction={
            <Link href={BACK} className={buttonClasses('primary', 'sm')}>
              Back to certificates
            </Link>
          }
        />
      ) : (
        <CertLoad load={load} feature="Certificates" rows={4}>
          {d => <Detail r={d} reload={load.reload} />}
        </CertLoad>
      )}
    </Page>
  );
}
