'use client';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { meMembershipService } from '@/services/documents.registers';
import type { MyMembershipUnit } from '@/types/documents';
import { MEMBER_CLASS_LABEL, MEMBER_STATUS_CHIP, SHARE_TYPE_LABEL, shareRange } from '../format';
import { useMyMembership } from '../hooks';
import { RegLoad, dayText, openDownload, useRegActions } from '../registers/regShared';

function UnitCard({ u, act }: { u: MyMembershipUnit; act: ReturnType<typeof useRegActions> }) {
  const e = u.entry;
  const s = u.shareCertificate;
  const chip = e ? MEMBER_STATUS_CHIP[e.status] : null;
  return (
    <Card title={u.unitLabel}>
      <section aria-label={`Membership of ${u.unitLabel}`}>
        <h3 className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">Register entry</h3>
        {e ? (
          <dl className="mb-4">
            <KV label="Member">{e.memberName}</KV>
            <KV label="Member no.">{e.registerNo}</KV>
            <KV label="Class">{MEMBER_CLASS_LABEL[e.memberClass]}</KV>
            <KV label="Admitted on">{dayText(e.admissionDate)}</KV>
            {e.sharesHeld > 0 && (
              <KV label="Shares">{`${e.sharesHeld} (${shareRange(e.shareNoFrom, e.shareNoTo)})`}</KV>
            )}
            <KV label="Status">{chip && <Chip tone={chip[1]}>{chip[0]}</Chip>}</KV>
          </dl>
        ) : (
          <p className="mb-4 text-[14px] text-muted">
            You are not in the register of members for this flat yet. Ask the society office.
          </p>
        )}
        <h3 className="mb-1 text-[13px] font-bold uppercase tracking-wide text-muted">Share certificate</h3>
        {s ? (
          <>
            <dl className="mb-3">
              <KV label="Number">{s.certificateNo ?? '-'}</KV>
              <KV label="Type">{SHARE_TYPE_LABEL[s.certificateType]}</KV>
              <KV label="Holders">{s.holderNames}</KV>
              <KV label="Shares">{`${s.sharesCount} (${shareRange(s.shareNoFrom, s.shareNoTo)})`}</KV>
              <KV label="Issued on">{dayText(s.issueDate)}</KV>
            </dl>
            {s.pdfReady ? (
              <Button
                size="sm"
                loading={act.busy === `pdf-${s.id}`}
                onClick={() =>
                  void act.run(`pdf-${s.id}`, () =>
                    openDownload(() => meMembershipService.shareDownloadUrl(s.id)),
                  )
                }
              >
                Download certificate
              </Button>
            ) : (
              <p className="text-[13px] text-muted">The original is kept as a printed certificate.</p>
            )}
          </>
        ) : (
          <p className="mb-3 text-[14px] text-muted">
            No share certificate has been issued for this flat yet.
          </p>
        )}
        <h3 className="mb-1 mt-4 text-[13px] font-bold uppercase tracking-wide text-muted">Nominations</h3>
        <p className="text-[14px]" data-testid="nominations-count">
          {u.nominationsCount === 0
            ? 'No nomination recorded. Ask the society office for the nomination form.'
            : `${u.nominationsCount} nomination set${u.nominationsCount === 1 ? '' : 's'} on record${
                u.activeNominationSetNo ? ` (set ${u.activeNominationSetNo} is in force)` : ''
              }.`}
        </p>
      </section>
    </Card>
  );
}

/**
 * Resident › My membership (spec 11.2): for each flat the resident owns or co-owns, their register entry, the
 * current issued share certificate (download through `/me/membership` when the PDF is ready, BR-23-38) and the
 * nominations count. Nominee details are not shown here.
 */
export function MyMembershipScreen() {
  const load = useMyMembership();
  const act = useRegActions(load.reload);
  return (
    <Page>
      <PageHead
        title="My membership"
        sub="Your entry in the society's register of members and your shares."
      />
      {act.banner}
      <RegLoad
        load={load}
        feature="My membership"
        isEmpty={d => d.units.length === 0}
        empty={{
          title: 'No membership to show',
          text: 'Membership is for owners and co-owners of a flat in the society.',
        }}
      >
        {d => (
          <div className="grid gap-4 lg:grid-cols-2">
            {d.units.map(u => (
              <UnitCard key={u.unitId} u={u} act={act} />
            ))}
          </div>
        )}
      </RegLoad>
      <div className="mt-4">
        <Alert tone="info">To correct your details in the register, write to the society office.</Alert>
      </div>
    </Page>
  );
}
