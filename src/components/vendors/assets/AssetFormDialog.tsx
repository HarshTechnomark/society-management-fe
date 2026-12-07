'use client';
import { useState } from 'react';
import { FileField, Segments, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { todayIST } from '@/lib/indiaDate';
import { assetsService } from '@/services/vendors.assets';
import {
  ASSET_CATEGORIES,
  DEPRECIATION_METHODS,
  STATUTORY_TYPES,
  type AssetCategory,
  type AssetDetail,
  type AssetSaved,
} from '@/types/vendors';
import {
  ASSET_CATEGORY_LABEL,
  ASSET_CODE_PREFIX,
  ASSET_MEDIA_ACCEPT,
  CRITICAL_BY_DEFAULT,
  MEDIA_MAX_BYTES,
  STATUTORY_LABEL,
} from '../format';
import { useVendorsCaps } from '../hooks';
import {
  assetBody,
  assetFormErrors,
  assetFormOf,
  assetPatch,
  emptyAssetForm,
  type AssetForm,
} from './assetForm';
import {
  IdSelect,
  useAssetOptions,
  useContractOptions,
  useLocations,
  useSubmit,
  useVendorOptions,
} from './partC';

const DEP_LABEL = { NONE: 'None', SLM: 'Straight line (SLM)', WDV: 'Written down value (WDV)' } as const;

/**
 * S8 "Add asset" and S9 "Edit" (8.5.2): basic details, location (tree node or free text), make and specs, purchase,
 * warranty and AMC, depreciation and statutory certificate (each only with its plan key), photos and manuals.
 */
export function AssetFormDialog({
  asset,
  onClose,
  onSaved,
  onStale,
}: {
  /** The asset to edit; none to add. */
  asset?: AssetDetail;
  onClose: () => void;
  onSaved: (a: AssetSaved) => void;
  onStale?: () => void;
}) {
  const caps = useVendorsCaps();
  const gated = {
    warrantyAmc: caps.assets.warrantyAmc,
    lifecycle: caps.assets.lifecycleEdit,
    statutory: caps.assets.statutory,
  };
  const [f, setF] = useState<AssetForm>(() => (asset ? assetFormOf(asset) : emptyAssetForm()));
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const uploads = useUploadsPending();
  const locations = useLocations();
  const parents = useAssetOptions().filter(o => o.id !== asset?.id);
  const vendors = useVendorOptions();
  const contracts = useContractOptions(gated.warrantyAmc && caps.contracts.read);
  const set = <K extends keyof AssetForm>(k: K, v: AssetForm[K]) => setF(x => ({ ...x, [k]: v }));
  const err = (k: string) => local[k] ?? s.fields[k];
  const today = todayIST();

  const submit = async () => {
    const e = assetFormErrors(f, gated, asset?.id);
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        const saved = asset
          ? await assetsService.update(asset.id, assetPatch(f, gated, asset.version))
          : await assetsService.create(assetBody(f, gated));
        onSaved(saved);
      })
      .catch(x => {
        if ((x as { code?: string })?.code === 'STALE_VERSION') onStale?.();
      });
  };

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={asset ? `Edit ${asset.assetCode}` : 'Add asset'}
      description={
        asset ? undefined : `The code is given on save (${ASSET_CODE_PREFIX[f.category]}-001 and on).`
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {asset ? 'Save' : 'Add asset'}
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">Basic</h3>
      {asset ? (
        <Input label="Category" value={ASSET_CATEGORY_LABEL[f.category]} readOnly />
      ) : (
        <Select
          label="Category"
          required
          value={f.category}
          onChange={e => {
            const c = e.target.value as AssetCategory;
            setF(x => ({ ...x, category: c, isCritical: CRITICAL_BY_DEFAULT.includes(c) }));
          }}
          options={ASSET_CATEGORIES.map(c => ({ value: c, label: ASSET_CATEGORY_LABEL[c] }))}
        />
      )}
      <Input
        label="Name"
        required
        maxLength={120}
        value={f.name}
        error={err('name')}
        placeholder="Lift 2, Tower A"
        onChange={e => set('name', e.target.value)}
      />
      <Textarea
        label="Description"
        maxLength={1000}
        value={f.description}
        error={err('description')}
        onChange={e => set('description', e.target.value)}
      />
      <Checkbox
        label="Critical asset (breakdowns are urgent)"
        checked={f.isCritical}
        onChange={e => set('isCritical', e.target.checked)}
      />

      <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">Location</h3>
      <Segments
        label="Location kind"
        options={[
          { key: 'node', label: 'From the location tree' },
          { key: 'text', label: 'Describe it' },
        ]}
        value={f.locationMode}
        onChange={k => set('locationMode', k)}
      />
      {f.locationMode === 'node' ? (
        <IdSelect
          label="Location"
          required
          value={f.locationNodeId}
          onChange={v => set('locationNodeId', v)}
          options={locations}
          none="Choose a location"
          error={err('locationNodeId')}
        />
      ) : (
        <Input
          label="Location"
          required
          maxLength={200}
          value={f.locationText}
          error={err('locationText')}
          placeholder="Terrace, near the water tank"
          onChange={e => set('locationText', e.target.value)}
        />
      )}
      <IdSelect
        label="Part of (parent asset)"
        value={f.parentAssetId}
        onChange={v => set('parentAssetId', v)}
        options={parents}
        none="None"
        error={err('parentAssetId')}
      />

      <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">
        Make and specifications
      </h3>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Make"
          maxLength={80}
          value={f.make}
          error={err('make')}
          onChange={e => set('make', e.target.value)}
        />
        <Input
          label="Model"
          maxLength={80}
          value={f.model}
          error={err('model')}
          onChange={e => set('model', e.target.value)}
        />
        <Input
          label="Serial number"
          maxLength={80}
          value={f.serialNo}
          error={err('serialNo')}
          onChange={e => set('serialNo', e.target.value)}
        />
        <Input
          label="Capacity"
          maxLength={80}
          value={f.capacityText}
          error={err('capacityText')}
          placeholder="8 persons"
          onChange={e => set('capacityText', e.target.value)}
        />
      </div>
      {f.specs.map((sp, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-start gap-2">
          <Input
            label={`Specification ${i + 1}`}
            maxLength={40}
            value={sp.label}
            error={err(`specs.${i}.label`)}
            onChange={e =>
              set(
                'specs',
                f.specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
              )
            }
          />
          <Input
            label={`Value ${i + 1}`}
            maxLength={80}
            value={sp.value}
            error={err(`specs.${i}.value`)}
            onChange={e =>
              set(
                'specs',
                f.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)),
              )
            }
          />
          <div className="pt-7">
            <Button
              size="xs"
              variant="ghost"
              aria-label={`Remove specification ${i + 1}`}
              onClick={() =>
                set(
                  'specs',
                  f.specs.filter((_, j) => j !== i),
                )
              }
            >
              Remove
            </Button>
          </div>
        </div>
      ))}
      {f.specs.length < 30 && (
        <div className="mb-4">
          <Button
            size="xs"
            variant="glass"
            onClick={() => set('specs', [...f.specs, { label: '', value: '' }])}
          >
            Add specification
          </Button>
        </div>
      )}

      <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">Purchase</h3>
      <div className="grid gap-x-3 sm:grid-cols-2">
        <Input
          label="Installed on"
          type="date"
          max={today}
          value={f.installDate}
          error={err('installDate')}
          onChange={e => set('installDate', e.target.value)}
        />
        <Input
          label="Purchased on"
          type="date"
          max={today}
          value={f.purchaseDate}
          error={err('purchaseDate')}
          onChange={e => set('purchaseDate', e.target.value)}
        />
        <Input
          label="Purchase cost (₹)"
          inputMode="decimal"
          value={f.purchaseCost}
          error={err('purchaseCostPaise')}
          onChange={e => set('purchaseCost', e.target.value)}
        />
        <IdSelect
          label="Supplier"
          value={f.supplierVendorId}
          onChange={v => set('supplierVendorId', v)}
          options={vendors}
          none="Not recorded"
          error={err('supplierVendorId')}
        />
      </div>

      {gated.warrantyAmc && (
        <>
          <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">Warranty and AMC</h3>
          <div className="grid gap-x-3 sm:grid-cols-2">
            <Input
              label="Warranty until"
              type="date"
              value={f.warrantyUntil}
              error={err('warrantyUntil')}
              onChange={e => set('warrantyUntil', e.target.value)}
            />
            <IdSelect
              label="AMC contract"
              value={f.amcContractId}
              onChange={v => set('amcContractId', v)}
              options={contracts}
              none="No AMC"
              error={err('amcContractId')}
            />
          </div>
        </>
      )}

      {gated.lifecycle && (
        <>
          <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">Depreciation</h3>
          <Select
            label="Method"
            value={f.depreciationMethod}
            onChange={e => set('depreciationMethod', e.target.value as AssetForm['depreciationMethod'])}
            options={DEPRECIATION_METHODS.map(m => ({ value: m, label: DEP_LABEL[m] }))}
          />
          {f.depreciationMethod !== 'NONE' && (
            <div className="grid gap-x-3 sm:grid-cols-2">
              {f.depreciationMethod === 'SLM' ? (
                <Input
                  label="Useful life (years)"
                  inputMode="numeric"
                  value={f.usefulLifeYears}
                  error={err('usefulLifeYears')}
                  onChange={e => set('usefulLifeYears', e.target.value)}
                />
              ) : (
                <Input
                  label="Rate per year (%)"
                  inputMode="decimal"
                  value={f.wdvRatePct}
                  error={err('wdvRatePct')}
                  onChange={e => set('wdvRatePct', e.target.value)}
                />
              )}
              <Input
                label="Salvage value (₹)"
                inputMode="decimal"
                value={f.salvageValue}
                error={err('salvageValuePaise')}
                onChange={e => set('salvageValue', e.target.value)}
              />
            </div>
          )}
        </>
      )}

      {gated.statutory && (
        <>
          <h3 className="mb-2 text-[13px] font-bold uppercase tracking-wide text-muted">
            Statutory certificate
          </h3>
          <Select
            label="Certificate type"
            value={f.statutoryType}
            onChange={e => set('statutoryType', e.target.value as AssetForm['statutoryType'])}
            options={STATUTORY_TYPES.map(x => ({ value: x, label: STATUTORY_LABEL[x] }))}
          />
          {f.statutoryType !== 'NONE' && (
            <div className="grid gap-x-3 sm:grid-cols-2">
              <Input
                label="Valid until"
                type="date"
                required
                value={f.statutoryValidUntil}
                error={err('statutoryValidUntil')}
                onChange={e => set('statutoryValidUntil', e.target.value)}
              />
              <Input
                label="Certificate number"
                maxLength={80}
                value={f.statutoryCertificateNo}
                error={err('statutoryCertificateNo')}
                onChange={e => set('statutoryCertificateNo', e.target.value)}
              />
              <Input
                label="Issuing authority"
                maxLength={160}
                value={f.statutoryAuthority}
                error={err('statutoryAuthority')}
                onChange={e => set('statutoryAuthority', e.target.value)}
              />
            </div>
          )}
        </>
      )}

      <FileField
        label="Add a photo or manual"
        purpose="ASSET_MEDIA"
        accept={ASSET_MEDIA_ACCEPT}
        maxBytes={MEDIA_MAX_BYTES}
        camera
        onBusyChange={uploads.track}
        onChange={id => setF(x => ({ ...x, fileIds: id ? [id] : [] }))}
        hint="PDF or image, up to 25 MB."
      />
    </Modal>
  );
}
