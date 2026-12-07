/**
 * Asset form (8.5.2) as plain functions: the form state, its checks (BR-21-46, 49, 51 and the field limits) and the
 * request bodies. Plan-gated groups (warranty and AMC, lifecycle, statutory) go only when the plan has them.
 */
import { todayIST } from '@/lib/indiaDate';
import type {
  AssetCategory,
  AssetDetail,
  AssetInput,
  AssetPatch,
  AssetSpec,
  DepreciationMethod,
  StatutoryType,
} from '@/types/vendors';
import { CRITICAL_BY_DEFAULT } from '../format';
import { paiseInput, rupeesText } from './partC';

export interface AssetForm {
  category: AssetCategory;
  name: string;
  description: string;
  locationMode: 'node' | 'text';
  locationNodeId: number | null;
  locationText: string;
  parentAssetId: number | null;
  make: string;
  model: string;
  serialNo: string;
  capacityText: string;
  specs: AssetSpec[];
  installDate: string;
  purchaseDate: string;
  purchaseCost: string;
  supplierVendorId: number | null;
  warrantyUntil: string;
  amcContractId: number | null;
  isCritical: boolean;
  depreciationMethod: DepreciationMethod;
  usefulLifeYears: string;
  salvageValue: string;
  wdvRatePct: string;
  statutoryType: StatutoryType;
  statutoryCertificateNo: string;
  statutoryAuthority: string;
  statutoryValidUntil: string;
  fileIds: number[];
}

/** Which plan-gated groups the member may send. */
export interface AssetFormCaps {
  warrantyAmc: boolean;
  lifecycle: boolean;
  statutory: boolean;
}

export const emptyAssetForm = (category: AssetCategory = 'LIFT'): AssetForm => ({
  category,
  name: '',
  description: '',
  locationMode: 'node',
  locationNodeId: null,
  locationText: '',
  parentAssetId: null,
  make: '',
  model: '',
  serialNo: '',
  capacityText: '',
  specs: [],
  installDate: '',
  purchaseDate: '',
  purchaseCost: '',
  supplierVendorId: null,
  warrantyUntil: '',
  amcContractId: null,
  isCritical: CRITICAL_BY_DEFAULT.includes(category),
  depreciationMethod: 'NONE',
  usefulLifeYears: '',
  salvageValue: '',
  wdvRatePct: '',
  statutoryType: 'NONE',
  statutoryCertificateNo: '',
  statutoryAuthority: '',
  statutoryValidUntil: '',
  fileIds: [],
});

export const assetFormOf = (a: AssetDetail): AssetForm => ({
  category: a.category,
  name: a.name,
  description: a.description ?? '',
  locationMode: a.locationNodeId == null && a.locationText ? 'text' : 'node',
  locationNodeId: a.locationNodeId,
  locationText: a.locationText ?? '',
  parentAssetId: a.parentAssetId,
  make: a.make ?? '',
  model: a.model ?? '',
  serialNo: a.serialNo ?? '',
  capacityText: a.capacityText ?? '',
  specs: a.specs.map(s => ({ ...s })),
  installDate: a.installDate ?? '',
  purchaseDate: a.purchaseDate ?? '',
  purchaseCost: paiseInput(a.purchaseCostPaise),
  supplierVendorId: a.supplierVendorId,
  warrantyUntil: a.warrantyUntil ?? '',
  amcContractId: a.amcContractId,
  isCritical: a.isCritical,
  depreciationMethod: a.depreciationMethod,
  usefulLifeYears: a.usefulLifeYears == null ? '' : String(a.usefulLifeYears),
  salvageValue: paiseInput(a.salvageValuePaise),
  wdvRatePct: a.wdvRatePct == null ? '' : String(Number(a.wdvRatePct)),
  statutoryType: a.statutory?.type ?? 'NONE',
  statutoryCertificateNo: a.statutoryCertificateNo ?? '',
  statutoryAuthority: a.statutoryAuthority ?? '',
  statutoryValidUntil: a.statutory?.validUntil ?? '',
  fileIds: [],
});

/** "18" / "18.5" → "18.0000" / "18.5000" (`^\d{1,3}\.\d{4}$`); null when not a rate. */
export function rate4(v: string): string | null {
  const t = v.trim();
  if (!/^\d{1,3}(\.\d{1,4})?$/.test(t)) return null;
  const n = Number(t);
  if (n <= 0 || n > 100) return null;
  const [w, f = ''] = t.split('.');
  return `${Number(w)}.${f.padEnd(4, '0')}`;
}

const len = (v: string, min: number, max: number) => {
  const n = v.trim().length;
  return n >= min && n <= max;
};

/** Field errors keyed like the API's `errors[].field`. */
export function assetFormErrors(f: AssetForm, caps: AssetFormCaps, selfId?: number): Record<string, string> {
  const e: Record<string, string> = {};
  const today = todayIST();
  if (!len(f.name, 2, 120)) e.name = 'Enter 2 to 120 characters.';
  if (f.description.trim().length > 1000) e.description = 'Use at most 1000 characters.';
  if (f.locationMode === 'node' && f.locationNodeId == null) e.locationNodeId = 'Choose a location.';
  if (f.locationMode === 'text' && !len(f.locationText, 2, 200))
    e.locationText = 'Enter 2 to 200 characters.';
  if (selfId != null && f.parentAssetId === selfId) e.parentAssetId = 'An asset cannot be its own parent.';
  for (const k of ['make', 'model', 'serialNo', 'capacityText'] as const)
    if (f[k].trim().length > 80) e[k] = 'Use at most 80 characters.';
  if (f.specs.length > 30) e.specs = 'Up to 30 specifications.';
  f.specs.forEach((s, i) => {
    if (!len(s.label, 1, 40)) e[`specs.${i}.label`] = 'Enter 1 to 40 characters.';
    if (!len(s.value, 1, 80)) e[`specs.${i}.value`] = 'Enter 1 to 80 characters.';
  });
  if (f.installDate && f.installDate > today) e.installDate = 'The date cannot be in the future.';
  if (f.purchaseDate && f.purchaseDate > today) e.purchaseDate = 'The date cannot be in the future.';
  const cost = rupeesText(f.purchaseCost);
  if (cost != null && (Number.isNaN(cost) || cost > 100_000_000_000))
    e.purchaseCostPaise = 'Enter an amount in rupees.';
  if (caps.warrantyAmc && f.warrantyUntil && f.installDate && f.warrantyUntil < f.installDate)
    e.warrantyUntil = 'Warranty cannot end before installation.';
  if (caps.lifecycle && f.depreciationMethod !== 'NONE') {
    if (cost == null || Number.isNaN(cost)) e.purchaseCostPaise = 'Depreciation needs the purchase cost.';
    if (!f.purchaseDate) e.purchaseDate = 'Depreciation needs the purchase date.';
    const salvage = rupeesText(f.salvageValue);
    if (salvage != null && (Number.isNaN(salvage) || (cost != null && !Number.isNaN(cost) && salvage > cost)))
      e.salvageValuePaise = 'Salvage cannot be more than the cost.';
    if (f.depreciationMethod === 'SLM') {
      const y = Number(f.usefulLifeYears);
      if (!/^\d+$/.test(f.usefulLifeYears.trim()) || y < 1 || y > 50)
        e.usefulLifeYears = 'Enter 1 to 50 years.';
    }
    if (f.depreciationMethod === 'WDV' && !rate4(f.wdvRatePct))
      e.wdvRatePct = 'Enter a rate above 0 and up to 100 %.';
  }
  if (caps.statutory && f.statutoryType !== 'NONE') {
    if (!f.statutoryValidUntil) e.statutoryValidUntil = 'Enter the date the certificate is valid until.';
    if (f.statutoryCertificateNo.trim().length > 80) e.statutoryCertificateNo = 'Use at most 80 characters.';
    if (f.statutoryAuthority.trim().length > 160) e.statutoryAuthority = 'Use at most 160 characters.';
  }
  return e;
}

const t = (v: string) => (v.trim() ? v.trim() : null);

function common(f: AssetForm, caps: AssetFormCaps): Omit<AssetInput, 'category'> {
  const cost = rupeesText(f.purchaseCost);
  const body: Omit<AssetInput, 'category'> = {
    name: f.name.trim(),
    description: t(f.description),
    locationNodeId: f.locationMode === 'node' ? f.locationNodeId : null,
    locationText: f.locationMode === 'text' ? f.locationText.trim() : null,
    parentAssetId: f.parentAssetId,
    make: t(f.make),
    model: t(f.model),
    serialNo: t(f.serialNo),
    capacityText: t(f.capacityText),
    specs: f.specs.map(s => ({ label: s.label.trim(), value: s.value.trim() })),
    installDate: f.installDate || null,
    purchaseDate: f.purchaseDate || null,
    purchaseCostPaise: cost == null || Number.isNaN(cost) ? null : cost,
    supplierVendorId: f.supplierVendorId,
    isCritical: f.isCritical,
  };
  if (caps.warrantyAmc) {
    body.warrantyUntil = f.warrantyUntil || null;
    body.amcContractId = f.amcContractId;
  }
  if (caps.lifecycle) {
    body.depreciationMethod = f.depreciationMethod;
    const sv = rupeesText(f.salvageValue);
    body.usefulLifeYears = f.depreciationMethod === 'SLM' ? Number(f.usefulLifeYears) : null;
    body.wdvRatePct = f.depreciationMethod === 'WDV' ? rate4(f.wdvRatePct) : null;
    body.salvageValuePaise = f.depreciationMethod === 'NONE' || sv == null || Number.isNaN(sv) ? null : sv;
  }
  if (caps.statutory) {
    body.statutoryType = f.statutoryType;
    const on = f.statutoryType !== 'NONE';
    body.statutoryCertificateNo = on ? t(f.statutoryCertificateNo) : null;
    body.statutoryAuthority = on ? t(f.statutoryAuthority) : null;
    body.statutoryValidUntil = on ? f.statutoryValidUntil || null : null;
  }
  if (f.fileIds.length) body.fileIds = f.fileIds;
  return body;
}

export const assetBody = (f: AssetForm, caps: AssetFormCaps): AssetInput => ({
  category: f.category,
  ...common(f, caps),
});
export const assetPatch = (f: AssetForm, caps: AssetFormCaps, version: number): AssetPatch => ({
  ...common(f, caps),
  version,
});
