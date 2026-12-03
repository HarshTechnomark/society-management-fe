'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { meParkingViolationsService as me } from '@/services/parking.violations';
import type { ViolationAgainstMe } from '@/types/parking.violations';
import { FEATURE, STATUS_CHIP, TYPE_LABEL, ageText, violationError } from './format';

/** BR-19-45: "Moving now" from OWNER_NOTIFIED or ESCALATED. */
export const canMove = (v: Pick<ViolationAgainstMe, 'status'>) =>
  v.status === 'OWNER_NOTIFIED' || v.status === 'ESCALATED';

/** "Your vehicle MH14XY9999 is parked in B1-045" (11.2). Never names the reporter (BR-19-44). */
export function headline(v: ViolationAgainstMe): string {
  const who = v.regNo ? `Your vehicle ${v.regNo}` : 'Your vehicle';
  if (v.violationType === 'BLOCKING')
    return `${who} is blocking another car${v.slotCode ? ` near ${v.slotCode}` : ''}`;
  if (v.slotCode) return `${who} is parked in ${v.slotCode}`;
  return `${who}: ${TYPE_LABEL[v.violationType].toLowerCase()}`;
}

/** 11.2 resident **Against my flat**: reports about the flat's vehicles with a **Moving now** button. */
export function AgainstMyFlatScreen() {
  return (
    <Gate
      view={PERMISSIONS.resident.helpdesk.view}
      feature={FEATURE.residentViolations}
      readable
      title="parking reports"
    >
      <Inner />
    </Gate>
  );
}

function Inner() {
  const list = useLoad(() => me.mine(), 'me-parking-violations');
  const canAck = usePermission(PERMISSIONS.resident.household.edit);
  const writable = useFeature(FEATURE.residentViolations);
  const [busy, setBusy] = useState<number | null>(null);
  const toast = useToast();
  const move = async (v: ViolationAgainstMe) => {
    setBusy(v.id);
    try {
      await me.acknowledge(v.id, v.version);
      toast.show('Thanks. We told them you are moving it.', 'success');
      list.reload();
    } catch (e) {
      toast.show(violationError(e), 'error');
    } finally {
      setBusy(null);
    }
  };
  const rows = list.data?.againstMyUnits ?? [];
  return (
    <Page>
      <PageHead
        title="Against my flat"
        sub="Parking problems reported about your flat’s vehicles."
        actions={
          <Link href="/resident/parking/report" className="text-[13.5px] font-semibold text-navy underline">
            Report a problem
          </Link>
        }
      />
      {list.loading ? (
        <div className="skeleton h-32 w-full" />
      ) : list.error ? (
        <ErrorState error={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
      ) : rows.length === 0 ? (
        <EmptyState title="Nothing against your flat" text="All clear. Thank you for parking right." />
      ) : (
        <ul aria-label="Against my flat" className="grid gap-3">
          {rows.map(v => {
            const [label, tone] = STATUS_CHIP[v.status];
            return (
              <li key={v.id} className="glass flex flex-wrap items-center gap-3 p-4">
                {v.photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                  <img
                    src={v.photoUrl}
                    alt="Photo of the vehicle"
                    className="h-16 w-16 rounded-xl object-cover"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[16px] font-bold">{headline(v)}</p>
                  <p className="text-[13px] text-muted">
                    {v.violationNo} · {ageText(v.createdAt)} ago
                  </p>
                </div>
                <Chip tone={tone}>{label}</Chip>
                {canAck && writable && canMove(v) && (
                  <Button
                    loading={busy === v.id}
                    onClick={() => void move(v)}
                    aria-label={`Moving now ${v.violationNo}`}
                  >
                    Moving now
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
