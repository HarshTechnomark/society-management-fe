/**
 * Web push permission flow of the resident app (spec 25 section 6.2, BR-25-18; server side is module 16).
 *
 *   NOT_ASKED ─meaningful action─► SOFT_PROMPT ─Turn on─► BROWSER_PROMPT ─granted─► SUBSCRIBING ─201─► ON
 *   SOFT_PROMPT ─Not now─► SNOOZED (pushPromptSnoozedUntil = now + 30 days)        BROWSER_PROMPT ─denied─► BLOCKED
 *
 * Asked only after a meaningful action (first visitor approval, first payment, first ticket), never on load, never
 * twice in a session. A browser refusal is final: the card then explains how to unblock and never calls
 * `requestPermission` again. Uses the module 16 calls (`GET /public/push/vapid-public-key`, `POST /me/push-subscriptions`)
 * and the one service worker through `src/lib/pushSubscribe.ts`.
 */
import { useSyncExternalStore } from 'react';
import { PushDeniedError, pushSupported, subscribeThisDevice } from '@/lib/pushSubscribe';
import { notificationsService } from '@/services/notifications.service';
import { createStore } from '../store';
import { preferencesStore, updatePreferences } from '../preferences';
import { appConfigStore } from '../appConfig';
import { isIos, isStandalone } from './install';

export type PushState =
  | 'NOT_ASKED'
  | 'SOFT_PROMPT'
  | 'BROWSER_PROMPT'
  | 'SUBSCRIBING'
  | 'ON'
  | 'BLOCKED'
  | 'SNOOZED'
  /** iPhone without web push (not installed, or iOS older than 16.4): "Install the app and update iOS". */
  | 'IOS_UNSUPPORTED'
  /** This browser has no web push, or the server has none configured (`app-config.push.available` false). */
  | 'UNAVAILABLE';

/** What starts the soft prompt (BR-25-18). */
export type PushTrigger = 'VISITOR_APPROVAL' | 'PAYMENT' | 'TICKET';

export const SNOOZE_DAYS = 30;
const DAY = 86_400_000;

export interface PushFacts {
  /** `app-config.push.available`. */
  available: boolean;
  /** `serviceWorker`, `PushManager` and `Notification` exist. */
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasSubscription: boolean;
  snoozedUntil: string | null;
  ios: boolean;
  now: number;
}

/** The state on app start (6.2: ON falls back to NOT_ASKED when the permission or the subscription is gone). */
export function initialPushState(f: PushFacts): PushState {
  if (f.permission === 'denied') return 'BLOCKED';
  if (!f.supported) return f.ios ? 'IOS_UNSUPPORTED' : 'UNAVAILABLE';
  if (!f.available) return 'UNAVAILABLE';
  if (f.permission === 'granted' && f.hasSubscription) return 'ON';
  if (f.snoozedUntil && Date.parse(f.snoozedUntil) > f.now) return 'SNOOZED';
  return 'NOT_ASKED';
}

/** 6.2 guard NOT_ASKED → SOFT_PROMPT. */
export const canSoftPrompt = (state: PushState, askedThisSession: boolean): boolean =>
  state === 'NOT_ASKED' && !askedThisSession;

/** `pushPromptSnoozedUntil` for a "Not now" at `now` (BR-25-18). */
export const snoozeUntil = (now: number): string => new Date(now + SNOOZE_DAYS * DAY).toISOString();

interface Store {
  state: PushState;
  /** The soft prompt sheet is on screen. */
  open: boolean;
  busy: boolean;
  error: string | null;
}
export const pushStore = createStore<Store>({ state: 'NOT_ASKED', open: false, busy: false, error: null });

const SESSION_KEY = 'sa_push_asked';
const askedThisSession = (): boolean => {
  try {
    return sessionStorage.getItem(SESSION_KEY) === '1';
  } catch {
    return false;
  }
};
const markAsked = () => {
  try {
    sessionStorage.setItem(SESSION_KEY, '1');
  } catch {
    /* storage blocked: once per page load then */
  }
};

const permissionNow = (): NotificationPermission | 'unsupported' =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

async function subscriptionExists(): Promise<boolean> {
  try {
    const reg = await navigator.serviceWorker.getRegistration('/sw.js');
    return !!(await reg?.pushManager.getSubscription());
  } catch {
    return false;
  }
}

/** Reads the browser and the stored snooze; called on app start and after preferences load. */
export async function refreshPushState(now = Date.now()): Promise<PushState> {
  const supported = pushSupported();
  const permission = permissionNow();
  const touch = typeof navigator === 'undefined' ? 0 : (navigator.maxTouchPoints ?? 0);
  const state = initialPushState({
    available: appConfigStore.get().config?.push.available ?? false,
    supported,
    permission,
    hasSubscription: supported && permission === 'granted' ? await subscriptionExists() : false,
    snoozedUntil: preferencesStore.get().prefs?.pushPromptSnoozedUntil ?? null,
    ios: isIos(undefined, touch) && !isStandalone(),
    now,
  });
  const s = pushStore.get();
  // keep a sheet that is on screen in its own state
  if (!s.open) pushStore.set({ ...s, state });
  return state;
}

/**
 * A meaningful action happened (first visitor approval, payment or ticket): shows the soft prompt when the guards
 * of 6.2 allow it. Screens of parts b and c call this after the action succeeded. Returns true when shown.
 */
export async function requestPushPrompt(trigger: PushTrigger, now = Date.now()): Promise<boolean> {
  void trigger;
  const state = await refreshPushState(now);
  if (!canSoftPrompt(state, askedThisSession())) return false;
  markAsked();
  pushStore.set({ state: 'SOFT_PROMPT', open: true, busy: false, error: null });
  return true;
}

/** Opens the card on Profile › Notifications or Install without the meaningful-action guard (the resident asked). */
export function openPushCard() {
  pushStore.set({ ...pushStore.get(), open: true, error: null });
}

/** "Turn on" (a user gesture): permission, subscription, `POST /me/push-subscriptions` with `app: 'RESIDENT'`. */
export async function turnOnPush(): Promise<PushState> {
  pushStore.set({ ...pushStore.get(), state: 'BROWSER_PROMPT', busy: true, error: null });
  try {
    const key = await notificationsService.vapidKey();
    const sub = await subscribeThisDevice(key, 'RESIDENT');
    pushStore.set({ ...pushStore.get(), state: 'SUBSCRIBING' });
    await notificationsService.pushRegister({ ...sub, app: 'RESIDENT' });
    pushStore.set({ state: 'ON', open: false, busy: false, error: null });
    return 'ON';
  } catch (e) {
    if (e instanceof PushDeniedError || permissionNow() === 'denied') {
      pushStore.set({ state: 'BLOCKED', open: true, busy: false, error: null });
      return 'BLOCKED';
    }
    pushStore.set({ state: 'SOFT_PROMPT', open: true, busy: false, error: 'push.error' });
    return 'SOFT_PROMPT';
  }
}

/** "Not now": snooze 30 days in `resident_preferences.pushPromptSnoozedUntil` (BR-25-18). */
export async function snoozePush(now = Date.now()): Promise<void> {
  pushStore.set({ state: 'SNOOZED', open: false, busy: false, error: null });
  try {
    await updatePreferences({ pushPromptSnoozedUntil: snoozeUntil(now) });
  } catch {
    /* the session flag still stops a second prompt today */
  }
}

/** Closes the sheet (Esc, after reading the blocked help). */
export function closePushCard() {
  pushStore.set({ ...pushStore.get(), open: false, busy: false });
}

/** After `pushsubscriptionchange` the worker subscribed again; register the new endpoint (spec 11.2). */
export async function resyncPushSubscription(): Promise<boolean> {
  if (!pushSupported() || permissionNow() !== 'granted') return false;
  try {
    const key = await notificationsService.vapidKey();
    const sub = await subscribeThisDevice(key, 'RESIDENT');
    await notificationsService.pushRegister({ ...sub, app: 'RESIDENT' });
    return true;
  } catch {
    return false;
  }
}

export function usePush(): Store {
  return useSyncExternalStore(pushStore.subscribe, pushStore.get, pushStore.get);
}

/** Tests. */
export function resetPushForTests() {
  pushStore.set({ state: 'NOT_ASKED', open: false, busy: false, error: null });
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}
