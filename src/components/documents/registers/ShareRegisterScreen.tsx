'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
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
  SHARE_CERTIFICATE_TYPES,
  type ShareCertificateStatus,
  type ShareCertificateType,
  type ShareListQuery,
} from '@/types/documents';
import { SHARE_STATUS_CHIP, SHARE_TYPE_LABEL, shareRange } from '../format';
import { useDocumentsCaps, useShareCertificates } from '../hooks';
import { ShareDraftDialog } from './ShareDialogs';
import { RegLoad, StatutoryNote, dayText } from './regShared';

type Seg = 'all' | 'live' | 'DRAFT' | 'PENDING_APPROVAL' | 'ISSUED' | 'closed';
const SEGMENTS: { key: Seg; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live', label: 'Live' },
  { key: 'DRAFT', label: 'Drafts' },
  { key: 'PENDING_APPROVAL', label: 'Pending approval' },
  { key: 'ISSUED', label: 'Issued' },
  { key: 'closed', label: 'Closed' },
];
const SEG_STATUS: Record<Seg, ShareCertificateStatus[] | undefined> = {
  all: undefined,
  live: ['DRAFT', 'PENDING_APPROVAL', 'ISSUED'],
  DRAFT: ['DRAFT'],
  PENDING_APPROVAL: ['PENDING_APPROVAL'],
  ISSUED: ['ISSUED'],
  closed: ['TRANSFERRED', 'SUPERSEDED', 'CANCELLED'],
};
const PENDING_LABEL = { ISSUE: 'issue', DUPLICATE: 'duplicate', CANCEL: 'cancellation' } as const;

/** 8.7 `GET /share-certificates` query of the screen's filters (by distinctive numbers). */
export function shareQuery(
  seg: Seg,
  type: ShareCertificateType | '',
  q: string,
  page: number,
): ShareListQuery {
  return {
    status: SEG_STATUS[seg],
    certificateType: type || undefined,
    q: q.trim() || undefined,
    page,
    limit: 25,
    sortBy: 'shareNoFrom',
    sortOrder: 'asc',
  };
}

/**
 * Registers › Share certificates (spec 11.1): the share register in the Form J layout (number, holders, shares,
 * distinctive numbers, value, issue date, status) and "New draft" with `documents.registers.edit`. A row opens the
 * certificate.
 */
export function ShareRegisterScreen() {
  const router = useRouter();
  const caps = useDocumentsCaps();
  const [seg, setSeg] = useState<Seg>('all');
  const [type, setType] = useState<ShareCertificateType | ''>('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const load = useShareCertificates(shareQuery(seg, type, q, page));
  const filtered = seg !== 'all' || !!type || !!q.trim();

  return (
    <Page>
      <PageHead
        title="Share certificates"
        sub="The share register: every certificate the society has drafted or issued, with its numbers."
        actions={caps.registers.edit && <Button onClick={() => setCreating(true)}>New draft</Button>}
      />
      <StatutoryNote />
      <div className="mb-1 flex flex-wrap gap-3">
        <div className="min-w-[200px]">
          <Input
            label="Search flat, holder or number"
            type="search"
            value={q}
            placeholder="A-1203"
            onChange={e => (setQ(e.target.value), setPage(1))}
          />
        </div>
        <div className="min-w-[180px]">
          <Select
            label="Type"
            value={type}
            onChange={e => (setType(e.target.value as ShareCertificateType | ''), setPage(1))}
            options={[
              { value: '', label: 'All types' },
              ...SHARE_CERTIFICATE_TYPES.map(t => ({ value: t, label: SHARE_TYPE_LABEL[t] })),
            ]}
          />
        </div>
      </div>
      <Segments
        label="Certificate status"
        options={SEGMENTS}
        value={seg}
        onChange={k => (setSeg(k), setPage(1))}
      />
      <RegLoad
        load={load}
        feature="Share certificates"
        isEmpty={d => d.items.length === 0}
        empty={{
          title: filtered ? 'Nothing here' : 'No share certificates yet',
          text: filtered
            ? 'No certificate matches these filters.'
            : 'Create a draft for a flat whose ordinary member is in the register.',
        }}
      >
        {data => (
          <>
            <Table
              cards
              caption="Share register"
              head={['Certificate', 'Holders', 'Shares', 'Value', 'Issued', 'Status']}
            >
              {data.items.map(c => {
                const [sl, st] = SHARE_STATUS_CHIP[c.status];
                return (
                  <tr key={c.id} className={tr}>
                    <td data-label="Certificate" className={td}>
                      <Link
                        href={`/admin/registers/share-certificates/${c.id}`}
                        className="block font-semibold text-navy"
                      >
                        {c.certificateNo ?? `Draft #${c.id}`}
                      </Link>
                      <span className="block text-[12.5px] text-muted">
                        {c.unitLabel} · {SHARE_TYPE_LABEL[c.certificateType]}
                      </span>
                    </td>
                    <td data-label="Holders" className={td}>
                      {c.holderNames || '-'}
                    </td>
                    <td data-label="Shares" className={td}>
                      {c.sharesCount}
                      <span className="block text-[12.5px] text-muted">
                        {shareRange(c.shareNoFrom, c.shareNoTo)}
                      </span>
                    </td>
                    <td data-label="Value" className={td}>
                      {inr(c.totalValuePaise)}
                      {c.paidUpPaise !== c.totalValuePaise && (
                        <span className="block text-[12.5px] text-muted">Paid {inr(c.paidUpPaise)}</span>
                      )}
                    </td>
                    <td data-label="Issued" className={td}>
                      {dayText(c.issueDate)}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={st}>{sl}</Chip>
                      {c.pendingAction && (
                        <span className="block text-[12.5px] text-muted">
                          Waiting: {PENDING_LABEL[c.pendingAction]}
                        </span>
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
              label="Pages of the share register"
            />
          </>
        )}
      </RegLoad>
      {creating && (
        <ShareDraftDialog
          onClose={() => setCreating(false)}
          onCreated={id => {
            setCreating(false);
            if (id) router.push(`/admin/registers/share-certificates/${id}`);
            else load.reload();
          }}
        />
      )}
    </Page>
  );
}
