'use client';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { ErrorState } from '@/components/common/ErrorState';
import { KV, Section } from '@/components/residents/common';
import { PlanLocked } from '@/components/subscription/FeatureGate';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Drawer } from '@/components/ui/Drawer';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { todayIST } from '@/lib/indiaDate';
import { inr, shortDate } from '@/lib/money';
import { contractsService } from '@/services/vendors.vendors';
import type { ContractDetail, Warning } from '@/types/vendors';
import {
  ASSET_STATUS_CHIP,
  BILLING_CYCLE_LABEL,
  CONTRACT_STATUS_CHIP,
  CONTRACT_TYPE_LABEL,
  fieldErrorsOf,
  isPlanError,
  isStale,
  plainVendorsError,
  vendorsError,
  warningText,
} from '../format';
import { useContractDetail, useVendorsCaps } from '../hooks';
import { ContractFormDialog } from './ContractFormDialog';
import { renewBody, renewalDefaults, renewalTitle } from './contractForm';
import { FileRefLink } from '../FileRefLink';

type Dialog = 'EDIT' | 'ACTIVATE' | 'RENEW' | 'TERMINATE' | 'DELETE' | null;

/** "Ends in 116 days", "Ended 3 days ago", "Starts 1 Apr 2027" (upcoming ACTIVE, BR-21-16). */
export function expiryText(c: {
  status: string;
  startDate: string;
  daysToExpiry: number | null;
}): string | null {
  if (c.status === 'ACTIVE' && c.startDate > todayIST()) return `Starts ${shortDate(c.startDate)}`;
  const d = c.daysToExpiry;
  if (d == null || (c.status !== 'ACTIVE' && c.status !== 'EXPIRED')) return null;
  if (d < 0) return `Ended ${-d} day${d === -1 ? '' : 's'} ago`;
  if (d === 0) return 'Ends today';
  return `Ends in ${d} day${d === 1 ? '' : 's'}`;
}

/**
 * S4 contract drawer (8.2.1 detail): terms, SLA, covered assets, documents, previous / renewal links; actions Edit,
 * Activate (DRAFT), Renew (ACTIVE or EXPIRED without a renewal), Terminate (ACTIVE), Delete draft.
 */
export function ContractDrawer({
  id,
  onClose,
  onChanged,
  onOpen,
}: {
  id: number;
  onClose: () => void;
  onChanged: () => void;
  onOpen: (id: number) => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const load = useContractDetail(id);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const after = (message: string) => {
    toast.show(message);
    setDialog(null);
    setStale(false);
    setError(null);
    load.reload();
    onChanged();
  };
  const failed = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      setStale(true);
    } else setError(vendorsError(e));
  };
  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      // Activation can succeed with warnings (VENDOR_KYC_EXPIRED, BR-21-11): say so in the toast.
      const warnings = (res as { warnings?: Warning[] } | undefined)?.warnings ?? [];
      after(warnings.length ? [done, ...warnings.map(warningText)].join(' ') : done);
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };

  const c: ContractDetail | null = load.data;
  let body: ReactNode;
  if (load.error != null) {
    body = isPlanError(load.error) ? (
      <PlanLocked title="Contracts" />
    ) : (
      <ErrorState
        error={plainVendorsError(load.error)}
        action={
          <Button size="sm" onClick={load.reload}>
            Try again
          </Button>
        }
        notFoundAction={
          <Button size="sm" variant="glass" onClick={onClose}>
            Close
          </Button>
        }
      />
    );
  } else if (!c) {
    body = (
      <div aria-busy="true" aria-label="Loading">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="skeleton mb-2 h-12 w-full" />
        ))}
      </div>
    );
  } else {
    const [label, tone] = CONTRACT_STATUS_CHIP[c.status];
    const expiry = expiryText(c);
    body = (
      <>
        {stale && (
          <div className="mb-3">
            <Alert tone="warn">
              Someone else changed this contract.{' '}
              <Button size="xs" variant="glass" onClick={() => (setStale(false), load.reload())}>
                Reload
              </Button>
            </Alert>
          </div>
        )}
        {error && (
          <div className="mb-3">
            <Alert tone="bad">{error}</Alert>
          </div>
        )}
        <div className="mb-4">
          <p className="text-[20px] font-bold leading-tight">{c.title}</p>
          <p className="text-[14px] text-muted">
            {c.vendor ? (
              <Link href={`/admin/vendors/${c.vendor.id}`} className="hover:underline">
                {c.vendor.legalName} ({c.vendor.vendorCode})
              </Link>
            ) : (
              'Vendor not found'
            )}
            {c.contractRef ? ` · ${c.contractRef}` : ''}
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            <Chip tone={tone}>{label}</Chip>
            <Chip>{CONTRACT_TYPE_LABEL[c.contractType]}</Chip>
            {expiry && (
              <Chip tone={c.daysToExpiry != null && c.daysToExpiry <= 60 ? 'warn' : 'info'}>{expiry}</Chip>
            )}
          </div>
        </div>
        {c.status === 'TERMINATED' && (
          <div className="mb-3">
            <Alert tone="bad">
              Terminated on {shortDate(c.terminatedOn)}
              {c.terminationReason ? `: ${c.terminationReason}` : ''}
            </Alert>
          </div>
        )}
        <Section title="Terms">
          <dl>
            <KV label="Period">
              {shortDate(c.startDate)} to {shortDate(c.endDate)}
            </KV>
            <KV label="Value">
              {inr(c.valuePaise)}
              {c.gstIncluded ? ' incl. GST' : ' plus GST'}
            </KV>
            <KV label="Billing">{BILLING_CYCLE_LABEL[c.billingCycle]}</KV>
            {c.installmentPaise != null && <KV label="Instalment">{inr(c.installmentPaise)}</KV>}
            {c.reminderDays.length > 0 && (
              <KV label="Reminders">{c.reminderDays.join(', ')} days before the end</KV>
            )}
            {c.activatedAt && (
              <KV label="Activated">
                {shortDate(c.activatedAt)}
                {c.activatedBy ? ` by ${c.activatedBy.name}` : ''}
              </KV>
            )}
          </dl>
          {c.scope && <p className="mt-2 whitespace-pre-wrap text-[14px]">{c.scope}</p>}
        </Section>
        <Section title="Service levels">
          <dl>
            <KV label="Response">{c.slaResponseHours != null ? `${c.slaResponseHours} hours` : '-'}</KV>
            <KV label="Resolution">{c.slaResolutionHours != null ? `${c.slaResolutionHours} hours` : '-'}</KV>
            <KV label="Visits per year">{c.visitsPerYear ?? '-'}</KV>
            {c.penaltyTerms && <KV label="Penalty">{c.penaltyTerms}</KV>}
          </dl>
        </Section>
        <Section title={`Covered assets (${c.coveredAssets.length})`}>
          {c.coveredAssets.length === 0 ? (
            <p className="text-[14px] text-muted">No assets linked.</p>
          ) : (
            <ul className="text-[14px]">
              {c.coveredAssets.map(a => (
                <li key={a.id} className="flex items-center justify-between gap-2 py-1">
                  <Link href={`/admin/assets/${a.id}`} className="hover:underline">
                    {a.assetCode} · {a.name}
                  </Link>
                  {a.status && (
                    <Chip tone={ASSET_STATUS_CHIP[a.status][1]}>{ASSET_STATUS_CHIP[a.status][0]}</Chip>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title="Documents">
          {c.documents.length === 0 ? (
            <p className="text-[14px] text-muted">No documents attached.</p>
          ) : (
            <ul className="text-[14px]">
              {c.documents.map(d => (
                <li key={d.id} className="py-0.5">
                  <FileRefLink file={d} />
                </li>
              ))}
            </ul>
          )}
        </Section>
        {(c.previous || c.renewal) && (
          <Section title="Renewals">
            <dl>
              {c.previous && (
                <KV label="Renews">
                  <button type="button" className="hover:underline" onClick={() => onOpen(c.previous!.id)}>
                    {c.previous.title} ({CONTRACT_STATUS_CHIP[c.previous.status][0]})
                  </button>
                </KV>
              )}
              {c.renewal && (
                <KV label="Renewed by">
                  <button type="button" className="hover:underline" onClick={() => onOpen(c.renewal!.id)}>
                    {c.renewal.title} ({CONTRACT_STATUS_CHIP[c.renewal.status][0]})
                  </button>
                </KV>
              )}
            </dl>
          </Section>
        )}
      </>
    );
  }

  const footer =
    c && load.error == null ? (
      <div className="flex flex-wrap justify-end gap-2">
        {caps.contracts.delete && c.status === 'DRAFT' && (
          <Button variant="ghost" onClick={() => setDialog('DELETE')}>
            Delete draft
          </Button>
        )}
        {caps.contracts.edit && c.status === 'ACTIVE' && (
          <Button variant="danger-soft" onClick={() => setDialog('TERMINATE')}>
            Terminate
          </Button>
        )}
        {caps.contracts.create && (c.status === 'ACTIVE' || c.status === 'EXPIRED') && !c.renewal && (
          <Button variant="glass" onClick={() => setDialog('RENEW')}>
            Renew
          </Button>
        )}
        {caps.contracts.edit && (c.status === 'DRAFT' || c.status === 'ACTIVE') && (
          <Button variant="glass" onClick={() => setDialog('EDIT')}>
            Edit
          </Button>
        )}
        {caps.contracts.edit && c.status === 'DRAFT' && (
          <Button onClick={() => setDialog('ACTIVATE')}>Activate</Button>
        )}
      </div>
    ) : undefined;

  return (
    <>
      <Drawer open onClose={onClose} title="Contract" size={640} footer={footer}>
        {body}
      </Drawer>
      {c && dialog === 'EDIT' && (
        <ContractFormDialog
          contract={c}
          onClose={() => setDialog(null)}
          onStale={() => (setDialog(null), setStale(true))}
          onDone={() => after(`${c.title} saved.`)}
        />
      )}
      {c && dialog === 'ACTIVATE' && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Activate ${c.title}`}
          description={
            c.previous
              ? `${c.previous.title} becomes Renewed and its assets move to this contract.`
              : 'Covered assets show this AMC and expiry reminders start.'
          }
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                loading={busy}
                onClick={() =>
                  void run(
                    () => contractsService.activate(c.id, { version: c.version }),
                    `${c.title} is active.`,
                  )
                }
              >
                Activate
              </Button>
            </>
          }
        >
          {error ? (
            <Alert tone="bad">{error}</Alert>
          ) : (
            <p className="text-[14px]">The vendor must be active and the end date must not have passed.</p>
          )}
        </Modal>
      )}
      {c && dialog === 'DELETE' && (
        <Modal
          open
          onClose={() => setDialog(null)}
          title={`Delete ${c.title}`}
          description="Only a draft can be deleted."
          footer={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await contractsService.remove(c.id, { version: c.version });
                    toast.show(`${c.title} deleted.`);
                    onChanged();
                    onClose();
                  } catch (e) {
                    failed(e);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Delete draft
              </Button>
            </>
          }
        >
          {error ? <Alert tone="bad">{error}</Alert> : <p className="text-[14px]">This cannot be undone.</p>}
        </Modal>
      )}
      {c && dialog === 'RENEW' && (
        <RenewDialog
          contract={c}
          onClose={() => setDialog(null)}
          onError={e => isStale(e) && (setDialog(null), setStale(true))}
          onDone={r => {
            toast.show(`Renewal ${r.title} saved as a draft.`);
            setDialog(null);
            onChanged();
            onOpen(r.id);
          }}
        />
      )}
      {c && dialog === 'TERMINATE' && (
        <TerminateDialog
          contract={c}
          onClose={() => setDialog(null)}
          onError={e => isStale(e) && (setDialog(null), setStale(true))}
          onDone={() => after(`${c.title} terminated.`)}
        />
      )}
    </>
  );
}

/** 8.2.3 renew (Idem): new dates, value, optional instalment and title; creates a DRAFT linked to this one. */
function RenewDialog({
  contract: c,
  onClose,
  onDone,
  onError,
}: {
  contract: ContractDetail;
  onClose: () => void;
  onDone: (r: ContractDetail) => void;
  onError: (e: unknown) => void;
}) {
  const d = renewalDefaults(c);
  const [f, setF] = useState({ ...d, installment: '', title: renewalTitle(c, d.startDate) });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<typeof f>) => setF(prev => ({ ...prev, ...p }));
  const submit = async () => {
    setError(null);
    const { body, errors: e } = renewBody(c, f);
    setErrors(e);
    if (!body) return;
    setBusy(true);
    try {
      onDone(await contractsService.renew(c.id, body));
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(vendorsError(x));
      onError(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Renew ${c.title}`}
      description="A new draft with the same terms is created. Activating it moves the covered assets to it."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} onClick={() => void submit()}>
            Create renewal
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <div className="grid grid-cols-1 gap-x-3 sm:grid-cols-2">
        <Input
          label="Start date"
          type="date"
          required
          value={f.startDate}
          error={errors.startDate}
          onChange={e => set({ startDate: e.target.value })}
        />
        <Input
          label="End date"
          type="date"
          required
          value={f.endDate}
          error={errors.endDate}
          onChange={e => set({ endDate: e.target.value })}
        />
        <Input
          label="Value (₹)"
          required
          inputMode="decimal"
          value={f.value}
          error={errors.value ?? errors.valuePaise}
          onChange={e => set({ value: e.target.value })}
        />
        <Input
          label="Instalment (₹, optional)"
          inputMode="decimal"
          value={f.installment}
          error={errors.installment ?? errors.installmentPaise}
          onChange={e => set({ installment: e.target.value })}
        />
      </div>
      <Input
        label="New title (optional)"
        value={f.title}
        maxLength={150}
        placeholder={c.title}
        error={errors.title}
        onChange={e => set({ title: e.target.value })}
      />
    </Modal>
  );
}

/** 8.2.3 terminate: date between the start and today, reason 10-500 (BR-21-20). */
function TerminateDialog({
  contract: c,
  onClose,
  onDone,
  onError,
}: {
  contract: ContractDetail;
  onClose: () => void;
  onDone: () => void;
  onError: (e: unknown) => void;
}) {
  const today = todayIST();
  const [on, setOn] = useState(today < c.startDate ? c.startDate : today);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setError(null);
    const e: Record<string, string> = {};
    if (!on || on > today || on < c.startDate) e.terminatedOn = 'Pick a date from the start date to today.';
    const r = reason.trim();
    if (r.length < 10 || r.length > 500) e.reason = 'Enter 10 to 500 characters.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      await contractsService.terminate(c.id, { terminatedOn: on, reason: r, version: c.version });
      onDone();
    } catch (x) {
      setErrors(fieldErrorsOf(x));
      setError(vendorsError(x));
      onError(x);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Terminate ${c.title}`}
      description="Covered assets keep the link and show the AMC as terminated."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void submit()}>
            Terminate
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      <Input
        label="Terminated on"
        type="date"
        required
        min={c.startDate}
        max={today}
        value={on}
        error={errors.terminatedOn}
        onChange={e => setOn(e.target.value)}
      />
      <Textarea
        label="Reason"
        required
        value={reason}
        maxLength={500}
        error={errors.reason}
        onChange={e => setReason(e.target.value)}
      />
    </Modal>
  );
}
