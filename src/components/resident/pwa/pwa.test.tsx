/**
 * PWA screens and the provider (spec 25 sections 6.2, 11.2, 11.10 Install, 11.14), with role and label queries.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { appConfigRaw, preferencesRaw, shellRoutes } from '@/test/residentFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { loadAppConfig } from '@/lib/resident/appConfig';
import { loadPreferences } from '@/lib/resident/preferences';
import { resetKvForTests } from '@/lib/resident/pwa/idb';
import { installStore, resetInstallForTests } from '@/lib/resident/pwa/install';
import { enqueue, outboxStore } from '@/lib/resident/pwa/outbox';
import { pushStore, resetPushForTests } from '@/lib/resident/pwa/push';
import { handleSwMessage, resetSwClientForTests, updateStore } from '@/lib/resident/pwa/swClient';
import { InstallScreen } from './InstallScreen';
import { OutboxChips } from './OutboxChips';
import { PushPromptSheet } from './PushPrompt';
import { PwaProvider } from './PwaProvider';
import { UpdateToast } from './UpdateToast';

vi.mock('next/navigation', () => navigationMock());

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);

beforeEach(() => {
  resetAll();
  resetKvForTests();
  resetInstallForTests();
  resetPushForTests();
  resetSwClientForTests();
  outboxStore.set([]);
  setMe(sampleMe({ activeSocietyId: 1, permissions: ['resident.home.view'] }));
});
afterEach(() => vi.unstubAllGlobals());

describe('Profile › Install (11.10)', () => {
  it('offers the browser install on Chrome and shows push status, without any API call', async () => {
    const api = mockApi({});
    installStore.set({
      installed: false,
      deferred: Object.assign(new Event('beforeinstallprompt'), {
        prompt: vi.fn(async () => undefined),
        userChoice: Promise.resolve({ outcome: 'dismissed' as const }),
      }) as never,
    });
    wrap(<InstallScreen />);
    expect(screen.getByRole('heading', { level: 1, name: 'Install the app' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(screen.getByRole('heading', { name: 'Gate alerts on this device' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Works offline' })).toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it('shows the three iPhone steps in order', () => {
    vi.stubGlobal('navigator', { ...navigator, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)' });
    wrap(<InstallScreen />);
    expect(screen.getByRole('heading', { name: 'Add SocietyApp to your Home Screen' })).toBeInTheDocument();
    const steps = screen.getAllByRole('listitem').map(li => li.textContent);
    expect(steps.slice(0, 3)).toEqual([
      '1. Tap the Share button in Safari.',
      '2. Choose Add to Home Screen.',
      '3. Tap Add.',
    ]);
  });

  it('says so when the app is installed', () => {
    installStore.set({ deferred: null, installed: true });
    wrap(<InstallScreen />);
    expect(screen.getByText('The app is installed on this device.')).toBeInTheDocument();
  });
});

describe('push soft prompt sheet (6.2)', () => {
  it('lists the three benefits; Not now snoozes 30 days through preferences', async () => {
    const api = mockApi({
      'GET /me/preferences': ok(preferencesRaw()),
      'PATCH /me/preferences': (b: unknown) => ok(preferencesRaw({ ...(b as object), version: 2 })),
    });
    await loadPreferences(true);
    pushStore.set({ state: 'SOFT_PROMPT', open: true, busy: false, error: null });
    wrap(<PushPromptSheet />);
    const dialog = screen.getByRole('dialog', { name: 'Get gate alerts instantly' });
    expect(dialog).toHaveTextContent('A visitor is at the gate');
    expect(dialog).toHaveTextContent('Your payment is received');
    expect(dialog).toHaveTextContent('Society emergency alerts');
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(api.last('PATCH', '/me/preferences')).toBeTruthy());
    expect(api.last('PATCH', '/me/preferences')?.body).toHaveProperty('pushPromptSnoozedUntil');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('explains how to unblock after a refusal and offers no Turn on', () => {
    pushStore.set({ state: 'BLOCKED', open: true, busy: false, error: null });
    wrap(<PushPromptSheet />);
    expect(screen.getByRole('dialog', { name: 'Notifications are blocked' })).toHaveTextContent(
      'Open your browser settings to allow them',
    );
    expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument();
  });
});

describe('update toast (11.2)', () => {
  it('offers Update and Later for a waiting worker; a required reload cannot be postponed', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    updateStore.set({ waiting: true, required: false });
    const { rerender } = wrap(<UpdateToast />);
    expect(screen.getByRole('status')).toHaveTextContent('A new version is ready.');
    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    act(() => updateStore.set({ waiting: true, required: true }));
    rerender(
      <ToastProvider>
        <UpdateToast />
      </ToastProvider>,
    );
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Update to continue');
    expect(screen.queryByRole('button', { name: 'Later' })).not.toBeInTheDocument();
  });
});

describe('outbox chips (11.2)', () => {
  it('shows what waits to be sent and deletes an entry', async () => {
    await enqueue({ kind: 'TICKET', path: '/me/tickets', body: {}, label: 'Leaking tap' });
    await enqueue({ kind: 'MARK_READ', path: '/notifications/4/read', body: {}, label: '#4' });
    wrap(<OutboxChips />);
    const region = screen.getByRole('region', { name: 'Waiting to send' });
    expect(region).toHaveTextContent('Leaking tap');
    expect(region).not.toHaveTextContent('#4');
    await userEvent.click(screen.getByRole('button', { name: 'Delete Leaking tap' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Waiting to send' })).not.toBeInTheDocument(),
    );
  });
});

describe('PWA provider: push clicks and ?dl= deep links (11.14)', () => {
  it('routes a push tap of the open app through the deep link router', async () => {
    mockApi(shellRoutes());
    wrap(<PwaProvider />);
    act(() => handleSwMessage({ type: 'DEEP_LINK', url: '/notices/12' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/community/notices/12'));
  });

  it('opens the ?dl= link a push tap started the app with', async () => {
    mockApi(shellRoutes());
    window.history.replaceState(null, '', '/resident?dl=%2Fvisitors%2F9021');
    wrap(<PwaProvider />);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/visitors/approval/9021'));
  });

  it('sends the outbox when the app comes back online and tells the resident', async () => {
    const api = mockApi({ ...shellRoutes(), 'POST /me/tickets': ok({ id: 9 }) });
    await enqueue({ kind: 'TICKET', path: '/me/tickets', body: { title: 'Tap' }, label: 'Tap' });
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => false });
    wrap(<PwaProvider />);
    expect(api.calls.filter(c => c.path === '/me/tickets')).toHaveLength(0);
    Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByText('1 waiting item was sent.')).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/me/tickets')).toHaveLength(1);
  });

  it('opens Home with a toast for a manifest shortcut to a hidden tab', async () => {
    mockApi(shellRoutes(appConfigRaw({}, ['HOME', 'HELP', 'COMMUNITY', 'PROFILE'])));
    await loadAppConfig(true);
    window.history.replaceState(null, '', '/resident/pay?source=shortcut');
    const nav = await import('next/navigation');
    vi.spyOn(nav, 'usePathname').mockReturnValue('/resident/pay');
    wrap(<PwaProvider />);
    expect(await screen.findByText('That screen is not available to you. Showing Home.')).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith('/resident');
  });
});
