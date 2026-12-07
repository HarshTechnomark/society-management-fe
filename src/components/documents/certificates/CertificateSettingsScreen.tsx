'use client';
import { useState } from 'react';
import { ConfirmReason } from '@/components/common/ConfirmReason';
import { Card, Page, PageHead } from '@/components/common/PageHead';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { documentsSettingsService, certificatesConfigOf } from '@/services/documents.settings';
import {
  CERTIFICATE_TYPES,
  DOCUMENTS_SETTING_KEYS,
  DUES_POLICIES,
  OWNER_ONLY_CERTIFICATE_TYPES,
  REQUESTERS,
  type CertificateType,
  type CertificatesConfig,
  type DuesPolicy,
  type Requesters,
} from '@/types/documents';
import type { SettingChange, SettingItem } from '@/types/societySetup';
import {
  CERTIFICATE_TYPE_LABEL,
  DUES_POLICY_LABEL,
  REQUESTERS_LABEL,
  documentsError,
  isStale,
} from '../format';
import { useDocumentsCaps, useDocumentsSettings } from '../hooks';
import { CertLoad } from './certShared';

const NAMESPACES = ['certificates' as const];
const FEE_MAX_PAISE = 1_000_000;

interface RowDraft {
  enabled: boolean;
  fee: string;
  duesPolicy: DuesPolicy;
  requesters: Requesters;
  validity: string;
}
type Draft = Record<CertificateType, RowDraft>;

const toDraft = (c: CertificatesConfig): Draft =>
  Object.fromEntries(
    CERTIFICATE_TYPES.map(t => [
      t,
      {
        enabled: c[t].enabled,
        fee: String(c[t].feePaise / 100),
        duesPolicy: c[t].duesPolicy,
        requesters: c[t].requesters,
        validity: c[t].validityDays == null ? '' : String(c[t].validityDays),
      },
    ]),
  ) as Draft;

/** BR-23-17: NO_DUES always checks dues; owner-only types keep `requesters` OWNER. */
export const duesLocked = (t: CertificateType) => t === 'NO_DUES';
export const requestersLocked = (t: CertificateType) => OWNER_ONLY_CERTIFICATE_TYPES.includes(t);

/**
 * Checks the draft against BR-23-17 (fee ₹0-₹10,000, validity 1-3650 days or empty for no expiry) and builds the
 * `certificates.config` value. Errors are keyed `<type>.<field>`.
 */
export function configFromDraft(d: Draft): { config: CertificatesConfig; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const config = {} as CertificatesConfig;
  for (const t of CERTIFICATE_TYPES) {
    const r = d[t];
    const feeText = r.fee.replace(/,/g, '').trim() || '0';
    const fee = /^\d+(\.\d{1,2})?$/.test(feeText) ? Math.round(Number(feeText) * 100) : NaN;
    if (!Number.isFinite(fee) || fee < 0 || fee > FEE_MAX_PAISE)
      errors[`${t}.feePaise`] = 'Enter ₹0 to ₹10,000.';
    const v = r.validity.trim();
    const validity = v === '' ? null : /^\d+$/.test(v) ? Number(v) : NaN;
    if (validity !== null && (!Number.isInteger(validity) || validity < 1 || validity > 3650))
      errors[`${t}.validityDays`] = 'Enter 1 to 3650 days, or leave empty for no expiry.';
    config[t] = {
      enabled: r.enabled,
      feePaise: Number.isFinite(fee) ? fee : 0,
      duesPolicy: duesLocked(t) ? 'REQUIRE_CLEAR' : r.duesPolicy,
      requesters: requestersLocked(t) ? 'OWNER' : r.requesters,
      validityDays: validity,
    };
  }
  return { config, errors };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function SettingsForm({ rows, onSaved }: { rows: SettingItem[]; onSaved: () => void }) {
  const caps = useDocumentsCaps();
  const toast = useToast();
  const cfg = certificatesConfigOf(rows);
  const cfgRow = rows.find(r => r.key === DOCUMENTS_SETTING_KEYS.certificatesConfig) ?? null;
  const payRow = rows.find(r => r.key === DOCUMENTS_SETTING_KEYS.feePayWithinDays) ?? null;
  const [draft, setDraft] = useState<Draft | null>(() => (cfg ? toDraft(cfg.config) : null));
  const [payDays, setPayDays] = useState(() => String(payRow?.value ?? 7));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [busy, setBusy] = useState(false);
  const [askReason, setAskReason] = useState<SettingChange[] | null>(null);
  if (!cfg || !draft || !cfgRow)
    return <Alert tone="warn">Certificate settings are not available for this society yet.</Alert>;
  const editCfg = caps.certificates.settings.edit && cfgRow.canEdit;
  const editPay = caps.certificates.settings.edit && !!payRow?.canEdit;
  const canEdit = editCfg || editPay;
  const set = (t: CertificateType, patch: Partial<RowDraft>) =>
    setDraft(d => (d ? { ...d, [t]: { ...d[t], ...patch } } : d));

  const save = async (changes: SettingChange[], reason?: string) => {
    setBusy(true);
    setError(null);
    try {
      await documentsSettingsService.save(changes, reason);
      toast.show('Certificate settings saved.');
      onSaved();
    } catch (e) {
      if (isStale(e)) setStale(true);
      else setError(documentsError(e));
    } finally {
      setBusy(false);
    }
  };
  const submit = () => {
    const { config, errors: bad } = configFromDraft(draft);
    const days = payDays.trim();
    const n = /^\d+$/.test(days) ? Number(days) : NaN;
    if (payRow && (!Number.isInteger(n) || n < 1 || n > 30)) bad.feePayWithinDays = 'Enter 1 to 30 days.';
    setErrors(bad);
    if (Object.keys(bad).length) return;
    const changes: SettingChange[] = [];
    if (editCfg && !same(config, cfg.config))
      changes.push({ key: cfgRow.key, value: config, version: cfgRow.version });
    if (payRow && editPay && n !== Number(payRow.value))
      changes.push({ key: payRow.key, value: n, version: payRow.version });
    if (changes.length === 0) return toast.show('Nothing changed.');
    const needsReason = rows.some(r => r.requiresReason && changes.some(c => c.key === r.key));
    if (needsReason) setAskReason(changes);
    else void save(changes);
  };

  return (
    <>
      {stale && (
        <div className="mb-3">
          <Alert tone="warn">
            Someone else changed these settings just now.{' '}
            <button type="button" className="font-semibold underline" onClick={onSaved}>
              Reload
            </button>
          </Alert>
        </div>
      )}
      {error && (
        <div className="mb-3">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {!canEdit && (
        <div className="mb-3">
          <Alert tone="info">
            You can see these settings. Changing them needs the certificate approver role.
          </Alert>
        </div>
      )}
      <div className="grid gap-3">
        {CERTIFICATE_TYPES.map(t => {
          const r = draft[t];
          return (
            <Card key={t}>
              <fieldset aria-label={CERTIFICATE_TYPE_LABEL[t]} disabled={!editCfg}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="text-[16px] font-bold">{CERTIFICATE_TYPE_LABEL[t]}</h2>
                  <span className="flex items-center gap-2 text-[13px] text-muted">
                    {r.enabled ? 'On' : 'Off'}
                    <Switch
                      label={`${CERTIFICATE_TYPE_LABEL[t]} on`}
                      checked={r.enabled}
                      disabled={!editCfg}
                      onChange={v => set(t, { enabled: v })}
                    />
                  </span>
                </div>
                <div className="grid gap-x-3 sm:grid-cols-2">
                  <Input
                    label="Fee (₹)"
                    inputMode="decimal"
                    value={r.fee}
                    error={errors[`${t}.feePaise`]}
                    hint="0 for free. A fee raises an invoice on the flat."
                    onChange={e => set(t, { fee: e.target.value })}
                  />
                  <Input
                    label="Valid for (days)"
                    inputMode="numeric"
                    value={r.validity}
                    error={errors[`${t}.validityDays`]}
                    hint="Leave empty for no expiry."
                    onChange={e => set(t, { validity: e.target.value })}
                  />
                  <Select
                    label="Dues"
                    value={duesLocked(t) ? 'REQUIRE_CLEAR' : r.duesPolicy}
                    disabled={!editCfg || duesLocked(t)}
                    hint={duesLocked(t) ? 'A no-dues certificate always needs clear dues.' : undefined}
                    onChange={e => set(t, { duesPolicy: e.target.value as DuesPolicy })}
                    options={DUES_POLICIES.map(p => ({ value: p, label: DUES_POLICY_LABEL[p] }))}
                  />
                  <Select
                    label="Who can ask"
                    value={requestersLocked(t) ? 'OWNER' : r.requesters}
                    disabled={!editCfg || requestersLocked(t)}
                    hint={requestersLocked(t) ? 'Only owners can ask for this certificate.' : undefined}
                    onChange={e => set(t, { requesters: e.target.value as Requesters })}
                    options={REQUESTERS.map(p => ({ value: p, label: REQUESTERS_LABEL[p] }))}
                  />
                </div>
              </fieldset>
            </Card>
          );
        })}
        {payRow && (
          <Card title="Fee payment">
            <Input
              label="Days to pay the fee"
              inputMode="numeric"
              value={payDays}
              disabled={!editPay}
              error={errors.feePayWithinDays}
              hint="An unpaid fee after this many days closes the request as expired (1 to 30)."
              onChange={e => setPayDays(e.target.value)}
            />
          </Card>
        )}
      </div>
      {canEdit && (
        <div className="mt-4 flex justify-end">
          <Button loading={busy} onClick={submit}>
            Save settings
          </Button>
        </div>
      )}
      <ConfirmReason
        open={askReason !== null}
        title="Why the change?"
        description="This setting keeps a reason in the audit trail."
        confirmLabel="Save"
        variant="primary"
        maxLength={300}
        onCancel={() => setAskReason(null)}
        onConfirm={async reason => {
          const changes = askReason ?? [];
          setAskReason(null);
          await save(changes, reason);
        }}
      />
    </>
  );
}

/**
 * Certificates › Settings (spec 11.1, setting `certificates.config` of 7.14 and `certificates.feePayWithinDays`):
 * per type on / off, fee, dues policy, who can ask (owner-only types locked) and validity. Anyone with
 * `documents.certificates.view` sees it; `documents.certificates.approve` edits (BE README D14).
 */
export function CertificateSettingsScreen() {
  const load = useDocumentsSettings(NAMESPACES);
  return (
    <Page>
      <PageHead
        title="Certificate settings"
        sub="Which certificates residents can ask for, what they cost and how long they stay valid."
      />
      <CertLoad load={load} feature="Certificate settings" rows={4}>
        {rows => (
          <SettingsForm
            key={rows.map(r => `${r.key}:${r.version}`).join(',')}
            rows={rows}
            onSaved={load.reload}
          />
        )}
      </CertLoad>
    </Page>
  );
}
