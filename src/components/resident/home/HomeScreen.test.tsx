import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient } from '@/lib/apiClient';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { setUiLocale } from '@/lib/i18n';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { appConfigRaw, homeRaw, preferencesRaw, shellRoutes } from '@/test/residentFixtures';
import { HomeScreen } from './HomeScreen';
import { resetHomeCache } from './useHome';

vi.mock('next/navigation', () => navigationMock());

function signIn(over: Parameters<typeof sampleMe>[0] = {}) {
  const me = sampleMe({ permissions: ['resident.home.view'], ...over });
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

const home = () =>
  render(
    <ToastProvider>
      <HomeScreen />
    </ToastProvider>,
  );

/** URLs of the `GET /me/home` calls, to check `unitId`, `cards` and `touch`. */
const homeUrls = (fn: { mock: { calls: unknown[][] } }) =>
  fn.mock.calls.map(c => new URL(String(c[0]))).filter(u => u.pathname.endsWith('/me/home'));

beforeEach(() => {
  resetAll();
  resetHomeCache();
  media(false);
  // 1 pm local time: "Good afternoon"
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 9, 30, 13, 0, 0) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Home cards (spec 11.5, BR-25-3, BR-25-4)', () => {
  it('greets by time of day and draws every OK card from one GET /me/home', async () => {
    signIn();
    const api = mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw()) });
    home();
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Good afternoon, Priya' }),
    ).toBeInTheDocument();
    const [url] = homeUrls(api.fn);
    expect(url.searchParams.get('unitId')).toBe('51');
    expect(url.searchParams.get('touch')).toBe('1');

    // dues
    const dues = screen.getByRole('region', { name: 'Dues' });
    expect(within(dues).getByTestId('dues-amount')).toHaveTextContent('₹6,809');
    expect(within(dues).getByText('Due 10 Nov')).toBeInTheDocument();
    expect(within(dues).getByText('Rebate applies if paid by 5 Nov')).toBeInTheDocument();
    expect(within(dues).getByRole('link', { name: 'Pay now' })).toHaveAttribute('href', '/resident/pay');
    expect(within(dues).getByRole('link', { name: 'Give to Ganesh Utsav 2026' })).toHaveAttribute(
      'href',
      '/resident/pay/collections/2201',
    );
    expect(within(dues).queryByText('Overdue')).toBeNull();
    // snapshot
    const snap = screen.getByRole('region', { name: 'Society snapshot' });
    expect(within(snap).getByText('₹12,47,309')).toBeInTheDocument();
    expect(within(snap).getByText('Live')).toBeInTheDocument();
    expect(within(snap).getByRole('progressbar', { name: 'Ganesh Utsav 2026' })).toHaveAttribute(
      'aria-valuenow',
      '54',
    );
    expect(within(snap).getByText(/raised · 54% · 128 flats/)).toBeInTheDocument();
    expect(within(snap).getByRole('link', { name: '1 open building issue' })).toHaveAttribute(
      'href',
      '/resident/help/issues',
    );
    // visitors, notices, issues, actions, upcoming (EMPTY), tips
    expect(
      within(screen.getByRole('region', { name: 'Visitors today' })).getByText('Inside'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Water cut Tower A/ })).toHaveAttribute(
      'href',
      '/resident/community/notices/311',
    );
    expect(screen.getByRole('link', { name: /Lift 2, Tower B stopped/ })).toHaveAttribute(
      'href',
      '/resident/help/issues/508',
    );
    expect(screen.getByRole('link', { name: '1 poll to vote' })).toHaveAttribute(
      'href',
      '/resident/community/polls',
    );
    expect(
      within(screen.getByRole('region', { name: 'Upcoming' })).getByText('Nothing coming up'),
    ).toBeInTheDocument();
    expect(screen.getByText('Add to home screen')).toBeInTheDocument();
    // HIDDEN cards draw nothing
    expect(screen.queryByRole('region', { name: 'Daily help' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Committee' })).toBeNull();
    // visitor approval banner, inbox, search pill
    expect(screen.getByTestId('approval-banner')).toHaveTextContent('Ramesh Kumar');
    expect(screen.getByRole('link', { name: 'Inbox, 3 unread' })).toHaveAttribute('href', '/resident/inbox');
    expect(screen.getByRole('link', { name: /Search bills, notices, tickets/ })).toHaveAttribute(
      'href',
      '/resident/search',
    );
  });

  it('lists the quick actions of the layout card in order', async () => {
    signIn();
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw()) });
    home();
    const nav = await screen.findByRole('navigation', { name: 'Quick actions' });
    const links = within(nav).getAllByRole('link');
    expect(links.map(l => l.textContent?.slice(1))).toEqual([
      'Pay',
      'Invite guest',
      'Complaint',
      'Report issue',
      'Book',
      'Notices',
      'Gate pass',
    ]);
    expect(links[1]).toHaveAttribute('href', '/resident/visitors/passes/new');
  });

  it('shows "managed by the primary member" for a family member without dues (11.11) and nothing for NOT_APPLICABLE', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/home': [
        ok(homeRaw({ dues: { status: 'HIDDEN', reason: 'NO_PERMISSION' } })),
        ok(homeRaw({ dues: { status: 'HIDDEN', reason: 'NOT_APPLICABLE' } })),
      ],
    });
    const view = home();
    expect(await screen.findByText('Dues are managed by the primary member')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Pay now' })).toBeNull();
    expect(screen.queryByTestId('dues-amount')).toBeNull();
    view.unmount();
    resetHomeCache();
    home();
    await screen.findByRole('region', { name: 'Notices' });
    expect(screen.queryByRole('region', { name: 'Dues' })).toBeNull();
  });

  it('shows Retry on a failed card only and refetches just that card', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/home': [
        ok(homeRaw({ issues: { status: 'ERROR', code: 'UPSTREAM_TIMEOUT' } })),
        ok({
          unitId: 51,
          generatedAt: null,
          cards: { issues: homeRaw().cards.issues, layout: homeRaw().cards.layout },
        }),
      ],
    });
    home();
    // the failed card is still a region named by its title (screen reader landmarks), with the alert inside
    const failed = await screen.findByRole('region', { name: 'In my building' });
    const alert = within(failed).getByRole('alert');
    expect(alert).toHaveTextContent('Retry');
    expect(screen.getByRole('region', { name: 'Notices' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Dues' })).toBeInTheDocument();
    await userEvent.click(within(alert).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: /Lift 2, Tower B stopped/ })).toBeInTheDocument();
    const urls = homeUrls(api.fn);
    expect(urls).toHaveLength(2);
    expect(urls[1].searchParams.get('cards')).toBe('issues');
    expect(urls[1].searchParams.get('touch')).toBeNull();
    expect(screen.getByTestId('dues-amount')).toHaveTextContent('₹6,809');
  });

  it('renders EMPTY cards with their empty line and one action', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/home': ok(
        homeRaw({
          dues: {
            status: 'EMPTY',
            outstandingPaise: 0,
            overduePaise: 0,
            nextDueDate: null,
            openInvoiceCount: 0,
            advanceBalancePaise: 50000,
            optionalCollections: [],
            rebateNote: null,
            gatewayReady: true,
            payEnabled: true,
          },
          visitors: { status: 'EMPTY', pending: [], today: [], parcelsAtGate: 0 },
          notices: { status: 'EMPTY', items: [], unreadCount: 0, pinned: null },
          actions: {
            status: 'EMPTY',
            openPolls: 0,
            openSurveys: 0,
            ackRequiredNotices: 0,
            myRequestsWaiting: 0,
          },
        }),
      ),
    });
    home();
    const dues = await screen.findByRole('region', { name: 'Dues' });
    expect(within(dues).getByText('All paid. Thank you')).toBeInTheDocument();
    expect(within(dues).getByText('₹500')).toBeInTheDocument();
    expect(within(dues).getByRole('link', { name: 'See receipts' })).toHaveAttribute(
      'href',
      '/resident/pay/receipts',
    );
    expect(within(dues).queryByRole('link', { name: 'Pay now' })).toBeNull();
    const visitors = screen.getByRole('region', { name: 'Visitors today' });
    expect(within(visitors).getByText('No visitors today')).toBeInTheDocument();
    expect(within(visitors).getByRole('link', { name: 'Invite guest' })).toHaveAttribute(
      'href',
      '/resident/visitors/passes/new',
    );
    expect(screen.getByText('No new notices')).toBeInTheDocument();
    expect(screen.getByText('Nothing needs you right now')).toBeInTheDocument();
    expect(screen.queryByTestId('approval-banner')).toBeNull();
  });

  it('marks overdue dues and disables Pay now with "Pay offline" when the gateway is not ready (BR-25-13)', async () => {
    signIn();
    const dues = { ...homeRaw().cards.dues, overduePaise: 200000, gatewayReady: false };
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw({ dues })) });
    home();
    const card = await screen.findByRole('region', { name: 'Dues' });
    expect(within(card).getByText(/Overdue/)).toBeInTheDocument();
    expect(within(card).getByText('₹2,000')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Pay now' })).toBeDisabled();
    expect(within(card).getByRole('link', { name: 'Pay offline' })).toHaveAttribute(
      'href',
      '/resident/pay/offline',
    );
  });

  it('offline: Pay now, Allow and Deny are disabled with "Needs internet" (11.13)', async () => {
    signIn();
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw()) });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    home();
    const card = await screen.findByRole('region', { name: 'Dues' });
    expect(within(card).getByRole('button', { name: 'Pay now' })).toBeDisabled();
    expect(within(card).getByText('Needs internet')).toBeInTheDocument();
    const banner = screen.getByTestId('approval-banner');
    expect(within(banner).getByRole('button', { name: 'Allow Ramesh Kumar' })).toBeDisabled();
    expect(within(banner).getByRole('button', { name: 'Deny Ramesh Kumar' })).toBeDisabled();
    expect(screen.getByText(/Last updated/)).toBeInTheDocument();
  });

  it('shows the emergency bar and the active SOS from the header card', async () => {
    signIn();
    const header = {
      ...homeRaw().cards.header,
      activeEmergency: { id: 7, type: 'FIRE', title: 'Fire drill in Tower B' },
      activeSos: { id: 12, status: 'RAISED' },
    };
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw({ header })) });
    home();
    expect(await screen.findByTestId('emergency-bar')).toHaveAttribute('href', '/resident/emergency/7');
    expect(screen.getByTestId('emergency-bar')).toHaveTextContent('Fire drill in Tower B');
    expect(screen.getByTestId('sos-bar')).toHaveAttribute('href', '/resident/help/sos/12');
  });

  it('keeps the greeting and the allowed quick actions when the Home summary is not in the plan (402)', async () => {
    signIn();
    const paymentRequired = vi.fn();
    configureApiClient({ paymentRequired });
    mockApi({
      ...shellRoutes(appConfigRaw({ features: { payments: true, helpdesk: true } })),
      'GET /me/home': err(402, 'FEATURE_NOT_IN_PLAN'),
    });
    home();
    expect(await screen.findByText("Not available in your society's plan.")).toBeInTheDocument();
    // one message only: the global 402 dialog is not opened for Home
    expect(paymentRequired).not.toHaveBeenCalled();
    const nav = screen.getByRole('navigation', { name: 'Quick actions' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map(l => l.getAttribute('href')),
    ).toEqual(['/resident/pay', '/resident/help/new']);
  });

  it('shows the page error with Retry when Home fails and nothing is cached', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/home': [err(500, 'INTERNAL_ERROR'), ok(homeRaw())],
    });
    home();
    await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    expect(await screen.findByTestId('dues-amount')).toBeInTheDocument();
  });

  it('shows the join card without an active society and does not call /me/home (BR-25-35)', async () => {
    signIn({ activeSocietyId: null });
    const api = mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw()) });
    home();
    expect(await screen.findByRole('link', { name: 'Join a society' })).toHaveAttribute(
      'href',
      '/resident/join',
    );
    expect(homeUrls(api.fn)).toHaveLength(0);
  });
});

describe('desktop layout (11.1, 11.5)', () => {
  it('puts dues, visitors and snapshot left and notices, issues, upcoming, actions right', async () => {
    media(true);
    signIn();
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw()) });
    home();
    const left = await screen.findByTestId('home-col-left');
    const right = screen.getByTestId('home-col-right');
    const ids = (el: HTMLElement) =>
      [...el.querySelectorAll('[data-card]')].map(e => e.getAttribute('data-card'));
    expect(ids(left)).toEqual(['dues', 'visitors', 'snapshot']);
    expect(ids(right)).toEqual(['issues', 'notices', 'actions', 'upcoming', 'tips']);
    expect(within(left).getByRole('navigation', { name: 'Quick actions' })).toBeInTheDocument();
  });
});

describe('simple mode (BR-25-23)', () => {
  it('shows three big buttons, the dues card and the approval banner only', async () => {
    signIn();
    const layout = { ...homeRaw().cards.layout, simpleMode: true };
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw({ layout })) });
    home();
    const nav = await screen.findByRole('navigation', { name: 'Simple mode' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map(l => [l.textContent, l.getAttribute('href')]),
    ).toEqual([
      ['Visitors', '/resident/visitors'],
      ['Complaint', '/resident/help/new'],
      ['SOS', '/resident/help/sos'],
    ]);
    expect(screen.getByRole('region', { name: 'Dues' })).toBeInTheDocument();
    expect(screen.getByTestId('approval-banner')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Notices' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Society snapshot' })).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Quick actions' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Search bills/ })).toBeNull();
  });

  it('hides a simple button whose feature is off (hidden, not disabled)', async () => {
    signIn();
    const layout = { ...homeRaw().cards.layout, simpleMode: true };
    mockApi({
      ...shellRoutes(appConfigRaw({ features: { visitors: false, helpdesk: true, sos: true } })),
      'GET /me/home': ok(homeRaw({ layout })),
    });
    home();
    const nav = await screen.findByRole('navigation', { name: 'Simple mode' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map(l => l.textContent),
    ).toEqual(['Complaint', 'SOS']);
  });
});

describe('visitor approval in place (BR-25-20)', () => {
  it('Allow calls module 17 and the card leaves at once', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/home': ok(homeRaw()),
      'POST /me/visitors/9012/approve': ok({ id: 9012, status: 'APPROVED' }),
    });
    home();
    const banner = await screen.findByTestId('approval-banner');
    await userEvent.click(within(banner).getByRole('button', { name: 'Allow Ramesh Kumar' }));
    await waitFor(() => expect(screen.queryByTestId('approval-banner')).toBeNull());
    expect(api.last('POST', '/me/visitors/9012/approve')?.body).toEqual({});
    expect(await screen.findByText('Ramesh Kumar allowed')).toBeInTheDocument();
  });

  it('puts the card back when Deny fails, and refreshes when someone already answered', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/home': ok(homeRaw()),
      'POST /me/visitors/9012/deny': err(500, 'INTERNAL_ERROR'),
      'POST /me/visitors/9012/approve': err(409, 'VISITOR_ALREADY_DECIDED'),
    });
    home();
    let banner = await screen.findByTestId('approval-banner');
    await userEvent.click(within(banner).getByRole('button', { name: 'Deny Ramesh Kumar' }));
    banner = await screen.findByTestId('approval-banner');
    expect(await screen.findByText('Something went wrong. Try again.')).toBeInTheDocument();
    await userEvent.click(within(banner).getByRole('button', { name: 'Allow Ramesh Kumar' }));
    expect(
      await screen.findByText('Someone in your flat already answered this request.'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(homeUrls(api.fn).some(u => u.searchParams.get('cards') === 'visitors,header')).toBe(true),
    );
  });
});

describe('tips (8.4)', () => {
  it('Dismiss hides the tip and adds it with PATCH /me/preferences', async () => {
    signIn();
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/home': ok(homeRaw()),
      'PATCH /me/preferences': ok(
        preferencesRaw({ dismissedTips: ['addVehicle', 'installApp'], version: 7 }),
      ),
    });
    home();
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss tip: Add to home screen' }));
    expect(screen.queryByText('Add to home screen')).toBeNull();
    await waitFor(() =>
      expect(api.last('PATCH', '/me/preferences')?.body).toEqual({
        version: 6,
        dismissedTips: ['installApp'],
      }),
    );
  });

  it('brings the tip back when saving fails', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/home': ok(homeRaw()),
      'PATCH /me/preferences': err(500, 'INTERNAL_ERROR'),
    });
    home();
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss tip: Add to home screen' }));
    expect(await screen.findByText('Add to home screen')).toBeInTheDocument();
    expect(await screen.findByText(/Could not hide the tip/)).toBeInTheDocument();
  });

  it('opens a tip through the deep link router and shows progress dots for several tips', async () => {
    signIn();
    const tips = {
      status: 'OK',
      items: [
        { key: 'addFamily', titleKey: 'tips.addFamily.title', deepLink: '/profile/home' },
        { key: 'addVehicle', titleKey: 'tips.addVehicle.title', deepLink: '/profile/vehicles' },
      ],
    };
    mockApi({ ...shellRoutes(), 'GET /me/home': ok(homeRaw({ tips })) });
    home();
    const card = await screen.findByRole('region', { name: 'Get started' });
    expect(within(card).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/resident/profile/home',
    );
    await userEvent.click(within(card).getByRole('button', { name: 'Show tip 2' }));
    expect(within(card).getByText('Add a vehicle')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Open' })).toHaveAttribute(
      'href',
      '/resident/profile/vehicles',
    );
  });

  it('welcomes a first-run resident by society name', async () => {
    signIn();
    const cards = homeRaw().cards;
    mockApi({
      ...shellRoutes(),
      'GET /me/home': ok({
        unitId: 51,
        generatedAt: null,
        cards: {
          header: cards.header,
          dues: { status: 'HIDDEN', reason: 'NOT_APPLICABLE' },
          visitors: { status: 'EMPTY', pending: [], today: [], parcelsAtGate: 0 },
          notices: { status: 'EMPTY', items: [], unreadCount: 0, pinned: null },
          tips: cards.tips,
          layout: cards.layout,
        },
      }),
    });
    home();
    expect(await screen.findByRole('region', { name: 'Welcome to Sky Heights CHS' })).toBeInTheDocument();
  });
});

describe('language (11.15)', () => {
  it('draws Home in Hindi with Indian digit grouping', async () => {
    signIn();
    mockApi({
      ...shellRoutes(),
      'GET /me/preferences': ok(preferencesRaw({ language: 'hi-IN', effectiveLanguage: 'hi-IN' })),
      'GET /me/home': ok(homeRaw()),
    });
    await act(() => setUiLocale('hi-IN'));
    home();
    expect(await screen.findByRole('heading', { level: 1, name: 'नमस्कार, Priya' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'अभी भुगतान करें' })).toBeInTheDocument();
    expect(screen.getByText('₹12,47,309')).toBeInTheDocument();
  });
});
