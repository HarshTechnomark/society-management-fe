'use client';
/**
 * The guard console shell for the `gate.` host (spec 27 11.1): theme and text size, status strip, banners, takeover
 * layer and the session router:
 *   BOOT → splash; UNPAIRED → Pairing; REVOKED → Device Revoked; LOGGED_OUT → Shift Login;
 *   LOCKED → Lock over the (still mounted) console; UNLOCKED → the page (Gate Home and the gate pages of modules 15-20).
 * It replaces `AppGate app="GATE"`: the console signs in with the device and a PIN, never through `/login`.
 */
import { useEffect, type ReactNode } from 'react';
import {
  DeviceRevokedScreen,
  LockScreen,
  PairingScreen,
  SessionEffects,
  ShiftLoginScreen,
} from '@/components/gate/auth';
import { GateProvider, useGateSession, type GateProviderProps } from '@/lib/gate/GateProvider';
import { routeFor } from '@/lib/gate/sessionState';
import { localMinutes, resolveTheme, rootFontPercent, TILE_COLUMNS, useGatePrefs } from '@/lib/gate/theme';
import { useCorrectedNow } from '@/lib/gate/device';
import { registerGateServiceWorker } from '@/lib/gate/swRegister';
import { BannerStack } from './BannerStack';
import { BootSplash } from './BootSplash';
import { StatusStrip } from './StatusStrip';
import { TakeoverLayer } from './TakeoverLayer';

type ShellProps = Omit<GateProviderProps, 'children'> & { children: ReactNode };

export function GateShell({ children, ...provider }: ShellProps) {
  return (
    <GateProvider {...provider}>
      <ShellFrame>{children}</ShellFrame>
    </GateProvider>
  );
}

function ShellFrame({ children }: { children: ReactNode }) {
  const prefs = useGatePrefs();
  const session = useGateSession();
  const now = useCorrectedNow(60_000);
  const theme = resolveTheme(prefs.theme, localMinutes(now, session.device?.timezone));
  const route = routeFor(session.phase);

  // text size scales every rem (BR-27-56); restored when the console unmounts
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.fontSize;
    root.style.fontSize = rootFontPercent(prefs.textSize);
    return () => {
      root.style.fontSize = before;
    };
  }, [prefs.textSize]);

  // the console's own service worker: offline reloads and navigation open the cached shell, Background Sync works
  useEffect(() => {
    void registerGateServiceWorker();
  }, []);

  // no context menu outside inputs (BR-27-11)
  useEffect(() => {
    const block = (e: MouseEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest('input, textarea, [contenteditable="true"]')) e.preventDefault();
    };
    document.addEventListener('contextmenu', block);
    return () => document.removeEventListener('contextmenu', block);
  }, []);

  const signedIn = route === 'ready' || route === 'lock';
  return (
    <div
      className="gate-root flex min-h-dvh flex-col"
      data-gate-theme={theme}
      data-gate-route={route}
      style={{ ['--g-cols' as string]: TILE_COLUMNS[prefs.textSize] }}
    >
      <SessionEffects />
      <StatusStrip />
      <BannerStack showEmergency={signedIn} />
      <div className="relative flex-1">
        {route === 'boot' && <BootSplash />}
        {route === 'pairing' && <PairingScreen />}
        {route === 'revoked' && <DeviceRevokedScreen />}
        {route === 'shiftLogin' && <ShiftLoginScreen />}
        {signedIn && (
          <div
            className={route === 'lock' ? 'g-under-lock' : undefined}
            aria-hidden={route === 'lock' || undefined}
          >
            {children}
          </div>
        )}
        {route === 'lock' && (
          <div className="absolute inset-0 z-50 bg-[var(--g-bg)]">
            <LockScreen />
          </div>
        )}
      </div>
      <TakeoverLayer />
    </div>
  );
}
