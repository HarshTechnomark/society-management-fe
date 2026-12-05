'use client';
import { useState } from 'react';
import { QrCode } from '@/components/auth/QrCode';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { Textarea } from '@/components/ui/Textarea';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { staffService } from '@/services/staff.people';
import {
  EXIT_REASONS,
  type Credential,
  type ExitReason,
  type LoginRole,
  type StaffDetail,
  type StaffExitResult,
} from '@/types/staff';
import {
  CATEGORY_LABEL,
  EXIT_REASON_LABEL,
  LOGIN_ROLE_LABEL,
  fieldErrorsOf,
  isStale,
  loginRolesFor,
  staffError,
} from '../format';

/** Small helper: run a call, keep the readable error in the dialog. */
function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await fn();
    } catch (e) {
      setError(staffError(e));
      setFields(fieldErrorsOf(e));
      throw e;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, fields, run, setError };
}

/**
 * Exit (8.5, BR-20-8): exit date (joining … today + 30) and reason; says what will be cancelled. `onDone` gets the
 * counts so the caller can report them.
 */
export function ExitDialog({
  staff,
  onClose,
  onDone,
  onError,
}: {
  staff: StaffDetail;
  onClose: () => void;
  onDone: (r: StaffExitResult) => void;
  /** Called with the raw error (STALE_VERSION handling stays with the drawer). */
  onError?: (e: unknown) => void;
}) {
  const [exitDate, setExitDate] = useState(todayIST());
  const [exitReason, setExitReason] = useState<ExitReason | ''>('');
  const [reason, setReason] = useState('');
  const [local, setLocal] = useState<Record<string, string>>({});
  const s = useSubmit();
  const max = addDaysIST(todayIST(), 30);
  const later = staff.upcomingShifts.filter(x => x.dutyDate > exitDate && x.status !== 'CANCELLED').length;

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!exitDate || exitDate < staff.joiningDate || exitDate > max)
      e.exitDate = 'The exit date must be after joining and at most 30 days ahead.';
    if (!exitReason) e.exitReason = 'Pick the exit reason.';
    const r = reason.trim();
    if (r.length < 5 || r.length > 300) e.reason = 'Enter 5 to 300 characters.';
    setLocal(e);
    if (Object.keys(e).length) return;
    await s
      .run(async () => {
        const res = await staffService.exit(staff.id, {
          exitDate,
          exitReason: exitReason as ExitReason,
          reason: r,
          version: staff.version,
        });
        onDone(res);
      })
      .catch(x => onError?.(x));
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Record exit of ${staff.name}`}
      description="Exit is final. A rehire is a new record."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" loading={s.busy} onClick={() => void submit()}>
            Record exit
          </Button>
        </>
      }
    >
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <Input
        label="Exit date"
        type="date"
        required
        min={staff.joiningDate}
        max={max}
        value={exitDate}
        error={local.exitDate ?? s.fields.exitDate}
        onChange={e => setExitDate(e.target.value)}
      />
      <Select
        label="Exit reason"
        required
        value={exitReason}
        error={local.exitReason ?? s.fields.exitReason}
        onChange={e => setExitReason(e.target.value as ExitReason | '')}
        options={[
          { value: '', label: 'Pick a reason' },
          ...EXIT_REASONS.map(x => ({ value: x, label: EXIT_REASON_LABEL[x] })),
        ]}
      />
      <Textarea
        label="Note"
        required
        maxLength={300}
        value={reason}
        error={local.reason ?? s.fields.reason}
        onChange={e => setReason(e.target.value)}
      />
      <div data-testid="exit-effects">
        <Alert tone="warn">
          What happens: draft and published shifts after the exit date are cancelled
          {later ? ` (${later} of the next shifts shown)` : ''}, pending leave is cancelled, an open visit is
          closed now{staff.login?.status ? ', and the login is ended' : ''}.
          {staff.login?.status === 'INVITED' &&
            ' A pending invitation blocks the exit: revoke it in Team first.'}
        </Alert>
      </div>
    </Modal>
  );
}

/** Login invite (8.6, BR-20-10): role by category (guard console only for security) and an optional email. */
export function InviteDialog({
  staff,
  onClose,
  onDone,
  onError,
}: {
  staff: StaffDetail;
  onClose: () => void;
  onDone: () => void;
  onError?: (e: unknown) => void;
}) {
  const roles = loginRolesFor(staff.category);
  const [roleKey, setRoleKey] = useState<LoginRole>(roles[0]!);
  const [email, setEmail] = useState('');
  const [local, setLocal] = useState<string | null>(null);
  const s = useSubmit();
  const submit = async () => {
    const em = email.trim().toLowerCase();
    if (em && (em.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em))) {
      setLocal('Enter a valid email or leave it empty.');
      return;
    }
    setLocal(null);
    await s
      .run(async () => {
        await staffService.inviteLogin(staff.id, {
          roleKey,
          ...(em ? { email: em } : {}),
          version: staff.version,
        });
        onDone();
      })
      .catch(x => onError?.(x));
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={`Invite ${staff.name} to log in`}
      description={`An invitation goes to ${staff.mobile}. ${CATEGORY_LABEL[staff.category]} staff can get: ${roles
        .map(r => LOGIN_ROLE_LABEL[r])
        .join(' or ')}.`}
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
      {s.error && (
        <div className="mb-3">
          <Alert tone="bad">{s.error}</Alert>
        </div>
      )}
      <Select
        label="Login for"
        value={roleKey}
        onChange={e => setRoleKey(e.target.value as LoginRole)}
        options={roles.map(r => ({ value: r, label: LOGIN_ROLE_LABEL[r] }))}
      />
      <Input
        label="Email (optional)"
        type="email"
        maxLength={254}
        value={email}
        error={local ?? s.fields.email}
        onChange={e => setEmail(e.target.value)}
      />
    </Modal>
  );
}

const esc = (t: string) =>
  t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** A print sheet with the gate card: name, category, QR and passcode (falls back to printing the page). */
export async function printStaffCard(name: string, label: string, c: Credential): Promise<void> {
  const win = window.open('', '_blank', 'width=480,height=640');
  if (!win) {
    window.print();
    return;
  }
  const { default: QRCode } = await import('qrcode');
  const img = await QRCode.toDataURL(c.qrPayload, { margin: 2, width: 360, errorCorrectionLevel: 'M' });
  win.document.write(
    `<!doctype html><title>${esc(name)}</title>` +
      '<body style="font-family:sans-serif;text-align:center;padding:24px">' +
      `<h1 style="font-size:24px;margin:0 0 4px">${esc(name)}</h1>` +
      `<p style="font-size:15px;margin:0 0 12px">${esc(label)}</p>` +
      `<img src="${img}" width="320" height="320" alt="">` +
      `<p style="font-size:20px;letter-spacing:4px;margin:12px 0 4px">${esc(c.passcode)}</p>` +
      '<p style="font-size:12px">Show this card at the gate. Keep the passcode private.</p></body>',
  );
  win.document.close();
  win.focus();
  win.print();
}

/**
 * Credential card (8.7): hidden until "Show passcode and QR" (each read is audited); Print card; Regenerate the
 * passcode and / or the QR (old ones stop at once).
 */
export function CredentialCard({
  staff,
  canEdit,
  onRegenerated,
  onError,
}: {
  staff: StaffDetail;
  canEdit: boolean;
  onRegenerated: () => void;
  onError: (e: unknown) => void;
}) {
  const [cred, setCred] = useState<Credential | null>(null);
  const [busy, setBusy] = useState(false);
  const [regen, setRegen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const show = async () => {
    setBusy(true);
    setError(null);
    try {
      setCred(await staffService.credential(staff.id));
    } catch (e) {
      setError(staffError(e));
    } finally {
      setBusy(false);
    }
  };
  const label = CATEGORY_LABEL[staff.category];
  if (staff.status === 'EXITED') return <p className="text-[14px] text-muted">Exited staff have no card.</p>;
  return (
    <div>
      {error && (
        <div className="mb-2">
          <Alert tone="bad">{error}</Alert>
        </div>
      )}
      {!cred ? (
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Button size="sm" variant="glass" loading={busy} onClick={() => void show()}>
              Show passcode and QR
            </Button>
          )}
          {canEdit && (
            <Button size="sm" variant="ghost" onClick={() => setRegen(true)}>
              Regenerate
            </Button>
          )}
          {!canEdit && <p className="text-[14px] text-muted">Only staff editors can see the card.</p>}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-4" data-testid="credential-card">
          <QrCode value={cred.qrPayload} label={`Gate QR of ${staff.name}`} />
          <div>
            <p className="text-[13px] text-muted">Passcode</p>
            <p className="font-mono text-[26px] font-bold tracking-[0.2em]">{cred.passcode}</p>
            <p className="text-[12.5px] text-muted">Card version {cred.qrVersion}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="sm" variant="glass" onClick={() => void printStaffCard(staff.name, label, cred)}>
                Print card
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setCred(null)}>
                Hide
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRegen(true)}>
                Regenerate
              </Button>
            </div>
          </div>
        </div>
      )}
      {regen && (
        <RegenerateDialog
          staff={staff}
          onClose={() => setRegen(false)}
          onDone={c => {
            setRegen(false);
            setCred(c);
            onRegenerated();
          }}
          onError={e => {
            if (!isStale(e)) return;
            setRegen(false);
            onError(e);
          }}
        />
      )}
    </div>
  );
}

function RegenerateDialog({
  staff,
  onClose,
  onDone,
  onError,
}: {
  staff: StaffDetail;
  onClose: () => void;
  onDone: (c: Credential) => void;
  onError: (e: unknown) => void;
}) {
  const [passcode, setPasscode] = useState(true);
  const [qr, setQr] = useState(true);
  const s = useSubmit();
  return (
    <Modal
      open
      onClose={onClose}
      title="Regenerate the gate card"
      description="The old passcode or QR card stops working at once. Print and hand over the new card."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            loading={s.busy}
            disabled={!passcode && !qr}
            onClick={() =>
              void s
                .run(async () =>
                  onDone(
                    await staffService.regenerateCredential(staff.id, {
                      passcode,
                      qr,
                      version: staff.version,
                    }),
                  ),
                )
                .catch(onError)
            }
          >
            Regenerate
          </Button>
        </>
      }
    >
      <Checkbox label="New passcode" checked={passcode} onChange={e => setPasscode(e.target.checked)} />
      <Checkbox label="New QR card" checked={qr} onChange={e => setQr(e.target.checked)} />
      {!passcode && !qr && <p className="text-[13px] text-bad">Pick at least one.</p>}
    </Modal>
  );
}
