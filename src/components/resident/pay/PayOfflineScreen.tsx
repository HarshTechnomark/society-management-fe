'use client';
import { useEffect, useRef, useState } from 'react';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { rupeesToPaise } from '@/components/payments/resident/format';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { useToast } from '@/components/ui/Toast';
import { PERMISSIONS } from '@/constants/permissions';
import { useLoad } from '@/hooks/useLoad';
import { usePermission } from '@/hooks/usePermission';
import { fileUploadAvailable, uploadFile } from '@/lib/fileUpload';
import { useT } from '@/lib/i18n';
import { todayIST } from '@/lib/indiaDate';
import { inr } from '@/lib/money';
import { useOnline } from '@/lib/resident/online';
import { useActiveUnit } from '@/lib/resident/units';
import { paymentsResidentService as svc } from '@/services/paymentsResident.service';
import { residentPayService } from '@/services/residentPay.service';
import type { DeclareInput } from '@/types/paymentsResident';
import { Empty, NeedsInternet, PageError, Skeleton } from '../states/States';
import { errorText } from '../states/errorKey';

type Method = DeclareInput['method'];
interface Draft {
  method: Method;
  amount: string;
  date: string;
  reference: string;
  note: string;
}

/** The "I paid by bank transfer" form is kept as a draft per flat until it is sent (spec 11.6, offline column). */
export const draftKey = (unitId: number) => `sa_pay_declare_${unitId}`;
const readDraft = (unitId: number): Draft | null => {
  try {
    const raw = localStorage.getItem(draftKey(unitId));
    return raw ? (JSON.parse(raw) as Draft) : null;
  } catch {
    return null;
  }
};
const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/**
 * Pay › Pay offline (spec 11.6): the society's bank details (module 12 `offlineInstructions`) and the "I paid by bank
 * transfer" form with proof upload, for the active flat.
 */
export function PayOfflineScreen() {
  const { t } = useT();
  const { activeUnitId, activeUnit, loading } = useActiveUnit();
  const pay = useLoad(
    () => (activeUnitId ? svc.payables(activeUnitId) : Promise.resolve(null)),
    `offline-${activeUnitId ?? 0}`,
  );
  let body;
  if (!activeUnitId) body = loading ? <Skeleton lines={4} card /> : <Empty title={t('shell.flat.none')} />;
  else if (pay.error) body = <PageError error={pay.error} onRetry={pay.reload} />;
  else if (pay.loading || !pay.data) body = <Skeleton lines={5} card />;
  else
    body = (
      <div className="grid gap-4 min-[1001px]:grid-cols-[1fr_1fr]">
        <Card title={t('pay.offline.bank')}>
          {pay.data.offlineInstructions ? (
            <p className="whitespace-pre-line text-[14.5px]" data-testid="bank-details">
              {pay.data.offlineInstructions}
            </p>
          ) : (
            <p className="text-[14px] text-muted">{t('pay.offline.noBank')}</p>
          )}
          <p className="mt-3 text-[13.5px] text-muted">
            {t('pay.offline.due', { amount: inr(pay.data.totalDuesPaise) })}
          </p>
        </Card>
        <DeclareForm unitId={activeUnitId} unitLabel={activeUnit?.label ?? pay.data.unit.label} />
      </div>
    );
  return (
    <Page>
      <PageHead title={t('pay.offline.title')} sub={t('pay.offline.sub')} />
      {body}
    </Page>
  );
}

function DeclareForm({ unitId, unitLabel }: { unitId: number; unitLabel: string }) {
  const { t } = useT();
  const toast = useToast();
  const online = useOnline();
  const canDeclare = usePermission(PERMISSIONS.resident.payments.create);
  const [draft, setDraft] = useState<Draft>(
    () => readDraft(unitId) ?? { method: 'NEFT', amount: '', date: todayIST(), reference: '', note: '' },
  );
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // one key per intent: a retry after an error resends the same key (BR-25-21)
  const intent = useRef<string | null>(null);

  useEffect(() => {
    if (sent) return;
    try {
      localStorage.setItem(draftKey(unitId), JSON.stringify(draft));
    } catch {
      /* private mode */
    }
  }, [draft, unitId, sent]);

  if (!canDeclare) return null;
  const set = (k: keyof Draft) => (v: string) => {
    intent.current = null;
    setDraft(d => ({ ...d, [k]: v }));
  };

  const submit = async () => {
    const paise = rupeesToPaise(draft.amount);
    const e: Record<string, string> = {};
    if (paise === null || paise < 100) e.amount = t('pay.offline.err.amount');
    if (!draft.date) e.date = t('pay.offline.err.date');
    if (!draft.reference.trim()) e.reference = t('pay.offline.err.reference');
    if (!file) e.file = t('pay.offline.err.file');
    setErrors(e);
    if (Object.keys(e).length > 0 || paise === null || !file) return;
    setBusy(true);
    setProblem(null);
    intent.current ??= newKey();
    try {
      const up = await uploadFile(file, 'PAYMENT_PROOF');
      await residentPayService.declare(
        {
          unitId,
          method: draft.method,
          amountPaise: paise,
          paymentDate: draft.date,
          referenceNo: draft.reference.trim(),
          fileIds: [up.fileId],
          ...(draft.note.trim() ? { note: draft.note.trim() } : {}),
        },
        intent.current,
      );
      try {
        localStorage.removeItem(draftKey(unitId));
      } catch {
        /* ignore */
      }
      setSent(true);
      toast.show(t('pay.offline.sent'));
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  if (sent)
    return (
      <Card title={t('pay.offline.formTitle')}>
        <Alert tone="ok">{t('pay.offline.sent')}</Alert>
      </Card>
    );
  return (
    <Card title={t('pay.offline.formTitle')} sub={unitLabel}>
      {problem && (
        <Alert tone="bad" className="mb-3">
          {problem}
        </Alert>
      )}
      <Select
        label={t('pay.offline.method')}
        value={draft.method}
        onChange={ev => set('method')(ev.target.value)}
        options={[
          { value: 'NEFT', label: 'NEFT' },
          { value: 'IMPS', label: 'IMPS' },
          { value: 'RTGS', label: 'RTGS' },
          { value: 'UPI_TO_BANK', label: t('pay.offline.upiToBank') },
        ]}
      />
      <Input
        label={t('pay.offline.amount')}
        inputMode="decimal"
        value={draft.amount}
        onChange={ev => set('amount')(ev.target.value)}
        error={errors.amount}
      />
      <Input
        label={t('pay.offline.date')}
        type="date"
        max={todayIST()}
        value={draft.date}
        onChange={ev => set('date')(ev.target.value)}
        error={errors.date}
      />
      <Input
        label={t('pay.offline.reference')}
        value={draft.reference}
        onChange={ev => set('reference')(ev.target.value)}
        error={errors.reference}
      />
      <div className="mb-3">
        <label className="mb-1 block text-[13.5px] font-semibold" htmlFor="declare-proof">
          {t('pay.offline.proof')}
        </label>
        <input
          id="declare-proof"
          type="file"
          accept="image/*,application/pdf"
          onChange={ev => {
            intent.current = null;
            setFile(ev.target.files?.[0] ?? null);
          }}
          className="block w-full text-[14px]"
        />
        {!fileUploadAvailable() && (
          <p className="mt-1 text-[12.5px] text-muted">{t('pay.offline.uploadUnavailable')}</p>
        )}
        {errors.file && (
          <p role="alert" className="mt-1 text-[12.5px] text-bad">
            {errors.file}
          </p>
        )}
      </div>
      <Input
        label={t('pay.offline.note')}
        maxLength={300}
        value={draft.note}
        onChange={ev => set('note')(ev.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button loading={busy} disabled={!online} onClick={submit}>
          {t('pay.offline.send')}
        </Button>
        {!online && (
          <>
            <NeedsInternet />
            <span className="text-[13px] text-muted">{t('pay.offline.draftKept')}</span>
          </>
        )}
      </div>
    </Card>
  );
}
