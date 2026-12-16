'use client';
/**
 * Install and kiosk checklist with the permission steps (spec 27 F01, BR-27-11, BR-27-59): installed app, full
 * screen, screen pinning, camera, notifications and persistent storage. Every row shows its state as an icon and a
 * word; blocked permissions get a "How to fix" text.
 */
import { useCallback, useEffect, useState } from 'react';
import { isFullscreen, isInstalledApp, requestFullscreen } from '@/lib/gate/session/kiosk';
import {
  askCamera,
  askNotifications,
  askStorage,
  cameraState,
  notificationState,
  storageState,
  type PermState,
} from '@/lib/gate/session/permissions';
import { useT, type MessageKey } from '@/lib/i18n';

const LOOK: Record<PermState, { tone: string; icon: string; key: MessageKey }> = {
  granted: { tone: 'g-tone-ok', icon: '✓', key: 'gate.kiosk.state.granted' },
  denied: { tone: 'g-tone-red', icon: '✕', key: 'gate.kiosk.state.denied' },
  prompt: { tone: 'g-tone-amber', icon: '?', key: 'gate.kiosk.state.prompt' },
  unsupported: { tone: 'g-tone-muted', icon: '–', key: 'gate.kiosk.state.unsupported' },
};

function Row({
  titleKey,
  textKey,
  state,
  action,
  testId,
}: {
  titleKey: MessageKey;
  textKey: MessageKey;
  /** Absent: the browser cannot tell (screen pinning). */
  state?: PermState;
  action?: { label: string; run: () => void };
  testId: string;
}) {
  const { t } = useT();
  const [help, setHelp] = useState(false);
  const look = state ? LOOK[state] : null;
  return (
    <li
      data-testid={testId}
      data-state={state}
      className="flex flex-wrap items-center gap-3 border-b-[length:var(--g-border-w)] border-[var(--g-line)] py-3 last:border-b-0"
    >
      <div className="min-w-0 flex-1">
        <p className="text-[1.125rem] font-bold">{t(titleKey)}</p>
        <p className="text-[var(--g-muted)]">{t(textKey)}</p>
        {help && <p className="mt-2 text-[var(--g-muted)]">{t('gate.kiosk.fixText')}</p>}
      </div>
      {look && (
        <span className={`g-chip ${look.tone}`}>
          <span aria-hidden>{look.icon}</span>
          {t(look.key)}
        </span>
      )}
      {action && state && state !== 'granted' && state !== 'unsupported' && state !== 'denied' && (
        <button type="button" className="g-btn" onClick={action.run}>
          {action.label}
        </button>
      )}
      {state === 'denied' && (
        <button type="button" className="g-btn" onClick={() => setHelp(h => !h)}>
          {t('gate.kiosk.fix')}
        </button>
      )}
    </li>
  );
}

export function KioskChecklist({ permissions = true }: { permissions?: boolean }) {
  const { t } = useT();
  const [installed, setInstalled] = useState(false);
  const [full, setFull] = useState(false);
  const [camera, setCamera] = useState<PermState>('unsupported');
  const [notes, setNotes] = useState<PermState>('unsupported');
  const [storage, setStorage] = useState<PermState>('unsupported');

  const read = useCallback(async () => {
    setInstalled(isInstalledApp());
    setFull(isFullscreen());
    if (!permissions) return;
    const [c, n, s] = await Promise.all([cameraState(), notificationState(), storageState()]);
    setCamera(c);
    setNotes(n);
    setStorage(s);
  }, [permissions]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser state once, then on changes
    void read();
    document.addEventListener('fullscreenchange', read);
    return () => document.removeEventListener('fullscreenchange', read);
  }, [read]);

  const yes = (v: boolean): PermState => (v ? 'granted' : 'prompt');
  return (
    <ul data-testid="gate-kiosk-checklist" className="flex flex-col">
      <Row
        testId="gate-check-install"
        titleKey="gate.kiosk.install.title"
        textKey="gate.kiosk.install.text"
        state={yes(installed)}
      />
      <Row
        testId="gate-check-fullscreen"
        titleKey="gate.kiosk.fullscreen.title"
        textKey="gate.kiosk.fullscreen.text"
        state={yes(installed || full)}
        action={{
          label: t('gate.kiosk.fullscreen.button'),
          run: () => void requestFullscreen().then(read),
        }}
      />
      <Row testId="gate-check-pin" titleKey="gate.kiosk.pin.title" textKey="gate.kiosk.pin.text" />
      {permissions && (
        <>
          <Row
            testId="gate-check-camera"
            titleKey="gate.kiosk.camera.title"
            textKey="gate.kiosk.camera.text"
            state={camera}
            action={{ label: t('gate.kiosk.allow'), run: () => void askCamera().then(setCamera) }}
          />
          <Row
            testId="gate-check-notifications"
            titleKey="gate.kiosk.notifications.title"
            textKey="gate.kiosk.notifications.text"
            state={notes}
            action={{ label: t('gate.kiosk.allow'), run: () => void askNotifications().then(setNotes) }}
          />
          <Row
            testId="gate-check-storage"
            titleKey="gate.kiosk.storage.title"
            textKey="gate.kiosk.storage.text"
            state={storage}
            action={{ label: t('gate.kiosk.allow'), run: () => void askStorage().then(setStorage) }}
          />
        </>
      )}
    </ul>
  );
}
