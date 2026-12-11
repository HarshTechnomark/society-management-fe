import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { dataExportRaw, appConfigRaw, shellRoutes } from '@/test/residentFixtures';
import { householdUnit } from '@/test/residentsFixtures';
import { meUnit, RES_PARKING_PERMS } from '@/test/parkingMeFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { canRequest, DataExportCard, sizeText } from './DataExportCard';
import { MemberScreen } from './MemberScreen';
import { ProfileDetailsScreen } from './ProfileDetailsScreen';
import { ProfilePrivacyScreen } from './ProfilePrivacyScreen';
import { VehiclesScreen } from './VehiclesScreen';
import { mapDataExport } from '@/services/residentMappers';

vi.mock('next/navigation', () => navigationMock());
vi.mock('@/components/residents/app/PrivacyScreen', () => ({
  PrivacyScreen: () => <p>directory switches</p>,
}));

const HOUSEHOLD = [
  'resident.home.view',
  'resident.household.view',
  'resident.household.create',
  'resident.household.edit',
  'resident.household.delete',
];

function signIn(permissions: string[] = HOUSEHOLD, features: string[] = [], user = {}) {
  const me = sampleMe({ permissions, features }, user);
  me.session.clientApp = 'RESIDENT';
  setMe(me);
  return me;
}
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const setOnline = (v: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

beforeEach(() => {
  resetAll();
  signIn();
  setOnline(true);
});
afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
});

describe('Download my data (spec 6.1, 8.8 to 8.10)', () => {
  it('NONE: Request asks to confirm, then POST /me/data-export with an Idempotency-Key, status turns to preparing', async () => {
    const api = mockApi({
      'GET /me/data-export': ok(
        dataExportRaw({
          status: 'NONE',
          requestedAt: null,
          readyAt: null,
          expiresAt: null,
          canRequestAfter: null,
          sizeBytes: null,
        }),
      ),
      'POST /me/data-export': {
        ...ok({
          status: 'QUEUED',
          requestedAt: '2026-12-11T04:20:00.000Z',
          canRequestAfter: '2026-12-12T04:20:00.000Z',
        }),
        status: 202,
      },
    });
    wrap(<DataExportCard />);
    expect(await screen.findByText('You have not asked for your data yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Request my data' }));
    const dialog = await screen.findByRole('dialog');
    const buttons = screen.getAllByRole('button', { name: 'Request my data' });
    await userEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() => expect(api.last('POST', '/me/data-export')?.body).toEqual({}));
    const init = api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/me/data-export') && c[1]?.method === 'POST',
    )?.[1];
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(Object.keys(headers).some(k => k.toLowerCase() === 'idempotency-key')).toBe(true);
    expect(await screen.findByTestId('export-status')).toHaveTextContent('Preparing your data.');
    expect(dialog).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request my data' })).toBeNull();
  });

  it('READY: shows the expiry and size, Download opens the 5-minute link; a new request waits for the 24 h rule', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const api = mockApi({
      'GET /me/data-export': ok(dataExportRaw({ canRequestAfter: '2099-01-01T00:00:00.000Z' })),
      'GET /me/data-export/download-url': ok({
        url: 'https://files.example/x.zip',
        expiresAt: '2026-12-11T04:30:00.000Z',
        fileName: 'societyapp-my-data-2026-10-30.zip',
        sizeBytes: 483211,
      }),
    });
    wrap(<DataExportCard />);
    expect(await screen.findByTestId('export-status')).toHaveTextContent(
      'Ready to download until 6 Nov 2026 · 472 KB',
    );
    expect(screen.getByRole('button', { name: 'Request my data' })).toBeDisabled();
    expect(screen.getByText('You can ask again after 1 Jan 2099.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://files.example/x.zip', '_self'));
    expect(api.last('GET', '/me/data-export/download-url')).toBeTruthy();
  });

  it('409 EXPORT_NOT_READY on download shows the message and reloads the status', async () => {
    mockApi({
      'GET /me/data-export': [ok(dataExportRaw()), ok(dataExportRaw({ status: 'RUNNING', readyAt: null }))],
      'GET /me/data-export/download-url': err(409, 'EXPORT_NOT_READY'),
    });
    wrap(<DataExportCard />);
    await userEvent.click(await screen.findByRole('button', { name: 'Download' }));
    expect(await screen.findByText('Your data export is not ready yet.')).toBeInTheDocument();
    expect(await screen.findByTestId('export-status')).toHaveTextContent('Preparing your data.');
  });

  it('offline: actions disabled with "Needs internet"', async () => {
    setOnline(false);
    mockApi({ 'GET /me/data-export': ok(dataExportRaw({ status: 'FAILED', canRequestAfter: null })) });
    wrap(<DataExportCard />);
    expect(await screen.findByText('We could not prepare your data. Please ask again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Request my data' })).toBeDisabled();
    expect(screen.getByText('Needs internet')).toBeInTheDocument();
  });

  it('helpers: request rule and size text', () => {
    expect(canRequest(mapDataExport(dataExportRaw({ status: 'QUEUED', canRequestAfter: null })))).toBe(false);
    expect(canRequest(mapDataExport(dataExportRaw({ canRequestAfter: null })))).toBe(true);
    expect(sizeText(483211)).toBe('472 KB');
    expect(sizeText(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});

describe('Privacy (spec 11.10, 11.11, BR-25-30)', () => {
  it('active society: directory switches, data export and account deletion with its consequences', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/data-export': ok(dataExportRaw()) });
    wrap(<ProfilePrivacyScreen />);
    expect(await screen.findByText('directory switches')).toBeInTheDocument();
    expect(screen.getByText(/pending dues stay with the flat/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete my account' })).toBeInTheDocument();
    expect(await screen.findByTestId('export-status')).toBeInTheDocument();
    expect(screen.queryByText('Ask the primary member for more access.')).toBeNull();
  });

  it('closed society: no society-guarded directory call, export and deletion stay', async () => {
    const api = mockApi({
      ...shellRoutes(appConfigRaw({ society: { ...appConfigRaw().society, status: 'CLOSED' }, tabs: [] })),
      'GET /me/data-export': ok(dataExportRaw()),
    });
    wrap(<ProfilePrivacyScreen />);
    expect(await screen.findByTestId('export-status')).toBeInTheDocument();
    await screen.findByRole('heading', { name: 'Privacy' });
    expect(screen.queryByText('directory switches')).toBeNull();
    expect(api.calls.some(c => c.path === '/me/privacy')).toBe(false);
  });

  it('a family member sees "Ask the primary member for more access"; a pending deletion shows Cancel deletion', async () => {
    signIn(HOUSEHOLD, [], { deletionScheduledFor: '2027-01-10T00:00:00.000Z' });
    mockApi({
      ...shellRoutes(appConfigRaw({ units: [{ unitId: 51, label: 'B-1204', relation: 'FAMILY' }] })),
      'GET /me/data-export': ok(dataExportRaw()),
    });
    wrap(<ProfilePrivacyScreen />);
    expect(await screen.findByText('Ask the primary member for more access.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel deletion' })).toBeInTheDocument();
  });
});

describe('Household member (spec 11.10 /profile/home/members/[linkId])', () => {
  const household = () =>
    ok({
      units: [
        householdUnit({
          people: [
            householdUnit().people[0]!,
            { ...householdUnit().people[1]!, version: 2, isResiding: true, memberId: 77 } as never,
          ],
        }),
      ],
    });

  it('edits name and "lives here" with the version, links to permissions', async () => {
    const api = mockApi({
      'GET /me/household': household(),
      'PATCH /me/household/members/8840': ok({}),
    });
    wrap(<MemberScreen linkId={8840} />);
    expect(await screen.findByRole('heading', { name: 'Kabir Shah' })).toBeInTheDocument();
    expect(screen.getByText('Child · A-1203')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Permissions' })).toHaveAttribute(
      'href',
      '/resident/profile/home/permissions/77',
    );
    const name = screen.getByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Kabir R Shah');
    await userEvent.click(screen.getByRole('switch', { name: 'Lives in this flat' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/me/household/members/8840')?.body).toEqual({
        version: 2,
        name: 'Kabir R Shah',
        isResiding: false,
      }),
    );
  });

  it('invites and removes; removing goes back to My home', async () => {
    const api = mockApi({
      'GET /me/household': household(),
      'POST /me/household/members/8840/invite': ok({}),
      'DELETE /me/household/members/8840': ok(null),
    });
    wrap(<MemberScreen linkId={8840} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Invite to the app' }));
    expect(await screen.findByText('Invite sent to Kabir Shah')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove' }));
    const removes = await screen.findAllByRole('button', { name: 'Remove' });
    await userEvent.click(removes[removes.length - 1]!);
    await waitFor(() => expect(api.last('DELETE', '/me/household/members/8840')).toBeTruthy());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/resident/profile/home'));
  });

  it('view-only member (no edit/delete keys): no edit form, no remove', async () => {
    signIn(['resident.home.view', 'resident.household.view']);
    mockApi({ 'GET /me/household': household() });
    wrap(<MemberScreen linkId={8840} />);
    await screen.findByRole('heading', { name: 'Kabir Shah' });
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
    expect(screen.queryByLabelText('Full name')).toBeNull();
  });

  it('a link that is not in my household is "no longer available"', async () => {
    mockApi({ 'GET /me/household': household() });
    wrap(<MemberScreen linkId={1} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });
});

describe('Vehicles (spec 11.10, module 19)', () => {
  it('lists my vehicles with stickers and removes one with its version', async () => {
    signIn(RES_PARKING_PERMS, ['parking.vehicle_registry']);
    const api = mockApi({
      'GET /me/parking': [ok({ units: [meUnit()] }), ok({ units: [meUnit({ vehicles: [] })] })],
      'DELETE /me/vehicles/3301': ok({ id: 3301, status: 'INACTIVE', version: 5 }),
    });
    wrap(<VehiclesScreen />);
    expect(await screen.findByText('MH 12 AB 1234')).toBeInTheDocument();
    expect(screen.getByText('Sticker PKS/2026-27/000045')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Add vehicle' })).toHaveAttribute(
      'href',
      '/resident/profile/vehicles/new',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Remove vehicle' }));
    const buttons = await screen.findAllByRole('button', { name: 'Remove vehicle' });
    await userEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() =>
      expect(api.calls.some(c => c.method === 'DELETE' && c.path === '/me/vehicles/3301')).toBe(true),
    );
    expect(await screen.findByText('No vehicles yet')).toBeInTheDocument();
  });
});

describe('Personal details (spec 11.10)', () => {
  it('saves the name with the version and shows the contact card', async () => {
    const me = signIn();
    const api = mockApi({
      'GET /auth/me': [ok(me), ok({ ...me, user: { ...me.user, name: 'Rajesh K', version: 5 } })],
      'GET /me/security': ok({
        mobile: '9820011111',
        email: 'chairman@skyheights.in',
        emailVerified: true,
        hasPassword: true,
        passwordChangedAt: null,
        mfaEnabled: false,
        mfaMandatory: false,
        recoveryCodesRemaining: 0,
        passkeys: [],
        activeSessions: 1,
        deletionScheduledFor: null,
      }),
      'PATCH /auth/me': ok({ ...me.user, name: 'Rajesh K', version: 5 }),
    });
    wrap(<ProfileDetailsScreen />);
    const name = await screen.findByLabelText('Full name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Rajesh K');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/auth/me')?.body).toEqual({ version: 4, name: 'Rajesh K' }),
    );
    expect(await screen.findByText('Saved')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'English' })).toHaveAttribute(
      'href',
      '/resident/profile/language',
    );
  });
});
