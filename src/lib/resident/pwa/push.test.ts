/** Push permission flow (spec 25 section 6.2, BR-25-18, T25-48). Browser push APIs and module 16 calls are mocked. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, ok, resetAll, sampleMe } from '@/test/helpers';
import { appConfigRaw, preferencesRaw } from '@/test/residentFixtures';
import { setMe } from '@/lib/auth';
import { loadAppConfig } from '../appConfig';
import { loadPreferences } from '../preferences';
import {
  canSoftPrompt,
  initialPushState,
  pushStore,
  requestPushPrompt,
  resetPushForTests,
  snoozePush,
  snoozeUntil,
  turnOnPush,
  type PushFacts,
} from './push';

const sub = vi.hoisted(() => ({
  supported: true,
  subscribe: vi.fn(),
}));
vi.mock('@/lib/pushSubscribe', async orig => {
  const real = await orig<typeof import('@/lib/pushSubscribe')>();
  return { ...real, pushSupported: () => sub.supported, subscribeThisDevice: sub.subscribe };
});

const NOW = Date.parse('2026-12-11T06:00:00Z');
const facts = (over: Partial<PushFacts> = {}): PushFacts => ({
  available: true,
  supported: true,
  permission: 'default',
  hasSubscription: false,
  snoozedUntil: null,
  ios: false,
  now: NOW,
  ...over,
});

describe('push state on start (6.2)', () => {
  it.each<[Partial<PushFacts>, string]>([
    [{}, 'NOT_ASKED'],
    [{ permission: 'granted', hasSubscription: true }, 'ON'],
    [{ permission: 'granted', hasSubscription: false }, 'NOT_ASKED'],
    [{ permission: 'denied' }, 'BLOCKED'],
    [{ snoozedUntil: '2026-12-20T00:00:00Z' }, 'SNOOZED'],
    [{ snoozedUntil: '2026-12-01T00:00:00Z' }, 'NOT_ASKED'],
    [{ supported: false, ios: true }, 'IOS_UNSUPPORTED'],
    [{ supported: false }, 'UNAVAILABLE'],
    [{ available: false }, 'UNAVAILABLE'],
  ])('%j → %s', (over, state) => {
    expect(initialPushState(facts(over))).toBe(state);
  });

  it('asks only from NOT_ASKED and once per session; snoozes 30 days', () => {
    expect(canSoftPrompt('NOT_ASKED', false)).toBe(true);
    expect(canSoftPrompt('NOT_ASKED', true)).toBe(false);
    expect(canSoftPrompt('SNOOZED', false)).toBe(false);
    expect(canSoftPrompt('BLOCKED', false)).toBe(false);
    expect(snoozeUntil(NOW)).toBe('2027-01-10T06:00:00.000Z');
  });
});

describe('soft prompt (T25-48)', () => {
  const notification = (permission: NotificationPermission) =>
    vi.stubGlobal('Notification', { permission, requestPermission: vi.fn() });

  beforeEach(async () => {
    resetAll();
    resetPushForTests();
    sub.supported = true;
    sub.subscribe.mockReset();
    notification('default');
    vi.stubGlobal('navigator', { ...navigator, serviceWorker: { getRegistration: async () => undefined } });
    setMe(sampleMe({ activeSocietyId: 1 }));
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async (routes: Record<string, unknown> = {}) => {
    const api = mockApi({
      'GET /me/app-config': ok(appConfigRaw()),
      'GET /me/preferences': ok(preferencesRaw()),
      ...(routes as Record<string, ReturnType<typeof ok>>),
    });
    await loadAppConfig(true);
    await loadPreferences(true);
    return api;
  };

  it('appears once after the first meaningful action; Not now writes pushPromptSnoozedUntil', async () => {
    const api = await load({
      'PATCH /me/preferences': (b: unknown) => ok(preferencesRaw({ ...(b as object), version: 2 })),
    });
    expect(await requestPushPrompt('VISITOR_APPROVAL', NOW)).toBe(true);
    expect(pushStore.get()).toMatchObject({ state: 'SOFT_PROMPT', open: true });
    // never twice in one session
    expect(await requestPushPrompt('PAYMENT', NOW)).toBe(false);

    await snoozePush(NOW);
    expect(pushStore.get()).toMatchObject({ state: 'SNOOZED', open: false });
    expect(api.last('PATCH', '/me/preferences')?.body).toMatchObject({
      pushPromptSnoozedUntil: '2027-01-10T06:00:00.000Z',
    });
  });

  it('never prompts when the browser already blocks notifications', async () => {
    notification('denied');
    await load();
    expect(await requestPushPrompt('TICKET', NOW)).toBe(false);
    expect(pushStore.get().state).toBe('BLOCKED');
  });

  it('Turn on subscribes with app RESIDENT and registers the device', async () => {
    const api = await load({
      'GET /public/push/vapid-public-key': ok({ publicKey: 'BKey' }),
      'POST /me/push-subscriptions': ok({ id: 4, status: 'ACTIVE' }),
    });
    sub.subscribe.mockResolvedValue({
      endpoint: 'https://push/1',
      keys: { p256dh: 'p', auth: 'a' },
      expirationTime: null,
    });
    expect(await turnOnPush()).toBe('ON');
    expect(sub.subscribe).toHaveBeenCalledWith('BKey', 'RESIDENT');
    expect(api.last('POST', '/me/push-subscriptions')?.body).toMatchObject({
      endpoint: 'https://push/1',
      app: 'RESIDENT',
    });
    expect(pushStore.get()).toMatchObject({ state: 'ON', open: false });
  });

  it('a refusal in the browser turns the card into the blocked help', async () => {
    await load({ 'GET /public/push/vapid-public-key': ok({ publicKey: 'BKey' }) });
    const { PushDeniedError } = await import('@/lib/pushSubscribe');
    sub.subscribe.mockRejectedValue(new PushDeniedError());
    expect(await turnOnPush()).toBe('BLOCKED');
    expect(pushStore.get()).toMatchObject({ state: 'BLOCKED', open: true });
  });
});
