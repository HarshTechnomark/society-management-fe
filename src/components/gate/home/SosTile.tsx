'use client';
/**
 * The SOS tile (BR-27-51): always visible. The guard picks what kind of help; `SOS_RAISE` goes through the engine in
 * the priority lane. Online it is sent at once to `POST /gate/sos`; when it could not be sent (offline, or the send
 * failed) the SOS Offline screen asks the guard to call: 112, 100, 101, 108 and the society's emergency contacts.
 */
import { useState } from 'react';
import { useGateEngine, useTakeover, useGateSession } from '@/lib/gate/GateProvider';
import { actorOptions } from '@/lib/gate/session/handover';
import type { EmergencyContact, SosCategory } from '@/types/gate';
import { useT, type MessageKey } from '@/lib/i18n';
import { SosOfflineClose } from '@/components/gate/safety/SosOfflineClose';
import { sosBus } from '@/components/gate/safety/sosBus';
import { useConsoleConfig } from './hooks';

const CATEGORIES: SosCategory[] = ['MEDICAL', 'FIRE', 'SECURITY', 'OTHER'];
const CATEGORY_ICON: Record<SosCategory, string> = {
  MEDICAL: '✚',
  FIRE: '🔥',
  SECURITY: '🛡',
  ELDER: '👵',
  OTHER: '!',
};

/** National numbers first (BR-27-51). */
export const NATIONAL_NUMBERS: { number: string; labelKey: MessageKey }[] = [
  { number: '112', labelKey: 'gate.home.sos.n112' },
  { number: '100', labelKey: 'gate.home.sos.n100' },
  { number: '101', labelKey: 'gate.home.sos.n101' },
  { number: '108', labelKey: 'gate.home.sos.n108' },
];

export function SosOfflineScreen({
  close,
  raisedClientEventId,
}: {
  close: () => void;
  /** 27.6: the queued `SOS_RAISE`, so the guard can close it (false alarm / handled) while still offline. */
  raisedClientEventId?: string;
}) {
  const { t } = useT();
  const contacts: EmergencyContact[] = useConsoleConfig()?.settings.emergencyContacts ?? [];
  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-5" data-testid="gate-sos-offline">
      <span aria-hidden="true" className="text-[5rem] leading-none font-bold">
        !
      </span>
      <h1 className="text-[2.25rem] font-bold">{t('gate.takeover.sosOffline')}</h1>
      <p className="text-[1.25rem]">{t('gate.home.sos.queued')}</p>
      <div className="grid w-full grid-cols-2 gap-[var(--g-gap)] md:grid-cols-4">
        {NATIONAL_NUMBERS.map(n => (
          <a key={n.number} href={`tel:${n.number}`} className="g-btn g-btn-primary flex-col !py-2">
            <span className="text-[1.75rem] font-bold">☎ {n.number}</span>
            <span className="text-[0.875rem]">{t(n.labelKey)}</span>
          </a>
        ))}
      </div>
      {contacts.length > 0 && (
        <div className="grid w-full gap-[var(--g-gap)] md:grid-cols-2">
          {contacts.map(c => (
            <a
              key={`${c.label}-${c.number}`}
              href={`tel:${c.number}`}
              className="g-btn g-btn-primary flex-col !py-2"
            >
              <span className="text-[1.25rem] font-bold">☎ {c.label}</span>
              <span>{c.number}</span>
            </a>
          ))}
        </div>
      )}
      {raisedClientEventId && <SosOfflineClose raisedClientEventId={raisedClientEventId} onDone={close} />}
      <button type="button" className="g-btn min-w-[12rem]" onClick={close}>
        {t('gate.takeover.close')}
      </button>
    </div>
  );
}

export function SosTile() {
  const { t } = useT();
  const engine = useGateEngine();
  const takeover = useTakeover();
  const actor = actorOptions(useGateSession());
  const [busy, setBusy] = useState(false);

  const raise = async (category: SosCategory) => {
    setBusy(true);
    let sent = false;
    let raisedClientEventId: string | undefined;
    try {
      const r = await engine.recordEvent('SOS_RAISE', { clientEventId: '', category }, actor);
      sent = r.status === 'APPLIED' || r.status === 'CONFLICT';
      if (!sent && r.status !== 'REJECTED') raisedClientEventId = r.clientEventId;
      // 27.6: the tablet's own SOS opens no alarm here; the SOS line shows it
      const id = (r.response as { id?: unknown } | undefined)?.id;
      if (sent && typeof id === 'number') sosBus.markRaised(id);
      else sosBus.refresh();
    } catch {
      sent = false;
    } finally {
      setBusy(false);
    }
    if (sent) takeover.show({ kind: 'SOS', textKey: 'gate.home.sos.sent', assertive: true });
    else
      takeover.show({
        kind: 'SOS_OFFLINE',
        assertive: true,
        render: close => <SosOfflineScreen close={close} raisedClientEventId={raisedClientEventId} />,
      });
  };

  const choose = () =>
    takeover.show({
      kind: 'SOS',
      assertive: true,
      render: close => (
        <div className="flex w-full max-w-3xl flex-col items-center gap-5" data-testid="gate-sos-choose">
          <h1 className="text-[2.25rem] font-bold">{t('gate.home.sos.choose')}</h1>
          <div className="grid w-full grid-cols-2 gap-[var(--g-gap)]">
            {CATEGORIES.map(c => (
              <button
                key={c}
                type="button"
                className="g-btn g-btn-primary min-h-[6rem] text-[1.5rem]"
                onClick={() => {
                  close();
                  void raise(c);
                }}
              >
                <span aria-hidden="true">{CATEGORY_ICON[c]}</span> {t(`gate.home.sos.cat.${c}` as MessageKey)}
              </button>
            ))}
          </div>
          <button type="button" className="g-btn min-w-[12rem]" onClick={close}>
            {t('gate.visitor.cancel')}
          </button>
        </div>
      ),
    });

  return (
    <button
      type="button"
      className="g-tile g-tone-red !min-h-[8.75rem] !justify-center !items-center !text-center"
      disabled={busy}
      onClick={choose}
      data-testid="gate-sos-tile"
      aria-label={t('gate.home.sos.tile')}
    >
      <span aria-hidden="true" className="text-[2.5rem] leading-none font-bold">
        SOS
      </span>
      <span className="text-[1.125rem] font-bold">{t('gate.home.sos.tile')}</span>
    </button>
  );
}
