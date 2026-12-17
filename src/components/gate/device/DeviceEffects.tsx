'use client';
/**
 * Device behaviour the shell mounts once (spec 27 BR-27-66, 11.1 "Update Required"):
 * - watches the service worker for a downloaded version that waits (`gateUpdate`), and asks the browser to look for
 *   one when the config says a newer version exists;
 * - applies a waiting version by itself only on Gate Home, online, with an empty outbox and nothing on screen;
 * - running version below `app.minAppVersion`: the blocking Update Required card (SOS stays usable); the waiting
 *   version is applied as soon as no takeover or alert is on screen.
 */
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SosQuickButton } from '@/components/gate/auth/SosQuickButton';
import { useConsoleConfig } from '@/components/gate/home/hooks';
import {
  applyGateUpdate,
  canApplySoftUpdate,
  gateRegistration,
  resumeUpdate,
  RUNNING_VERSION,
  updateStatus,
  watchServiceWorkerUpdates,
  type RegistrationLike,
  type SwContainerLike,
} from '@/lib/gate/behaviour/update';
import { useUpdateAvailable } from '@/lib/gate/device';
import { useEngineState, useGateEngine, useGateSession, useTakeover } from '@/lib/gate/GateProvider';
import { isGateHome } from '@/lib/gate/session/kiosk';
import { registerGateServiceWorker } from '@/lib/gate/swRegister';
import { useT } from '@/lib/i18n';

/** An SOS or another alert dialog is on screen (the 27.6 SOS card is an `alertdialog`). */
const alertOnScreen = () =>
  typeof document !== 'undefined' && !!document.querySelector('[role="alertdialog"]');

export function DeviceEffects() {
  const { t } = useT();
  const pathname = usePathname() ?? '';
  const session = useGateSession();
  const state = useEngineState();
  const engine = useGateEngine();
  const { current } = useTakeover();
  const config = useConsoleConfig();
  const waiting = useUpdateAvailable();
  const status = updateStatus(RUNNING_VERSION, config?.app, waiting);
  const applying = useRef(false);
  const [busy, setBusy] = useState(false);

  // the registration and the waiting-worker watch
  useEffect(() => {
    let off: (() => void) | null = null;
    let live = true;
    void registerGateServiceWorker().then(reg => {
      if (!live || !reg || typeof navigator === 'undefined' || !navigator.serviceWorker) return;
      const r = reg as unknown as RegistrationLike;
      gateRegistration.set(r);
      off = watchServiceWorkerUpdates(r, navigator.serviceWorker as unknown as SwContainerLike);
      // Update now reloaded while the new worker still waited (browser test B4): hand over once more
      void resumeUpdate({
        reg: r,
        container: navigator.serviceWorker as unknown as SwContainerLike,
        reload: () => window.location.reload(),
      });
    });
    return () => {
      live = false;
      off?.();
    };
  }, []);

  // the config knows a newer version than the one running: ask the browser to download it now
  const behind = status.available && !status.waiting;
  useEffect(() => {
    if (behind)
      void gateRegistration
        .get()
        ?.update?.()
        ?.catch(() => undefined);
  }, [behind]);

  // apply by itself: on Home with nothing waiting (soft), or at once when required (SOS and takeovers first)
  const soft =
    status.waiting &&
    canApplySoftUpdate({
      phase: session.phase,
      onHome: isGateHome(pathname),
      engine: state,
      takeover: !!current,
      alert: false,
    });
  const forced = status.required && status.waiting && !current;
  useEffect(() => {
    if (!(soft || forced) || applying.current || alertOnScreen()) return;
    applying.current = true;
    void applyGateUpdate(engine);
  }, [soft, forced, engine]);

  if (!status.required || session.phase === 'BOOT') return null;
  return (
    <div
      data-testid="gate-update-required"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gate-update-title"
      className="fixed inset-0 z-[60] overflow-y-auto bg-[var(--g-bg)] p-4 sm:p-6"
    >
      <div className="mx-auto grid max-w-5xl gap-5 md:grid-cols-[1fr_minmax(0,18rem)]">
        <section className="flex flex-col gap-4 rounded-3xl border-[length:var(--g-border-w)] border-[var(--g-line)] bg-[var(--g-surface)] p-5">
          <h1 id="gate-update-title" className="text-[1.75rem] font-bold">
            <span aria-hidden="true">↻ </span>
            {t('gate.takeover.update')}
          </h1>
          <p className="text-[1.125rem]">{t('gate.device.required.text')}</p>
          <p className="text-[var(--g-muted)]">
            {t('gate.device.required.versions', {
              running: RUNNING_VERSION,
              min: config?.app.minAppVersion ?? '',
            })}
          </p>
          <button
            type="button"
            className="g-btn g-btn-primary text-[1.25rem]"
            data-testid="gate-update-required-now"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              applying.current = true;
              void applyGateUpdate(engine);
            }}
          >
            ↻ {t(busy ? 'gate.device.update.working' : 'gate.device.update.now')}
          </button>
          <p className="text-[var(--g-muted)]">{t('gate.device.update.keeps')}</p>
        </section>
        <aside>
          <SosQuickButton className="min-h-[10rem] w-full" />
        </aside>
      </div>
    </div>
  );
}
