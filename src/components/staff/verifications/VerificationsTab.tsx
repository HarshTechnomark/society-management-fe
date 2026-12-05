'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Segments } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Pager, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { useLoad } from '@/hooks/useLoad';
import { ApiError } from '@/lib/apiClient';
import { staffVerificationsService as svc } from '@/services/staff.people';
import type { PersonType, Verification } from '@/types/staff';
import {
  ID_DOCUMENT_LABEL,
  VERIFICATION_CHIP,
  VERIFICATION_TYPE_LABEL,
  isStale,
  plainStaffError,
  staffError,
} from '../format';
import { useStaffCaps } from '../hooks';
import { dayText } from '../people/staffView';
import { AddVerificationDialog, VerifyDialog } from './AddVerificationDialog';
import {
  VERIFICATION_SEGMENTS,
  dueWithin,
  verificationQuery,
  type VerificationSegment,
} from './verificationForm';

/** "Police verification", "ID proof (Aadhaar ·· 1234)", "Other document: Driving test". */
function typeText(v: Verification) {
  const base =
    v.verificationType === 'OTHER' && v.title ? v.title : VERIFICATION_TYPE_LABEL[v.verificationType];
  const id = v.idDocumentType
    ? ` (${ID_DOCUMENT_LABEL[v.idDocumentType]}${v.idLast4 ? ` ending ${v.idLast4}` : ''})`
    : '';
  return base + id;
}

/** "View document": a short-lived link (8.15 `document-url`, audited); `409 FILE_NOT_READY` while scanning. */
function DocumentLink({ record }: { record: Verification }) {
  const [state, setState] = useState<{ url?: string; error?: string; busy?: boolean } | null>(null);
  // Seeded or typed-in records may carry no file at all.
  if (!record.documentFileId) return <span className="text-[12.5px] text-muted">No document</span>;
  if (state?.url)
    return (
      <a href={state.url} target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-navy">
        Open document
      </a>
    );
  return (
    <>
      <Button
        size="xs"
        variant="glass"
        loading={state?.busy}
        aria-label={`View document of ${record.personName ?? 'the person'}`}
        onClick={async () => {
          setState({ busy: true });
          try {
            setState({ url: (await svc.documentUrl(record.id)).url });
          } catch (e) {
            // 404 VERIFICATION_NOT_FOUND also answers "this record has no such file" (8.15 document-url).
            setState({
              error:
                e instanceof ApiError && e.status === 404
                  ? 'No document is attached to this record.'
                  : staffError(e),
            });
          }
        }}
      >
        View document
      </Button>
      {state?.error && (
        <span role="alert" className="block text-[12.5px] font-medium text-bad">
          {state.error}
        </span>
      )}
    </>
  );
}

/**
 * Admin › Staff › Verifications (spec 11.1): segments Expiring (30 days), Submitted, Verified, Expired, Rejected;
 * table Person, Type, Status, Expires; Add record, Verify, Reject, View document. Rows of a person type the
 * member cannot view are not returned by the API; actions need the edit permission of the row's person type.
 */
export function VerificationsTab() {
  const caps = useStaffCaps();
  const v = caps.verifications;
  const toast = useToast();
  const [segment, setSegment] = useState<VerificationSegment>('expiring');
  const [personType, setPersonType] = useState<PersonType | ''>('');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [verifying, setVerifying] = useState<Verification | null>(null);
  const [rejecting, setRejecting] = useState<Verification | null>(null);
  const [stale, setStale] = useState(false);
  const query = verificationQuery(segment, personType, page);
  const load = useLoad(
    () =>
      svc.list(query).catch(e => {
        throw plainStaffError(e);
      }),
    `${JSON.stringify(query)}-${tick}`,
  );
  const changed = () => (setTick(t => t + 1), setStale(false));
  const canEditRow = (r: Verification) =>
    (r.personType === 'STAFF' ? v.editStaff : v.editHelp) &&
    (r.verificationType === 'POLICE' ? v.police : v.docs);
  const canAdd = (v.editStaff || v.editHelp) && (v.police || v.docs);
  const failed = (e: unknown) => {
    if (isStale(e)) {
      setVerifying(null);
      setRejecting(null);
      setStale(true);
    }
  };
  const bothTypes = caps.staff.read && caps.help.read;

  return (
    <div>
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed this record.{' '}
            <Button size="xs" variant="glass" onClick={changed}>
              Reload
            </Button>
          </Alert>
        </div>
      )}
      <div className="mb-1 flex flex-wrap items-end justify-between gap-3">
        {bothTypes ? (
          <div className="min-w-[200px]">
            <Select
              label="People"
              value={personType}
              onChange={e => (setPersonType(e.target.value as PersonType | ''), setPage(1))}
              options={[
                { value: '', label: 'Staff and help' },
                { value: 'STAFF', label: 'Society staff' },
                { value: 'HELP', label: 'Domestic help' },
              ]}
            />
          </div>
        ) : (
          <span />
        )}
        {canAdd && (
          <div className="pb-4">
            <Button onClick={() => setAdding(true)}>Add record</Button>
          </div>
        )}
      </div>
      <Segments
        label="Verification status"
        options={VERIFICATION_SEGMENTS}
        value={segment}
        onChange={k => (setSegment(k), setPage(1))}
      />
      <LoadState
        load={load}
        feature="Verification tracking"
        isEmpty={d => d.items.length === 0}
        empty={
          segment === 'expiring'
            ? { title: 'Nothing expiring', text: 'No verification expires in the next 30 days.' }
            : { title: 'No records', text: 'No verification records in this group.' }
        }
      >
        {data => (
          <>
            <Table cards caption="Verifications" head={['Person', 'Type', 'Status', 'Expires', '']}>
              {data.items.map(r => {
                const [label, tone] = VERIFICATION_CHIP[r.status];
                const soon = r.status === 'VERIFIED' && dueWithin(r.expiresOn, 30);
                return (
                  <tr key={r.id} className={tr}>
                    <td data-label="Person" className={td}>
                      <span className="block font-semibold">{r.personName ?? `#${r.personId}`}</span>
                      <span className="block text-[12.5px] text-muted">
                        {r.personType === 'STAFF' ? 'Society staff' : 'Domestic help'}
                        {r.submittedVia === 'RESIDENT' ? ' · uploaded by a resident' : ''}
                      </span>
                    </td>
                    <td data-label="Type" className={td}>
                      {typeText(r)}
                      {r.policeStation && (
                        <span className="block text-[12.5px] text-muted">{r.policeStation}</span>
                      )}
                    </td>
                    <td data-label="Status" className={td}>
                      <Chip tone={tone}>{label}</Chip>
                      {r.status === 'REJECTED' && r.rejectionReason && (
                        <span className="block text-[12.5px] text-muted">{r.rejectionReason}</span>
                      )}
                    </td>
                    <td
                      data-label="Expires"
                      className={`${td} ${soon ? 'font-semibold text-[#6f4200]' : ''}`}
                      data-soon={soon ? 'true' : undefined}
                    >
                      {r.expiresOn ? dayText(r.expiresOn) : '-'}
                    </td>
                    <td data-label="" className={`${td} text-right`}>
                      <span className="inline-flex flex-wrap justify-end gap-1.5">
                        <DocumentLink record={r} />
                        {r.status === 'SUBMITTED' && canEditRow(r) && (
                          <>
                            <Button
                              size="xs"
                              aria-label={`Verify ${r.personName ?? ''}`.trim()}
                              onClick={() => setVerifying(r)}
                            >
                              Verify
                            </Button>
                            <Button
                              size="xs"
                              variant="danger-soft"
                              aria-label={`Reject ${r.personName ?? ''}`.trim()}
                              onClick={() => setRejecting(r)}
                            >
                              Reject
                            </Button>
                          </>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </Table>
            <Pager
              page={page}
              totalPages={data.pagination?.totalPages ?? 1}
              onPage={setPage}
              label="Pages of verifications"
            />
          </>
        )}
      </LoadState>
      {adding && (
        <AddVerificationDialog
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            changed();
          }}
        />
      )}
      {verifying && (
        <VerifyDialog
          record={verifying}
          onClose={() => setVerifying(null)}
          onError={failed}
          onDone={() => {
            setVerifying(null);
            toast.show('Marked verified.');
            changed();
          }}
        />
      )}
      <ConfirmReason
        open={!!rejecting}
        title={`Reject ${rejecting ? VERIFICATION_TYPE_LABEL[rejecting.verificationType].toLowerCase() : ''}`}
        description={
          rejecting?.submittedVia === 'RESIDENT'
            ? 'The resident who uploaded it is told the reason.'
            : 'The record stays as history.'
        }
        confirmLabel="Reject"
        maxLength={300}
        onCancel={() => setRejecting(null)}
        onConfirm={async reason => {
          if (!rejecting) return;
          try {
            await svc.reject(rejecting.id, { reason, version: rejecting.version });
            setRejecting(null);
            toast.show('Record rejected.');
            changed();
          } catch (e) {
            if (isStale(e)) failed(e);
            else toast.show(staffError(e), 'error');
          }
        }}
      />
    </div>
  );
}
