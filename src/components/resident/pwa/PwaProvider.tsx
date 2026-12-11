'use client';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useToast } from '@/components/ui/Toast';
import { sessionStore } from '@/lib/auth';
import { t } from '@/lib/i18n';
import { appConfigStore, useAppConfig } from '@/lib/resident/appConfig';
import { visibleTabs } from '@/lib/resident/features';
import { RESIDENT_PREFIX } from '@/lib/resident/routes';
import { preferencesStore, updatePreferences } from '@/lib/resident/preferences';
import { listenForInstall, countVisit } from '@/lib/resident/pwa/install';
import { flushOutbox, loadOutbox } from '@/lib/resident/pwa/outbox';
import { refreshPushState, resyncPushSubscription } from '@/lib/resident/pwa/push';
import {
  clearOfflineData,
  markReloadRequired,
  onSwMessage,
  postScope,
  registerServiceWorker,
} from '@/lib/resident/pwa/swClient';
import { onResidentScopeReset } from '@/lib/resident/units';
import { useDeepLinkRouter } from '@/lib/resident/useDeepLinkRouter';
import { Announcer } from '../a11y/Announcer';
import { tabOf } from '../shell/tabs';
import { PushPromptSheet } from './PushPrompt';
import { UpdateToast } from './UpdateToast';

/** The `?dl=` parameter a push tap opens the app with when no resident tab was open (`sw.js`). */
export const DEEP_LINK_PARAM = 'dl';

/**
 * Everything PWA of the resident app (spec 25 section 11.2), mounted once by the shell: service worker registration and
 * update toast, the user and society the worker caches for, clearing caches and IndexedDB on logout and society switch
 * (BR-25-28), outbox sending when back online, install events, the push prompt sheet, push clicks and `?dl=` deep links
 * through the deep link router (11.14), and the live regions (11.16).
 */
export function PwaProvider() {
  const openLink = useDeepLinkRouter();
  const openRef = useRef(openLink);
  useEffect(() => {
    openRef.current = openLink;
  });
  const toast = useToast();
  const toastRef = useRef(toast);
  useEffect(() => {
    toastRef.current = toast;
  });
  const router = useRouter();
  const path = usePathname();
  const { config } = useAppConfig();
  const userId = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.get()?.user.id ?? null,
    () => null,
  );
  const societyId = useSyncExternalStore(
    sessionStore.subscribe,
    () => sessionStore.get()?.activeSocietyId ?? null,
    () => null,
  );
  const reloadRequired = useSyncExternalStore(
    appConfigStore.subscribe,
    () => appConfigStore.get().config?.client.reloadRequired ?? false,
    () => false,
  );
  const prefsVersion = useSyncExternalStore(
    preferencesStore.subscribe,
    () => preferencesStore.get().prefs?.version ?? null,
    () => null,
  );
  const pushAvailable = useSyncExternalStore(
    appConfigStore.subscribe,
    () => appConfigStore.get().config?.push.available ?? null,
    () => null,
  );

  // start: worker, install events, visit count, outbox
  useEffect(() => {
    void registerServiceWorker();
    countVisit();
    listenForInstall(() => {
      if (!preferencesStore.get().prefs?.dismissedTips.includes('installApp'))
        void updatePreferences({ dismissedTips: ['installApp'] }).catch(() => undefined);
    });
  }, []);

  // worker messages: a push tap while the app is open, a replaced push subscription
  useEffect(
    () =>
      onSwMessage(m => {
        if (m.type === 'DEEP_LINK') void openRef.current(m.url);
        else if (m.type === 'PUSH_RESYNC') void resyncPushSubscription();
      }),
    [],
  );

  // `?dl=` from a push tap that opened a new window
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const link = q.get(DEEP_LINK_PARAM);
    if (link) void openRef.current(link);
  }, []);

  // the user and society the worker keys its cache by; signing out clears every offline store (BR-25-28)
  const prevUser = useRef<number | null>(null);
  useEffect(() => {
    if (userId) postScope(userId, societyId);
    else if (prevUser.current) {
      postScope(null, null);
      void clearOfflineData();
    }
    prevUser.current = userId;
    if (userId) void loadOutbox();
  }, [userId, societyId]);

  // society switch and sign-out from the account menu: caches and IndexedDB go before the switch request
  useEffect(() => onResidentScopeReset(() => clearOfflineData({ keepScope: true })), []);

  // back online: send what waits in the outbox, once, in order (T25-47)
  useEffect(() => {
    const flush = () =>
      void flushOutbox().then(n => {
        if (n > 0) toastRef.current.show(t('pwa.outbox.sent', { count: n }), 'success');
      });
    if (userId && navigator.onLine !== false) flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [userId]);

  // a manifest shortcut (`?source=shortcut`) to a tab this resident may not use opens Home with a toast (11.2)
  useEffect(() => {
    if (!config || !new URLSearchParams(window.location.search).has('source')) return;
    if (new URLSearchParams(window.location.search).get('source') !== 'shortcut') return;
    if (!visibleTabs(config).includes(tabOf(path))) {
      toastRef.current.show(t('pwa.deepLink.denied'), 'warning');
      router.replace(RESIDENT_PREFIX);
    }
  }, [config, path, router]);

  // spec 14: an old shell after a release reloads before any write
  useEffect(() => markReloadRequired(reloadRequired), [reloadRequired]);

  // 6.2: ON falls back to NOT_ASKED when the permission or the subscription is gone (read on start)
  useEffect(() => {
    if (prefsVersion !== null && pushAvailable !== null) void refreshPushState();
  }, [prefsVersion, pushAvailable]);

  // move focus to the screen after navigation, so screen readers start at the new content (11.16)
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const main = document.getElementById('resident-main');
    if (main && !main.contains(document.activeElement)) main.focus({ preventScroll: true });
  }, [path]);

  return (
    <>
      <UpdateToast />
      <PushPromptSheet />
      <Announcer />
    </>
  );
}
