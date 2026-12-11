import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { prefsRaw } from '@/test/communicationFixtures';
import { appConfigRaw, preferencesRaw, shellRoutes } from '@/test/residentFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { mapPreferences } from '@/services/notificationsMappers';
import { AboutScreen } from './AboutScreen';
import { AppearanceScreen } from './AppearanceScreen';
import { LanguageScreen } from './LanguageScreen';
import { QUICK_TOGGLES, quickBody, toggleOn } from './NotificationQuickToggles';
import { ProfileHub } from './ProfileHub';

vi.mock('next/navigation', () => navigationMock());

const RESIDENT = [
  'resident.home.view',
  'resident.household.view',
  'resident.requests.view',
  'resident.documents.view',
];

function signIn(permissions = RESIDENT) {
  const me = sampleMe({ permissions, features: ['documents.statutory_registers'] });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
}
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const rowKeys = () => screen.queryAllByTestId(/^profile-row-/).map(e => e.dataset.testid!.slice(12));

beforeEach(() => {
  resetAll();
  signIn();
  delete document.documentElement.dataset.textSize;
});

describe('Profile hub (spec 11.10, 11.11)', () => {
  it('owner: header card and every entry the API turned on', async () => {
    mockApi({
      ...shellRoutes(),
      'GET /me/notification-preferences': ok(prefsRaw()),
    });
    wrap(<ProfileHub />);
    expect(await screen.findByText('Rajesh Kulkarni')).toBeInTheDocument();
    expect(screen.getByText('98XXXXX111')).toBeInTheDocument();
    expect(await screen.findByText('B-1204 · Owner')).toBeInTheDocument();
    expect(rowKeys()).toEqual([
      'details',
      'language',
      'appearance',
      'security',
      'privacy',
      'household',
      'joinRequests',
      'tenancy',
      'vehicles',
      'parking',
      'requests',
      'documents',
      'membership',
      'notifications',
      'install',
      'about',
      'help',
      'join',
    ]);
    expect(screen.getByTestId('profile-row-vehicles')).toHaveAttribute('href', '/resident/profile/vehicles');
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('family member with limited access: household entries the API hid are not rendered', async () => {
    signIn(['resident.home.view']);
    const off = Object.fromEntries(Object.keys(appConfigRaw().features).map(k => [k, false]));
    mockApi({
      ...shellRoutes(
        appConfigRaw({ units: [{ unitId: 51, label: 'B-1204', relation: 'FAMILY' }], features: off }),
      ),
      'GET /me/notification-preferences': ok(prefsRaw()),
    });
    wrap(<ProfileHub />);
    expect(await screen.findByText('B-1204 · Family')).toBeInTheDocument();
    const keys = rowKeys();
    for (const k of ['household', 'tenancy', 'vehicles', 'parking', 'requests', 'membership'])
      expect(keys).not.toContain(k);
    expect(keys).toContain('privacy');
    expect(keys).toContain('documents');
  });

  it('quick toggles are a view over module 16 preferences: one switch sets all channels of its categories', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/notification-preferences': ok(prefsRaw()),
      'PUT /me/notification-preferences': ok(prefsRaw({ version: 5 })),
    });
    wrap(<ProfileHub />);
    const list = await screen.findByTestId('quick-toggles');
    const payments = within(list).getByRole('switch', { name: 'Payments' });
    expect(payments).toHaveAttribute('aria-checked', 'true');
    expect(within(list).getByRole('switch', { name: 'Gate alerts' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    await userEvent.click(payments);
    await waitFor(() => expect(api.last('PUT', '/me/notification-preferences')).toBeTruthy());
    const body = api.last('PUT', '/me/notification-preferences')!.body as {
      version: number;
      categories: Record<string, Record<string, boolean>>;
    };
    expect(body.version).toBe(4);
    const allOff = { PUSH: false, SMS: false, WHATSAPP: false, EMAIL: false };
    expect(body.categories.PAYMENTS).toEqual(allOff);
    expect(body.categories.BILLING).toEqual(allOff);
    expect(body.categories.NOTICES).toEqual({ PUSH: true, SMS: false, WHATSAPP: true, EMAIL: true });
    expect(body.categories.EMERGENCY).toBeUndefined();
  });

  it('quickBody turns WhatsApp on only when the society offers it, and never touches locked categories', () => {
    const p = mapPreferences(prefsRaw({ whatsapp: { optIn: false, optInAt: null, available: false } }));
    const gate = QUICK_TOGGLES.find(q => q.key === 'gate')!;
    expect(toggleOn(p, gate.categories)).toBe(false);
    const body = quickBody(p, ['VISITORS', 'EMERGENCY'], true);
    expect(body.categories.VISITORS).toEqual({ PUSH: true, SMS: true, WHATSAPP: false, EMAIL: true });
    expect(body.categories.EMERGENCY).toBeUndefined();
  });
});

describe('Language (spec 11.10, BR-25-24)', () => {
  it('applies at once, saves the preference and, when asked, the message language too', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'PATCH /me/preferences': ok(
        preferencesRaw({ language: 'hi-IN', effectiveLanguage: 'hi-IN', version: 7 }),
      ),
      'GET /me/notification-preferences': ok(prefsRaw()),
      'PUT /me/notification-preferences': ok(prefsRaw({ locale: 'hi-IN', version: 5 })),
    });
    wrap(<LanguageScreen />);
    const radios = await screen.findAllByRole('radio');
    expect(radios.map(r => r.textContent!.replace('✓', ''))).toEqual([
      'English',
      'हिन्दी',
      'मराठी',
      'ગુજરાતી',
    ]);
    await userEvent.click(screen.getByRole('checkbox', { name: 'Use this language for messages too' }));
    await userEvent.click(screen.getByRole('radio', { name: 'हिन्दी' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/me/preferences')?.body).toEqual({ version: 6, language: 'hi-IN' }),
    );
    await waitFor(() =>
      expect(api.last('PUT', '/me/notification-preferences')?.body).toMatchObject({
        locale: 'hi-IN',
        version: 4,
      }),
    );
    expect(await screen.findByText('भाषा बदल गई')).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('hi-IN');
    expect(screen.getByRole('radio', { name: 'हिन्दी' })).toHaveAttribute('aria-checked', 'true');
  });
});

describe('Language preview (module 25 browser test, bug 10)', () => {
  it('follows the UI language when the page opens before the saved language is in', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/preferences': ok(preferencesRaw({ language: 'hi-IN', effectiveLanguage: 'hi-IN' })),
    });
    wrap(<LanguageScreen />);
    expect(screen.getByRole('heading', { name: 'Preview' })).toBeInTheDocument();
    const preview = await screen.findByRole('region', { name: 'पूर्वावलोकन' });
    expect(preview).toHaveAttribute('lang', 'hi-IN');
    expect(within(preview).getByText(/होम/)).toBeInTheDocument();
  });
});

describe('Appearance (spec 11.10)', () => {
  it('changes the text size on the page and saves it with the version', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'PATCH /me/preferences': ok(preferencesRaw({ textSize: 'LARGE', version: 7 })),
    });
    wrap(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole('radio', { name: 'Large' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/me/preferences')?.body).toEqual({ version: 6, textSize: 'LARGE' }),
    );
    expect(document.documentElement.dataset.textSize).toBe('LARGE');
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('offline: keeps the change on this phone and says it will be saved later', async () => {
    mockApi({ ...shellRoutes() });
    wrap(<AppearanceScreen />);
    await userEvent.click(await screen.findByRole('switch', { name: 'High contrast' }));
    expect(
      await screen.findByText('Changed on this phone. It will be saved when you are online.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'High contrast' })).toHaveAttribute('aria-checked', 'true');
    expect(document.documentElement.dataset.contrast).toBe('high');
  });
});

describe('About (spec 11.10)', () => {
  it('shows the version and the society contact from app-config', async () => {
    mockApi(shellRoutes());
    wrap(<AboutScreen />);
    expect(await screen.findByText('Version 2026.10.3')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '9820099999' })).toHaveAttribute('href', 'tel:9820099999');
    expect(screen.getByRole('link', { name: 'office@skyheights.in' })).toBeInTheDocument();
    expect(screen.getByText('09:00 to 18:00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Terms of use' })).toBeInTheDocument();
  });
});
