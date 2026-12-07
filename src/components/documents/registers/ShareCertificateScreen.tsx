'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { ConfirmDialog } from '@/components/setup/ConfirmDialog';
import { KV } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { inr } from '@/lib/money';
import { shareCertificatesService } from '@/services/documents.registers';
import type { CertRef, ShareCertificateDetail } from '@/types/documents';
import {
  DUPLICATE_REASON_LABEL,
  MEMBER_CLASS_LABEL,
  PDF_STATUS_CHIP,
  SHARE_STATUS_CHIP,
  SHARE_TYPE_LABEL,
  shareRange,
} from '../format';
import { useDocumentsCaps, useEvery, useShareCertificate } from '../hooks';
import { DuplicateDialog, EditShareDraftDialog } from './ShareDialogs';
import { RegLoad, StatutoryNote, dayText, openDownload, useRegActions, whenText } from './regShared';

const PENDING_TEXT = {
  ISSUE: 'Waiting for approval to issue.',
  DUPLICATE: 'Waiting for approval of the duplicate.',
  CANCEL: 'Waiting for approval to cancel.',
} as const;

const ref = (r: CertRef) =>
  r ? (
    <Link href={`/admin/registers/share-certificates/${r.id}`} className="text-navy">
      {r.certificateNo ?? `Draft #${r.id}`}
    </Link>
  ) : null;

function Body({ c }: { c: ShareCertificateDetail }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Certificate">
        <dl>
          <KV label="Number">{c.certificateNo ?? 'Given on approval'}</KV>
          <KV label="Flat">{c.unitLabel}</KV>
          <KV label="Type">{SHARE_TYPE_LABEL[c.certificateType]}</KV>
          <KV label="Shares">{c.sharesCount}</KV>
          <KV label="Distinctive numbers">{shareRange(c.shareNoFrom, c.shareNoTo)}</KV>
          <KV label="Face value a share">{inr(c.faceValuePaise)}</KV>
          <KV label="Total value">{inr(c.totalValuePaise)}</KV>
          <KV label="Paid up">{inr(c.paidUpPaise)}</KV>
          <KV label="Issue date">{dayText(c.issueDate)}</KV>
          {c.duplicateOf && <KV label="Duplicate of">{ref(c.duplicateOf)}</KV>}
          {c.duplicateReason && <KV label="Duplicate reason">{DUPLICATE_REASON_LABEL[c.duplicateReason]}</KV>}
          {c.indemnityFileId && <KV label="Indemnity bond">On file</KV>}
          {c.previousCertificate && <KV label="Previous certificate">{ref(c.previousCertificate)}</KV>}
          {c.supersededBy && (
            <KV label="Superseded by">
              {ref(c.supersededBy)} {c.supersededOn ? `on ${dayText(c.supersededOn)}` : ''}
            </KV>
          )}
          {c.transferredOn && <KV label="Transferred on">{dayText(c.transferredOn)}</KV>}
          {c.cancelledOn && <KV label="Cancelled on">{dayText(c.cancelledOn)}</KV>}
          {c.cancelReason && <KV label="Cancel reason">{c.cancelReason}</KV>}
          <KV label="Created">{whenText(c.createdAt)}</KV>
        </dl>
        {c.endorsementText && (
          <p className="mt-3 rounded-[12px] bg-white/50 p-3 text-[13.5px]">
            <span className="font-semibold">Endorsement: </span>
            {c.endorsementText}
          </p>
        )}
      </Card>
      <Card title="Holders">
        <ol className="space-y-1.5 text-[14px]">
          {c.holders.map((h, i) => (
            <li key={h.registerEntryId} className="flex flex-wrap justify-between gap-2">
              <Link
                href={`/admin/registers/members/${h.registerEntryId}`}
                className="font-semibold text-navy"
              >
                {i + 1}. {h.name}
              </Link>
              <span className="text-muted">{MEMBER_CLASS_LABEL[h.memberClass]}</span>
            </li>
          ))}
        </ol>
        {c.verifyCode && (
          <p className="mt-3 text-[13px]">
            <Link href={`/verify/${c.verifyCode}`} target="_blank" rel="noopener" className="text-navy">
              Public verification page
            </Link>
          </p>
        )}
      </Card>
    </div>
  );
}

/**
 * Registers › Share certificates › detail (spec 11.1, 6.3): a DRAFT can be edited, submitted for approval (module 14
 * `SHARE_CERTIFICATE_ACTION`, action ISSUE) or discarded; an ISSUED one can get a duplicate (indemnity for LOST) or
 * be cancelled through approval (reason 10-300). The PDF downloads with `documents.digital_share_certificates`
 * (`caps.registers.sharePdf`) once READY; the screen polls while it renders.
 */
export function ShareCertificateScreen({ certificateId }: { certificateId: number }) {
  const router = useRouter();
  const caps = useDocumentsCaps();
  const load = useShareCertificate(certificateId);
  const act = useRegActions(load.reload);
  const [dialog, setDialog] = useState<'edit' | 'discard' | 'cancel' | 'duplicate' | null>(null);
  const c = load.data;
  useEvery(load.reload, 5000, !!c && c.pdfStatus === 'PENDING');
  const can = caps.registers;
  const draft = c?.status === 'DRAFT';
  const issued = c?.status === 'ISSUED' && !c.pendingAction;
  const chip = c ? SHARE_STATUS_CHIP[c.status] : null;
  const pdf = c ? PDF_STATUS_CHIP[c.pdfStatus] : null;

  return (
    <Page>
      <p className="mb-2 text-[13px]">
        <Link href="/admin/registers/share-certificates" className="text-navy">
          ← Share certificates
        </Link>
      </p>
      <PageHead
        title={c ? (c.certificateNo ?? `Draft share certificate`) : 'Share certificate'}
        sub={c ? `${c.unitLabel} · ${c.holderNames}` : undefined}
        actions={
          c && (
            <>
              {chip && <Chip tone={chip[1]}>{chip[0]}</Chip>}
              {pdf && c.pdfStatus !== 'NOT_APPLICABLE' && <Chip tone={pdf[1]}>{pdf[0]}</Chip>}
              {can.sharePdf && c.pdfStatus === 'READY' && (
                <Button
                  variant="glass"
                  loading={act.busy === 'download'}
                  onClick={() =>
                    void act.run('download', () =>
                      openDownload(() => shareCertificatesService.downloadUrl(c.id)),
                    )
                  }
                >
                  Download PDF
                </Button>
              )}
              {can.edit && draft && (
                <>
                  <Button variant="glass" onClick={() => setDialog('edit')}>
                    Edit
                  </Button>
                  <Button
                    loading={act.busy === 'submit'}
                    onClick={() =>
                      void act.run(
                        'submit',
                        () => shareCertificatesService.submit(c.id, { version: c.version }),
                        'Sent for approval.',
                      )
                    }
                  >
                    Submit for approval
                  </Button>
                  <Button variant="danger-soft" onClick={() => setDialog('discard')}>
                    Discard
                  </Button>
                </>
              )}
              {can.edit && issued && (
                <>
                  <Button variant="glass" onClick={() => setDialog('duplicate')}>
                    Issue duplicate
                  </Button>
                  <Button variant="danger-soft" onClick={() => setDialog('cancel')}>
                    Cancel certificate
                  </Button>
                </>
              )}
            </>
          )
        }
      />
      <StatutoryNote />
      {act.banner}
      {c?.pendingAction && (
        <div className="mb-3">
          <Alert tone="info">{PENDING_TEXT[c.pendingAction]} The decision is taken in Approvals.</Alert>
        </div>
      )}
      {c?.status === 'DRAFT' && c.decisionNote && (
        <div className="mb-3">
          <Alert tone="warn">Sent back: {c.decisionNote}</Alert>
        </div>
      )}
      {c?.pdfStatus === 'FAILED' && (
        <div className="mb-3">
          <Alert tone="warn">The PDF could not be made. The certificate itself is issued.</Alert>
        </div>
      )}
      {c?.status === 'ISSUED' && c.pdfStatus === 'NOT_APPLICABLE' && (
        <p className="mb-3 text-[13px] text-muted">
          Print this certificate on the society&apos;s stationery.
        </p>
      )}
      <RegLoad load={load} feature="Share certificates" rows={4}>
        {d => <Body c={d} />}
      </RegLoad>
      {c && dialog === 'edit' && (
        <EditShareDraftDialog
          cert={c}
          onClose={() => setDialog(null)}
          onDone={() => (setDialog(null), load.reload())}
        />
      )}
      {c && dialog === 'duplicate' && (
        <DuplicateDialog
          cert={c}
          onClose={() => setDialog(null)}
          onCreated={id => {
            setDialog(null);
            if (id) router.push(`/admin/registers/share-certificates/${id}`);
            else load.reload();
          }}
        />
      )}
      {c && (
        <>
          <ConfirmDialog
            open={dialog === 'discard'}
            title="Discard this draft"
            description="The draft is cancelled without approval. Its share numbers stay in the register as cancelled."
            confirmLabel="Discard"
            onCancel={() => setDialog(null)}
            onConfirm={async () => {
              setDialog(null);
              await act.run(
                'discard',
                () => shareCertificatesService.discard(c.id, { version: c.version }),
                'Draft discarded.',
              );
            }}
          />
          <ConfirmReason
            open={dialog === 'cancel'}
            title={`Cancel ${c.certificateNo ?? 'the certificate'}`}
            description="The cancellation goes for approval; the certificate stays in the register as cancelled. For example: shares surrendered or refunded."
            confirmLabel="Ask to cancel"
            minLength={10}
            maxLength={300}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              setDialog(null);
              await act.run(
                'cancel',
                () => shareCertificatesService.cancel(c.id, { version: c.version, reason }),
                'Cancellation sent for approval.',
              );
            }}
          />
        </>
      )}
    </Page>
  );
}
