'use client';
import Link from 'next/link';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { inr } from '@/lib/money';
import { certificateRequestsService } from '@/services/documents.certificates';
import type { CertificateRequestDetail } from '@/types/documents';
import {
  CERTIFICATE_STATUS_CHIP,
  CERTIFICATE_TYPE_LABEL,
  DUES_POLICY_LABEL,
  PDF_STATUS_CHIP,
  withStop,
} from '../format';
import { useCertificateRequest, useDocumentsCaps, useEvery } from '../hooks';
import {
  CertLoad,
  DetailsList,
  Timeline,
  dayText,
  openDownload,
  useCertActions,
  whenText,
} from './certShared';

type Dialog = 'waive' | 'revoke' | 'cancel' | null;
const ROLE_LABEL = { OWNER: 'Owner', TENANT: 'Tenant' } as const;
const APPROVAL_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
  EXPIRED: 'Expired',
  WITHDRAWN: 'Withdrawn',
};
const approvalText = (status: string) =>
  APPROVAL_LABEL[status] ?? status.charAt(0) + status.slice(1).replace(/_/g, ' ').toLowerCase();
/** The fee is in once the invoice is paid, even before the fee-sync job moves the request on. */
const feeIsPaid = (r: CertificateRequestDetail) => !!r.feePaidAt || r.feeInvoiceStatus === 'PAID';

/** Dues line of the admin drawer: policy plus the balance at the check (positive = dues, negative = advance). */
function duesText(r: CertificateRequestDetail): string {
  if (r.duesPolicy === 'IGNORE' || r.duesBalancePaise == null) return DUES_POLICY_LABEL[r.duesPolicy];
  if (r.duesBalancePaise > 0) return `${inr(r.duesBalancePaise)} due at the check`;
  if (r.duesBalancePaise < 0) return `Clear (advance ${inr(-r.duesBalancePaise)})`;
  return 'Clear';
}

function Body({ r }: { r: CertificateRequestDetail }) {
  const [sl, st] = CERTIFICATE_STATUS_CHIP[r.status];
  const [pl, pt] = PDF_STATUS_CHIP[r.pdfStatus];
  return (
    <>
      <div className="mb-3 flex flex-wrap gap-2">
        <Chip tone={st}>{sl}</Chip>
        {r.pdfStatus !== 'NOT_APPLICABLE' && <Chip tone={pt}>{pl}</Chip>}
        {r.raisedBy === 'ADMIN' && <Chip tone="neutral">Raised by the office</Chip>}
      </div>
      {r.status === 'REJECTED' && r.decisionNote && (
        <div className="mb-3">
          <Alert tone="bad">Rejected: {r.decisionNote}</Alert>
        </div>
      )}
      {r.status === 'REVOKED' && (
        <div className="mb-3">
          <Alert tone="bad">
            Revoked {dayText(r.revokedAt)}
            {r.revokeReason ? `: ${withStop(r.revokeReason)}` : '.'} The verification page shows it as
            revoked.
          </Alert>
        </div>
      )}
      {r.pdfStatus === 'FAILED' && (
        <div className="mb-3">
          <Alert tone="warn">
            The PDF could not be made. Try again with Regenerate PDF; the number stays.
          </Alert>
        </div>
      )}
      <Section title="Request">
        <dl>
          <KV label="Flat">{r.unitLabel}</KV>
          <KV label="Requested by">
            {r.requesterName} ({ROLE_LABEL[r.requesterRole]})
          </KV>
          <KV label="Raised on">{whenText(r.createdAt)}</KV>
          {r.purposeText && <KV label="Purpose">{r.purposeText}</KV>}
        </dl>
        <DetailsList details={r.details} />
      </Section>
      <Section title="Dues and fee">
        <dl>
          <KV label="Dues">{duesText(r)}</KV>
          <KV label="Fee">{r.feePaise > 0 ? inr(r.feePaise) : 'No fee'}</KV>
          {r.feeInvoiceNo && <KV label="Fee invoice">{r.feeInvoiceNo}</KV>}
          {r.feePaidAt && <KV label="Fee paid">{whenText(r.feePaidAt)}</KV>}
          {r.feeWaiveReason && <KV label="Fee waived">{r.feeWaiveReason}</KV>}
        </dl>
      </Section>
      {(r.certificateNo || r.approval || r.shareCertificateId) && (
        <Section title="Certificate">
          <dl>
            {r.approval && <KV label="Approval">{approvalText(r.approval.status)}</KV>}
            {r.certificateNo && <KV label="Number">{r.certificateNo}</KV>}
            {r.issuedOn && <KV label="Issued on">{dayText(r.issuedOn)}</KV>}
            {r.certificateNo && (
              <KV label="Valid until">{r.validUntil ? dayText(r.validUntil) : 'No expiry'}</KV>
            )}
            {r.shareCertificateId && (
              <KV label="Share certificate">
                <Link
                  href={`/admin/registers/share-certificates/${r.shareCertificateId}`}
                  className="text-navy"
                >
                  Open the duplicate
                </Link>
              </KV>
            )}
            {r.verifyCode && (
              <KV label="Verification">
                <Link href={`/verify/${r.verifyCode}`} target="_blank" rel="noopener" className="text-navy">
                  Public page
                </Link>
              </KV>
            )}
          </dl>
        </Section>
      )}
      <Section title="Timeline">
        <Timeline events={r.timeline} />
      </Section>
    </>
  );
}

/**
 * Certificates › Requests detail drawer (spec 11.1): details per type, dues, fee, approval, timeline, PDF. Actions:
 * download (`canDownload`), waive fee (AWAITING_FEE), regenerate PDF (`pdfStatus` FAILED) and revoke (ISSUED,
 * step-up) with `documents.certificates.approve`; cancel (`canCancel`) with `.create`. The decision itself is taken
 * in module 14's approvals inbox.
 */
export function CertificateRequestDrawer({
  requestId,
  onClose,
  onChanged,
}: {
  requestId: number | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const caps = useDocumentsCaps();
  const load = useCertificateRequest(requestId);
  const [dialog, setDialog] = useState<Dialog>(null);
  const reload = () => (load.reload(), onChanged());
  const act = useCertActions(reload);
  const r = load.data;
  // The PDF renders in a job: poll while it is on its way (no realtime client yet).
  useEvery(load.reload, 5000, !!r && r.pdfStatus === 'PENDING');
  if (!requestId) return null;
  const can = caps.certificates;
  const footer = r ? (
    <div className="flex flex-wrap justify-end gap-2">
      {r.canDownload && (
        <Button
          size="sm"
          loading={act.busy === 'download'}
          onClick={() =>
            void act.run('download', () => openDownload(() => certificateRequestsService.downloadUrl(r.id)))
          }
        >
          Download PDF
        </Button>
      )}
      {r.status === 'AWAITING_FEE' && !feeIsPaid(r) && can.approve && (
        <Button size="sm" variant="glass" onClick={() => setDialog('waive')}>
          Waive fee
        </Button>
      )}
      {r.pdfStatus === 'FAILED' && can.approve && (
        <Button
          size="sm"
          variant="glass"
          loading={act.busy === 'regenerate'}
          onClick={() =>
            void act.run(
              'regenerate',
              () => certificateRequestsService.regeneratePdf(r.id),
              'The PDF is being made again.',
            )
          }
        >
          Regenerate PDF
        </Button>
      )}
      {r.canCancel && can.create && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('cancel')}>
          Cancel request
        </Button>
      )}
      {r.status === 'ISSUED' && can.approve && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('revoke')}>
          Revoke
        </Button>
      )}
    </div>
  ) : undefined;
  return (
    <Drawer
      open
      onClose={onClose}
      title={
        r
          ? (r.certificateNo ?? (r.typeLabel || CERTIFICATE_TYPE_LABEL[r.certificateType]))
          : 'Certificate request'
      }
      description={
        r
          ? r.certificateNo
            ? `${r.typeLabel || CERTIFICATE_TYPE_LABEL[r.certificateType]} · ${r.unitLabel}`
            : r.unitLabel
          : undefined
      }
      footer={footer}
    >
      {act.banner}
      <CertLoad load={load} feature="Certificates" rows={4}>
        {d => <Body r={d} />}
      </CertLoad>
      {r && (
        <>
          <ConfirmReason
            open={dialog === 'waive'}
            title="Waive the fee"
            description={`The fee invoice ${r.feeInvoiceNo ?? ''} is cancelled and the request goes for approval. Not possible once a payment is in.`}
            confirmLabel="Waive fee"
            variant="primary"
            minLength={5}
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              setDialog(null);
              await act.run(
                'waive',
                () => certificateRequestsService.waiveFee(r.id, { reason }),
                'Fee waived. The request is waiting for approval.',
              );
            }}
          />
          <ConfirmReason
            open={dialog === 'revoke'}
            title={`Revoke ${r.certificateNo ?? 'the certificate'}`}
            description="The verification page shows it as revoked at once and the requester is told. The number is never used again."
            confirmLabel="Revoke"
            minLength={10}
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              setDialog(null);
              await act.run(
                'revoke',
                () => certificateRequestsService.revoke(r.id, { reason }),
                'Certificate revoked.',
              );
            }}
          />
          <ConfirmReason
            open={dialog === 'cancel'}
            title="Cancel this request"
            description="An unpaid fee invoice is cancelled; a paid fee comes back to the flat as advance."
            confirmLabel="Cancel request"
            minLength={0}
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              setDialog(null);
              await act.run(
                'cancel',
                () =>
                  certificateRequestsService.cancel(r.id, {
                    version: r.version,
                    ...(reason ? { reason } : {}),
                  }),
                'Request cancelled.',
              );
            }}
          />
        </>
      )}
    </Drawer>
  );
}
