'use client';
/**
 * The SOS tile that stays usable on the Lock screen and behind the Kiosk Help card (spec 27 BR-27-8, BR-27-11). One
 * tap opens the category question; the event goes through the engine (`SOS_RAISE`, priority, sent first). When it
 * could not reach the server the SOS Offline card shows Call 112 and the society's emergency numbers (US-27-06).
 */
import { useState } from 'react';
import { uuid } from '@/lib/gate/crypto';
import { useGateEngine, useGateSession, useTakeover } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import { useT, type MessageKey } from '@/lib/i18n';
import type { EmergencyContact, SosCategory } from '@/types/gate';
import { AuthDialog } from './AuthDialog';

const CATEGORIES: SosCategory[] = ['MEDICAL', 'FIRE', 'SECURITY', 'OTHER'];

export function SosOfflineCard({ contacts, onClose }: { contacts: EmergencyContact[]; onClose: () => void }) {
  const { t } = useT();
  return (
    <div data-testid="gate-sos-offline" className="flex flex-col gap-3">
      <a href="tel:112" className="g-btn g-btn-primary !bg-[var(--g-bad-solid)] text-[1.5rem]">
        {t('gate.sosQuick.call112')}
      </a>
      {contacts.map(c => (
        <a key={`${c.label}-${c.number}`} href={`tel:${c.number}`} className="g-btn text-[1.25rem]">
          {t('gate.sosQuick.call', { label: c.label })} · {c.number}
        </a>
      ))}
      <button type="button" className="g-btn" onClick={onClose}>
        {t('gate.takeover.close')}
      </button>
    </div>
  );
}

export function SosQuickButton({ className = '' }: { className?: string }) {
  const { t } = useT();
  const engine = useGateEngine();
  const session = useGateSession();
  const takeover = useTakeover();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<MessageKey | null>(null);
  const raise = async (category: SosCategory) => {
    setBusy(true);
    setError(null);
    const clientEventId = uuid();
    try {
      const r = await engine.recordEvent(
        'SOS_RAISE',
        { clientEventId, category },
        { clientEventId, ...actorOptions(session) },
      );
      setOpen(false);
      if (r.status === 'APPLIED' || r.status === 'CONFLICT')
        takeover.show({ kind: 'SOS', titleKey: 'gate.sosQuick.sent', assertive: true });
      else if (r.status === 'REJECTED') setError('gate.sosQuick.failed');
      else {
        const contacts =
          (
            await engine
              .getCache()
              .config()
              .catch(() => null)
          )?.settings.emergencyContacts ?? [];
        takeover.show({
          kind: 'SOS_OFFLINE',
          assertive: true,
          render: close => <SosOfflineCard contacts={contacts} onClose={close} />,
        });
      }
    } catch {
      setError('gate.sosQuick.failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        data-testid="gate-sos-quick"
        onClick={() => setOpen(true)}
        className={`g-tile flex flex-col items-center justify-center !border-[var(--g-bad-solid)] !bg-[var(--g-bad-solid)] text-white ${className}`}
      >
        <span className="text-[2.5rem] font-black leading-none">{t('gate.sosQuick.button')}</span>
        <span className="text-[1rem] font-semibold">{t('gate.sosQuick.hint')}</span>
      </button>
      {error && !open && (
        <p role="alert" className="g-tone-red mt-2 rounded-xl p-3 font-semibold">
          ! {t(error)}{' '}
          <a href="tel:112" className="underline">
            {t('gate.sosQuick.call112')}
          </a>
        </p>
      )}
      {open && (
        <AuthDialog
          title={t('gate.sosQuick.title')}
          tone="bad"
          testId="gate-sos-dialog"
          onCancel={busy ? undefined : () => setOpen(false)}
        >
          <p className="text-[1.125rem]">{t('gate.sosQuick.text')}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            {CATEGORIES.map(c => (
              <button
                key={c}
                type="button"
                disabled={busy}
                className="g-btn g-btn-primary !bg-[var(--g-bad-solid)] !border-[var(--g-bad-solid)]"
                onClick={() => void raise(c)}
              >
                {t(`gate.sosQuick.category.${c}` as MessageKey)}
              </button>
            ))}
          </div>
          {busy && (
            <p aria-live="assertive" className="mt-3 font-semibold">
              {t('gate.sosQuick.sending')}
            </p>
          )}
          {error && (
            <p role="alert" className="g-tone-red mt-3 rounded-xl p-3 font-semibold">
              ! {t(error)}
            </p>
          )}
          <button type="button" className="g-btn mt-4 w-full" disabled={busy} onClick={() => setOpen(false)}>
            {t('gate.auth.cancel')}
          </button>
        </AuthDialog>
      )}
    </>
  );
}
