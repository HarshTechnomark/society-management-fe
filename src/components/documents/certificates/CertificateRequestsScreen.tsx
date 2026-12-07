'use client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Page, PageHead } from '@/components/common/PageHead';
import { Segments } from '@/components/residents/common';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { inr } from '@/lib/money';
import {
  CERTIFICATE_TYPES,
  type CertificateRequestQuery,
  type CertificateRequestStatus,
  type CertificateType,
} from '@/types/documents';
import { CERTIFICATE_STATUS_CHIP, CERTIFICATE_TYPE_LABEL, PDF_STATUS_CHIP, routeId } from '../format';
import { useCertificateRequests, useDocumentsCaps } from '../hooks';
import { BulkCertificatesDialog } from './BulkCertificatesDialog';
import { CertificateRequestDrawer } from './CertificateRequestDrawer';
import { CertLoad, dayText } from './certShared';
import { RaiseOnBehalfDialog } from './RaiseOnBehalfDialog';

type Seg = 'all' | 'open' | 'APPROVED' | 'ISSUED' | 'REVOKED' | 'closed';
const SEGMENTS: { key: Seg; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'open', label: 'Open' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'ISSUED', label: 'Issued' },
  { key: 'REVOKED', label: 'Revoked' },
  { key: 'closed', label: 'Closed' },
];
const SEG_STATUS: Record<Seg, CertificateRequestStatus[] | undefined> = {
  all: undefined,
  open: ['AWAITING_FEE', 'PENDING_APPROVAL'],
  APPROVED: ['APPROVED'],
  ISSUED: ['ISSUED'],
  REVOKED: ['REVOKED'],
  closed: ['REJECTED', 'CANCELLED', 'EXPIRED'],
};

/** 8.5 `GET /certificate-requests` query of the screen's filters (newest first). */
export function certificateQuery(
  seg: Seg,
  type: CertificateType | '',
  q: string,
  page: number,
): CertificateRequestQuery {
  return {
    status: SEG_STATUS[seg],
    certificateType: type || undefined,
    q: q.trim() || undefined,
    page,
    limit: 20,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  };
}

const PATH = '/admin/certificates';

/**
 * Certificates › Requests (spec 11.1): the desk list with status chips, type filter and flat search; a row opens
 * the drawer (`?open=<requestId>`, deep link `/documents/certificates/<id>`). "Raise on behalf" with
 * `documents.certificates.create`, "Bulk" on Premium (`caps.certificates.bulk`).
 */
export function CertificateRequestsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const caps = useDocumentsCaps();
  const [seg, setSeg] = useState<Seg>('all');
  const [type, setType] = useState<CertificateType | ''>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<number | null>(() => routeId(params.get('open') ?? ''));
  const [dialog, setDialog] = useState<'raise' | 'bulk' | null>(null);
  const load = useCertificateRequests(certificateQuery(seg, type, q, page));
  const open = (id: number | null) => {
    setOpenId(id);
    router.replace(id ? `${PATH}?open=${id}` : PATH);
  };
  const filtered = seg !== 'all' || !!type || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Certificates"
        sub="NOCs, no-dues, address proof and membership certificates asked for by residents or the office."
        actions={
          <>
            {caps.certificates.bulk && (
              <Button variant="glass" onClick={() => setDialog('bulk')}>
                Bulk
              </Button>
            )}
            {caps.certificates.create && <Button onClick={() => setDialog('raise')}>Raise on behalf</Button>}
          </>
        }
      />
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[200px]">
          <Input
            label="Search flat"
            type="search"
            value={q}
            placeholder="A-1203"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[220px]">
          <Select
            label="Certificate"
            value={type}
            onChange={e => (setType(e.target.value as CertificateType | ''), setPage(1))}
            options={[
              { value: '', label: 'All certificates' },
              ...CERTIFICATE_TYPES.map(t => ({ value: t, label: CERTIFICATE_TYPE_LABEL[t] })),
            ]}
          />
        </div>
      </div>
      <Segments
        label="Request status"
        options={SEGMENTS}
        value={seg}
        onChange={k => (setSeg(k), setPage(1))}
      />
      <CertLoad
        load={load}
        feature="Certificates"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No certificate requests yet',
          text: filtered
            ? 'No request matches these filters.'
            : 'Requests from residents and the office show here.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Certificate requests"
              head={['Request', 'Flat', 'Status', 'Fee', 'Certificate']}
            >
              {data.items.map(r => {
                const [sl, st] = CERTIFICATE_STATUS_CHIP[r.status];
                return (
                  <tr key={r.id} className={tr}>
                    <td data-label="Request" className={td}>
                      <button
                        type="button"
                        className="block text-left font-semibold text-navy"
                        onClick={() => open(r.id)}
                      >
                        {r.typeLabel || CERTIFICATE_TYPE_LABEL[r.certificateType]}
                      </button>
                      <span className="block text-[12.5px] text-muted">
                        {r.requesterName} · {dayText(r.createdAt)}
                      </span>
                    </td>
                    <td data-label="Flat" className={td}>
                      {r.unitLabel}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={st}>{sl}</Chip>
                      {r.pdfStatus === 'FAILED' && (
                        <span className="mt-1 block">
                          <Chip tone={PDF_STATUS_CHIP.FAILED[1]}>{PDF_STATUS_CHIP.FAILED[0]}</Chip>
                        </span>
                      )}
                    </td>
                    <td data-label="Fee" className={td}>
                      {r.feePaise > 0 ? inr(r.feePaise) : 'No fee'}
                      {r.status === 'AWAITING_FEE' && r.feeInvoiceNo && (
                        <span className="block text-[12.5px] text-muted">{r.feeInvoiceNo}</span>
                      )}
                    </td>
                    <td data-label="Certificate" className={td}>
                      {r.certificateNo ?? '-'}
                      {r.issuedOn && (
                        <span className="block text-[12.5px] text-muted">Issued {dayText(r.issuedOn)}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of certificate requests"
            />
          </>
        )}
      </CertLoad>
      <CertificateRequestDrawer requestId={openId} onClose={() => open(null)} onChanged={load.reload} />
      {dialog === 'raise' && (
        <RaiseOnBehalfDialog onClose={() => setDialog(null)} onCreated={id => (load.reload(), open(id))} />
      )}
      {dialog === 'bulk' && <BulkCertificatesDialog onClose={() => setDialog(null)} onDone={load.reload} />}
    </Page>
  );
}
