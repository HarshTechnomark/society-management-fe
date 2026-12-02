import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { ResidentNav, visibleResidentNav } from '@/components/residents/app/ResidentNav';
import { setMe } from '@/lib/auth';
import { entitlementsStore } from '@/lib/entitlements';
import { AmenitiesScreen } from './AmenitiesScreen';
import { AmenityPlanGate } from './AmenityPlanGate';
import { MyBookingsScreen } from './MyBookingsScreen';

/** A resident of a society whose plan has no amenities (seeded "Green Park", Starter): spec 18 section 2.2. */
vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const PERMS = ['resident.amenities.view', 'resident.amenities.create', 'resident.home.view'];
const entitled = (features: string[], readOnlyFeatures: string[] = []) =>
  entitlementsStore.set({
    planCode: 'STARTER',
    status: 'ACTIVE',
    generation: 1,
    features,
    readOnlyFeatures,
    flags: {},
  });
const hrefs = (features: string[]) =>
  visibleResidentNav(sampleMe({ permissions: PERMS, features })).map(i => i.href);

describe('resident amenities on a plan without amenities', () => {
  it('hides Amenities and My bookings from the menu; keeps them in a read-only downgrade', () => {
    expect(hrefs([])).not.toContain('/resident/amenities');
    expect(hrefs([])).not.toContain('/resident/bookings');
    expect(hrefs([])).toContain('/resident/privacy');
    expect(hrefs(['amenities.amenity_catalogue'])).toEqual(
      expect.arrayContaining(['/resident/amenities', '/resident/bookings']),
    );
    // the loaded entitlements win over /auth/me
    entitled([], ['amenities.amenity_catalogue']);
    expect(hrefs([])).toContain('/resident/bookings');
    entitled([]);
    expect(hrefs(['amenities.amenity_catalogue'])).not.toContain('/resident/amenities');
  });

  it('drops the menu links when the plan loses amenities', async () => {
    mockApi({ 'GET /auth/apps': ok({ current: 'RESIDENT', available: [] }) });
    const me = sampleMe({ permissions: PERMS, features: ['amenities.amenity_catalogue'] });
    me.session.clientApp = 'RESIDENT';
    setMe(me);
    entitled(['amenities.amenity_catalogue']);
    render(<ResidentNav>page</ResidentNav>);
    expect(screen.getByRole('link', { name: 'Amenities' })).toBeInTheDocument();
    act(() => entitled([]));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Amenities' })).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Privacy' })).toBeInTheDocument();
  });

  it('shows the plan card, without calling the API, on a direct visit to each screen', async () => {
    signInAs(PERMS, []);
    const api = mockApi({});
    const { unmount } = render(
      <ToastProvider>
        <AmenitiesScreen />
      </ToastProvider>,
    );
    expect(await screen.findByText('Amenities is not available in your plan.')).toBeInTheDocument();
    unmount();
    const b = render(
      <ToastProvider>
        <MyBookingsScreen />
      </ToastProvider>,
    );
    expect(await screen.findByText('My bookings is not available in your plan.')).toBeInTheDocument();
    b.unmount();
    render(
      <AmenityPlanGate>
        <p>slot picker</p>
      </AmenityPlanGate>,
    );
    expect(await screen.findByText('Amenities is not available in your plan.')).toBeInTheDocument();
    expect(screen.queryByText('slot picker')).not.toBeInTheDocument();
    expect(api.calls.filter(c => c.path.startsWith('/me/'))).toEqual([]);
  });

  it('offers See plans to a holder of the subscription view', async () => {
    signInAs([...PERMS, 'settings.subscription.view'], []);
    mockApi({});
    render(
      <AmenityPlanGate>
        <p>slot picker</p>
      </AmenityPlanGate>,
    );
    expect(await screen.findByRole('link', { name: 'See plans' })).toBeInTheDocument();
  });

  it('opens the screens when amenities are in the plan or read-only after a downgrade', async () => {
    signInAs(PERMS, ['amenities.amenity_catalogue']);
    const { unmount } = render(
      <AmenityPlanGate>
        <p>slot picker</p>
      </AmenityPlanGate>,
    );
    expect(await screen.findByText('slot picker')).toBeInTheDocument();
    unmount();
    signInAs(PERMS, []);
    entitled([], ['amenities.amenity_catalogue']);
    render(
      <AmenityPlanGate>
        <p>slot picker</p>
      </AmenityPlanGate>,
    );
    expect(await screen.findByText('slot picker')).toBeInTheDocument();
  });
});
