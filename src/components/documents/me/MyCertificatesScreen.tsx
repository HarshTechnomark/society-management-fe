'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Pager } from '@/components/visitors/common';
import { CERTIFICATE_STATUS_CHIP, CERTIFICATE_TYPE_LABEL } from '../format';
import { useDocumentsCaps, useMyCertificates } from '../hooks';
import { CertLoad, dayText } from '../certificates/certShared';

/**
 * Resident app › Certificates (spec 11.2): my requests (owners see every request of their flats, tenants only
 * their own) with status, and "New certificate" with `resident.documents.create`.
 */
export function MyCertificatesScreen() {
  const caps = useDocumentsCaps();
  const [page, setPage] = useState(1);
  const load = useMyCertificates({ page, limit: 20 });
  const newButton = caps.me.requestCertificate ? (
    <Link href="/resident/certificates/new" className={buttonClasses('primary')}>
      New certificate
    </Link>
  ) : null;
  return (
    <Page>
      <PageHead
        title="Certificates"
        sub="NOCs, no-dues, address proof and membership certificates from the society."
        actions={newButton}
      />
      <Card>
        <CertLoad
          load={load}
          feature="Certificates"
          isEmpty={d => d.items.length === 0}
          empty={{
            title: 'No certificates yet',
            text: 'Ask for a certificate and follow it here until you can download it.',
            action: newButton ?? undefined,
          }}
        >
          {data => (
            <>
              <ul className="-mx-3 divide-y divide-black/5" aria-label="My certificate requests">
                {data.items.map(r => {
                  const [sl, st] = CERTIFICATE_STATUS_CHIP[r.status];
                  return (
                    <li key={r.id}>
                      <Link
                        href={`/resident/certificates/${r.id}`}
                        className="flex flex-col gap-1 rounded-[14px] px-3 py-3 hover:bg-black/[0.03] focus-visible:bg-black/[0.03]"
                      >
                        <span className="font-semibold">
                          {r.typeLabel || CERTIFICATE_TYPE_LABEL[r.certificateType]}
                        </span>
                        <span className="text-[13px] text-muted">
                          {r.unitLabel} · asked {dayText(r.createdAt)}
                          {r.certificateNo ? ` · ${r.certificateNo}` : ''}
                        </span>
                        <span className="flex flex-wrap gap-1.5">
                          <Chip tone={st}>{sl}</Chip>
                          {r.status === 'AWAITING_FEE' && <Chip tone="gold">Pay the fee</Chip>}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
              <Pager
                page={page}
                totalPages={data.pagination?.totalPages ?? 1}
                onPage={setPage}
                label="Pages of certificates"
              />
            </>
          )}
        </CertLoad>
      </Card>
    </Page>
  );
}
