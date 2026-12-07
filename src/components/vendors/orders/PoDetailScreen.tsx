'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { ErrorState } from '@/components/common/ErrorState';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { KV } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button, buttonClasses } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { ApiError } from '@/lib/apiClient';
import { inr, shortDate } from '@/lib/money';
import { purchaseOrdersService as svc } from '@/services/vendors.purchaseOrders';
import type { PoStatus, PurchaseOrderDetail } from '@/types/vendors';
import {
  BILL_STATUS_CHIP,
  PO_STATUS_CHIP,
  PO_TIMELINE,
  UOM_LABEL,
  isPlanError,
  isStale,
  milliText,
  pctLabel,
  plainVendorsError,
  vendorsError,
  warningText,
} from '../format';
import { usePoDetail, useVendorsCaps } from '../hooks';
import { ApprovalCard, MoneyRow, StaleBanner } from './parts';
import { ORDER_TYPE_LABEL, PO_BILLABLE, PO_EDITABLE, billHref, poHref } from './procurement';
import { ReceiptSheet } from './ReceiptSheet';
import { FileRefLink } from '../FileRefLink';

/** How far along the S6 timeline (`PO_TIMELINE`) a status is. */
const STEP_OF: Record<PoStatus, number> = {
  DRAFT: 0,
  PENDING_APPROVAL: 0,
  CHANGES_REQUESTED: 0,
  REJECTED: 0,
  APPROVED: 1,
  ISSUED: 2,
  PARTIALLY_RECEIVED: 2,
  RECEIVED: 3,
  CLOSED: 4,
  CANCELLED: -1,
};
const STEP_LABEL: Record<string, string> = {
  DRAFT: 'Draft',
  APPROVED: 'Approved',
  ISSUED: 'Issued',
  RECEIVED: 'Received',
  CLOSED: 'Closed',
};

/** Retry pause of the PDF link while it is rendered (8.3.7: "the UI retries after 3 s"). Tests shorten it. */
export const pdfRetry = { ms: 3000, tries: 5 };
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

function Timeline({ status }: { status: PoStatus }) {
  const at = STEP_OF[status];
  return (
    <ol aria-label="Progress" className="mb-4 flex flex-wrap gap-2">
      {PO_TIMELINE.map((s, i) => {
        const done = at >= 0 && i <= at;
        return (
          <li
            key={s}
            aria-current={at === i ? 'step' : undefined}
            className={`rounded-full px-3 py-1 text-[12.5px] font-semibold ${done ? 'bg-navy text-[#FDF8EE]' : 'bg-white/60 text-muted'}`}
          >
            {STEP_LABEL[s]}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * "Download PDF" (8.3.7): asks for a short-lived link, retrying while `409 PDF_NOT_READY`. Until the detail says
 * `pdfReady` (README 3.3) the button is off and reads "Preparing PDF"; "Check again" reloads the order.
 */
function PdfLink({ poId, ready, onCheck }: { poId: number; ready: boolean; onCheck: () => void }) {
  const [state, setState] = useState<{ url?: string; error?: string; busy?: boolean } | null>(null);
  if (!ready)
    return (
      <span className="inline-flex items-center gap-1">
        <Button size="sm" variant="glass" disabled>
          Preparing PDF
        </Button>
        <Button size="sm" variant="ghost" onClick={onCheck}>
          Check again
        </Button>
      </span>
    );
  if (state?.url)
    return (
      <a href={state.url} target="_blank" rel="noreferrer" className={buttonClasses('glass', 'sm')}>
        Open the PDF
      </a>
    );
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        size="sm"
        variant="glass"
        loading={state?.busy}
        onClick={async () => {
          setState({ busy: true });
          for (let i = 0; i < pdfRetry.tries; i++) {
            try {
              setState({ url: (await svc.pdfUrl(poId)).url });
              return;
            } catch (e) {
              if (!(e instanceof ApiError && e.code === 'PDF_NOT_READY') || i === pdfRetry.tries - 1) {
                setState({ error: vendorsError(e) });
                return;
              }
              await wait(pdfRetry.ms);
            }
          }
        }}
      >
        Download PDF
      </Button>
      {state?.error && (
        <span role="alert" className="mt-1 text-[12.5px] font-medium text-bad">
          {state.error}
        </span>
      )}
    </span>
  );
}

type Dialog = 'withdraw' | 'cancel' | 'close' | 'delete' | 'receive' | null;

/**
 * S6 purchase order detail (`/admin/vendors/purchase-orders/:id`): status timeline, module 14 approval card, lines
 * with received quantity, "Record receipt" sheet, linked bills, and the 6.4 actions: Edit, Submit for approval,
 * Withdraw, Delete draft, Issue, Download PDF, Cancel (step-up), Close.
 */
export function PoDetailScreen({ poId }: { poId: number }) {
  const load = usePoDetail(poId);
  if (load.error) {
    if (isPlanError(load.error)) return <PlanLocked title="Purchase orders" />;
    const notFound = load.error instanceof ApiError && load.error.status === 404;
    return (
      <Page>
        {notFound ? (
          <Card title="Purchase order not found">
            <p className="mb-3 text-[14px] text-muted">
              It may have been deleted, or it belongs to another society.
            </p>
            <Link href="/admin/vendors?tab=purchase-orders" className="font-semibold text-navy">
              Back to purchase orders
            </Link>
          </Card>
        ) : (
          <ErrorState
            error={plainVendorsError(load.error)}
            action={
              <Button size="sm" onClick={load.reload}>
                Try again
              </Button>
            }
          />
        )}
      </Page>
    );
  }
  if (load.loading || !load.data)
    return (
      <Page>
        <div aria-busy="true" aria-label="Loading" className="skeleton h-64 w-full" />
      </Page>
    );
  return <Detail po={load.data} reload={load.reload} />;
}

function Detail({ po, reload }: { po: PurchaseOrderDetail; reload: () => void }) {
  const caps = useVendorsCaps();
  const router = useRouter();
  const toast = useToast();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [label, tone] = PO_STATUS_CHIP[po.status];
  const s = po.status;

  const fail = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    } else setError(vendorsError(e));
  };
  /** Runs an action; `fn` may return its own success text. */
  const run = async (key: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(key);
    setError(null);
    try {
      const msg = await fn();
      toast.show(typeof msg === 'string' ? msg : done);
      setDialog(null);
      reload();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };
  const reasonAction = (fn: (reason: string) => Promise<unknown>, done: string) => async (reason: string) => {
    try {
      await fn(reason);
      toast.show(done);
      setDialog(null);
      reload();
    } catch (e) {
      fail(e);
      if (!isStale(e)) setDialog(null);
    }
  };

  const editable = PO_EDITABLE.includes(s);
  const hasActivity =
    po.receivedValuePaise > 0 || po.bills.some(b => !['CANCELLED', 'REJECTED'].includes(b.status));
  const toBill = PO_BILLABLE.includes(s) && po.receivedValuePaise > po.billedTaxablePaise;
  const interState = po.isInterState;

  const actions = (
    <>
      {editable && caps.po.edit && (
        <Link href={`${poHref(po.id)}/edit`} className={buttonClasses('glass', 'sm')}>
          Edit
        </Link>
      )}
      {(s === 'DRAFT' || s === 'CHANGES_REQUESTED') && caps.po.submit && (
        <Button
          size="sm"
          loading={busy === 'submit'}
          onClick={() =>
            run(
              'submit',
              async () => {
                const r = await svc.submit(po.id, { version: po.version });
                r.warnings.forEach(w => toast.show(warningText(w), 'error'));
                return r.status === 'APPROVED'
                  ? `Approved as ${r.poNumber ?? 'a purchase order'}.`
                  : undefined;
              },
              'Sent for approval.',
            )
          }
        >
          Submit for approval
        </Button>
      )}
      {(s === 'PENDING_APPROVAL' || s === 'CHANGES_REQUESTED') && caps.po.edit && (
        <Button size="sm" variant="glass" onClick={() => setDialog('withdraw')}>
          Withdraw
        </Button>
      )}
      {(s === 'DRAFT' || s === 'REJECTED') && !po.poNumber && caps.po.edit && (
        <Button size="sm" variant="danger-soft" onClick={() => setDialog('delete')}>
          Delete
        </Button>
      )}
      {s === 'APPROVED' && caps.po.edit && (
        <Button
          size="sm"
          loading={busy === 'issue'}
          onClick={() =>
            run('issue', () => svc.issue(po.id, { version: po.version }), 'Issued to the vendor.')
          }
        >
          Issue
        </Button>
      )}
      {PO_BILLABLE.includes(s) && caps.po.receive && (
        <Button size="sm" onClick={() => setDialog('receive')}>
          Record receipt
        </Button>
      )}
      {po.poNumber && !['CANCELLED'].includes(s) && (
        <PdfLink poId={po.id} ready={po.pdfReady} onCheck={reload} />
      )}
      {(s === 'PARTIALLY_RECEIVED' || s === 'RECEIVED') && caps.po.edit && (
        <Button size="sm" variant="glass" onClick={() => setDialog('close')}>
          Close
        </Button>
      )}
      {(s === 'APPROVED' || s === 'ISSUED') && caps.po.edit && (
        <Button
          size="sm"
          variant="danger-soft"
          disabled={hasActivity}
          title={hasActivity ? 'This order has receipts or bills.' : undefined}
          onClick={() => setDialog('cancel')}
        >
          Cancel order
        </Button>
      )}
    </>
  );

  return (
    <Page>
      <PageHead
        title={po.title}
        sub={`${po.poNumber ?? 'Draft, not numbered yet'} · ${po.vendor?.legalName ?? 'Vendor'} · ${ORDER_TYPE_LABEL[po.orderType]}`}
        actions={actions}
      />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Chip tone={tone}>{label}</Chip>
        {toBill && <Chip tone="warn">Awaiting bill</Chip>}
        <Link
          href="/admin/vendors?tab=purchase-orders"
          className="ml-auto text-[13px] font-semibold text-navy"
        >
          All purchase orders
        </Link>
      </div>
      {stale && <StaleBanner onReload={() => (setStale(false), reload())} />}
      {error && (
        <div className="mb-3" data-testid="po-action-error">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {po.warnings.map(w => (
        <div key={w.code} className="mb-3">
          <Alert tone="warn">{warningText(w)}</Alert>
        </div>
      ))}
      {s === 'CANCELLED' ? (
        <div className="mb-4">
          <Alert tone="info">
            Cancelled {shortDate(po.cancelledAt)}
            {po.cancelReason ? `: ${po.cancelReason}` : '.'}
          </Alert>
        </div>
      ) : (
        <Timeline status={s} />
      )}
      {s === 'CLOSED' && po.closeReason && (
        <div className="mb-4">
          <Alert tone="info">
            Closed {shortDate(po.closedAt)}: {po.closeReason}
          </Alert>
        </div>
      )}
      <ApprovalCard
        approval={po.approval}
        requestId={po.approvalRequestId}
        type="PURCHASE_ORDER"
        decisionReason={po.decisionReason}
      />

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <Card title="Lines">
          <Table
            cards
            caption="Order lines"
            head={['#', 'Item', 'Quantity', 'Rate', 'GST', 'Total', 'Received']}
          >
            {po.lines.map(l => (
              <tr key={l.id ?? l.lineNo} className={tr}>
                <td data-label="#" className={td}>
                  {l.lineNo}
                </td>
                <td data-label="Item" className={td}>
                  <span className="block font-semibold">{l.description}</span>
                  {l.hsnSac && <span className="block text-[12.5px] text-muted">HSN/SAC {l.hsnSac}</span>}
                </td>
                <td data-label="Quantity" className={td}>
                  {milliText(l.quantityMilli)} {UOM_LABEL[l.uom]}
                </td>
                <td data-label="Rate" className={td}>
                  {inr(l.ratePaise)}
                </td>
                <td data-label="GST" className={td}>
                  {pctLabel(l.gstRatePct)}
                </td>
                <td data-label="Total" className={td}>
                  {inr(l.lineTotalPaise)}
                </td>
                <td data-label="Received" className={td}>
                  {milliText(l.receivedQtyMilli)} of {milliText(l.quantityMilli)}
                </td>
              </tr>
            ))}
          </Table>
          <dl className="mt-3 border-t border-[var(--line)] pt-3" aria-label="Totals">
            <MoneyRow label="Taxable value" paise={po.subtotalPaise} />
            {interState ? (
              <MoneyRow label="IGST" paise={po.igstPaise} />
            ) : (
              <>
                <MoneyRow label="CGST" paise={po.cgstPaise} />
                <MoneyRow label="SGST" paise={po.sgstPaise} />
              </>
            )}
            <MoneyRow label="Total" paise={po.totalPaise} strong />
            <MoneyRow label="Received value (taxable)" paise={po.receivedValuePaise} />
            <MoneyRow label="Billed (taxable)" paise={po.billedTaxablePaise} />
          </dl>
        </Card>

        <div className="flex flex-col gap-4">
          <Card title="Details">
            <dl>
              <KV label="Vendor">
                {po.vendor ? (
                  caps.vendors.read ? (
                    <Link href={`/admin/vendors/${po.vendor.id}`} className="text-navy">
                      {po.vendor.legalName}
                    </Link>
                  ) : (
                    po.vendor.legalName
                  )
                ) : (
                  '-'
                )}
              </KV>
              <KV label="Ordered on">{shortDate(po.orderDate)}</KV>
              <KV label="Expected delivery">{shortDate(po.expectedDeliveryDate)}</KV>
              {po.deliveryLocationLabel && <KV label="Deliver to">{po.deliveryLocationLabel}</KV>}
              {po.ledgerAccountCode && <KV label="Ledger head">{po.ledgerAccountCode}</KV>}
              {po.issuedAt && <KV label="Issued">{shortDate(po.issuedAt)}</KV>}
              {po.lastReceivedOn && <KV label="Last received">{shortDate(po.lastReceivedOn)}</KV>}
              {po.contract && (
                <KV label="Contract">
                  {caps.contracts.read ? (
                    <Link href={`/admin/vendors?tab=contracts&open=${po.contract.id}`} className="text-navy">
                      {po.contract.title}
                    </Link>
                  ) : (
                    po.contract.title
                  )}
                </KV>
              )}
              {po.createdBy && <KV label="Created by">{po.createdBy.name}</KV>}
            </dl>
            {po.description && <p className="mt-2 text-[13.5px]">{po.description}</p>}
            {po.terms && <p className="mt-2 text-[13px] text-muted">Terms: {po.terms}</p>}
          </Card>

          <Card title="Bills">
            {po.bills.length === 0 ? (
              <p className="text-[13.5px] text-muted">No bills yet.</p>
            ) : (
              <ul aria-label="Bills of this order">
                {po.bills.map(b => {
                  const [bl, bt] = BILL_STATUS_CHIP[b.status];
                  return (
                    <li
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 last:border-0"
                    >
                      <Link href={billHref(b.id)} className="font-semibold text-navy">
                        {b.billNo ?? `Invoice ${b.vendorInvoiceNo}`}
                      </Link>
                      <span className="text-[13px]">{inr(b.taxableValuePaise)}</span>
                      <Chip tone={bt}>{bl}</Chip>
                    </li>
                  );
                })}
              </ul>
            )}
            {toBill && caps.bills.create && (
              <Link
                href={`/admin/vendors?tab=bills&po=${po.id}`}
                className={`${buttonClasses('glass', 'sm')} mt-3`}
              >
                Record a bill
              </Link>
            )}
          </Card>

          {po.quotations.length > 0 && (
            <Card title="Quotations">
              <ol aria-label="Quotations">
                {po.quotations.map((q, i) => (
                  <li
                    key={i}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] py-2 last:border-0"
                  >
                    <span>
                      <span className="block font-semibold">{q.vendorName}</span>
                      {q.note && <span className="block text-[12.5px] text-muted">{q.note}</span>}
                    </span>
                    <span className="flex items-center gap-1.5">
                      {inr(q.amountPaise)}
                      {q.isLowest && <Chip tone="ok">Lowest</Chip>}
                      {po.selectedQuotationNo === i + 1 && <Chip tone="info">Selected</Chip>}
                    </span>
                  </li>
                ))}
              </ol>
              {po.quotationJustification && (
                <p className="mt-2 text-[13px]">Why: {po.quotationJustification}</p>
              )}
            </Card>
          )}

          {po.receiptFiles.length > 0 && (
            <Card title="Receipt photos and files">
              <ul className="text-[13.5px]">
                {po.receiptFiles.map(f => (
                  <li key={f.id}>
                    <FileRefLink file={f} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>

      {dialog === 'receive' && (
        <ReceiptSheet
          po={po}
          onClose={() => setDialog(null)}
          onStale={() => (setDialog(null), setStale(true))}
          onDone={r => {
            setDialog(null);
            toast.show(
              `Receipt saved. ${PO_STATUS_CHIP[r.status][0]}, received ${inr(r.receivedValuePaise)}.`,
            );
            reload();
          }}
        />
      )}
      <ConfirmReason
        open={dialog === 'withdraw'}
        title="Withdraw from approval"
        description="The approval request is cancelled and the order goes back to draft."
        confirmLabel="Withdraw"
        variant="primary"
        minLength={5}
        maxLength={500}
        onCancel={() => setDialog(null)}
        onConfirm={reasonAction(
          reason => svc.withdraw(po.id, { reason, version: po.version }),
          'Withdrawn. The order is a draft again.',
        )}
      />
      <ConfirmReason
        open={dialog === 'cancel'}
        title="Cancel purchase order"
        description="The vendor is not told automatically. The PO number stays used. You will be asked to confirm it is you."
        confirmLabel="Cancel order"
        minLength={10}
        maxLength={500}
        onCancel={() => setDialog(null)}
        onConfirm={reasonAction(
          reason => svc.cancel(po.id, { reason, version: po.version }),
          'Purchase order cancelled.',
        )}
      />
      <ConfirmReason
        open={dialog === 'close'}
        title="Close purchase order"
        description="A closed order takes no more receipts or bills."
        confirmLabel="Close order"
        variant="primary"
        minLength={10}
        maxLength={500}
        onCancel={() => setDialog(null)}
        onConfirm={reasonAction(
          reason => svc.close(po.id, { reason, version: po.version }),
          'Purchase order closed.',
        )}
      />
      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog(null)}
        title="Delete this draft?"
        description="The draft and its lines are removed for good."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button
              variant="danger"
              loading={busy === 'delete'}
              onClick={async () => {
                setBusy('delete');
                try {
                  await svc.remove(po.id, { version: po.version });
                  toast.show('Draft deleted.');
                  router.push('/admin/vendors?tab=purchase-orders');
                } catch (e) {
                  setDialog(null);
                  fail(e);
                } finally {
                  setBusy(null);
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-[14px]">{po.title}</p>
      </Modal>
    </Page>
  );
}
