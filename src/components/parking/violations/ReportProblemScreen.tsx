'use client';
import Link from 'next/link';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { meParkingViolationsService as me } from '@/services/parking.violations';
import { RESIDENT_REPORT_TYPES, type ViolationInput, type ViolationType } from '@/types/parking.violations';
import {
  FEATURE,
  RESIDENT_TYPE_LABEL,
  STATUS_CHIP,
  TYPE_LABEL,
  ageText,
  isFinal,
  placeText,
  violationError,
} from './format';
import { useMyFlats, useSuspended } from './residentShared';
import { ViolationForm } from './ViolationForm';

const RES = PERMISSIONS.resident.helpdesk;

/**
 * 11.2 resident **Report parking problem** (Premium `parking.parking_violations`): type (Car in my slot, Blocking my
 * car, Other), 1 to 5 camera photos, plate, own slots first or a place; then the "Reported by me" list with
 * "It’s sorted". While the society is SUSPENDED only "Blocking my car" can be sent (BR-19-63).
 */
export function ReportProblemScreen() {
  return (
    <Gate view={RES.view} feature={FEATURE.residentViolations} readable title="parking reports">
      <Inner />
    </Gate>
  );
}

function Inner() {
  const writable = useFeature(FEATURE.residentViolations);
  const blockOn = useFeature(FEATURE.blockMyCar);
  const canCreate = usePermission(RES.create);
  const canResolve = usePermission(RES.edit);
  const suspended = useSuspended();
  const { flats, loading: flatsLoading } = useMyFlats();
  const [unitId, setUnitId] = useState<number | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolving, setResolving] = useState<number | null>(null);
  const list = useLoad(() => me.mine(), 'me-parking-violations');
  const toast = useToast();

  const types: ViolationType[] = RESIDENT_REPORT_TYPES.filter(
    t => (t !== 'BLOCKING' || blockOn) && (!suspended || t === 'BLOCKING'),
  );
  const flat = flats.find(f => f.unitId === unitId) ?? flats[0] ?? null;

  const submit = async (input: ViolationInput) => {
    if (!flat) return;
    setBusy(true);
    setError(null);
    try {
      const r = await me.report({ ...input, unitId: flat.unitId });
      toast.show(
        r.merged
          ? `Already reported. Your report was added to ${r.violationNo}.`
          : input.violationType === 'BLOCKING'
            ? `Alert sent (${r.violationNo}). The owner and the gate have been told.`
            : `Reported (${r.violationNo}).`,
        'success',
      );
      setFormKey(k => k + 1);
      list.reload();
    } catch (e) {
      setError(violationError(e));
    } finally {
      setBusy(false);
    }
  };

  const sorted = async (id: number, version: number) => {
    setResolving(id);
    try {
      await me.resolve(id, { version });
      toast.show('Marked as sorted. Thank you.', 'success');
      list.reload();
    } catch (e) {
      toast.show(violationError(e), 'error');
    } finally {
      setResolving(null);
    }
  };

  const mine = list.data?.reportedByMe ?? [];
  return (
    <Page>
      <PageHead
        title="Report parking problem"
        sub="Someone in your slot or blocking your car? Send a photo and we tell the owner and the gate."
        actions={
          <Link href="/resident/parking/against" className="text-[13.5px] font-semibold text-navy underline">
            Against my flat
          </Link>
        }
      />
      {canCreate && writable && (
        <Card className="mb-4">
          {suspended && (
            <Alert tone="warn" className="mb-3">
              {blockOn
                ? 'The society’s account is suspended. You can still send a “Blocking my car” alert.'
                : 'The society’s account is suspended. Parking reports are paused.'}
            </Alert>
          )}
          {flatsLoading && !flat ? (
            <div className="skeleton h-40 w-full" />
          ) : !flat ? (
            <EmptyState title="No flat linked" text="Reports are sent for one of your flats." />
          ) : types.length === 0 ? null : (
            <ViolationForm
              key={formKey}
              types={types}
              typeLabels={RESIDENT_TYPE_LABEL}
              placeChips={flat.slots.map(s => ({ label: `My slot ${s.slotCode}`, slotId: s.slotId }))}
              busy={busy}
              serverError={error}
              onSubmit={submit}
              extra={
                flats.length > 1 ? (
                  <Select
                    label="Your flat"
                    value={String(flat.unitId)}
                    onChange={e => setUnitId(Number(e.target.value))}
                    options={flats.map(f => ({ value: String(f.unitId), label: f.unitLabel }))}
                  />
                ) : null
              }
            />
          )}
        </Card>
      )}
      <Card title="Reported by me">
        {list.loading ? (
          <div className="skeleton h-24 w-full" />
        ) : list.error ? (
          <ErrorState error={list.error} action={<Button onClick={list.reload}>Try again</Button>} />
        ) : mine.length === 0 ? (
          <EmptyState title="Nothing reported" text="Your parking reports show here." />
        ) : (
          <ul aria-label="Reported by me" className="grid gap-2">
            {mine.map(v => {
              const [label, tone] = STATUS_CHIP[v.status];
              return (
                <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-bold">
                      {RESIDENT_TYPE_LABEL[v.violationType] ?? TYPE_LABEL[v.violationType]} ·{' '}
                      {v.regNoDisplay ?? v.regNo ?? 'Plate not read'}
                    </p>
                    <p className="text-[13px] text-muted">
                      {v.violationNo} · {placeText(v)} · {ageText(v.createdAt)} ago
                    </p>
                  </div>
                  <Chip tone={tone}>{label}</Chip>
                  {canResolve && !isFinal(v.status) && (
                    <Button
                      size="sm"
                      variant="glass"
                      loading={resolving === v.id}
                      aria-label={`It’s sorted ${v.violationNo}`}
                      onClick={() => void sorted(v.id, v.version)}
                    >
                      It’s sorted
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </Page>
  );
}
