'use client';
/**
 * Part B screen pieces shared by purchase orders and bills: the ACTIVE vendor picker, the module 14 approval card,
 * the stale-version banner and the money summary rows.
 */
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { approvalHref } from '@/components/approvals/links';
import { STATUS_LABEL, STATUS_TONE } from '@/components/approvals/format';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip, type Tone } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { inr, shortDate } from '@/lib/money';
import type { ApprovalStatus, VendorOption } from '@/types/vendors';
import { vendorsError } from '../format';
import { useVendorOptionList } from '../hooks';

export interface PickedVendor {
  id: number;
  label: string;
  /** GST registration UNREGISTERED: the vendor has no GSTIN, so lines carry GST 0 %. */
  unregistered: boolean;
  /** UNREGISTERED or COMPOSITION: the vendor cannot charge GST (BR-21-22), every line must be 0 %. */
  noGst: boolean;
  /** Two-digit GST state code, null when the vendor record has none. */
  stateCode: string | null;
}

/** BR-21-22: UNREGISTERED and COMPOSITION vendors cannot charge GST (`422 GST_NOT_ALLOWED`). */
export const cannotChargeGst = (t: VendorOption['gstRegistrationType'] | null | undefined) =>
  t === 'UNREGISTERED' || t === 'COMPOSITION';

const optionLabel = (v: VendorOption) => `${v.legalName} (${v.vendorCode})`;
const matches = (v: VendorOption, q: string) => {
  const t = q.toLowerCase();
  return [v.legalName, v.tradeName ?? '', v.vendorCode].some(x => x.toLowerCase().includes(t));
};

/**
 * Pick an ACTIVE vendor from `GET /vendors/options` (D1), which PO and asset viewers may read (Accountants hold
 * no `vendors.vendors.view`). The search filters the list on the device. `fixed` shows a vendor that cannot
 * change any more (an existing draft keeps its vendor).
 */
export function VendorPicker({
  value,
  onChange,
  error,
  fixed,
  hint,
}: {
  value: number | null;
  onChange: (v: PickedVendor | null) => void;
  error?: string | null;
  fixed?: string;
  hint?: ReactNode;
}) {
  const [q, setQ] = useState('');
  const load = useVendorOptionList(!fixed);
  if (fixed) return <Input label="Vendor" value={fixed} readOnly hint={hint} />;
  const query = q.trim().length >= 2 ? q.trim() : '';
  const all: VendorOption[] = load.data ?? [];
  const found = query ? all.filter(v => v.id === value || matches(v, query)) : all;
  return (
    <div>
      <Input
        label="Search vendor"
        type="search"
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="Name or code"
        hint="Only active vendors are listed."
      />
      <Select
        label="Vendor"
        required
        value={value ? String(value) : ''}
        error={error ?? (load.error ? vendorsError(load.error) : null)}
        hint={hint}
        onChange={e => {
          const v = all.find(x => x.id === Number(e.target.value));
          onChange(
            v
              ? {
                  id: v.id,
                  label: optionLabel(v),
                  unregistered: v.gstRegistrationType === 'UNREGISTERED',
                  noGst: cannotChargeGst(v.gstRegistrationType),
                  stateCode: v.stateCode,
                }
              : null,
          );
        }}
        options={[
          {
            value: '',
            label: load.loading
              ? 'Loading vendors...'
              : found.length
                ? 'Choose a vendor'
                : 'No active vendor found',
          },
          ...found.map(v => ({ value: String(v.id), label: optionLabel(v) })),
        ]}
      />
    </div>
  );
}

/** Module 14 approval card (S6, S7): status, current step, decision reason and a link to the request. */
export function ApprovalCard({
  approval,
  requestId,
  type,
  decisionReason,
}: {
  approval: ApprovalStatus | null;
  requestId: number | null;
  type: 'PURCHASE_ORDER' | 'VENDOR_BILL';
  decisionReason: string | null;
}) {
  if (!approval && !requestId) return null;
  const status = approval?.status ?? 'PENDING';
  const tone = (STATUS_TONE as Record<string, Tone>)[status] ?? 'neutral';
  return (
    <section aria-label="Approval" className="glass mb-4 p-4">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[14px] font-bold">Approval</h3>
        <Chip tone={tone}>{STATUS_LABEL[status] ?? status}</Chip>
      </div>
      {approval?.currentStep && (
        <p className="text-[13px] text-muted">Waiting with: {approval.currentStep}</p>
      )}
      {approval?.decidedAt && (
        <p className="text-[13px] text-muted">Decided {shortDate(approval.decidedAt)}</p>
      )}
      {decisionReason && <p className="mt-1 text-[13.5px]">&ldquo;{decisionReason}&rdquo;</p>}
      <Link
        href={approvalHref(approval?.requestId ?? requestId, type)}
        className="mt-2 inline-block text-[13px] font-semibold text-navy"
      >
        Open the approval request
      </Link>
    </section>
  );
}

/** Shown after `409 STALE_VERSION`: someone else changed the record. */
export function StaleBanner({ onReload }: { onReload: () => void }) {
  return (
    <div className="mb-3">
      <Alert tone="warn">
        Someone else changed this just now.{' '}
        <Button size="xs" variant="glass" onClick={onReload}>
          Reload
        </Button>
      </Alert>
    </div>
  );
}

/** One label / amount row of a totals block. */
export function MoneyRow({ label, paise, strong }: { label: string; paise: number; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-1 text-[14px] ${strong ? 'font-bold' : ''}`}>
      <dt className={strong ? '' : 'text-muted'}>{label}</dt>
      <dd>{inr(paise)}</dd>
    </div>
  );
}
