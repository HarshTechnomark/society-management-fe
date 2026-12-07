'use client';
import { useEffect, useRef, useState } from 'react';
import { FileField, KV, useUploadsPending } from '@/components/residents/common';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Textarea } from '@/components/ui/Textarea';
import { useToast } from '@/components/ui/Toast';
import { useMe } from '@/lib/auth';
import { shortDate } from '@/lib/money';
import { vendorsService } from '@/services/vendors.vendors';
import type { BankReveal, BankSummary, VendorDetail } from '@/types/vendors';
import {
  BANK_STATUS_CHIP,
  IFSC_RE,
  VENDOR_DOC_ACCEPT,
  VENDOR_DOC_MAX_BYTES,
  fieldErrorsOf,
  isStale,
  vendorsError,
  warningText,
} from '../format';
import { useVendorsCaps } from '../hooks';

/** How long a revealed account number stays on screen (BR-21-9). */
export const REVEAL_MS = 15_000;

/** Client checks of 8.1.6 (BR-21-6). */
export function bankFormErrors(f: {
  accountHolder: string;
  ifsc: string;
  accountNumber: string;
  confirmAccountNumber: string;
}): Record<string, string> {
  const e: Record<string, string> = {};
  const holder = f.accountHolder.trim();
  if (holder.length < 2 || holder.length > 150)
    e.accountHolder = 'Enter the account holder (2 to 150 characters).';
  if (!IFSC_RE.test(f.ifsc.trim().toUpperCase())) e.ifsc = 'The IFSC is not valid (like HDFC0001234).';
  if (!/^\d{9,18}$/.test(f.accountNumber.trim())) e.accountNumber = 'Enter 9 to 18 digits.';
  else if (f.confirmAccountNumber.trim() !== f.accountNumber.trim())
    e.confirmAccountNumber = 'The two account numbers do not match.';
  return e;
}

/**
 * S3 Bank tab (BR-21-6 … 9, 6.2): the verified card with "Show full number" (step-up, `finance.bank.view`), the
 * pending card with requester and Verify / Reject (only for holders of the verify keys who are not the maker), and
 * Add / Change bank details (always goes to PENDING_VERIFICATION). Step-up prompts come from the API client.
 */
export function BankPanel({
  vendor: v,
  onChanged,
  onStale,
}: {
  vendor: VendorDetail;
  onChanged: () => void;
  onStale: () => void;
}) {
  const caps = useVendorsCaps();
  const toast = useToast();
  const { me } = useMe();
  const [shown, setShown] = useState<BankReveal | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [dialog, setDialog] = useState<'CHANGE' | 'APPROVE' | 'REJECT' | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setShown(null);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const reveal = async () => {
    setRevealing(true);
    try {
      const r = await vendorsService.revealBank(v.id);
      setShown(r);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(hide, REVEAL_MS);
    } catch (e) {
      toast.show(vendorsError(e), 'warning');
    } finally {
      setRevealing(false);
    }
  };

  const done = (message: string, r?: BankSummary) => {
    setDialog(null);
    toast.show(message);
    for (const w of r?.warnings ?? []) toast.show(warningText(w), 'warning');
    onChanged();
  };
  const failed = (e: unknown) => {
    if (isStale(e)) {
      setDialog(null);
      onStale();
    }
  };

  const verified = !!v.bankMasked;
  const p = v.pendingBank;
  const isMaker = !!p?.requestedBy && p.requestedBy.id === me?.user.id;
  const [statusLabel, statusTone] = BANK_STATUS_CHIP[v.bankStatus];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Chip tone={statusTone}>Bank: {statusLabel}</Chip>
        {caps.bank.propose && (
          <Button size="sm" variant="glass" onClick={() => setDialog('CHANGE')}>
            {verified || p ? 'Change bank details' : 'Add bank details'}
          </Button>
        )}
      </div>

      {!verified && !p && (
        <p className="text-[14px] text-muted">
          No bank details yet. Payments to this vendor stay blocked until details are added and verified by
          someone else.
        </p>
      )}

      {verified && (
        <article className="mb-3 rounded-2xl bg-white/60 p-4" aria-label="Verified bank details">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold">Verified account</h3>
            <Chip tone="ok">Verified</Chip>
          </div>
          <dl>
            <KV label="Account">
              <span className="inline-flex items-center gap-2 tabular-nums">
                <span data-testid="bank-number">{shown?.accountNumber ?? v.bankMasked}</span>
                {caps.bank.reveal && (
                  <Button
                    size="xs"
                    variant="ghost"
                    loading={revealing}
                    onClick={() => (shown ? hide() : void reveal())}
                  >
                    {shown ? 'Hide' : 'Show full number'}
                  </Button>
                )}
              </span>
            </KV>
            <KV label="IFSC">{shown?.ifsc ?? v.bankIfsc ?? '-'}</KV>
            <KV label="Holder">{shown?.accountHolder ?? v.bankAccountHolder ?? '-'}</KV>
            {v.bankVerifiedBy && (
              <KV label="Verified by">
                {v.bankVerifiedBy.name}
                {v.bankVerifiedAt ? `, ${shortDate(v.bankVerifiedAt)}` : ''}
              </KV>
            )}
          </dl>
        </article>
      )}

      {p && (
        <article className="rounded-2xl bg-[#f6e6c9]/60 p-4" aria-label="Pending bank details">
          <div className="mb-1 flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold">New details waiting for verification</h3>
            <Chip tone="warn">Pending</Chip>
          </div>
          {p.sharedWithVendorCode && (
            <div className="mb-2">
              <Alert tone="bad">
                {warningText({ code: 'BANK_ACCOUNT_SHARED', vendorCode: p.sharedWithVendorCode })}
              </Alert>
            </div>
          )}
          <dl>
            <KV label="Account">
              <span className="tabular-nums">{p.masked}</span>
            </KV>
            <KV label="IFSC">{p.ifsc}</KV>
            <KV label="Holder">{p.holder}</KV>
            <KV label="Requested by">
              {p.requestedBy?.name ?? '-'}
              {p.requestedAt ? `, ${shortDate(p.requestedAt)}` : ''}
            </KV>
          </dl>
          <p className="mt-2 text-[13px] text-muted">
            Payments to this vendor stay blocked until these details are verified or rejected. Compare the
            last 4 digits with the cancelled cheque in Documents before verifying.
          </p>
          {isMaker ? (
            <p className="mt-2 text-[13px] font-semibold">
              You made this change, so someone else must verify it.
            </p>
          ) : (
            caps.bank.verify && (
              <div className="mt-3 flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="danger-soft" onClick={() => setDialog('REJECT')}>
                  Reject
                </Button>
                <Button size="sm" onClick={() => setDialog('APPROVE')}>
                  Verify
                </Button>
              </div>
            )
          )}
        </article>
      )}

      {dialog === 'CHANGE' && (
        <BankDetailsDialog
          vendor={v}
          onClose={() => setDialog(null)}
          onDone={r => done('Bank details sent for verification.', r)}
          onError={failed}
        />
      )}
      {(dialog === 'APPROVE' || dialog === 'REJECT') && (
        <VerifyBankDialog
          vendor={v}
          decision={dialog}
          onClose={() => setDialog(null)}
          onDone={r => done(dialog === 'APPROVE' ? 'Bank details verified.' : 'Bank change rejected.', r)}
          onError={failed}
        />
      )}
    </div>
  );
}

/** 8.1.6 PUT bank details (step-up): holder, IFSC, number twice, optional cancelled cheque. */
function BankDetailsDialog({
  vendor,
  onClose,
  onDone,
  onError,
}: {
  vendor: VendorDetail;
  onClose: () => void;
  onDone: (r: BankSummary) => void;
  onError: (e: unknown) => void;
}) {
  const [f, setF] = useState({
    accountHolder: vendor.bankAccountHolder ?? vendor.legalName,
    ifsc: '',
    accountNumber: '',
    confirmAccountNumber: '',
  });
  const [cheque, setCheque] = useState<number | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const uploads = useUploadsPending();
  const set = (p: Partial<typeof f>) => setF(prev => ({ ...prev, ...p }));

  const submit = async () => {
    setError(null);
    const e = bankFormErrors(f);
    setErrors(e);
    if (Object.keys(e).length) return;
    setBusy(true);
    try {
      const r = await vendorsService.proposeBank(vendor.id, {
        accountHolder: f.accountHolder.trim(),
        ifsc: f.ifsc.trim().toUpperCase(),
        accountNumber: f.accountNumber.trim(),
        confirmAccountNumber: f.confirmAccountNumber.trim(),
        ...(cheque ? { cancelledChequeFileId: cheque } : {}),
        version: vendor.version,
      });
      onDone(r);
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
      title={`Bank details of ${vendor.legalName}`}
      description="The new details are used only after someone else verifies them. The current verified details stay until then."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={busy} disabled={uploads.uploading} onClick={() => void submit()}>
            Send for verification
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
        label="Account holder"
        required
        value={f.accountHolder}
        maxLength={150}
        error={errors.accountHolder}
        onChange={e => set({ accountHolder: e.target.value })}
      />
      <Input
        label="IFSC"
        required
        value={f.ifsc}
        maxLength={11}
        autoCapitalize="characters"
        error={errors.ifsc}
        onChange={e => set({ ifsc: e.target.value.toUpperCase() })}
      />
      <Input
        label="Account number"
        required
        inputMode="numeric"
        autoComplete="off"
        value={f.accountNumber}
        maxLength={18}
        error={errors.accountNumber}
        onChange={e => set({ accountNumber: e.target.value })}
      />
      <Input
        label="Account number again"
        required
        inputMode="numeric"
        autoComplete="off"
        value={f.confirmAccountNumber}
        maxLength={18}
        error={errors.confirmAccountNumber}
        onPaste={e => e.preventDefault()}
        onChange={e => set({ confirmAccountNumber: e.target.value })}
      />
      <FileField
        label="Cancelled cheque (optional)"
        purpose="VENDOR_DOCUMENT"
        accept={VENDOR_DOC_ACCEPT}
        maxBytes={VENDOR_DOC_MAX_BYTES}
        camera
        hint="Added to the KYC documents so the verifier can compare."
        onChange={setCheque}
        onBusyChange={uploads.track}
      />
    </Modal>
  );
}

/** 8.1.7 verify (step-up, Idem): APPROVE with an optional note, REJECT with a reason of 10-500 characters. */
function VerifyBankDialog({
  vendor,
  decision,
  onClose,
  onDone,
  onError,
}: {
  vendor: VendorDetail;
  decision: 'APPROVE' | 'REJECT';
  onClose: () => void;
  onDone: (r: BankSummary) => void;
  onError: (e: unknown) => void;
}) {
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const approve = decision === 'APPROVE';
  const p = vendor.pendingBank;

  const submit = async () => {
    setError(null);
    const r = reason.trim();
    const bad = approve ? r.length > 500 : r.length < 10 || r.length > 500;
    setLocal(bad ? (approve ? 'Use at most 500 characters.' : 'Enter 10 to 500 characters.') : null);
    if (bad) return;
    setBusy(true);
    try {
      const res = await vendorsService.verifyBank(vendor.id, {
        decision,
        ...(r ? { reason: r } : {}),
        version: vendor.version,
      });
      onDone(res);
    } catch (x) {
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
      title={approve ? 'Verify bank details' : 'Reject bank change'}
      description={
        approve
          ? `Account ${p?.masked ?? ''} (${p?.ifsc ?? ''}) replaces the verified details and payments can go to it.`
          : 'The new details are dropped; the old verified details, if any, stay.'
      }
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={approve ? 'primary' : 'danger'} loading={busy} onClick={() => void submit()}>
            {approve ? 'Verify' : 'Reject'}
          </Button>
        </>
      }
    >
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {p?.sharedWithVendorCode && (
        <div className="mb-3">
          <Alert tone="bad">
            {warningText({ code: 'BANK_ACCOUNT_SHARED', vendorCode: p.sharedWithVendorCode })}
          </Alert>
        </div>
      )}
      <Textarea
        label={approve ? 'Note (optional)' : 'Reason'}
        required={!approve}
        value={reason}
        maxLength={500}
        error={local}
        onChange={e => setReason(e.target.value)}
      />
    </Modal>
  );
}
