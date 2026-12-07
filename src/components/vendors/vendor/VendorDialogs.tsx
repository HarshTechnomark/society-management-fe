'use client';
import { useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { ApiError, type ApiFieldError } from '@/lib/apiClient';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { vendorsService } from '@/services/vendors.vendors';
import type { OpenItem, VendorDetail, VendorStatus, VendorStatusResult } from '@/types/vendors';
import { VENDOR_STATUS_CHIP, fieldErrorsOf, labelOf, vendorsError } from '../format';

const BLOCKER_LABEL: Record<string, string> = {
  purchaseOrders: 'Open purchase orders',
  bills: 'Unpaid or pending bills',
  contracts: 'Draft or active contracts',
  workOrders: 'Open work orders',
  assets: 'Supplied assets',
  schedules: 'Maintenance schedules',
  staff: 'Staff linked to the vendor',
};
/** One `errors[]` row of `409 VENDOR_IN_USE`: "Open purchase orders: 2"; other rows keep their message. */
function blockerText(x: ApiFieldError): string {
  const n = Number(x.count);
  const label = x.field ? BLOCKER_LABEL[x.field] : undefined;
  return label && Number.isFinite(n) && n > 0 ? `${label}: ${n}` : x.message;
}

/** Run a call keeping the readable error in the dialog; `onError` still sees it (STALE_VERSION). */
function useSubmit(onError?: (e: unknown) => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [details, setDetails] = useState<string[]>([]);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setFields({});
    setDetails([]);
    try {
      await fn();
    } catch (e) {
      setError(vendorsError(e));
      setFields(fieldErrorsOf(e));
      // `409 VENDOR_IN_USE` lists the blocking records in `errors[]` as `{ field, message, count }` (BR-21-12).
      if (e instanceof ApiError && e.code !== 'VALIDATION_FAILED')
        setDetails([...new Set((e.errors ?? []).map(blockerText).filter(Boolean))]);
      onError?.(e);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, fields, details, run };
}

/** 6.1 moves from each status. BLACKLISTED needs `caps.vendors.blacklist` (feature `procurement.blacklisting`). */
export function nextStatuses(from: VendorStatus, canBlacklist: boolean): VendorStatus[] {
  const to: Record<VendorStatus, VendorStatus[]> = {
    ACTIVE: ['SUSPENDED', 'BLACKLISTED', 'INACTIVE'],
    SUSPENDED: ['ACTIVE', 'BLACKLISTED', 'INACTIVE'],
    BLACKLISTED: ['ACTIVE', 'INACTIVE'],
    INACTIVE: ['ACTIVE'],
  };
  return to[from].filter(s => s !== 'BLACKLISTED' || canBlacklist);
}
const ACTION_LABEL: Record<VendorStatus, string> = {
  ACTIVE: 'Reactivate',
  SUSPENDED: 'Suspend',
  BLACKLISTED: 'Blacklist',
  INACTIVE: 'Deactivate',
};
const HELP: Record<VendorStatus, string> = {
  ACTIVE: 'The vendor can again receive purchase orders, contracts and work.',
  SUSPENDED: 'No new purchase orders, contract activations or work orders. Agency staff are suspended.',
  BLACKLISTED:
    'No new work at all. The work app login is revoked and agency staff are suspended. Needs a fresh sign-in check.',
  INACTIVE: 'The vendor is hidden from lists and the work app login is revoked.',
};

/**
 * 8.1.5 Change status: target per 6.1, reason 10-500, blacklisted-until for BLACKLISTED (after today). Open purchase
 * orders, work orders and contracts are not cancelled; the answer lists them for review (BR-21-10).
 */
export function StatusDialog({
  vendor,
  canBlacklist,
  onClose,
  onDone,
  onError,
}: {
  vendor: VendorDetail;
  canBlacklist: boolean;
  onClose: () => void;
  onDone: (r: VendorStatusResult) => void;
  onError?: (e: unknown) => void;
}) {
  const options = nextStatuses(vendor.status, canBlacklist);
  const [status, setStatus] = useState<VendorStatus>(options[0]!);
  const [reason, setReason] = useState('');
  const [until, setUntil] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const [result, setResult] = useState<VendorStatusResult | null>(null);
  const s = useSubmit(onError);
  const tomorrow = addDaysIST(todayIST(), 1);

  const submit = async () => {
    const e: Record<string, string> = {};
    const r = reason.trim();
    if (r.length < 10 || r.length > 500) e.reason = 'Enter 10 to 500 characters.';
    if (status === 'BLACKLISTED' && until && until < tomorrow)
      e.blacklistedUntil = 'Pick a date after today.';
    setLocal(e);
    if (Object.keys(e).length) return;
    await s.run(async () => {
      const res = await vendorsService.setStatus(vendor.id, {
        status,
        reason: r,
        ...(status === 'BLACKLISTED' ? { blacklistedUntil: until || null } : {}),
        version: vendor.version,
      });
      const open =
        res.openItems.purchaseOrders.length +
        res.openItems.workOrders.length +
        res.openItems.contracts.length;
      if (open) setResult(res);
      else onDone(res);
    });
  };

  if (result)
    return (
      <Modal
        open
        onClose={() => onDone(result)}
        title={`${vendor.legalName} is now ${VENDOR_STATUS_CHIP[result.status][0].toLowerCase()}`}
        description="These open items were not cancelled. Review them."
        footer={<Button onClick={() => onDone(result)}>Done</Button>}
      >
        <OpenItems title="Purchase orders" items={result.openItems.purchaseOrders} />
        <OpenItems title="Work orders" items={result.openItems.workOrders} />
        <OpenItems title="Contracts" items={result.openItems.contracts} />
      </Modal>
    );

  return (
    <Modal
      open
      onClose={onClose}
      title={`Change status of ${vendor.legalName}`}
      description={HELP[status]}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={status === 'ACTIVE' ? 'primary' : 'danger'}
            loading={s.busy}
            onClick={() => void submit()}
          >
            {ACTION_LABEL[status]}
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <Select
        label="New status"
        value={status}
        onChange={e => setStatus(e.target.value as VendorStatus)}
        options={options.map(o => ({ value: o, label: VENDOR_STATUS_CHIP[o][0] }))}
      />
      {status === 'BLACKLISTED' && (
        <Input
          label="Blacklisted until (optional)"
          type="date"
          min={tomorrow}
          value={until}
          error={local.blacklistedUntil ?? s.fields.blacklistedUntil}
          hint="Leave empty to blacklist until someone reinstates the vendor."
          onChange={e => setUntil(e.target.value)}
        />
      )}
      <Textarea
        label="Reason"
        required
        value={reason}
        maxLength={500}
        error={local.reason ?? s.fields.reason}
        onChange={e => setReason(e.target.value)}
      />
    </Modal>
  );
}

function OpenItems({ title, items }: { title: string; items: OpenItem[] }) {
  if (!items.length) return null;
  return (
    <section className="mb-3" aria-label={title}>
      <h3 className="mb-1 text-[14px] font-bold">{title}</h3>
      <ul className="text-[14px]">
        {items.map(i => (
          <li key={i.id} className="flex justify-between gap-2 py-0.5">
            <span>{i.label ?? `#${i.id}`}</span>
            <span className="text-muted">{labelOf(i.status)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** 8.1.9 invite to the work app (Idem): module 03 invitation with the `vendor` role to the contact's mobile. */
export function InvitePortalDialog({
  vendor,
  onClose,
  onDone,
  onError,
}: {
  vendor: VendorDetail;
  onClose: () => void;
  onDone: () => void;
  onError?: (e: unknown) => void;
}) {
  const s = useSubmit(onError);
  const submit = () =>
    s.run(async () => {
      await vendorsService.invitePortal(vendor.id, { version: vendor.version });
      onDone();
    });
  return (
    <Modal
      open
      onClose={onClose}
      title="Invite to the work app"
      description={`${vendor.contactName} gets an invitation on ${vendor.mobile} to see work assigned to ${vendor.legalName}. It does not use an admin seat.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={s.busy} onClick={() => void submit()}>
            Send invitation
          </Button>
        </>
      }
    >
      {s.error ? (
        <Alert tone="bad">{s.error}</Alert>
      ) : (
        <p className="text-[14px]">The vendor signs in with the mobile number and an OTP.</p>
      )}
    </Modal>
  );
}

/** 8.1.4 delete (soft): `409 VENDOR_IN_USE` lists what blocks it; the login must be revoked first. */
export function DeleteVendorDialog({
  vendor,
  onClose,
  onDone,
  onError,
}: {
  vendor: VendorDetail;
  onClose: () => void;
  onDone: () => void;
  onError?: (e: unknown) => void;
}) {
  const s = useSubmit(onError);
  const submit = () =>
    s.run(async () => {
      await vendorsService.remove(vendor.id, { version: vendor.version });
      onDone();
    });
  return (
    <Modal
      open
      onClose={onClose}
      title={`Delete ${vendor.legalName}`}
      description={`Only a vendor without open purchase orders, bills, contracts, work orders, supplied assets or staff can be deleted. The code ${vendor.vendorCode} is not reused.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={s.busy} onClick={() => void submit()}>
            Delete vendor
          </Button>
        </>
      }
    >
      {s.error ? (
        <Alert tone="bad">
          {s.error}
          {s.details.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {s.details.map(d => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
        </Alert>
      ) : (
        <p className="text-[14px]">To stop using a vendor that has history, deactivate it instead.</p>
      )}
    </Modal>
  );
}
