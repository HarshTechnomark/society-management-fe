import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, resetAll, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { visibleDestinations as visibleResidentNav } from '@/components/resident/destinations';
import { getMe, setMe } from '@/lib/auth';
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
    expect(hrefs([])).not.toContain('/resident/community/amenities');
    expect(hrefs([])).not.toContain('/resident/community/bookings');
    expect(hrefs([])).toContain('/resident/profile/privacy');
    expect(hrefs(['amenities.amenity_catalogue'])).toEqual(
      expect.arrayContaining(['/resident/community/amenities', '/resident/community/bookings']),
    );
    // the loaded entitlements win over /auth/me
    entitled([], ['amenities.amenity_catalogue']);
    expect(hrefs([])).toContain('/resident/community/bookings');
    entitled([]);
    expect(hrefs(['amenities.amenity_catalogue'])).not.toContain('/resident/community/amenities');
  });

  it('drops the menu entries when the plan loses amenities', () => {
    const me = sampleMe({ permissions: PERMS, features: ['amenities.amenity_catalogue'] });
    setMe(me);
    entitled(['amenities.amenity_catalogue']);
    const labels = () => visibleResidentNav(me).map(i => i.label);
    expect(labels()).toContain('Amenities');
    entitled([]);
    expect(labels()).not.toContain('Amenities');
    expect(labels()).toContain('Privacy');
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

  it('in the resident app shows a neutral line and no See plans, even to a committee member', async () => {
    signInAs([...PERMS, 'settings.subscription.view'], []);
    const me = getMe()!;
    setMe({ ...me, session: { ...me.session, clientApp: 'RESIDENT' } });
    mockApi({});
    render(
      <AmenityPlanGate>
        <p>slot picker</p>
      </AmenityPlanGate>,
    );
    expect(await screen.findByText("Not available in your society's plan")).toBeInTheDocument();
    expect(screen.getByText("Amenities is not part of your society's plan.")).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'See plans' })).toBeNull();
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
