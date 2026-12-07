'use client';
import { useState } from 'react';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { assetsService } from '@/services/vendors.assets';
import { contractsService } from '@/services/vendors.vendors';
import { BILLING_CYCLES, CONTRACT_TYPES, type ContractDetail, type CoveredAsset } from '@/types/vendors';
import {
  ASSET_STATUS_CHIP,
  BILLING_CYCLE_LABEL,
  CONTRACT_TYPE_LABEL,
  VENDOR_DOC_ACCEPT,
  VENDOR_DOC_MAX_BYTES,
  fieldErrorsOf,
  isStale,
  vendorsError,
} from '../format';
import { useVendorOptionList, useVendorsCaps } from '../hooks';
import {
  ACTIVE_FIELDS,
  contractBody,
  contractFormErrors,
  contractFormOf,
  contractPatch,
  emptyContractForm,
  type ContractForm,
} from './contractForm';

/**
 * S4 contract form (8.2.2): create (Idem) or edit a DRAFT (all fields) or ACTIVE contract (only scope, SLA, visits,
 * penalty, reminders, covered assets and documents). Covered assets picker searches live assets (8.5.1).
 */
export function ContractFormDialog({
  contract,
  vendor,
  onClose,
  onDone,
  onStale,
}: {
  contract?: ContractDetail;
  /** Pre-picked vendor for a new contract. */
  vendor?: { id: number; label: string };
  onClose: () => void;
  onDone: (c: ContractDetail) => void;
  onStale?: () => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const editing = !!contract;
  const active = contract?.status === 'ACTIVE';
  const [initial] = useState<ContractForm>(() =>
    contract ? contractFormOf(contract) : emptyContractForm(vendor),
  );
  const [f, setF] = useState<ContractForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const uploads = useUploadsPending();
  const set = (p: Partial<ContractForm>) => setF(prev => ({ ...prev, ...p }));
  const allowed: readonly string[] = ACTIVE_FIELDS;
  /** Locked while ACTIVE (8.2.2). */
  const locked = (field: string) => active && !allowed.includes(field);

  const submit = async () => {
    setError(null);
    const e = contractFormErrors(f);
    setErrors(e);
    if (Object.keys(e).length) {
      setError('Check the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const saved = contract
        ? await contractsService.update(contract.id, contractPatch(initial, f, contract.version, active))
        : await contractsService.create(contractBody(f));
      toast.show(editing ? `${saved.title} saved.` : `${saved.title} saved as a draft.`);
      onDone(saved);
    } catch (x) {
      if (isStale(x) && onStale) {
        onStale();
        return;
      }
      const fe = fieldErrorsOf(x);
      setErrors({
        ...fe,
        ...(fe.valuePaise ? { value: fe.valuePaise } : {}),
        ...(fe.installmentPaise ? { installment: fe.installmentPaise } : {}),
      });
      setError(vendorsError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={editing ? `Edit ${contract.title}` : 'New contract'}
      description={
        active
          ? 'This contract is active: only scope, service levels, reminders, covered assets and documents can change.'
          : 'Saved as a draft. Activate it when it is signed.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {uploads.uploading ? 'Uploading...' : editing ? 'Save' : 'Save draft'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {editing ? (
        <p className="mb-3 text-[14px]">
          Vendor: <strong>{f.vendorLabel}</strong>
        </p>
      ) : (
        <VendorPicker
          value={f.vendorId ? { id: f.vendorId, label: f.vendorLabel } : null}
          error={errors.vendorId}
          onChange={v => set({ vendorId: v?.id ?? null, vendorLabel: v?.label ?? '' })}
        />
      )}
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Title"
          required
          value={f.title}
          maxLength={150}
          disabled={locked('title')}
          placeholder="Lift AMC 2026-27"
          error={errors.title}
          onChange={e => set({ title: e.target.value })}
        />
        <Input
          label="Contract reference (optional)"
          value={f.contractRef}
          maxLength={40}
          error={errors.contractRef}
          onChange={e => set({ contractRef: e.target.value })}
        />
        <Select
          label="Type"
          required
          value={f.contractType}
          disabled={locked('contractType')}
          error={errors.contractType}
          onChange={e => set({ contractType: e.target.value as ContractForm['contractType'] })}
          options={[
            { value: '', label: 'Pick a type' },
            ...CONTRACT_TYPES.map(t => ({ value: t, label: CONTRACT_TYPE_LABEL[t] })),
          ]}
        />
        <Select
          label="Billing cycle"
          required
          value={f.billingCycle}
          disabled={locked('billingCycle')}
          error={errors.billingCycle}
          onChange={e => set({ billingCycle: e.target.value as ContractForm['billingCycle'] })}
          options={[
            { value: '', label: 'Pick a cycle' },
            ...BILLING_CYCLES.map(t => ({ value: t, label: BILLING_CYCLE_LABEL[t] })),
          ]}
        />
        <Input
          label="Start date"
          required
          type="date"
          value={f.startDate}
          disabled={locked('startDate')}
          error={errors.startDate}
          onChange={e => set({ startDate: e.target.value })}
        />
        <Input
          label="End date"
          required
          type="date"
          min={f.startDate || undefined}
          value={f.endDate}
          disabled={locked('endDate')}
          error={errors.endDate}
          onChange={e => set({ endDate: e.target.value })}
        />
        <Input
          label="Value (₹)"
          required
          inputMode="decimal"
          value={f.value}
          disabled={locked('valuePaise')}
          error={errors.value}
          onChange={e => set({ value: e.target.value })}
        />
        <Input
          label="Instalment (₹, optional)"
          inputMode="decimal"
          value={f.installment}
          disabled={locked('installmentPaise')}
          error={errors.installment}
          onChange={e => set({ installment: e.target.value })}
        />
      </div>
      <Checkbox
        label="The value includes GST"
        checked={f.gstIncluded}
        disabled={locked('gstIncluded')}
        onChange={e => set({ gstIncluded: e.target.checked })}
      />
      <Textarea
        label="Scope (optional)"
        value={f.scope}
        maxLength={2000}
        error={errors.scope}
        onChange={e => set({ scope: e.target.value })}
      />

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Service levels</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
        <Input
          label="Response within (hours)"
          inputMode="numeric"
          value={f.slaResponseHours}
          error={errors.slaResponseHours}
          onChange={e => set({ slaResponseHours: e.target.value })}
        />
        <Input
          label="Resolution within (hours)"
          inputMode="numeric"
          value={f.slaResolutionHours}
          error={errors.slaResolutionHours}
          onChange={e => set({ slaResolutionHours: e.target.value })}
        />
        <Input
          label="Visits per year"
          inputMode="numeric"
          value={f.visitsPerYear}
          error={errors.visitsPerYear}
          onChange={e => set({ visitsPerYear: e.target.value })}
        />
      </div>
      <Textarea
        label="Penalty terms (optional)"
        value={f.penaltyTerms}
        maxLength={1000}
        error={errors.penaltyTerms}
        onChange={e => set({ penaltyTerms: e.target.value })}
      />
      <Input
        label="Remind before expiry (days)"
        value={f.reminderDays}
        maxLength={20}
        error={errors.reminderDays}
        hint="Up to 3 numbers, like 60, 30, 7. Leave empty for the society default."
        onChange={e => set({ reminderDays: e.target.value })}
      />

      <AssetPicker
        value={f.assets}
        canSearch={caps.assets.read}
        error={errors.assetIds}
        onChange={assets => set({ assets })}
      />

      <section className="mb-2" aria-label="Contract documents">
        <h3 className="mb-2 mt-1 text-[14px] font-bold">Documents</h3>
        {errors.fileIds && (
          <p role="alert" className="mb-2 text-[12.5px] font-medium text-bad">
            {errors.fileIds}
          </p>
        )}
        {f.files.length > 0 && (
          <ul className="mb-2 text-[14px]">
            {f.files.map(x => (
              <li key={x.id} className="flex items-center justify-between gap-2 py-0.5">
                <span>{x.name ?? `File ${x.id}`}</span>
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={`Remove ${x.name ?? `file ${x.id}`}`}
                  onClick={() => set({ files: f.files.filter(y => y.id !== x.id) })}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {f.files.length < 10 && (
          <FileField
            key={uploadKey}
            label="Add a document (signed contract, rate list)"
            purpose="VENDOR_DOCUMENT"
            accept={VENDOR_DOC_ACCEPT}
            maxBytes={VENDOR_DOC_MAX_BYTES}
            onChange={id => {
              if (!id) return;
              setF(prev => ({
                ...prev,
                files: [
                  ...prev.files,
                  { id, name: `Document ${prev.files.length + 1}`, mimeType: null, sizeBytes: null },
                ],
              }));
              setUploadKey(k => k + 1);
            }}
            onBusyChange={uploads.track}
          />
        )}
      </section>
    </Modal>
  );
}

/**
 * Pick a vendor from `GET /vendors/options` (D1, every status but INACTIVE like the 8.1.1 default), filtered on the
 * device by name or code. D1 is open to PO and asset viewers too.
 */
function VendorPicker({
  value,
  error,
  onChange,
}: {
  value: { id: number; label: string } | null;
  error?: string;
  onChange: (v: { id: number; label: string } | null) => void;
}) {
  const [q, setQ] = useState('');
  const text = q.trim();
  const all = useVendorOptionList(!value, true);
  const t = text.toLowerCase();
  const found =
    text.length >= 2
      ? (all.data ?? [])
          .filter(
            v =>
              v.status !== 'INACTIVE' &&
              [v.legalName, v.tradeName ?? '', v.vendorCode].some(x => x.toLowerCase().includes(t)),
          )
          .slice(0, 8)
      : [];
  if (value)
    return (
      <div className="mb-4">
        <p className="mb-1.5 text-[13px] font-semibold">Vendor</p>
        <div className="flex items-center gap-2 text-[14px]">
          <strong>{value.label}</strong>
          <Button size="xs" variant="ghost" onClick={() => onChange(null)}>
            Change vendor
          </Button>
        </div>
      </div>
    );
  return (
    <div className="mb-2">
      <Input
        label="Vendor"
        required
        type="search"
        placeholder="Type 2 letters of the name or code"
        value={q}
        maxLength={100}
        error={error}
        onChange={e => setQ(e.target.value)}
      />
      {found.length > 0 && (
        <ul className="-mt-2 mb-4 rounded-2xl bg-white/70 p-1" aria-label="Matching vendors">
          {found.map(v => (
            <li key={v.id}>
              <button
                type="button"
                className="w-full rounded-xl px-3 py-2 text-left text-[14px] hover:bg-black/5"
                onClick={() => onChange({ id: v.id, label: `${v.legalName} (${v.vendorCode})` })}
              >
                {v.legalName} <span className="text-muted">{v.vendorCode}</span>
                {v.status !== 'ACTIVE' && <span className="ml-1 text-bad">({v.status.toLowerCase()})</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Covered assets picker (8.2.2 `assetIds`, 0-100 live assets not retired or disposed). */
function AssetPicker({
  value,
  canSearch,
  error,
  onChange,
}: {
  value: CoveredAsset[];
  canSearch: boolean;
  error?: string;
  onChange: (a: CoveredAsset[]) => void;
}) {
  const [q, setQ] = useState('');
  const text = q.trim();
  const load = useLoad(
    () =>
      canSearch && text.length >= 2
        ? assetsService
            .list({
              q: text.slice(0, 100),
              status: ['ACTIVE', 'UNDER_MAINTENANCE', 'BREAKDOWN', 'STANDBY'],
              limit: 10,
            })
            .then(r => r.items)
        : Promise.resolve([]),
    `${canSearch}-${text}`,
  );
  const picked = new Set(value.map(a => a.id));
  return (
    <section className="mb-2" aria-label="Covered assets">
      <h3 className="mb-2 mt-1 text-[14px] font-bold">Covered assets</h3>
      {error && (
        <p role="alert" className="mb-2 text-[12.5px] font-medium text-bad">
          {error}
        </p>
      )}
      {value.length === 0 ? (
        <p className="mb-2 text-[13px] text-muted">No assets linked.</p>
      ) : (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {value.map(a => (
            <li key={a.id}>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-3 py-1 text-[13px]">
                {a.assetCode} · {a.name}
                <button
                  type="button"
                  className="ml-1 font-bold text-muted hover:text-ink"
                  aria-label={`Remove ${a.assetCode}`}
                  onClick={() => onChange(value.filter(x => x.id !== a.id))}
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {canSearch && (
        <>
          <Input
            label="Find assets"
            type="search"
            placeholder="Type 2 letters of the code or name"
            value={q}
            maxLength={100}
            onChange={e => setQ(e.target.value)}
          />
          {(load.data ?? []).length > 0 && (
            <ul className="-mt-2 mb-4 rounded-2xl bg-white/70 p-2" aria-label="Matching assets">
              {(load.data ?? []).map(a => (
                <li key={a.id}>
                  <Checkbox
                    className="mb-1"
                    label={
                      <span>
                        {a.assetCode} · {a.name}{' '}
                        <Chip tone={ASSET_STATUS_CHIP[a.status][1]}>{ASSET_STATUS_CHIP[a.status][0]}</Chip>
                      </span>
                    }
                    checked={picked.has(a.id)}
                    disabled={!picked.has(a.id) && value.length >= 100}
                    onChange={e =>
                      onChange(
                        e.target.checked
                          ? [...value, { id: a.id, assetCode: a.assetCode, name: a.name, status: a.status }]
                          : value.filter(x => x.id !== a.id),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
