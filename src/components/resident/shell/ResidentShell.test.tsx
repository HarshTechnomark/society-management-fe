import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { appConfigRaw, preferencesRaw, shellRoutes, unitRaw, unitsRaw } from '@/test/residentFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { residentService } from '@/services/resident.service';
import type { Membership } from '@/types/auth';
import { ResidentShell } from './ResidentShell';

const nav = vi.hoisted(() => ({ path: '/resident' }));
vi.mock('next/navigation', () => ({ ...navigationMock(), usePathname: () => nav.path }));

const membership = (societyId: number, societyName: string, over: Partial<Membership> = {}): Membership => ({
  societyId,
  societyName,
  city: 'Pune',
  societyStatus: 'ACTIVE',
  memberId: societyId * 10,
  roleKey: 'owner',
  roleName: 'Owner',
  roleScope: 'resident',
  status: 'ACTIVE',
  ...over,
});

function signIn(memberships = [membership(1, 'Sky Heights CHS'), membership(2, 'Green Park CHS')]) {
  const me = sampleMe({ permissions: ['resident.home.view'], memberships });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
  return me;
}

function media(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((q: string) => ({
      matches: desktop && q.includes('1001'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

const shell = () =>
  render(
    <ToastProvider>
      <ResidentShell>
        <p>screen body</p>
      </ResidentShell>
    </ToastProvider>,
  );

beforeEach(() => {
  resetAll();
  nav.path = '/resident';
  media(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('resident shell layout (spec 11.1)', () => {
  it('shows the six tabs in the floating tab bar on a phone, with the current tab marked', async () => {
    signIn();
    nav.path = '/resident/pay/invoices/5';
    mockApi(shellRoutes());
    shell();
    const bar = await screen.findByTestId('resident-tabbar');
    const links = within(bar).getAllByRole('link');
    expect(links.map(l => l.textContent)).toEqual([
      'Home',
      'Pay',
      'Visitors',
      'Help',
      'Community',
      'Profile',
    ]);
    expect(within(bar).getByRole('link', { name: 'Pay' })).toHaveAttribute('aria-current', 'page');
    expect(within(bar).getByRole('link', { name: 'Home' })).toHaveAttribute('href', '/resident');
    expect(within(bar).getByRole('link', { name: 'Community' })).toHaveAttribute(
      'href',
      '/resident/community',
    );
    expect(screen.queryByTestId('resident-sidebar')).toBeNull();
    expect(screen.getByText('screen body')).toBeInTheDocument();
  });

  it('shows the same items in a left sidebar on desktop (≥ 1001 px)', async () => {
    media(true);
    signIn();
    mockApi(shellRoutes());
    shell();
    const side = await screen.findByTestId('resident-sidebar');
    await waitFor(() => expect(within(side).getAllByRole('link')).toHaveLength(6));
    expect(within(side).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(within(side).getByRole('button', { name: 'Sign out' })).toBeInTheDocument();
    expect(screen.queryByTestId('resident-tabbar')).toBeNull();
  });

  it('draws only the tabs app-config allows (permissions and plan, never role names)', async () => {
    signIn();
    mockApi(shellRoutes(appConfigRaw({}, ['HOME', 'HELP', 'PROFILE'])));
    shell();
    const bar = await screen.findByTestId('resident-tabbar');
    await waitFor(() =>
      expect(
        within(bar)
          .getAllByRole('link')
          .map(l => l.textContent),
      ).toEqual(['Home', 'Help', 'Profile']),
    );
  });

  it('builds the tabs from the session when app-config is not served', async () => {
    const me = signIn();
    me.permissions = ['resident.home.view', 'resident.dues.view'];
    setMe({ ...me });
    mockApi({
      ...shellRoutes(),
      'GET /me/app-config': { status: 404, code: 'NOT_FOUND', message: 'Not found' },
      'GET /subscription/entitlements': ok({
        planCode: 'STARTER',
        status: 'ACTIVE',
        generation: 1,
        features: [],
        readOnlyFeatures: [],
        flags: {},
      }),
    });
    shell();
    const bar = await screen.findByTestId('resident-tabbar');
    await waitFor(() =>
      // no visitor or community feature in the plan, so no Visitors and no Community
      expect(
        within(bar)
          .getAllByRole('link')
          .map(l => l.textContent),
      ).toEqual(['Home', 'Pay', 'Help', 'Profile']),
    );
  });

  it('shows Retry when app-config fails', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/app-config': [{ status: 500, code: 'INTERNAL_ERROR' }, ok(appConfigRaw())],
    });
    shell();
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('screen body')).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/me/app-config')).toHaveLength(2);
  });
});

describe('header, switcher and SOS (spec 11.3, 11.8)', () => {
  it('shows society and flat, search, the bell count and SOS', async () => {
    signIn();
    mockApi(shellRoutes());
    shell();
    expect(await screen.findByRole('button', { name: /Change flat or society/ })).toHaveTextContent(
      /Sky Heights CHS\s*·\s*B-1204/,
    );
    // the dot keeps its space on both sides (margins: a flex item drops its own spaces, "CHS·A-101")
    expect(screen.getByTestId('header-dot')).toHaveClass('mx-1');
    expect(screen.getByRole('link', { name: 'Search' })).toHaveAttribute('href', '/resident/search');
    expect(await screen.findByRole('link', { name: 'Notifications, 3 unread' })).toHaveAttribute(
      'href',
      '/resident/inbox',
    );
    expect(screen.getByRole('button', { name: 'SOS. Press and hold for 2 seconds' })).toBeInTheDocument();
  });

  it('switches flat: local at once, default stored in the background, Tenant chip shown', async () => {
    signIn();
    const api = mockApi(shellRoutes());
    shell();
    await userEvent.click(await screen.findByRole('button', { name: /Change flat or society/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Your flats and societies' });
    expect(within(dialog).getByRole('button', { name: /B-1204/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText('Due ₹6,809')).toBeInTheDocument();
    expect(within(dialog).getByText('1 visitor waiting')).toBeInTheDocument();
    expect(within(dialog).getByText('4 unread')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: /A-0301/ }));
    await waitFor(() => expect(api.last('PUT', '/me/active-unit')?.body).toEqual({ unitId: 77 }));
    expect(screen.getByRole('button', { name: /Change flat or society/ })).toHaveTextContent('A-0301');
    expect(screen.getByText('Tenant')).toBeInTheDocument();
    expect(router.refresh).toHaveBeenCalled();
  });

  it('switches society through switch-society, then reloads app-config and opens Home', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'POST /auth/switch-society': () => {
        const me = sampleMe({
          activeSocietyId: 2,
          permissions: ['resident.home.view'],
          memberships: [membership(1, 'Sky Heights CHS'), membership(2, 'Green Park CHS')],
        });
        me.session.clientApp = 'RESIDENT';
        return ok(me);
      },
      'GET /subscription/entitlements': ok({
        planCode: 'STARTER',
        status: 'ACTIVE',
        generation: 1,
        features: [],
        readOnlyFeatures: [],
        flags: {},
      }),
    });
    shell();
    await userEvent.click(await screen.findByRole('button', { name: /Change flat or society/ }));
    await userEvent.click(await screen.findByRole('button', { name: /Green Park CHS/ }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident'));
    expect(api.last('POST', '/auth/switch-society')?.body).toEqual({ societyId: 2 });
    expect(api.calls.filter(c => c.path === '/me/app-config').length).toBeGreaterThanOrEqual(2);
    expect(await screen.findByText('Switched to Green Park CHS')).toBeInTheDocument();
  });

  it('shows a plain label with one flat and one society', async () => {
    signIn([membership(1, 'Sky Heights CHS')]);
    mockApi(shellRoutes(appConfigRaw({ attention: [] }), unitsRaw([unitRaw()])));
    shell();
    await screen.findByText('B-1204');
    expect(screen.queryByRole('button', { name: /Change flat or society/ })).toBeNull();
  });

  it('marks a family member as limited (relation from data, not a role name)', async () => {
    signIn([membership(1, 'Sky Heights CHS')]);
    mockApi(shellRoutes(appConfigRaw({ attention: [] }), unitsRaw([unitRaw({ relation: 'FAMILY' })])));
    shell();
    expect(await screen.findByText('Limited access')).toBeInTheDocument();
  });

  it('opens the SOS screen after a 2-second hold, and the confirm screen on a tap', async () => {
    signIn();
    mockApi(shellRoutes());
    shell();
    const sos = await screen.findByRole('button', { name: 'SOS. Press and hold for 2 seconds' });
    vi.useFakeTimers();
    fireEvent.pointerDown(sos);
    act(() => vi.advanceTimersByTime(1500));
    expect(router.push).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(600));
    expect(router.push).toHaveBeenCalledWith('/resident/help/sos?hold=1');
    fireEvent.pointerUp(sos);
    fireEvent.click(sos); // the click that ends the hold is not a second action
    expect(router.push).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(sos);
    act(() => vi.advanceTimersByTime(300));
    fireEvent.pointerUp(sos);
    fireEvent.click(sos);
    expect(router.push).toHaveBeenLastCalledWith('/resident/help/sos');
  });
});

describe('society states and offline (BR-25-30, 11.13)', () => {
  it('shows only the closure page with 112 for a closed society', async () => {
    signIn();
    mockApi(
      shellRoutes(
        appConfigRaw(
          {
            society: { ...appConfigRaw().society, status: 'CLOSED' },
            banner: { kind: 'CLOSED' },
            features: {},
          },
          [],
        ),
      ),
    );
    shell();
    expect(await screen.findByRole('heading', { name: 'This society is closed' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
    expect(screen.getByRole('link', { name: 'Download my data' })).toHaveAttribute(
      'href',
      '/resident/profile/privacy',
    );
    expect(screen.queryByText('screen body')).toBeNull();
    expect(screen.queryByTestId('resident-tabbar')).toBeNull();
    expect(screen.queryByRole('button', { name: /SOS/ })).toBeNull();
  });

  it('still opens Profile › Privacy (personal data export) in a closed society', async () => {
    signIn();
    nav.path = '/resident/profile/privacy';
    mockApi(shellRoutes(appConfigRaw({ society: { ...appConfigRaw().society, status: 'CLOSED' } }, [])));
    shell();
    expect(await screen.findByText('screen body')).toBeInTheDocument();
  });

  it('shows the suspended banner and keeps the app', async () => {
    signIn();
    mockApi(shellRoutes(appConfigRaw({ banner: { kind: 'SUSPENDED', textKey: 'banner.suspended' } })));
    shell();
    expect(
      await screen.findByText("Your society's subscription is on hold. You can still pay dues and use SOS."),
    ).toBeInTheDocument();
    expect(screen.getByText('screen body')).toBeInTheDocument();
  });

  it('shows the offline banner', async () => {
    signIn();
    mockApi(shellRoutes());
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    shell();
    expect(await screen.findByText('No internet. Showing saved data.')).toBeInTheDocument();
  });
});

describe('language (BR-25-24, 11.15)', () => {
  it('follows the preference and sends it as Accept-Language', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/preferences': ok(preferencesRaw({ language: 'hi-IN', effectiveLanguage: 'hi-IN' })),
    });
    shell();
    const bar = await screen.findByTestId('resident-tabbar');
    await waitFor(() => expect(within(bar).getByRole('link', { name: 'भुगतान' })).toBeInTheDocument());
    const before = api.fn.mock.calls.length;
    await residentService.units();
    const sent = api.fn.mock.calls[before]?.[1]?.headers as Record<string, string>;
    expect(sent['Accept-Language']).toBe('hi-IN');
  });
});
