'use client';
/**
 * Part C helpers shared by the asset, maintenance and work order screens: a submit runner that keeps the readable
 * error, the "someone else changed this" note, date-time texts and the pickers (locations, assets, vendors, staff,
 * contracts, meters). Pickers read quietly: a list the member cannot read is just empty.
 */
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Select';
import { useLoad } from '@/hooks/useLoad';
import { assetsService } from '@/services/vendors.assets';
import { metersService } from '@/services/vendors.meters';
import { contractsService, vendorsService } from '@/services/vendors.vendors';
import { societySetupService } from '@/services/society-setup.service';
import { staffService } from '@/services/staff.people';
import type { LocationNode } from '@/types/societySetup';
import type { AssetStatus } from '@/types/vendors';
import { fieldErrorsOf, vendorsError } from '../format';

/** Runs a call and keeps the readable error and the field errors for the dialog. Rethrows. */
export function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await fn();
    } catch (e) {
      setError(vendorsError(e));
      setFields(fieldErrorsOf(e));
      throw e;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, fields, run, setError };
}

export function StaleNote({ what, onReload }: { what: string; onReload: () => void }) {
  return (
    <div className="mb-3">
      <Alert tone="warn">
        Someone else changed this {what}.{' '}
        <Button size="xs" variant="glass" onClick={onReload}>
          Reload
        </Button>
      </Alert>
    </div>
  );
}

/** "2 Nov 2026, 6:00 pm" in India time. */
export function dateTimeText(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

/** `datetime-local` value (India time) → ISO instant; empty or bad → null. */
export function localToIso(v: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) return null;
  const d = new Date(`${v}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** ISO instant → `datetime-local` value in India time. */
export function isoToLocal(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const ist = new Date(d.getTime() + 330 * 60_000);
  return ist.toISOString().slice(0, 16);
}

/** "1,250.50" rupees text → paise; empty → null; bad → NaN. */
export function rupeesText(v: string): number | null {
  const t = v.replace(/,/g, '').trim();
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return Number.NaN;
  const [w, f = ''] = t.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}
/** Paise → rupees text for an input ("1250.5" style, no grouping). */
export const paiseInput = (p: number | null | undefined) =>
  p == null ? '' : p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2);

export interface Option {
  id: number;
  label: string;
}

/** Every ACTIVE location node with its path ("Tower A / Ground floor"). */
export function locationOptions(roots: LocationNode[]): Option[] {
  const out: Option[] = [];
  const walk = (nodes: LocationNode[], path: string[]) => {
    for (const n of nodes) {
      const here = [...path, n.name];
      if (n.status !== 'ARCHIVED') out.push({ id: n.id, label: n.pathLabel || here.join(' / ') });
      walk(n.children ?? [], here);
    }
  };
  walk(roots, []);
  return out;
}

const quiet = <T,>(p: Promise<T[]>) => p.catch(() => [] as T[]);

export function useLocations(on = true) {
  return (
    useLoad(
      () =>
        on
          ? quiet(societySetupService.locations({ status: 'ACTIVE' }).then(locationOptions))
          : Promise.resolve([]),
      `c-locations-${on}`,
    ).data ?? []
  );
}

/** Assets that can take schedules and work orders (BR-21-47). */
export const WORKABLE: AssetStatus[] = ['ACTIVE', 'STANDBY', 'UNDER_MAINTENANCE', 'BREAKDOWN'];
export function useAssetOptions(on = true, statuses: AssetStatus[] = WORKABLE) {
  return (
    useLoad(
      () =>
        on
          ? quiet(
              assetsService
                .list({ status: statuses, limit: 100 })
                .then(r => r.items.map(a => ({ id: a.id, label: `${a.assetCode} · ${a.name}` }))),
            )
          : Promise.resolve([]),
      `c-assets-${on}-${statuses.join()}`,
    ).data ?? []
  );
}

export function useVendorOptions(on = true) {
  return (
    useLoad(
      () =>
        on
          ? quiet(
              // D1 options: open to asset viewers who do not hold vendor view.
              vendorsService
                .options()
                .then(r => r.map(v => ({ id: v.id, label: `${v.legalName} (${v.vendorCode})` }))),
            )
          : Promise.resolve([]),
      `c-vendors-${on}`,
    ).data ?? []
  );
}

export function useStaffOptions(on = true) {
  return (
    useLoad(
      () =>
        on
          ? quiet(
              staffService
                .list({ status: ['ACTIVE'], limit: 100, sortBy: 'name' })
                .then(r => r.items.map(s => ({ id: s.id, label: s.name }))),
            )
          : Promise.resolve([]),
      `c-staff-${on}`,
    ).data ?? []
  );
}

/** DRAFT or ACTIVE contracts (AMC link, BR 8.5.2), or the ACTIVE ones of one vendor. */
export function useContractOptions(on = true, vendorId: number | null = null) {
  return (
    useLoad(
      () =>
        on
          ? quiet(
              contractsService
                .list({
                  status: vendorId ? ['ACTIVE'] : ['DRAFT', 'ACTIVE'],
                  ...(vendorId ? { vendorId } : {}),
                  limit: 100,
                })
                .then(r =>
                  r.items.map(c => ({
                    id: c.id,
                    label: `${c.title}${c.vendor ? ` · ${c.vendor.legalName}` : ''}`,
                  })),
                ),
            )
          : Promise.resolve([]),
      `c-contracts-${on}-${vendorId}`,
    ).data ?? []
  );
}

/** ACTIVE meters that may drive a schedule (BR-21-55: DG run hours or other), on the asset when one is chosen. */
export function useTriggerMeters(on = true, assetId: number | null = null) {
  const all =
    useLoad(
      () =>
        on
          ? quiet(
              metersService
                .list({ status: ['ACTIVE'], limit: 100 })
                .then(r => r.items.filter(m => m.meterType === 'DG_RUN_HOURS' || m.meterType === 'OTHER')),
            )
          : Promise.resolve([]),
      `c-meters-${on}`,
    ).data ?? [];
  return all
    .filter(m => !assetId || !m.asset || m.asset.id === assetId)
    .map(m => ({ id: m.id, label: `${m.meterCode}${m.asset ? ` · ${m.asset.assetCode}` : ''}` }));
}

/** A select over id options with a "none" first row. */
export function IdSelect({
  label,
  value,
  onChange,
  options,
  none = 'Not set',
  error,
  required,
  disabled,
}: {
  label: string;
  value: number | null;
  onChange: (id: number | null) => void;
  options: Option[];
  none?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const known = value == null || options.some(o => o.id === value);
  return (
    <Select
      label={label}
      value={value == null ? '' : String(value)}
      onChange={e => onChange(e.target.value ? Number(e.target.value) : null)}
      error={error}
      required={required}
      disabled={disabled}
      options={[
        { value: '', label: none },
        ...(known ? [] : [{ value: String(value), label: `#${value}` }]),
        ...options.map(o => ({ value: String(o.id), label: o.label })),
      ]}
    />
  );
}
