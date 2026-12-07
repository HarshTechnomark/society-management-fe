import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, router, sampleMe } from '@/test/helpers';
import { setMe } from '@/lib/auth';
import { ResidentNav, visibleResidentNav } from './ResidentNav';

vi.mock('next/navigation', () => navigationMock());

const assign = vi.fn();
beforeEach(() => {
  resetAll();
  vi.stubEnv('NEXT_PUBLIC_CLIENT_APP', '');
  vi.stubGlobal('location', { ...window.location, assign });
  const me = sampleMe();
  me.session.clientApp = 'RESIDENT';
  setMe(me);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  assign.mockReset();
});

describe('ResidentNav', () => {
  const waterMe = () => {
    const me = sampleMe({
      permissions: ['resident.dues.view'],
      features: ['assets.resident_consumption_view'],
    });
    me.session.clientApp = 'RESIDENT';
    return me;
  };
  const waterRoutes = (hasBillableMeter: boolean) => ({
    'GET /auth/apps': ok({ current: 'RESIDENT', available: [] }),
    'GET /me/dues': ok({ units: [{ unitId: 501, unitLabel: 'A-501' }] }),
    'GET /me/utility-readings': ok({
      unit: { id: 501, label: 'A-501' },
      meterType: 'WATER',
      uom: 'KL',
      hasBillableMeter,
      months: [],
      societyMedianMilli: null,
    }),
  });

  it('hides Water usage when the flat has no billable water meter (S14)', async () => {
    const api = mockApi(waterRoutes(false));
    setMe(waterMe());
    render(<ResidentNav>page</ResidentNav>);
    await waitFor(() => expect(api.last('GET', '/me/utility-readings')).toBeTruthy());
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Water usage' })).toBeNull());
  });

  it('keeps Water usage when the flat has a billable water meter', async () => {
    const api = mockApi(waterRoutes(true));
    setMe(waterMe());
    render(<ResidentNav>page</ResidentNav>);
    await waitFor(() => expect(api.last('GET', '/me/utility-readings')).toBeTruthy());
    expect(screen.getByRole('link', { name: 'Water usage' })).toHaveAttribute(
      'href',
      '/resident/consumption',
    );
  });

  it('offers the way back to the society admin on the single sign-in address', async () => {
    const admin = sampleMe();
    const api = mockApi({
      'GET /auth/apps': ok({ current: 'RESIDENT', available: ['ADMIN'] }),
      'POST /auth/switch-app': ok(admin),
    });
    render(<ResidentNav>page</ResidentNav>);
    await userEvent.click(await screen.findByRole('button', { name: 'Open Society admin' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin'));
    expect(api.last('POST', '/auth/switch-app')?.body).toEqual({ app: 'ADMIN' });
  });

  it('has Sign out on every screen size', async () => {
    const api = mockApi({
      'GET /auth/apps': ok({ current: 'RESIDENT', available: [] }),
      'POST /auth/logout': ok(null),
    });
    render(<ResidentNav>page</ResidentNav>);
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/login?r=signedout'));
    expect(api.last('POST', '/auth/logout')).toBeTruthy();
    expect(localStorage.getItem('sa_signed_in')).toBeNull();
  });

  it('links to My approvals with resident.requests.view only', async () => {
    mockApi({ 'GET /auth/apps': ok({ current: 'RESIDENT', available: [] }) });
    const me = sampleMe({ permissions: ['resident.requests.view'] });
    expect(visibleResidentNav(me).find(i => i.label === 'Approvals')?.href).toBe('/resident/approvals');
    expect(
      visibleResidentNav(sampleMe({ permissions: ['resident.home.view'] })).some(
        i => i.label === 'Approvals',
      ),
    ).toBe(false);
    render(<ResidentNav>page</ResidentNav>);
    expect(screen.getByRole('navigation', { name: 'Resident sections' })).toBeInTheDocument();
  });
});
