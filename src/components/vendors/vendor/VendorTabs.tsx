'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { usePermission } from '@/hooks/usePermission';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { useToast } from '@/components/ui/Toast';
import { LoadState, Table, cardTd as td, cardTr as tr } from '@/components/visitors/common';
import { PERMISSIONS } from '@/constants/permissions';
import { todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { societySetupService } from '@/services/society-setup.service';
import type { VendorDetail } from '@/types/vendors';
import {
  BILL_STATUS_CHIP,
  CONTRACT_STATUS_CHIP,
  CONTRACT_TYPE_LABEL,
  KYC_DOC_LABEL,
  PO_STATUS_CHIP,
  PRIORITY_CHIP,
  WORK_ORDER_STATUS_CHIP,
  vendorsError,
} from '../format';
import { ContractFormDialog } from '../contracts/ContractFormDialog';
import { useBillList, useContractList, usePoList, useVendorsCaps, useWorkOrderList } from '../hooks';
import { FileRefLink } from '../FileRefLink';

const more = 'mt-3 inline-block text-[13px] font-semibold text-navy hover:underline';

/** S3 Contracts tab: the vendor's contracts (8.2.1 `vendorId`), each opening the contract drawer; New contract. */
export function VendorContracts({ vendorId, vendorLabel }: { vendorId: number; vendorLabel: string }) {
  const caps = useVendorsCaps();
  const router = useRouter();
  const load = useContractList({ vendorId, limit: 50 });
  const [adding, setAdding] = useState(false);
  const add = caps.contracts.create ? (
    <Button size="sm" variant="glass" onClick={() => setAdding(true)}>
      New contract
    </Button>
  ) : undefined;
  return (
    <>
      {add && <div className="mb-3 flex justify-end">{add}</div>}
      <LoadState
        load={load}
        feature="Contracts"
        isEmpty={d => d.items.length === 0}
        empty={{ title: 'No contracts', text: 'No contracts with this vendor yet.' }}
      >
        {d => (
          <Table
            cards
            caption="Contracts of this vendor"
            head={['Contract', 'Type', 'Period', 'Value', 'Status']}
          >
            {d.items.map(c => (
              <tr key={c.id} className={tr}>
                <td data-label="Contract" className={td}>
                  <Link
                    href={`/admin/vendors?tab=contracts&open=${c.id}`}
                    className="font-semibold hover:underline"
                  >
                    {c.title}
                  </Link>
                </td>
                <td data-label="Type" className={td}>
                  {CONTRACT_TYPE_LABEL[c.contractType]}
                </td>
                <td data-label="Period" className={td}>
                  {shortDate(c.startDate)} to {shortDate(c.endDate)}
                </td>
                <td data-label="Value" className={`${td} tabular-nums`}>
                  {inr(c.valuePaise)}
                </td>
                <td data-label="Status" className={td}>
                  <Chip tone={CONTRACT_STATUS_CHIP[c.status][1]}>{CONTRACT_STATUS_CHIP[c.status][0]}</Chip>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </LoadState>
      {adding && (
        <ContractFormDialog
          vendor={{ id: vendorId, label: vendorLabel }}
          onClose={() => setAdding(false)}
          onDone={c => router.push(`/admin/vendors?tab=contracts&open=${c.id}`)}
        />
      )}
    </>
  );
}

/** S3 Purchase orders tab (8.3.1 `vendorId`). */
export function VendorPurchaseOrders({ vendorId }: { vendorId: number }) {
  const load = usePoList({ vendorId, limit: 20 });
  return (
    <LoadState
      load={load}
      feature="Purchase orders"
      isEmpty={d => d.items.length === 0}
      empty={{ title: 'No purchase orders', text: 'No purchase orders to this vendor yet.' }}
    >
      {d => (
        <>
          <Table
            cards
            caption="Purchase orders of this vendor"
            head={['Number', 'Title', 'Date', 'Total', 'Status']}
          >
            {d.items.map(p => (
              <tr key={p.id} className={tr}>
                <td data-label="Number" className={`${td} tabular-nums`}>
                  <Link
                    href={`/admin/vendors/purchase-orders/${p.id}`}
                    className="font-semibold hover:underline"
                  >
                    {p.poNumber ?? 'Draft'}
                  </Link>
                </td>
                <td data-label="Title" className={td}>
                  {p.title}
                </td>
                <td data-label="Date" className={td}>
                  {shortDate(p.orderDate ?? p.createdAt)}
                </td>
                <td data-label="Total" className={`${td} tabular-nums`}>
                  {inr(p.totalPaise)}
                </td>
                <td data-label="Status" className={td}>
                  <Chip tone={PO_STATUS_CHIP[p.status][1]}>{PO_STATUS_CHIP[p.status][0]}</Chip>
                </td>
              </tr>
            ))}
          </Table>
          <Link href="/admin/vendors?tab=purchase-orders" className={more}>
            All purchase orders
          </Link>
        </>
      )}
    </LoadState>
  );
}

/** S3 Bills tab (8.4.1 `vendorId`). */
export function VendorBills({ vendorId }: { vendorId: number }) {
  const load = useBillList({ vendorId, limit: 20 });
  return (
    <LoadState
      load={load}
      feature="Vendor bills"
      isEmpty={d => d.items.length === 0}
      empty={{ title: 'No bills', text: 'No bills from this vendor yet.' }}
    >
      {d => (
        <>
          <Table
            cards
            caption="Bills of this vendor"
            head={['Invoice', 'Bill date', 'Due', 'Net payable', 'Outstanding', 'Status']}
          >
            {d.items.map(b => (
              <tr key={b.id} className={tr}>
                <td data-label="Invoice" className={td}>
                  <Link
                    href={`/admin/vendors?tab=bills&open=${b.id}`}
                    className="font-semibold hover:underline"
                  >
                    {b.vendorInvoiceNo}
                  </Link>
                  {b.billNo && <span className="block text-[12.5px] text-muted">{b.billNo}</span>}
                </td>
                <td data-label="Bill date" className={td}>
                  {shortDate(b.billDate)}
                </td>
                <td data-label="Due" className={td}>
                  {shortDate(b.dueDate)}
                </td>
                <td data-label="Net payable" className={`${td} tabular-nums`}>
                  {inr(b.netPayablePaise)}
                </td>
                <td data-label="Outstanding" className={`${td} tabular-nums`}>
                  {inr(b.outstandingPaise)}
                </td>
                <td data-label="Status" className={td}>
                  <Chip tone={BILL_STATUS_CHIP[b.status][1]}>{BILL_STATUS_CHIP[b.status][0]}</Chip>
                </td>
              </tr>
            ))}
          </Table>
          <Link href="/admin/vendors?tab=bills" className={more}>
            All bills
          </Link>
        </>
      )}
    </LoadState>
  );
}

/** S3 Work orders tab (8.7.1 `assigneeVendorId`). */
export function VendorWorkOrders({ vendorId }: { vendorId: number }) {
  const load = useWorkOrderList({ assigneeVendorId: vendorId, limit: 20 });
  return (
    <LoadState
      load={load}
      feature="Work orders"
      isEmpty={d => d.items.length === 0}
      empty={{ title: 'No work orders', text: 'No work assigned to this vendor yet.' }}
    >
      {d => (
        <Table
          cards
          caption="Work orders of this vendor"
          head={['Number', 'Title', 'Priority', 'Due', 'Status']}
        >
          {d.items.map(w => (
            <tr key={w.id} className={tr}>
              <td data-label="Number" className={`${td} tabular-nums`}>
                <Link
                  href={`/admin/assets?tab=work-orders&open=${w.id}`}
                  className="font-semibold hover:underline"
                >
                  {w.workOrderNo}
                </Link>
              </td>
              <td data-label="Title" className={td}>
                {w.title}
                {w.asset && <span className="block text-[12.5px] text-muted">{w.asset.name}</span>}
              </td>
              <td data-label="Priority" className={td}>
                <Chip tone={PRIORITY_CHIP[w.priority][1]}>{PRIORITY_CHIP[w.priority][0]}</Chip>
              </td>
              <td data-label="Due" className={td}>
                {shortDate(w.dueAt)}
                {w.isOverdue && (
                  <Chip tone="bad" className="ml-1">
                    Overdue
                  </Chip>
                )}
              </td>
              <td data-label="Status" className={td}>
                <Chip tone={WORK_ORDER_STATUS_CHIP[w.status][1]}>{WORK_ORDER_STATUS_CHIP[w.status][0]}</Chip>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </LoadState>
  );
}

/** S3 Documents tab: KYC documents with valid-until (BR-21-11) and Open (module 01 download link). */
export function VendorDocuments({ v }: { v: VendorDetail }) {
  const toast = useToast();
  const [opening, setOpening] = useState<number | null>(null);
  const today = todayIST();
  const open = async (fileId: number) => {
    setOpening(fileId);
    try {
      const { url } = await societySetupService.fileDownloadUrl(fileId);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      toast.show(vendorsError(e), 'warning');
    } finally {
      setOpening(null);
    }
  };
  if (!v.kycDocuments.length)
    return (
      <p className="text-[14px] text-muted">
        No documents yet. Edit the vendor to add the GST certificate, PAN copy, licences and insurance.
      </p>
    );
  return (
    <Table cards caption="KYC documents" head={['Document', 'File', 'Valid until', '']}>
      {v.kycDocuments.map((d, i) => {
        const expired = !!d.validUntil && d.validUntil < today;
        return (
          <tr key={`${d.fileId}-${i}`} className={tr}>
            <td data-label="Document" className={td}>
              {KYC_DOC_LABEL[d.docType]}
            </td>
            <td data-label="File" className={td}>
              {d.file ? <FileRefLink file={d.file} /> : `File ${d.fileId}`}
            </td>
            <td data-label="Valid until" className={td}>
              {d.validUntil ? shortDate(d.validUntil) : 'No expiry'}
              {expired && (
                <Chip tone="bad" className="ml-1">
                  Expired
                </Chip>
              )}
            </td>
            <td data-label="" className={`${td} text-right`}>
              <Button
                size="xs"
                variant="glass"
                loading={opening === d.fileId}
                aria-label={`Open ${KYC_DOC_LABEL[d.docType]}`}
                onClick={() =>
                  // The detail embeds a signed link (README 3.9); ask module 01 only when it has none.
                  d.file?.url ? window.open(d.file.url, '_blank', 'noopener') : void open(d.fileId)
                }
              >
                Open
              </Button>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}

/**
 * S3 Activity tab: the dated events the vendor record carries (added, bank verified, bank change requested, status
 * changed, last update), newest first, and a link to the society audit trail for holders of the audit key.
 */
export function VendorActivity({ v }: { v: VendorDetail }) {
  const audit = usePermission(PERMISSIONS.settings.auditLog.view);
  const events = [
    v.createdAt && {
      at: v.createdAt,
      text: `Added as ${v.vendorCode}${v.createdBy?.name ? ` by ${v.createdBy.name}` : ''}`,
    },
    v.bankVerifiedAt && {
      at: v.bankVerifiedAt,
      text: `Bank details verified${v.bankVerifiedBy ? ` by ${v.bankVerifiedBy.name}` : ''}`,
    },
    v.pendingBank?.requestedAt && {
      at: v.pendingBank.requestedAt,
      text: `Bank change requested${v.pendingBank.requestedBy ? ` by ${v.pendingBank.requestedBy.name}` : ''}`,
    },
    v.statusChangedAt && {
      at: v.statusChangedAt,
      text: `Status set to ${v.status.toLowerCase()}${v.statusReason ? `: ${v.statusReason}` : ''}`,
    },
    v.updatedAt && v.updatedAt !== v.createdAt && { at: v.updatedAt, text: 'Last changed' },
  ]
    .filter((e): e is { at: string; text: string } => !!e)
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div>
      {events.length === 0 ? (
        <p className="text-[14px] text-muted">No activity recorded.</p>
      ) : (
        <ol className="text-[14px]" aria-label="Vendor activity">
          {events.map(e => (
            <li
              key={`${e.at}-${e.text}`}
              className="flex justify-between gap-3 border-b border-[var(--line)] py-2"
            >
              <span>{e.text}</span>
              <span className="shrink-0 text-muted">{shortDate(e.at)}</span>
            </li>
          ))}
        </ol>
      )}
      {audit && (
        <Link href="/admin/audit" className={more}>
          Full history in the audit trail
        </Link>
      )}
    </div>
  );
}
