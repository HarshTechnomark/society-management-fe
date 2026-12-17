'use client';
import { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { HomeButton } from '@/components/gate/shell/GateLink';
import { Pager, useServerList } from '@/components/billing/useServerList';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Gate } from '@/components/setup/Gate';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { cx } from '@/components/ui/cx';
import { Select } from '@/components/ui/Select';
import { PERMISSIONS } from '@/constants/permissions';
import { usePermission } from '@/hooks/usePermission';
import { gateParkingViolationsService as gate } from '@/services/parking.violations';
import {
  VIOLATION_TYPES,
  type ViolationGate,
  type ViolationInput,
  type ViolationStatus,
  type ViolationType,
} from '@/types/parking.violations';
import { FEATURE, STATUS_CHIP, TYPE_LABEL, ageText, isFinal, violationError } from './format';
import { ViolationForm } from './ViolationForm';

type Banner = { tone: 'ok' | 'bad'; title: string; text?: string };
const BANNER = { ok: 'bg-[#dcefe5] text-[#14583a]', bad: 'bg-[#f6dcda] text-[#8a1d17]' };

/**
 * 11.3 guard **Report violation**: camera photo, plate, place, type; the society's open violations with Resolve
 * (`GET /gate/parking/violations`, `gate.vehicles.view`, newest first, server paged, filter by type). The list never
 * shows who reported it.
 */
export function GateReportViolationScreen() {
  return (
    <Gate view={PERMISSIONS.gate.vehicles.create} feature={FEATURE.fines} title="parking violations">
      <Inner />
    </Gate>
  );
}

/** `?regNo=` from the vehicle lookup, cleaned to plate characters. */
export const plateFromQuery = (v: string | null): string =>
  (v ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, '')
    .trim()
    .slice(0, 16);

function Inner() {
  const startPlate = plateFromQuery(useSearchParams().get('regNo'));
  const [formKey, setFormKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [resolving, setResolving] = useState<number | null>(null);
  const [type, setType] = useState<ViolationType | ''>('');
  const canList = usePermission(PERMISSIONS.gate.vehicles.view);
  const list = useServerList(
    page =>
      canList
        ? gate.list({ violationType: type || undefined, page, limit: 20 })
        : Promise.resolve({ items: [], pagination: null }),
    `${canList}:${type}`,
  );

  const submit = async (input: ViolationInput) => {
    setBusy(true);
    setBanner(null);
    try {
      const r = await gate.report(input);
      setBanner({
        tone: 'ok',
        title: r.merged ? `Added to ${r.violationNo}` : `${r.violationNo} reported`,
        text: r.offenderUnitLabel
          ? `Flat ${r.offenderUnitLabel} has been told.`
          : 'The owner is not known yet.',
      });
      setFormKey(k => k + 1);
      list.reload();
    } catch (e) {
      setBanner({ tone: 'bad', title: violationError(e) });
    } finally {
      setBusy(false);
    }
  };

  const resolve = async (id: number, version: number) => {
    setResolving(id);
    setBanner(null);
    try {
      const v = await gate.resolve(id, { version });
      setBanner({ tone: 'ok', title: `${v.violationNo} resolved` });
      list.reload();
    } catch (e) {
      setBanner({ tone: 'bad', title: violationError(e) });
      // 409 STALE_VERSION or a final state: show the current list
      list.reload();
    } finally {
      setResolving(null);
    }
  };

  return (
    <Page>
      <div className="mb-3">
        <HomeButton />
      </div>
      <PageHead title="Report violation" sub="Take a photo, note the plate and where it is parked." />
      {banner && (
        <div
          role={banner.tone === 'ok' ? 'status' : 'alert'}
          className={cx('mb-4 rounded-2xl px-4 py-4 text-center', BANNER[banner.tone])}
        >
          <p className="text-[20px] font-bold">{banner.title}</p>
          {banner.text && <p className="mt-1 text-[15px]">{banner.text}</p>}
        </div>
      )}
      <Card className="mb-4">
        <ViolationForm
          key={formKey}
          types={VIOLATION_TYPES}
          defaultPlate={formKey === 0 ? startPlate : undefined}
          busy={busy}
          submitLabel="Report"
          onSubmit={submit}
        />
      </Card>
      {canList && (
        <Card title="Open violations">
          <Select
            label="Type"
            value={type}
            onChange={e => setType(e.target.value as ViolationType | '')}
            options={[
              { value: '', label: 'All types' },
              ...VIOLATION_TYPES.map(t => ({ value: t, label: TYPE_LABEL[t] })),
            ]}
          />
          {list.loading ? (
            <div className="skeleton h-24 w-full" />
          ) : list.error ? (
            <ErrorState error={list.error} action={<Button onClick={list.reload}>Retry</Button>} />
          ) : list.rows.length === 0 ? (
            <EmptyState title="No open violations" />
          ) : (
            <ul aria-label="Open violations" className="grid gap-2">
              {list.rows.map(v => (
                <Item
                  key={v.id}
                  no={v.violationNo}
                  type={v.violationType}
                  plate={v.regNoDisplay ?? v.regNo}
                  place={placeOf(v)}
                  flat={v.offenderUnitLabel}
                  status={v.status}
                  at={v.createdAt}
                  busy={resolving === v.id}
                  onResolve={() => void resolve(v.id, v.version)}
                />
              ))}
            </ul>
          )}
          <Pager pagination={list.pagination} page={list.page} onPage={list.setPage} />
        </Card>
      )}
    </Page>
  );
}

/** Slot code first, then the location path, then the guard's own words. */
export function placeOf(v: Pick<ViolationGate, 'slotCode' | 'location' | 'locationText'>): string {
  if (v.slotCode) return `Slot ${v.slotCode}`;
  return [v.location, v.locationText].filter(Boolean).join(' · ');
}

function Item(p: {
  no: string;
  type: ViolationType;
  plate: string | null;
  place: string;
  flat: string | null;
  status: ViolationStatus;
  at: string;
  busy: boolean;
  onResolve: () => void;
}) {
  const [label, tone] = STATUS_CHIP[p.status];
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-2xl bg-white/60 p-3">
      <div className="min-w-0 flex-1">
        <p className="text-[16px] font-bold">
          {TYPE_LABEL[p.type]} · {p.plate ?? 'Plate not read'}
        </p>
        <p className="text-[13.5px] text-muted">
          {p.no}
          {p.place ? ` · ${p.place}` : ''}
          {p.flat ? ` · Flat ${p.flat}` : ''} · {ageText(p.at)} ago
        </p>
      </div>
      <Chip tone={tone}>{label}</Chip>
      {!isFinal(p.status) && (
        <Button size="sm" loading={p.busy} aria-label={`Resolve ${p.no}`} onClick={p.onResolve}>
          Resolve
        </Button>
      )}
    </li>
  );
}
