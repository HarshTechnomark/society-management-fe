'use client';
import { useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { useLoad } from '@/hooks/useLoad';
import { domesticHelpService as svc } from '@/services/staff.helps';
import type { Credential, HelpDetail } from '@/types/staff';
import { HELP_TYPE_LABEL, isStale, staffError } from '../format';

/**
 * Help credential card (8.7): passcode and QR, drawn in the browser from `GET /domestic-help/:id/credential` (each
 * read is audited), with Print card and Regenerate (new passcode and/or new QR; old ones stop at once, the flats are
 * told without the passcode). Opened only on demand, so the passcode is never fetched with the drawer. `help.version`
 * comes from the drawer, which reloads after a regenerate.
 */
export function CredentialDialog({
  help,
  canRegenerate,
  onClose,
  onChanged,
}: {
  help: Pick<HelpDetail, 'id' | 'name' | 'helpType' | 'version'>;
  canRegenerate: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const toast = useToast();
  const [tick, setTick] = useState(0);
  const [fresh, setFresh] = useState<Credential | null>(null);
  const load = useLoad(() => svc.credential(help.id), `${help.id}-${tick}`);
  const [regen, setRegen] = useState(false);
  const [passcode, setPasscode] = useState(true);
  const [qr, setQr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cred = fresh ?? load.data;

  const regenerate = async () => {
    if (!passcode && !qr) {
      setError('Pick the passcode, the QR card or both.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const c = await svc.regenerateCredential(help.id, { passcode, qr, version: help.version });
      setFresh(c);
      setRegen(false);
      toast.show('New credential issued. The old one no longer works.');
      onChanged();
    } catch (x) {
      setError(isStale(x) ? 'Someone else changed this help. Close and open it again.' : staffError(x));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      sticky
      onClose={onClose}
      title={`Card for ${help.name}`}
      description="The gate accepts this passcode or QR card. Keep it private."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
          {cred && (
            <Button variant="glass" onClick={() => window.print()}>
              Print card
            </Button>
          )}
          {cred && canRegenerate && !regen && (
            <Button variant="danger-soft" onClick={() => setRegen(true)}>
              Regenerate
            </Button>
          )}
        </>
      }
    >
      {load.error != null && !fresh ? (
        <Alert tone="bad">
          {staffError(load.error)}{' '}
          <Button size="xs" variant="glass" onClick={() => setTick(t => t + 1)}>
            Try again
          </Button>
        </Alert>
      ) : !cred ? (
        <div className="skeleton h-48 w-full" aria-busy="true" aria-label="Loading" />
      ) : (
        <div
          className="print-card flex flex-col items-center gap-3 text-center"
          data-testid="credential-card"
        >
          <p className="text-[18px] font-bold">{help.name}</p>
          <p className="text-[13px] text-muted">{HELP_TYPE_LABEL[help.helpType]}</p>
          <QrCode value={cred.qrPayload} label={`QR card of ${help.name}`} />
          <p className="text-[13px] text-muted">Passcode</p>
          <p className="font-mono text-[28px] font-bold tracking-[0.3em]" aria-label="Passcode">
            {cred.passcode}
          </p>
          <p className="text-[12px] text-muted">Card version {cred.qrVersion}</p>
        </div>
      )}
      {regen && (
        <div className="mt-4 rounded-2xl border border-[var(--line)] p-3">
          <p className="mb-2 text-[14px] font-semibold">What should change?</p>
          <Checkbox label="New passcode" checked={passcode} onChange={e => setPasscode(e.target.checked)} />
          <Checkbox
            label="New QR card (old printed cards stop working)"
            checked={qr}
            onChange={e => setQr(e.target.checked)}
          />
          {error && (
            <div className="mb-2">
              <Alert tone="bad">{error}</Alert>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => (setRegen(false), setError(null))}>
              Cancel
            </Button>
            <Button size="sm" variant="danger" loading={busy} onClick={() => void regenerate()}>
              Issue new
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
