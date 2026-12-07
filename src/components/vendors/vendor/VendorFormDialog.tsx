'use client';
import { useState } from 'react';
import { FileField, useUploadsPending } from '@/components/residents/common';
import { STATE_CODES } from '@/components/platformOps/settings/fields';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { vendorsService } from '@/services/vendors.vendors';
import {
  ENTITY_TYPES,
  GST_REGISTRATION_TYPES,
  KYC_DOC_TYPES,
  TDS_SECTIONS,
  VENDOR_CATEGORIES,
  type KycDocType,
  type VendorCategory,
  type VendorDetail,
  type VendorSaved,
} from '@/types/vendors';
import {
  ENTITY_TYPE_LABEL,
  KYC_DOC_LABEL,
  VENDOR_CATEGORY_LABEL,
  VENDOR_DOC_ACCEPT,
  VENDOR_DOC_MAX_BYTES,
  checkGstin,
  existingVendorId,
  fieldErrorsOf,
  vendorsError,
  warningText,
} from '../format';
import { useVendorsCaps } from '../hooks';
import {
  emptyVendorForm,
  gstinHint,
  newKycRow,
  vendorBody,
  vendorFormErrors,
  vendorFormOf,
  vendorPatch,
  type KycRow,
  type VendorForm,
} from './vendorForm';

const GST_REG_LABEL = { REGULAR: 'Regular', COMPOSITION: 'Composition', UNREGISTERED: 'Not registered' };
const TDS_LABEL = { NONE: 'None', '194C': '194C (contractors)', '194J': '194J (professional fees)' };

/**
 * S2 vendor form (8.1.2 Idem, 8.1.3 PATCH with `version`): sections Basic, GST and PAN (live GSTIN check with state
 * name and PAN autofill), Contact, Address, TDS and terms, KYC documents (upload with valid-until, with the KYC plan
 * key). Field errors come from `errors[]`; `409 VENDOR_GSTIN_EXISTS` offers to open the existing vendor.
 */
export function VendorFormDialog({
  vendor,
  onClose,
  onDone,
  onOpenOther,
}: {
  /** Editing this vendor; absent = Add vendor. */
  vendor?: VendorDetail;
  onClose: () => void;
  onDone: (v: VendorSaved) => void;
  onOpenOther?: (id: number) => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const editing = !!vendor;
  const withKyc = caps.vendors.kyc;
  const [initial] = useState<VendorForm>(() => (vendor ? vendorFormOf(vendor) : emptyVendorForm()));
  const [f, setF] = useState<VendorForm>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [clash, setClash] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const set = (p: Partial<VendorForm>) => setF(prev => ({ ...prev, ...p }));
  const setRow = (key: string, p: Partial<KycRow>) =>
    set({ kycDocuments: f.kycDocuments.map(r => (r.key === key ? { ...r, ...p } : r)) });
  const hint = gstinHint(f.gstin);
  const unregistered = f.gstRegistrationType === 'UNREGISTERED';

  /** PAN autofill from a valid GSTIN when the PAN is still empty (BR-21-3). */
  const onGstin = (value: string) => {
    const c = checkGstin(value);
    set({ gstin: value.toUpperCase(), ...(c.ok && !f.pan.trim() ? { pan: c.pan } : {}) });
  };

  const submit = async () => {
    setError(null);
    setClash(null);
    const e = vendorFormErrors(f);
    setErrors(e);
    if (Object.keys(e).length) {
      setError('Check the highlighted fields.');
      return;
    }
    setBusy(true);
    try {
      const saved = vendor
        ? await vendorsService.update(vendor.id, vendorPatch(initial, f, vendor.version, withKyc))
        : await vendorsService.create(vendorBody(f, withKyc));
      toast.show(editing ? `${saved.legalName} saved.` : `${saved.legalName} added as ${saved.vendorCode}.`);
      for (const w of saved.warnings) toast.show(warningText(w), 'warning');
      onDone(saved);
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(vendorsError(x));
      if (x instanceof ApiError && x.code === 'VENDOR_GSTIN_EXISTS') setClash(existingVendorId(x));
    } finally {
      setBusy(false);
    }
  };

  const toggleOther = (c: VendorCategory) =>
    set({
      otherCategories: f.otherCategories.includes(c)
        ? f.otherCategories.filter(x => x !== c)
        : [...f.otherCategories, c],
    });

  const categoryOptions = VENDOR_CATEGORIES.map(c => ({ value: c, label: VENDOR_CATEGORY_LABEL[c] }));
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={editing ? `Edit ${vendor.legalName}` : 'Add vendor'}
      description={
        editing
          ? 'Status and bank details are changed from the vendor page.'
          : 'Bank details are added after saving, and need a second person to verify them.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            {uploads.uploading ? 'Uploading...' : editing ? 'Save' : 'Add vendor'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">
            {error}{' '}
            {clash && onOpenOther && (
              <Button size="xs" variant="glass" onClick={() => onOpenOther(clash)}>
                Open that vendor
              </Button>
            )}
          </Alert>
        </div>
      )}

      <h3 className="mb-2 text-[14px] font-bold">Basic</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Legal name"
          required
          value={f.legalName}
          maxLength={200}
          error={errors.legalName}
          onChange={e => set({ legalName: e.target.value })}
        />
        <Input
          label="Trade name (optional)"
          value={f.tradeName}
          maxLength={200}
          error={errors.tradeName}
          onChange={e => set({ tradeName: e.target.value })}
        />
        <Select
          label="Entity type"
          required
          value={f.entityType}
          error={errors.entityType}
          onChange={e => set({ entityType: e.target.value as VendorForm['entityType'] })}
          options={[
            { value: '', label: 'Pick a type' },
            ...ENTITY_TYPES.map(t => ({ value: t, label: ENTITY_TYPE_LABEL[t] })),
          ]}
        />
        <Select
          label="Main category"
          required
          value={f.primaryCategory}
          error={errors.primaryCategory}
          onChange={e =>
            set({
              primaryCategory: e.target.value as VendorForm['primaryCategory'],
              otherCategories: f.otherCategories.filter(c => c !== e.target.value),
            })
          }
          options={[{ value: '', label: 'Pick a category' }, ...categoryOptions]}
        />
      </div>
      <fieldset className="mb-4">
        <legend className="mb-1.5 text-[13px] font-semibold">Other categories (up to 5)</legend>
        <div className="flex flex-wrap gap-1.5">
          {VENDOR_CATEGORIES.filter(c => c !== f.primaryCategory).map(c => (
            <label
              key={c}
              className="flex items-center gap-1.5 rounded-full bg-white/60 px-3 py-1.5 text-[13px] font-semibold"
            >
              <input
                type="checkbox"
                checked={f.otherCategories.includes(c)}
                disabled={!f.otherCategories.includes(c) && f.otherCategories.length >= 5}
                onChange={() => toggleOther(c)}
              />
              {VENDOR_CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
        {errors.otherCategories && (
          <p role="alert" className="mt-1.5 text-[12.5px] font-medium text-bad">
            {errors.otherCategories}
          </p>
        )}
      </fieldset>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">GST and PAN</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Select
          label="GST registration"
          required
          value={f.gstRegistrationType}
          error={errors.gstRegistrationType}
          onChange={e =>
            set({
              gstRegistrationType: e.target.value as VendorForm['gstRegistrationType'],
              ...(e.target.value === 'UNREGISTERED' ? { gstin: '' } : {}),
            })
          }
          options={GST_REGISTRATION_TYPES.map(t => ({ value: t, label: GST_REG_LABEL[t] }))}
        />
        {!unregistered && (
          <Input
            label="GSTIN"
            required
            value={f.gstin}
            maxLength={15}
            autoCapitalize="characters"
            error={errors.gstin ?? (hint && !hint.ok ? hint.text : undefined)}
            hint={hint?.ok ? hint.text : 'State name and PAN are filled from the GSTIN.'}
            onChange={e => onGstin(e.target.value)}
          />
        )}
        <Input
          label="PAN (optional)"
          value={f.pan}
          maxLength={10}
          autoCapitalize="characters"
          error={errors.pan}
          onChange={e => set({ pan: e.target.value.toUpperCase() })}
        />
        <Input
          label="MSME Udyam number (optional)"
          value={f.msmeUdyamNo}
          maxLength={19}
          placeholder="UDYAM-MH-01-0001234"
          error={errors.msmeUdyamNo}
          onChange={e => set({ msmeUdyamNo: e.target.value.toUpperCase() })}
        />
      </div>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Contact</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Contact person"
          required
          value={f.contactName}
          maxLength={120}
          error={errors.contactName}
          onChange={e => set({ contactName: e.target.value })}
        />
        <Input
          label="Mobile"
          required
          inputMode="tel"
          value={f.mobile}
          maxLength={10}
          error={errors.mobile}
          onChange={e => set({ mobile: e.target.value })}
        />
        <Input
          label="Other mobile (optional)"
          inputMode="tel"
          value={f.altMobile}
          maxLength={10}
          error={errors.altMobile}
          onChange={e => set({ altMobile: e.target.value })}
        />
        <Input
          label="Email (optional)"
          type="email"
          value={f.email}
          maxLength={254}
          error={errors.email}
          onChange={e => set({ email: e.target.value })}
        />
      </div>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">Address</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Address line 1 (optional)"
          value={f.addressLine1}
          maxLength={200}
          error={errors.addressLine1}
          onChange={e => set({ addressLine1: e.target.value })}
        />
        <Input
          label="Address line 2 (optional)"
          value={f.addressLine2}
          maxLength={200}
          error={errors.addressLine2}
          onChange={e => set({ addressLine2: e.target.value })}
        />
        <Input
          label="City (optional)"
          value={f.city}
          maxLength={80}
          error={errors.city}
          onChange={e => set({ city: e.target.value })}
        />
        <Input
          label="PIN code (optional)"
          inputMode="numeric"
          value={f.pincode}
          maxLength={6}
          error={errors.pincode}
          onChange={e => set({ pincode: e.target.value })}
        />
        {unregistered || !f.gstin.trim() ? (
          <Select
            label="State"
            required={unregistered}
            value={f.stateCode}
            error={errors.stateCode}
            onChange={e => set({ stateCode: e.target.value })}
            options={[
              { value: '', label: 'Pick the state' },
              ...STATE_CODES.map(([code, name]) => ({ value: code, label: `${name} (${code})` })),
              { value: '97', label: 'Other territory (97)' },
            ]}
          />
        ) : null}
      </div>

      <h3 className="mb-2 mt-1 text-[14px] font-bold">TDS and terms</h3>
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-3">
        <Select
          label="Default TDS section"
          value={f.defaultTdsSection}
          onChange={e => set({ defaultTdsSection: e.target.value as VendorForm['defaultTdsSection'] })}
          options={TDS_SECTIONS.map(t => ({ value: t, label: TDS_LABEL[t] }))}
        />
        <Input
          label="TDS rate % (optional)"
          inputMode="decimal"
          value={f.defaultTdsRatePct}
          maxLength={7}
          error={errors.defaultTdsRatePct}
          hint="Leave empty to use the section rate."
          onChange={e => set({ defaultTdsRatePct: e.target.value })}
        />
        <Input
          label="Payment terms (days)"
          inputMode="numeric"
          value={f.paymentTermsDays}
          maxLength={3}
          error={errors.paymentTermsDays}
          onChange={e => set({ paymentTermsDays: e.target.value })}
        />
      </div>

      {withKyc && (
        <KycEditor
          rows={f.kycDocuments}
          errors={errors}
          onAdd={() => set({ kycDocuments: [...f.kycDocuments, newKycRow()] })}
          onRemove={key => set({ kycDocuments: f.kycDocuments.filter(r => r.key !== key) })}
          onChange={setRow}
          onBusy={uploads.track}
        />
      )}

      <Textarea
        label="Notes (optional)"
        value={f.notes}
        maxLength={1000}
        error={errors.notes}
        onChange={e => set({ notes: e.target.value })}
      />
    </Modal>
  );
}

/** S2 KYC documents (BR-21-11): up to 15 rows of type, file (`VENDOR_DOCUMENT`) and valid-until. */
function KycEditor({
  rows,
  errors,
  onAdd,
  onRemove,
  onChange,
  onBusy,
}: {
  rows: KycRow[];
  errors: Record<string, string>;
  onAdd: () => void;
  onRemove: (key: string) => void;
  onChange: (key: string, p: Partial<KycRow>) => void;
  onBusy: (busy: boolean) => void;
}) {
  return (
    <section className="mb-4" aria-label="KYC documents">
      <div className="mb-2 mt-1 flex items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold">KYC documents</h3>
        <Button size="xs" variant="glass" disabled={rows.length >= 15} onClick={onAdd}>
          Add document
        </Button>
      </div>
      {errors.kycDocuments && (
        <p role="alert" className="mb-2 text-[12.5px] font-medium text-bad">
          {errors.kycDocuments}
        </p>
      )}
      {rows.length === 0 && (
        <p className="mb-2 text-[13px] text-muted">
          No documents yet. Add the GST certificate, PAN copy, licences and insurance.
        </p>
      )}
      {rows.map((r, i) => (
        <div key={r.key} className="mb-2 rounded-2xl bg-white/50 p-3" data-testid="kyc-row">
          <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
            <Select
              label={`Document ${i + 1} type`}
              value={r.docType}
              error={errors[`kycDocuments.${i}.docType`]}
              onChange={e => onChange(r.key, { docType: e.target.value as KycDocType | '' })}
              options={[
                { value: '', label: 'Pick a type' },
                ...KYC_DOC_TYPES.map(t => ({ value: t, label: KYC_DOC_LABEL[t] })),
              ]}
            />
            <Input
              label="Valid until (optional)"
              type="date"
              value={r.validUntil}
              error={errors[`kycDocuments.${i}.validUntil`]}
              onChange={e => onChange(r.key, { validUntil: e.target.value })}
            />
          </div>
          {r.fileName ? (
            <p className="mb-2 text-[13px]">Attached: {r.fileName}</p>
          ) : (
            <FileField
              label={`Document ${i + 1} file`}
              purpose="VENDOR_DOCUMENT"
              accept={VENDOR_DOC_ACCEPT}
              maxBytes={VENDOR_DOC_MAX_BYTES}
              camera
              onChange={id => onChange(r.key, { fileId: id })}
              onBusyChange={onBusy}
            />
          )}
          {errors[`kycDocuments.${i}.fileId`] && (
            <p role="alert" className="mb-2 text-[12.5px] font-medium text-bad">
              {errors[`kycDocuments.${i}.fileId`]}
            </p>
          )}
          <Button size="xs" variant="ghost" onClick={() => onRemove(r.key)}>
            Remove document {i + 1}
          </Button>
        </div>
      ))}
    </section>
  );
}
