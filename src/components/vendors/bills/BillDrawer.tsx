'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { FileField, KV, Section } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useFeature } from '@/hooks/useFeature';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { useMe } from '@/lib/auth';
import { todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { vendorBillsService as svc } from '@/services/vendors.bills';
import { purchaseOrdersService } from '@/services/vendors.purchaseOrders';
import {
  TDS_SECTIONS,
  type MatchStatus,
  type PurchaseOrder,
  type TdsSection,
  type VendorBillDetail,
} from '@/types/vendors';
import {
  BILL_STATUS_CHIP,
  MATCH_STATUS_CHIP,
  VENDORS_ERROR_TEXT,
  VENDORS_FEATURE,
  VENDOR_INVOICE_ACCEPT,
  VENDOR_INVOICE_MAX_BYTES,
  fieldErrorsOf,
  isStale,
  labelOf,
  pctLabel,
  plainVendorsError,
  vendorsError,
} from '../format';
import { useBillDetail, useTdsPreview, useVendorsCaps } from '../hooks';
import { ApprovalCard, MoneyRow, StaleBanner, VendorPicker } from '../orders/parts';
import { BILL_EDITABLE, PO_BILLABLE, expectedMatch, poHref } from '../orders/procurement';
import { billAmounts, billBody, billErrors, billFormFrom, emptyBillForm, type BillForm } from './billForm';
import { FileRefLink } from '../FileRefLink';

const TDS_LABEL: Record<TdsSection, string> = {
  NONE: 'No TDS',
  '194C': '194C (contractors)',
  '194J': '194J (professional fees)',
};
const THRESHOLD_TEXT = {
  NONE: 'Below the TDS threshold.',
  SINGLE: 'This bill crosses the single-bill threshold.',
  AGGREGATE: 'The total this financial year crosses the threshold.',
} as const;

/** The value after it has stayed the same for `ms` (live TDS preview while typing). */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/**
 * S7 bill drawer: a new bill (optionally against `presetPoId`), an editable bill (DRAFT, CHANGES_REQUESTED,
 * REJECTED) or the read-only view with Withdraw, Cancel (step-up, not the creator) and the module 13 payment link.
 */
export function BillDrawer({
  billId,
  presetPoId,
  onClose,
  onChanged,
}: {
  billId: number | null;
  presetPoId?: number | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const caps = useVendorsCaps();
  const load = useBillDetail(billId);
  const preset = useLoad(
    () => (!billId && presetPoId ? purchaseOrdersService.detail(presetPoId) : Promise.resolve(null)),
    `${billId ?? ''}|${presetPoId ?? ''}`,
  );
  const bill = load.data;
  const title = billId ? (bill ? `Bill ${bill.billNo ?? bill.vendorInvoiceNo}` : 'Bill') : 'Record a bill';
  let body;
  if (billId && load.error) body = <ErrorState error={plainVendorsError(load.error)} />;
  else if ((billId && (load.loading || !bill)) || (!billId && presetPoId && preset.loading))
    body = <div aria-busy="true" aria-label="Loading" className="skeleton h-48 w-full" />;
  else if (bill && !(BILL_EDITABLE.includes(bill.status) && caps.bills.edit))
    body = <BillView bill={bill} reload={load.reload} onChanged={onChanged} />;
  else
    body = (
      <BillEditor
        key={bill ? `${bill.id}-${bill.version}` : 'new'}
        initial={bill}
        presetPo={preset.data}
        reload={load.reload}
        onSaved={onChanged}
        onClose={onClose}
      />
    );
  return (
    <Drawer open onClose={onClose} title={title} size={640}>
      {body}
    </Drawer>
  );
}

function BillEditor({
  initial,
  presetPo,
  reload,
  onSaved,
  onClose,
}: {
  initial: VendorBillDetail | null;
  presetPo: PurchaseOrder | null;
  reload: () => void;
  onSaved: () => void;
  onClose: () => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const today = todayIST();
  const [form, setForm] = useState<BillForm>(() => {
    if (initial) return billFormFrom(initial);
    const f = emptyBillForm();
    if (presetPo?.vendor)
      return {
        ...f,
        vendorId: presetPo.vendor.id,
        vendorLabel: `${presetPo.vendor.legalName} (${presetPo.vendor.vendorCode})`,
        purchaseOrderId: presetPo.id,
        po: presetPo,
      };
    return f;
  });
  const [saved, setSaved] = useState<VendorBillDetail | null>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadKey, setUploadKey] = useState(0);
  const [dialog, setDialog] = useState<'withdraw' | 'delete' | null>(null);
  const set = <K extends keyof BillForm>(k: K, v: BillForm[K]) => setForm(f => ({ ...f, [k]: v }));

  // PO picker: the vendor's billable orders (all vendors when none is chosen yet).
  const pos = useLoad(
    () =>
      purchaseOrdersService
        .list({ vendorId: form.vendorId ?? undefined, status: PO_BILLABLE, limit: 50 })
        .then(r => r.items),
    form.vendorId,
  );
  const poOptions = [...(pos.data ?? [])];
  if (form.po && !poOptions.some(p => p.id === form.po!.id)) poOptions.unshift(form.po);
  const po = form.po ?? poOptions.find(p => p.id === form.purchaseOrderId) ?? null;

  const a = billAmounts(form);
  const settled = useSettled(
    form.vendorId && a.taxable && a.taxable > 0 && caps.bills.create
      ? JSON.stringify({
          vendorId: form.vendorId,
          taxableValuePaise: a.taxable,
          billDate: form.billDate || undefined,
          tdsSection: form.tdsSection || undefined,
          excludeBillId: saved?.id,
        })
      : null,
  );
  const tds = useTdsPreview(settled ? JSON.parse(settled) : null);
  const suggestion = tds.data?.suggestedTdsPaise ?? saved?.tdsSuggestedPaise ?? null;
  const tdsUsed = a.tds ?? suggestion ?? 0;
  const net = a.total != null ? a.total - tdsUsed : null;

  // The server's match (README 3.4 `match`) wins while the form still shows what was saved; otherwise estimate it.
  const server =
    saved?.match && saved.purchaseOrderId === form.purchaseOrderId && saved.taxableValuePaise === a.taxable
      ? saved.match
      : null;
  const billable = server
    ? server.billableTaxablePaise
    : po
      ? po.receivedValuePaise - po.billedTaxablePaise
      : (saved?.billableTaxablePaise ?? null);
  const match = server
    ? {
        status: (server.variancePaise <= server.tolerancePaise ? 'MATCHED' : 'VARIANCE') as MatchStatus,
        variance: server.variancePaise,
        tolerance: server.tolerancePaise,
      }
    : form.purchaseOrderId && billable != null && a.taxable != null
      ? expectedMatch(a.taxable, billable)
      : null;

  const save = async (): Promise<VendorBillDetail | null> => {
    const errs = billErrors(form, today, suggestion);
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) return null;
    try {
      const body = billBody(form, suggestion);
      let d: VendorBillDetail;
      if (saved) d = await svc.update(saved.id, { ...body, version: saved.version });
      else d = await svc.create({ vendorId: form.vendorId!, ...body });
      setSaved(d);
      return d;
    } catch (e) {
      if (isStale(e)) setStale(true);
      setErrors(fieldErrorsOf(e));
      setServerError(vendorsError(e));
      return null;
    }
  };

  const saveDraft = async () => {
    setBusy('save');
    const d = await save();
    setBusy(null);
    if (!d) return;
    toast.show('Bill saved as draft.');
    onSaved();
  };

  const submit = async () => {
    const pre: Record<string, string> = {};
    if (form.files.length === 0) pre.files = VENDORS_ERROR_TEXT.BILL_COPY_REQUIRED!;
    if (match?.status === 'VARIANCE' && form.varianceReason.trim().length < 10)
      pre.varianceReason = VENDORS_ERROR_TEXT.BILL_VARIANCE_REASON_REQUIRED!;
    if (Object.keys(pre).length) {
      setServerError(null);
      setErrors({ ...billErrors(form, today, suggestion), ...pre });
      return;
    }
    setBusy('submit');
    const d = await save();
    if (!d) {
      setBusy(null);
      return;
    }
    try {
      const r = await svc.submit(d.id, { version: d.version });
      toast.show(r.billNo ? `Approved and posted as ${r.billNo}.` : 'Sent for approval.');
      onSaved();
      onClose();
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setServerError(vendorsError(e));
      onSaved();
    } finally {
      setBusy(null);
    }
  };

  const status = saved?.status;
  const errorList = Object.values(errors);

  return (
    <div>
      {stale && <StaleBanner onReload={reload} />}
      {saved && (
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Chip tone={BILL_STATUS_CHIP[saved.status][1]}>{BILL_STATUS_CHIP[saved.status][0]}</Chip>
          <Chip tone={MATCH_STATUS_CHIP[saved.matchStatus][1]}>
            {MATCH_STATUS_CHIP[saved.matchStatus][0]}
          </Chip>
        </div>
      )}
      {(status === 'REJECTED' || status === 'CHANGES_REQUESTED') && (
        <div className="mb-3">
          <Alert tone="warn">
            {status === 'REJECTED'
              ? 'This bill was rejected. Saving moves it back to draft.'
              : 'Changes were asked for. Edit and submit again.'}
            {saved?.decisionReason ? ` Reason: ${saved.decisionReason}` : ''}
          </Alert>
        </div>
      )}
      {(serverError || errorList.length > 0) && (
        <div className="mb-3" data-testid="validation-summary">
          <Alert tone="bad">{serverError ?? 'Check the fields marked below.'}</Alert>
        </div>
      )}

      <Section title="Vendor and purchase order">
        <VendorPicker
          value={form.vendorId}
          fixed={saved ? form.vendorLabel : undefined}
          error={errors.vendorId}
          onChange={v =>
            setForm(f => ({
              ...f,
              vendorId: v?.id ?? null,
              vendorLabel: v?.label ?? '',
              purchaseOrderId: f.po && f.po.vendor?.id !== v?.id ? null : f.purchaseOrderId,
              po: f.po && f.po.vendor?.id !== v?.id ? null : f.po,
            }))
          }
          hint={!saved && !form.vendorId ? 'Or pick a purchase order below to fill the vendor.' : undefined}
        />
        <Select
          label="Purchase order"
          value={form.purchaseOrderId ? String(form.purchaseOrderId) : ''}
          error={errors.purchaseOrderId}
          onChange={e => {
            const p = poOptions.find(x => x.id === Number(e.target.value)) ?? null;
            setForm(f => ({
              ...f,
              purchaseOrderId: p?.id ?? null,
              po: p,
              ...(p?.vendor && !f.vendorId && !saved
                ? { vendorId: p.vendor.id, vendorLabel: `${p.vendor.legalName} (${p.vendor.vendorCode})` }
                : {}),
            }));
          }}
          options={[
            { value: '', label: 'No purchase order' },
            ...poOptions.map(p => ({
              value: String(p.id),
              label: `${p.poNumber ?? `Order ${p.id}`} · ${p.title} · received ${inr(p.receivedValuePaise)}, billable ${inr(p.receivedValuePaise - p.billedTaxablePaise)}`,
            })),
          ]}
          hint={
            po ? (
              <Link href={poHref(po.id)} className="font-semibold text-navy">
                Open {po.poNumber ?? 'the order'}
              </Link>
            ) : undefined
          }
        />
      </Section>

      <Section title="Invoice">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Input
            label="Vendor invoice no."
            required
            value={form.vendorInvoiceNo}
            maxLength={40}
            error={errors.vendorInvoiceNo}
            onChange={e => set('vendorInvoiceNo', e.target.value)}
          />
          <Input
            label="Invoice date"
            type="date"
            required
            max={today}
            value={form.billDate}
            error={errors.billDate}
            onChange={e => set('billDate', e.target.value)}
          />
          <Input
            label="Due date"
            type="date"
            min={form.billDate || undefined}
            value={form.dueDate}
            error={errors.dueDate}
            onChange={e => set('dueDate', e.target.value)}
            hint="Blank: the vendor's payment terms."
          />
          <Input
            label="Ledger head"
            inputMode="numeric"
            value={form.ledgerAccountCode}
            error={errors.ledgerAccountCode}
            onChange={e => set('ledgerAccountCode', e.target.value)}
            hint="Blank: the order's head, else the vendor category's."
          />
        </div>
        <Textarea
          label="Description"
          value={form.description}
          maxLength={500}
          error={errors.description}
          onChange={e => set('description', e.target.value)}
        />
      </Section>

      <Section title="Amounts">
        <div className="grid gap-x-3 sm:grid-cols-2">
          <Input
            label="Taxable value (₹)"
            required
            inputMode="decimal"
            value={form.taxable}
            error={errors.taxableValuePaise}
            onChange={e => set('taxable', e.target.value)}
          />
          <Input
            label="Round-off (₹)"
            inputMode="decimal"
            value={form.roundOff}
            error={errors.roundOffPaise}
            onChange={e => set('roundOff', e.target.value)}
            hint="Between -0.99 and 0.99."
          />
          <Input
            label="CGST (₹)"
            inputMode="decimal"
            value={form.cgst}
            error={errors.cgstPaise}
            onChange={e => set('cgst', e.target.value)}
          />
          <Input
            label="SGST (₹)"
            inputMode="decimal"
            value={form.sgst}
            error={errors.sgstPaise}
            onChange={e => set('sgst', e.target.value)}
          />
          <Input
            label="IGST (₹)"
            inputMode="decimal"
            value={form.igst}
            error={errors.igstPaise}
            onChange={e => set('igst', e.target.value)}
            hint="Only for a vendor in another state."
          />
        </div>
        <Checkbox
          label="GST input credit can be claimed"
          checked={form.itcEligible}
          onChange={e => set('itcEligible', e.target.checked)}
        />
      </Section>

      {form.purchaseOrderId && (
        <section aria-label="Match" className="glass mb-5 p-4">
          <h3 className="mb-1 text-[14px] font-bold">Match with the order</h3>
          {match && billable != null ? (
            <>
              <dl>
                <MoneyRow label="Billable (received less billed)" paise={billable} />
                <MoneyRow label="Difference" paise={match.variance} />
                <MoneyRow label="Allowed difference" paise={match.tolerance} />
              </dl>
              <p className="mt-1">
                <Chip tone={MATCH_STATUS_CHIP[match.status][1]}>{MATCH_STATUS_CHIP[match.status][0]}</Chip>
              </p>
              {(match.status === 'VARIANCE' || form.varianceReason) && (
                <div className="mt-3">
                  <Textarea
                    label="Reason for the difference"
                    required={match.status === 'VARIANCE'}
                    value={form.varianceReason}
                    maxLength={500}
                    error={errors.varianceReason}
                    onChange={e => set('varianceReason', e.target.value)}
                    hint="10 to 500 characters. The approver sees it."
                  />
                </div>
              )}
              <p className="text-[12.5px] text-muted">
                {server
                  ? 'Checked by the server when the bill was saved.'
                  : 'The server confirms the match when you save.'}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-muted">Enter the taxable value to see the match.</p>
          )}
        </section>
      )}

      <section aria-label="TDS" className="glass mb-5 p-4">
        <h3 className="mb-2 text-[14px] font-bold">TDS</h3>
        <Select
          label="Section"
          value={form.tdsSection}
          onChange={e => set('tdsSection', e.target.value as TdsSection | '')}
          options={[
            { value: '', label: "The vendor's default" },
            ...TDS_SECTIONS.map(s => ({ value: s, label: TDS_LABEL[s] })),
          ]}
        />
        {tds.data && (
          <dl className="mb-3">
            <KV label="Rate">{pctLabel(tds.data.ratePct)}</KV>
            <KV label="Earlier bills this year (taxable)">{inr(tds.data.priorTaxablePaise)}</KV>
            <KV label="TDS already deducted">{inr(tds.data.priorTdsPaise)}</KV>
            <KV label="Suggested TDS">{inr(tds.data.suggestedTdsPaise)}</KV>
          </dl>
        )}
        {tds.data && (
          <p className="mb-3 text-[12.5px] text-muted">{THRESHOLD_TEXT[tds.data.thresholdCrossed]}</p>
        )}
        <Input
          label="TDS to deduct (₹)"
          inputMode="decimal"
          value={form.tds}
          placeholder={suggestion != null ? String(suggestion / 100) : ''}
          error={errors.tdsPaise}
          onChange={e => set('tds', e.target.value)}
          hint="Blank: the suggestion."
        />
        {a.tds != null && suggestion != null && a.tds !== suggestion && (
          <Textarea
            label="Reason for changing TDS"
            required
            value={form.tdsOverrideReason}
            maxLength={500}
            error={errors.tdsOverrideReason}
            onChange={e => set('tdsOverrideReason', e.target.value)}
          />
        )}
        <p className="text-[12.5px] font-semibold text-[#6f4200]">Verify TDS with your CA.</p>
      </section>

      <dl className="mb-5" aria-label="Bill totals">
        <MoneyRow label="Bill total" paise={a.total ?? 0} />
        <MoneyRow label="TDS" paise={tdsUsed} />
        <MoneyRow label="Net payable" paise={net ?? 0} strong />
      </dl>

      <Section title="Bill copy">
        {form.files.length > 0 && (
          <ul aria-label="Attached files" className="mb-2">
            {form.files.map(f => (
              <li key={f.id} className="flex items-center justify-between gap-2 py-1 text-[13.5px]">
                {f.name ?? `File ${f.id}`}
                <Button
                  size="xs"
                  variant="ghost"
                  aria-label={`Remove ${f.name ?? `file ${f.id}`}`}
                  onClick={() =>
                    set(
                      'files',
                      form.files.filter(x => x.id !== f.id),
                    )
                  }
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        {form.files.length < 5 && (
          <FileField
            key={uploadKey}
            label="Upload the bill"
            purpose="VENDOR_INVOICE"
            accept={VENDOR_INVOICE_ACCEPT}
            maxBytes={VENDOR_INVOICE_MAX_BYTES}
            camera
            onBusyChange={setUploading}
            onChange={id => {
              if (!id) return;
              setForm(f => ({
                ...f,
                files: [
                  ...f.files,
                  { id, name: `Upload ${f.files.length + 1}`, mimeType: null, sizeBytes: null },
                ],
              }));
              setUploadKey(k => k + 1);
            }}
            hint="PDF or photo, up to 10 MB. Needed before submitting."
          />
        )}
        {errors.files && (
          <p role="alert" className="-mt-2 mb-3 text-[12.5px] font-medium text-bad">
            {errors.files}
          </p>
        )}
      </Section>

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-4">
        {saved && (status === 'DRAFT' || status === 'REJECTED') && !saved.billNo && (
          <Button variant="danger-soft" onClick={() => setDialog('delete')}>
            Delete
          </Button>
        )}
        {saved && status === 'CHANGES_REQUESTED' && (
          <Button variant="glass" onClick={() => setDialog('withdraw')}>
            Withdraw
          </Button>
        )}
        <Button variant="glass" loading={busy === 'save'} disabled={!!busy || uploading} onClick={saveDraft}>
          Save draft
        </Button>
        {caps.bills.submit && (
          <Button loading={busy === 'submit'} disabled={!!busy || uploading} onClick={submit}>
            Submit for approval
          </Button>
        )}
      </div>

      {saved && (
        <>
          <ConfirmReason
            open={dialog === 'withdraw'}
            title="Withdraw from approval"
            description="The approval request is cancelled and the bill goes back to draft."
            confirmLabel="Withdraw"
            variant="primary"
            minLength={5}
            maxLength={500}
            onCancel={() => setDialog(null)}
            onConfirm={async reason => {
              try {
                await svc.withdraw(saved.id, { reason, version: saved.version });
                toast.show('Withdrawn. The bill is a draft again.');
                setDialog(null);
                onSaved();
                reload();
              } catch (e) {
                setDialog(null);
                if (isStale(e)) setStale(true);
                else setServerError(vendorsError(e));
              }
            }}
          />
          <Modal
            open={dialog === 'delete'}
            onClose={() => setDialog(null)}
            title="Delete this bill?"
            description="The draft is removed and its files are unlinked."
            footer={
              <>
                <Button variant="ghost" onClick={() => setDialog(null)}>
                  Keep it
                </Button>
                <Button
                  variant="danger"
                  onClick={async () => {
                    try {
                      await svc.remove(saved.id, { version: saved.version });
                      toast.show('Bill deleted.');
                      onSaved();
                      onClose();
                    } catch (e) {
                      setDialog(null);
                      if (isStale(e)) setStale(true);
                      else setServerError(vendorsError(e));
                    }
                  }}
                >
                  Delete
                </Button>
              </>
            }
          >
            <p className="text-[14px]">Invoice {saved.vendorInvoiceNo}</p>
          </Modal>
        </>
      )}
    </div>
  );
}

/** Read-only bill (S7) with Withdraw, Cancel and the module 13 payment hand-off. */
function BillView({
  bill,
  reload,
  onChanged,
}: {
  bill: VendorBillDetail;
  reload: () => void;
  onChanged: () => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const { me } = useMe(false);
  const canPay = usePermission(PERMISSIONS.finance.expenses.create);
  const handoff = useFeature(VENDORS_FEATURE.paymentHandoff);
  const [dialog, setDialog] = useState<'withdraw' | 'cancel' | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [label, tone] = BILL_STATUS_CHIP[bill.status];
  const [mLabel, mTone] = MATCH_STATUS_CHIP[bill.matchStatus];
  const isCreator = !!me && bill.createdBy?.id === me.user.id;
  const payable =
    (bill.status === 'APPROVED' || bill.status === 'PARTIALLY_PAID') && bill.outstandingPaise > 0;

  const act = (fn: (reason: string) => Promise<string>) => async (reason: string) => {
    try {
      toast.show(await fn(reason));
      setDialog(null);
      onChanged();
      reload();
    } catch (e) {
      setDialog(null);
      if (isStale(e)) setStale(true);
      else setError(vendorsError(e));
    }
  };

  return (
    <div>
      {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        <Chip tone={mTone}>{mLabel}</Chip>
      </div>
      {bill.status === 'CANCELLED' && (
        <div className="mb-3">
          <Alert tone="info">
            Cancelled {shortDate(bill.cancelledAt)}
            {bill.cancelledBy ? ` by ${bill.cancelledBy.name}` : ''}
            {bill.cancelReason ? `: ${bill.cancelReason}` : '.'}
          </Alert>
        </div>
      )}
      <ApprovalCard
        approval={bill.approval}
        requestId={bill.approvalRequestId}
        type="VENDOR_BILL"
        decisionReason={bill.decisionReason}
      />
      <Section title="Bill">
        <dl>
          <KV label="Vendor">{bill.vendor?.legalName ?? '-'}</KV>
          <KV label="Vendor invoice">{bill.vendorInvoiceNo}</KV>
          <KV label="Invoice date">{shortDate(bill.billDate)}</KV>
          <KV label="Due">{shortDate(bill.dueDate)}</KV>
          {bill.poNumber && bill.purchaseOrderId && (
            <KV label="Purchase order">
              <Link href={poHref(bill.purchaseOrderId)} className="text-navy">
                {bill.poNumber}
              </Link>
            </KV>
          )}
          <KV label="Ledger head">{bill.ledgerAccountCode || '-'}</KV>
          {bill.journal && <KV label="Journal">{bill.journal.voucherNo}</KV>}
          {bill.postedOn && <KV label="Posted on">{shortDate(bill.postedOn)}</KV>}
          {bill.contract && (
            <KV label="Contract">
              {bill.contract.title}
              {bill.contract.status !== 'ACTIVE' ? ` (${labelOf(bill.contract.status)})` : ''}
            </KV>
          )}
          {bill.createdBy && <KV label="Recorded by">{bill.createdBy.name}</KV>}
        </dl>
        {bill.description && <p className="mt-2 text-[13.5px]">{bill.description}</p>}
      </Section>
      <Section title="Amounts">
        <dl>
          <MoneyRow label="Taxable value" paise={bill.taxableValuePaise} />
          {bill.igstPaise > 0 ? (
            <MoneyRow label="IGST" paise={bill.igstPaise} />
          ) : (
            <>
              <MoneyRow label="CGST" paise={bill.cgstPaise} />
              <MoneyRow label="SGST" paise={bill.sgstPaise} />
            </>
          )}
          {bill.roundOffPaise !== 0 && <MoneyRow label="Round-off" paise={bill.roundOffPaise} />}
          <MoneyRow label="Bill total" paise={bill.totalPaise} />
          <MoneyRow
            label={`TDS ${bill.tdsSection === 'NONE' ? '' : bill.tdsSection}`.trim()}
            paise={bill.tdsPaise}
          />
          <MoneyRow label="Net payable" paise={bill.netPayablePaise} strong />
          <MoneyRow label="Paid" paise={bill.paidPaise} />
          <MoneyRow label="Outstanding" paise={bill.outstandingPaise} strong />
        </dl>
        {bill.tdsOverrideReason && (
          <p className="mt-1 text-[13px] text-muted">TDS changed: {bill.tdsOverrideReason}</p>
        )}
        {bill.tdsBreakdown && (
          <p className="mt-1 text-[12.5px] text-muted">
            {pctLabel(bill.tdsBreakdown.ratePct)} under {bill.tdsBreakdown.section}; earlier bills this year{' '}
            {inr(bill.tdsBreakdown.priorTaxablePaise)}. Verify TDS with your CA.
          </p>
        )}
      </Section>
      {bill.purchaseOrderId && (
        <Section title="Match">
          <dl>
            {bill.billableTaxablePaise != null && (
              <MoneyRow label="Billable on the order" paise={bill.billableTaxablePaise} />
            )}
            {bill.billableTaxablePaise != null && (
              <MoneyRow label="Difference" paise={bill.taxableValuePaise - bill.billableTaxablePaise} />
            )}
          </dl>
          {bill.varianceReason && <p className="mt-1 text-[13px]">Reason: {bill.varianceReason}</p>}
        </Section>
      )}
      {bill.payments.length > 0 && (
        <Section title="Payments">
          <ul aria-label="Payments">
            {bill.payments.map(p => (
              <li key={p.expenseId} className="flex justify-between py-1 text-[13.5px]">
                <span>
                  Expense {p.expenseId} · {shortDate(p.at)}
                </span>
                <span>{inr(p.amountPaise)}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {bill.files.length > 0 && (
        <Section title="Bill copy">
          <ul className="text-[13.5px]">
            {bill.files.map(f => (
              <li key={f.id}>
                <FileRefLink file={f} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--line)] pt-4">
        {bill.status === 'PENDING_APPROVAL' && caps.bills.edit && (
          <Button variant="glass" onClick={() => setDialog('withdraw')}>
            Withdraw
          </Button>
        )}
        {bill.status === 'APPROVED' && bill.paidPaise === 0 && caps.bills.cancel && !isCreator && (
          <Button variant="danger-soft" onClick={() => setDialog('cancel')}>
            Cancel bill
          </Button>
        )}
        {payable && canPay && handoff && (
          <Link
            href={`/admin/accounts/expenses?vendorBillId=${bill.id}`}
            className={buttonClasses('primary', 'md')}
          >
            Record payment
          </Link>
        )}
      </div>
      {payable && (
        <p className="mt-2 text-right text-[12.5px] text-muted">
          {canPay && handoff
            ? 'Payment is recorded in Accounts as a vendor bill expense.'
            : 'The treasurer pays this bill from Accounts.'}
        </p>
      )}
      {bill.status === 'APPROVED' && bill.paidPaise === 0 && caps.bills.cancel && isCreator && (
        <p className="mt-1 text-right text-[12.5px] text-muted">
          Someone other than the person who recorded it must cancel it.
        </p>
      )}

      <ConfirmReason
        open={dialog === 'withdraw'}
        title="Withdraw from approval"
        description="The approval request is cancelled and the bill goes back to draft."
        confirmLabel="Withdraw"
        variant="primary"
        minLength={5}
        maxLength={500}
        onCancel={() => setDialog(null)}
        onConfirm={act(async reason => {
          await svc.withdraw(bill.id, { reason, version: bill.version });
          return 'Withdrawn. The bill is a draft again.';
        })}
      />
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel this bill"
        description="The journal entry is reversed and the bill number stays used. You will be asked to confirm it is you."
        confirmLabel="Cancel bill"
        minLength={10}
        maxLength={500}
        onCancel={() => setDialog(null)}
        onConfirm={act(async reason => {
          const r = await svc.cancel(bill.id, { reason, version: bill.version });
          return r.reversalVoucherNo ? `Bill cancelled. Reversal ${r.reversalVoucherNo}.` : 'Bill cancelled.';
        })}
      />
    </div>
  );
}
