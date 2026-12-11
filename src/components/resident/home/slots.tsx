'use client';
/**
 * Home pieces of part d (PWA, spec 25 sections 6.2, 11.2, BR-25-18, BR-25-19):
 * - `InstallTipAction`: inside the `installApp` tip, the compact install card (browser button on Android / desktop
 *   Chrome, three steps on iPhone Safari) once BR-25-19 allows it (first payment or second visit, never standalone);
 *   otherwise the tip keeps its Open link to Profile › Install.
 * - `PushPromptSlot`: the soft push ask itself is the sheet the shell opens after a meaningful action
 *   (`requestPushPrompt`); Home only shows the "notifications are blocked" help card so a resident who refused can
 *   still get gate approvals.
 */
import { InstallCard } from '@/components/resident/pwa/InstallCard';
import { PushCard } from '@/components/resident/pwa/PushPrompt';
import {
  countVisit,
  paidOnce,
  shouldOfferInstall,
  storageBlocked,
  useInstall,
} from '@/lib/resident/pwa/install';
import { usePush } from '@/lib/resident/pwa/push';

/** True when Home may show the install card now (BR-25-19). */
export function useInstallOffer(): boolean {
  const { platform } = useInstall();
  if (platform !== 'PROMPT' && platform !== 'IOS') return false;
  if (storageBlocked()) return false;
  return shouldOfferInstall(countVisit(), paidOnce(), platform);
}

export function InstallTipAction() {
  return <InstallCard compact />;
}

export function PushPromptSlot() {
  const { state } = usePush();
  return state === 'BLOCKED' ? <PushCard /> : null;
}
