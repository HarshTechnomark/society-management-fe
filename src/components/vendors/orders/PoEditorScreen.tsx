'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { ErrorState } from '@/components/common/ErrorState';
import { FileField } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { purchaseOrdersService as svc } from '@/services/vendors.purchaseOrders';
import {
  GST_RATES,
  LINE_ITEM_TYPES,
  ORDER_TYPES,
  UOMS,
  type GstRate,
  type LineItemType,
  type OrderType,
  type PurchaseOrderDetail,
  type Uom,
} from '@/types/vendors';
import {
  PO_STATUS_CHIP,
  UOM_LABEL,
  VENDOR_DOC_ACCEPT,
  VENDOR_DOC_MAX_BYTES,
  fieldErrorsOf,
  fieldLabel,
  isStale,
  pctLabel,
  plainVendorsError,
  vendorsError,
  warningText,
} from '../format';
import { usePoDetail, useVendorOptionList, useVendorsCaps, useVendorsMeta } from '../hooks';
import {
  emptyLine,
  emptyPoForm,
  emptyQuote,
  DEFAULT_QUOTE_RULES,
  justificationNeeded,
  liveTotals,
  lowestQuoteNo,
  poBody,
  poErrors,
  poFormFrom,
  submitErrors,
  type LineRow,
  type PoForm,
  type QuoteRow,
} from './poForm';
import { ORDER_TYPE_LABEL, PO_EDITABLE, poHref } from './procurement';
import { MoneyRow, StaleBanner, VendorPicker, cannotChargeGst } from './parts';

const LIST = '/admin/vendors?tab=purchase-orders';
const ITEM_LABEL: Record<LineItemType, string> = { GOODS: 'Goods', SERVICE: 'Service' };

/**
 * S5 purchase order editor (`/admin/vendors/purchase-orders/new`, `/:id/edit`): vendor picker (ACTIVE only), lines
 * grid with live CGST / SGST or IGST totals (BR-21-21), quotations panel with the lowest highlighted and the
 * justification box when needed (BR-21-24), Save draft and Submit for approval. The server's amounts win on save.
 */
export function PoEditorScreen({ poId }: { poId?: number }) {
  const load = usePoDetail(poId ?? null);
  if (!poId) return <Editor initial={null} />;
  if (load.error)
    return (
      <Page>
        <ErrorState error={plainVendorsError(load.error)} />
      </Page>
    );
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  return <Editor key={`${load.data.id}-${load.data.version}`} initial={load.data} />;
}

const NO_GST_HINT =
  'This vendor is not registered for GST (or pays composition tax), so every line has GST 0 %.';

function Editor({ initial }: { initial: PurchaseOrderDetail | null }) {
  const caps = useVendorsCaps();
  const router = useRouter();
  const toast = useToast();
  const [form, setForm] = useState<PoForm>(() => (initial ? poFormFrom(initial) : emptyPoForm()));
  const [saved, setSaved] = useState<PurchaseOrderDetail | null>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState<'save' | 'submit' | null>(null);
  const withQuotes = caps.po.quotations;
  const meta = useVendorsMeta();
  const [vendorState, setVendorState] = useState<string | null>(null);
  const societyState = meta.data?.societyStateCode ?? null;
  // Before the first save: vendor state ≠ society state (GET /vendors/meta) means IGST; the server confirms on save.
  const guessedInterState = !!vendorState && !!societyState && vendorState !== societyState;
  const interState = saved ? saved.isInterState : guessedInterState;
  const rules = meta.data?.settings ?? DEFAULT_QUOTE_RULES;
  const totals = liveTotals(form.lines, interState);
  const today = todayIST();
  const canSave = saved ? caps.po.edit : caps.po.create;
  // A saved draft keeps its vendor: read its GST registration from the picker list (D1) for the GST rule.
  const savedVendors = useVendorOptionList(!!saved, true);
  const savedVendor = saved ? savedVendors.data?.find(v => v.id === form.vendorId) : undefined;
  const noGst = form.noGstin || cannotChargeGst(savedVendor?.gstRegistrationType);
  /** The form as checked: the GST rule follows the vendor, picked now or kept from the draft. */
  const checked = (): PoForm => ({ ...form, noGstin: noGst });

  if (saved && !PO_EDITABLE.includes(saved.status))
    return (
      <Page>
        <PageHead title={`Purchase order ${saved.poNumber ?? saved.id}`} />
        <Alert tone="warn">
          This purchase order is {PO_STATUS_CHIP[saved.status][0].toLowerCase()} and can no longer be edited.{' '}
          <Link href={poHref(saved.id)} className="font-semibold underline">
            Open it
          </Link>
        </Alert>
      </Page>
    );

  const set = <K extends keyof PoForm>(k: K, v: PoForm[K]) => setForm(f => ({ ...f, [k]: v }));
  const setLine = (i: number, patch: Partial<LineRow>) =>
    setForm(f => ({ ...f, lines: f.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));
  const setQuote = (i: number, patch: Partial<QuoteRow>) =>
    setForm(f => ({ ...f, quotations: f.quotations.map((q, j) => (j === i ? { ...q, ...patch } : q)) }));

  const save = async (): Promise<PurchaseOrderDetail | null> => {
    const errs = poErrors(checked(), withQuotes, today);
    setErrors(errs);
    setServerError(null);
    if (Object.keys(errs).length) return null;
    try {
      const body = poBody(form, withQuotes);
      const d = saved
        ? await svc.update(saved.id, { ...body, version: saved.version })
        : await svc.create(body);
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
    toast.show('Draft saved.');
    if (!saved) router.replace(`${poHref(d.id)}/edit`);
  };

  const submit = async () => {
    const extra = submitErrors(form, totals.total, withQuotes, rules);
    if (Object.keys(extra).length) {
      setServerError(null);
      setErrors({ ...poErrors(checked(), withQuotes, today), ...extra });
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
      toast.show(
        r.status === 'APPROVED' ? `Approved as ${r.poNumber ?? 'a purchase order'}.` : 'Sent for approval.',
      );
      r.warnings.forEach(w => toast.show(warningText(w), 'error'));
      router.push(poHref(d.id));
    } catch (e) {
      setErrors(fieldErrorsOf(e));
      setServerError(vendorsError(e));
      // The draft is saved even when the submit is refused.
      if (!saved) router.replace(`${poHref(d.id)}/edit`);
    } finally {
      setBusy(null);
    }
  };

  const errorList = Object.entries(errors);
  const need = withQuotes ? justificationNeeded(form, totals.total, rules) : null;
  const lowestNo = lowestQuoteNo(form.quotations);

  return (
    <Page>
      <PageHead
        title={saved ? `Edit ${saved.poNumber ?? 'draft purchase order'}` : 'New purchase order'}
        sub="The server works out every amount when you save."
        actions={
          <Link href={saved ? poHref(saved.id) : LIST} className="text-[14px] font-semibold text-navy">
            {saved ? 'Back to the order' : 'Back to purchase orders'}
          </Link>
        }
      />
      {stale && <StaleBanner onReload={() => router.refresh()} />}
      {(saved?.status === 'REJECTED' || saved?.status === 'CHANGES_REQUESTED') && (
        <div className="mb-3">
          <Alert tone="warn">
            {saved.status === 'REJECTED'
              ? 'This order was rejected. Saving moves it back to draft.'
              : 'Changes were asked for. Edit and submit again.'}
            {saved.decisionReason ? ` Reason: ${saved.decisionReason}` : ''}
          </Alert>
        </div>
      )}
      {(serverError || errorList.length > 0) && (
        <div className="mb-4" data-testid="validation-summary">
          <Alert tone="bad">
            {serverError ?? 'Check these fields:'}
            {!serverError && (
              <ul className="mt-1 list-disc pl-5">
                {errorList.map(([k, m]) => (
                  <li key={k}>
                    {fieldLabel(k)}: {m}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        </div>
      )}

      <Card title="Order" className="mb-4">
        <div className="grid gap-x-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <VendorPicker
              value={form.vendorId}
              fixed={saved ? form.vendorLabel : undefined}
              error={errors.vendorId}
              onChange={v => {
                setVendorState(v?.stateCode ?? null);
                setForm(f => ({
                  ...f,
                  vendorId: v?.id ?? null,
                  vendorLabel: v?.label ?? '',
                  noGstin: !!v && v.noGst,
                  lines:
                    v && v.noGst ? f.lines.map(l => ({ ...l, gstRatePct: '0.0000' as GstRate })) : f.lines,
                }));
              }}
              hint={noGst ? NO_GST_HINT : undefined}
            />
          </div>
          <Input
            label="Title"
            required
            value={form.title}
            maxLength={150}
            error={errors.title}
            onChange={e => set('title', e.target.value)}
            placeholder="Pump seal replacement, Tower B sump"
          />
          <Select
            label="Order type"
            value={form.orderType}
            onChange={e => set('orderType', e.target.value as OrderType)}
            options={ORDER_TYPES.map(t => ({ value: t, label: ORDER_TYPE_LABEL[t] }))}
            hint={
              form.orderType === 'GOODS' ? undefined : 'Receipts of service and works orders need a photo.'
            }
          />
          <Input
            label="Expected delivery"
            type="date"
            min={today}
            value={form.expectedDeliveryDate}
            error={errors.expectedDeliveryDate}
            onChange={e => set('expectedDeliveryDate', e.target.value)}
          />
          <Input
            label="Ledger head"
            inputMode="numeric"
            value={form.ledgerAccountCode}
            error={errors.ledgerAccountCode}
            onChange={e => set('ledgerAccountCode', e.target.value)}
            hint="Optional. An expense code such as 5320 (plumbing repairs)."
          />
          <div className="sm:col-span-2">
            <Textarea
              label="Description"
              value={form.description}
              maxLength={2000}
              error={errors.description}
              onChange={e => set('description', e.target.value)}
            />
            <Textarea
              label="Terms"
              value={form.terms}
              maxLength={2000}
              error={errors.terms}
              onChange={e => set('terms', e.target.value)}
            />
          </div>
        </div>
      </Card>

      <Card
        title="Lines"
        sub="1 to 50 lines. GST is split as CGST and SGST within the state, IGST across states."
        className="mb-4"
      >
        {form.lines.map((l, i) => {
          const amt = totals.rows[i];
          const fe = (k: string) => errors[`lines.${i}.${k}`];
          return (
            <fieldset key={l.key} aria-label={`Line ${i + 1}`} className="mb-3 rounded-2xl bg-white/40 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[13px] font-bold">Line {i + 1}</span>
                {form.lines.length > 1 && (
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={`Remove line ${i + 1}`}
                    onClick={() =>
                      set(
                        'lines',
                        form.lines.filter((_, j) => j !== i),
                      )
                    }
                  >
                    Remove
                  </Button>
                )}
              </div>
              <div className="grid gap-x-3 sm:grid-cols-6">
                <div className="sm:col-span-4">
                  <Input
                    label="Description"
                    required
                    value={l.description}
                    maxLength={300}
                    error={fe('description')}
                    onChange={e => setLine(i, { description: e.target.value })}
                  />
                </div>
                <Select
                  label="Item"
                  value={l.itemType}
                  onChange={e => setLine(i, { itemType: e.target.value as LineItemType })}
                  options={LINE_ITEM_TYPES.map(t => ({ value: t, label: ITEM_LABEL[t] }))}
                />
                <Input
                  label="HSN / SAC"
                  inputMode="numeric"
                  value={l.hsnSac}
                  error={fe('hsnSac')}
                  onChange={e => setLine(i, { hsnSac: e.target.value })}
                />
                <Input
                  label="Quantity"
                  inputMode="decimal"
                  required
                  value={l.qty}
                  error={fe('quantityMilli')}
                  onChange={e => setLine(i, { qty: e.target.value })}
                />
                <Select
                  label="Unit"
                  value={l.uom}
                  onChange={e => setLine(i, { uom: e.target.value as Uom })}
                  options={UOMS.map(u => ({ value: u, label: UOM_LABEL[u] }))}
                />
                <Input
                  label="Rate (₹)"
                  inputMode="decimal"
                  required
                  value={l.rate}
                  error={fe('ratePaise')}
                  onChange={e => setLine(i, { rate: e.target.value })}
                />
                <Select
                  label="GST"
                  value={l.gstRatePct}
                  error={fe('gstRatePct')}
                  hint={noGst && Number(l.gstRatePct) === 0 ? 'No GST for this vendor' : undefined}
                  onChange={e => setLine(i, { gstRatePct: e.target.value as GstRate })}
                  options={GST_RATES.map(r => ({ value: r, label: pctLabel(r) }))}
                />
                <div
                  className="self-center text-right text-[13.5px] sm:col-span-2"
                  data-testid={`line-${i + 1}-total`}
                >
                  {amt ? (
                    <>
                      <span className="block text-muted">Taxable {inr(amt.taxable)}</span>
                      <span className="block font-bold">{inr(amt.total)}</span>
                    </>
                  ) : (
                    <span className="text-muted">-</span>
                  )}
                </div>
              </div>
            </fieldset>
          );
        })}
        {errors.lines && <p className="mb-2 text-[13px] font-medium text-bad">{errors.lines}</p>}
        <Button
          size="sm"
          variant="glass"
          disabled={form.lines.length >= 50}
          onClick={() => set('lines', [...form.lines, emptyLine(noGst ? '0.0000' : '18.0000')])}
        >
          Add line
        </Button>
        <dl className="mt-4 border-t border-[var(--line)] pt-3" aria-label="Totals">
          <MoneyRow label="Taxable value" paise={totals.subtotal} />
          {interState ? (
            <MoneyRow label="IGST" paise={totals.igst} />
          ) : (
            <>
              <MoneyRow label="CGST" paise={totals.cgst} />
              <MoneyRow label="SGST" paise={totals.sgst} />
            </>
          )}
          <MoneyRow label="Total" paise={totals.total} strong />
        </dl>
        {!saved && (
          <p className="mt-1 text-[12.5px] text-muted">
            {vendorState && societyState
              ? guessedInterState
                ? 'The vendor is in another state, so IGST applies'
                : 'The vendor is in the same state, so CGST and SGST apply'
              : 'Shown as within the state'}
            ; the server confirms the split on save.
          </p>
        )}
      </Card>

      {withQuotes && (
        <Card
          title="Quotations"
          sub={`Up to 5. For orders of ${inr(rules.quotationsRequiredAbovePaise)} or more, attach ${rules.minQuotations} quotations or explain why.`}
          className="mb-4"
        >
          {form.quotations.length === 0 && (
            <p className="mb-3 text-[13.5px] text-muted">No quotations attached.</p>
          )}
          {form.quotations.map((q, i) => {
            const no = i + 1;
            const fe = (k: string) => errors[`quotations.${i}.${k}`];
            return (
              <fieldset
                key={q.key}
                aria-label={`Quotation ${no}`}
                className="mb-3 rounded-2xl bg-white/40 p-3"
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-[13px] font-bold">
                    Quotation {no}
                    {lowestNo === no && <Chip tone="ok">Lowest</Chip>}
                  </span>
                  <span className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <input
                        type="radio"
                        name="selected-quotation"
                        checked={form.selectedQuotationNo === no}
                        onChange={() => set('selectedQuotationNo', no)}
                        aria-label={`Select quotation ${no}`}
                      />
                      Selected
                    </label>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label={`Remove quotation ${no}`}
                      onClick={() =>
                        setForm(f => {
                          const sel = f.selectedQuotationNo;
                          return {
                            ...f,
                            quotations: f.quotations.filter((_, j) => j !== i),
                            selectedQuotationNo: sel === no ? null : sel && sel > no ? sel - 1 : sel,
                          };
                        })
                      }
                    >
                      Remove
                    </Button>
                  </span>
                </div>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <Input
                    label="Quoted by"
                    required
                    value={q.vendorName}
                    error={fe('vendorName')}
                    onChange={e => setQuote(i, { vendorName: e.target.value, vendorId: null })}
                    hint={
                      form.vendorId && q.vendorId !== form.vendorId ? (
                        <button
                          type="button"
                          className="font-semibold text-navy"
                          onClick={() =>
                            setQuote(i, {
                              vendorId: form.vendorId,
                              vendorName: form.vendorLabel.replace(/ \([^)]*\)$/, ''),
                            })
                          }
                        >
                          Use the order&apos;s vendor
                        </button>
                      ) : undefined
                    }
                  />
                  <Input
                    label="Amount (₹)"
                    inputMode="decimal"
                    required
                    value={q.amount}
                    error={fe('amountPaise')}
                    onChange={e => setQuote(i, { amount: e.target.value })}
                  />
                  <Input
                    label="Valid until"
                    type="date"
                    value={q.validUntil}
                    onChange={e => setQuote(i, { validUntil: e.target.value })}
                  />
                  <Input
                    label="Note"
                    value={q.note}
                    maxLength={300}
                    error={fe('note')}
                    onChange={e => setQuote(i, { note: e.target.value })}
                  />
                </div>
                {q.fileId ? (
                  <p className="text-[12.5px] text-[#14583a]">Quotation copy attached.</p>
                ) : (
                  <FileField
                    label="Quotation copy"
                    purpose="VENDOR_DOCUMENT"
                    accept={VENDOR_DOC_ACCEPT}
                    maxBytes={VENDOR_DOC_MAX_BYTES}
                    onChange={id => setQuote(i, { fileId: id })}
                  />
                )}
              </fieldset>
            );
          })}
          {errors.selectedQuotationNo && (
            <p className="mb-2 text-[13px] font-medium text-bad">{errors.selectedQuotationNo}</p>
          )}
          {errors.quotations && <p className="mb-2 text-[13px] font-medium text-bad">{errors.quotations}</p>}
          <Button
            size="sm"
            variant="glass"
            disabled={form.quotations.length >= 5}
            onClick={() =>
              setForm(f => ({
                ...f,
                quotations: [...f.quotations, emptyQuote()],
                selectedQuotationNo: f.selectedQuotationNo ?? (f.quotations.length === 0 ? 1 : null),
              }))
            }
          >
            Add quotation
          </Button>
          {(need || form.quotationJustification) && (
            <div className="mt-4">
              <Textarea
                label="Justification"
                value={form.quotationJustification}
                maxLength={1000}
                error={errors.quotationJustification}
                onChange={e => set('quotationJustification', e.target.value)}
                hint={
                  need === 'NOT_LOWEST'
                    ? 'The selected quotation is not the lowest. Explain why (10 to 1,000 characters).'
                    : need === 'TOO_FEW'
                      ? `Fewer than ${rules.minQuotations} quotations. Explain why (10 to 1,000 characters).`
                      : '10 to 1,000 characters.'
                }
              />
            </div>
          )}
        </Card>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        {canSave && (
          <Button variant="glass" loading={busy === 'save'} disabled={!!busy} onClick={saveDraft}>
            Save draft
          </Button>
        )}
        {canSave && caps.po.submit && (
          <Button loading={busy === 'submit'} disabled={!!busy} onClick={submit}>
            Submit for approval
          </Button>
        )}
      </div>
      {canSave && !caps.po.submit && (
        <p className="mt-2 text-right text-[12.5px] text-muted">
          Sending purchase orders for approval is not part of your plan or role.
        </p>
      )}
      {!canSave && (
        <p className="mt-2 text-right text-[12.5px] text-muted">You can view this order but not change it.</p>
      )}
    </Page>
  );
}
