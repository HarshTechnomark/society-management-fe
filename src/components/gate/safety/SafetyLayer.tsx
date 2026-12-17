'use client';
/**
 * The 27.6 parts that live on every console screen, mounted by the banner stack under the status strip: the emergency
 * broadcast banner (BR-27-68) and the SOS watcher with its takeover (F11). Both poll only while the guard's server
 * session exists (`enabled`), and both forget everything when it ends.
 */
import { useEffect } from 'react';
import { broadcastStore, EmergencyBanner } from './EmergencyBanner';
import { sosBus } from './sosBus';
import { SosWatcher } from './SosWatcher';

/** `enabled`: the guard's server session (polls). `signedIn`: a guard is on the console, also offline (banner). */
export function SafetyLayer({ enabled, signedIn = enabled }: { enabled: boolean; signedIn?: boolean }) {
  useEffect(() => {
    if (enabled) return;
    sosBus.reset();
  }, [enabled]);
  useEffect(() => {
    if (!signedIn) broadcastStore.set([]);
  }, [signedIn]);
  return (
    <>
      <EmergencyBanner enabled={enabled} show={signedIn} />
      <SosWatcher key={enabled ? 'on' : 'off'} enabled={enabled} />
    </>
  );
}
