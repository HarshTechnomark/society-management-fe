import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, resetAll, sampleMe, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ACCOUNTANT,
  VENDORS_ADMIN,
  VENDORS_METERED_STANDARD,
  VENDORS_PREMIUM,
  pageOf,
} from '@/test/vendorsFixtures';
import { ADMIN_NAV, visibleAdminNav } from '@/components/setup/AdminNav';
import { RESIDENT_DESTINATIONS as RESIDENT_NAV } from '@/components/resident/destinations';
import { adminLink, residentLink } from '@/components/notifications/format';
import { ApiError } from '@/lib/apiClient';
import { AssetsScreen } from './AssetsScreen';
import {
  checkGstin,
  existingVendorId,
  fieldLabel,
  gstinCheckChar,
  isPan,
  lineAmounts,
  milliWithUom,
  panMatchesGstin,
  recurrenceLabel,
  roundDiv,
  toMilli,
  vendorsError,
  warningText,
} from './format';
import { VendorsPlanGate } from './VendorsPlanGate';
import { VendorsScreen } from './VendorsScreen';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => resetAll());

describe('Vendors shell (S1)', () => {
  it('shows the four tabs in spec order on Premium with every key', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    mockApi({ 'GET /vendors': ok([], 'OK', pageOf(0)) });
    render(<VendorsScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['Vendors', 'Contracts', 'Purchase orders', 'Bills']);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-vendors');
    // Part A replaced the Vendors placeholder with the S1 list.
    expect(await screen.findByLabelText(/^Search/)).toBeInTheDocument();
  });

  it('shows an accountant only purchase orders and bills', async () => {
    signInAs(VENDORS_ACCOUNTANT, VENDORS_PREMIUM);
    render(<VendorsScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['Purchase orders', 'Bills']);
  });

  it('opens `?tab=` directly', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    search.current = new URLSearchParams('tab=bills');
    render(<VendorsScreen />);
    expect(await screen.findByRole('tab', { name: 'Bills' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the plan prompt without the procurement keys', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_METERED_STANDARD);
    render(<VendorsScreen />);
    expect(await screen.findByText(/Vendors is not (part of|available in) your/)).toBeInTheDocument();
  });
});

describe('Assets shell (S8, S10, S11, S13)', () => {
  // Part C tabs load data: keep them off the network.
  beforeEach(() => {
    mockApi({
      'GET /assets': ok([], 'OK', pageOf(0)),
      'GET /locations': ok([]),
      'GET /work-orders': ok([], 'OK', pageOf(0)),
    });
  });
  it('shows the four tabs on Premium', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    render(<AssetsScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['Assets', 'Maintenance', 'Work orders', 'Meters']);
  });

  it('shows only Meters on a Standard plan with metered billing (BR-21-60)', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_METERED_STANDARD);
    // The Meters tab (part D) loads its table; keep the request inside the test.
    mockApi({ 'GET /utility-meters': ok([], 'OK', pageOf(0)) });
    render(<AssetsScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['Meters']);
  });

  it('opens `?tab=work-orders` and shows the plan prompt without any asset key', async () => {
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    search.current = new URLSearchParams('tab=work-orders');
    const { unmount } = render(<AssetsScreen />);
    expect(await screen.findByRole('tab', { name: 'Work orders' })).toHaveAttribute('aria-selected', 'true');
    unmount();
    signInAs(VENDORS_ADMIN, []);
    render(<AssetsScreen />);
    expect(await screen.findByText(/Assets is not (part of|available in) your/)).toBeInTheDocument();
  });

  it('gates a page by permission, then plan', async () => {
    signInAs([], VENDORS_PREMIUM);
    const { unmount } = render(
      <VendorsPlanGate>
        <p>inside</p>
      </VendorsPlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
    unmount();
    signInAs(['resident.dues.view'], []);
    const second = render(
      <VendorsPlanGate
        title="Water usage"
        view="resident.dues.view"
        feature="assets.resident_consumption_view"
      >
        <p>inside</p>
      </VendorsPlanGate>,
    );
    expect(await screen.findByText(/Water usage is not (part of|available in) your/)).toBeInTheDocument();
    second.unmount();
    signInAs(VENDORS_ADMIN, VENDORS_PREMIUM);
    render(
      <VendorsPlanGate>
        <p>inside</p>
      </VendorsPlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
  });
});

describe('nav entries and deep links', () => {
  const hrefs = (perms: string[], features: string[]) => {
    signInAs(perms, features);
    return visibleAdminNav(sampleMe({ permissions: perms, features })).flatMap(g => g.items.map(i => i.href));
  };
  it('lists Vendors and Assets after Staff with their permission and plan', () => {
    const titles = ADMIN_NAV.map(g => g.title);
    expect(titles.indexOf('Vendors and assets')).toBe(titles.indexOf('Staff') + 1);
    expect(hrefs(VENDORS_ADMIN, VENDORS_PREMIUM)).toEqual(
      expect.arrayContaining(['/admin/vendors', '/admin/assets']),
    );
    expect(hrefs(VENDORS_ACCOUNTANT, VENDORS_PREMIUM)).toContain('/admin/vendors');
    expect(hrefs(VENDORS_ACCOUNTANT, VENDORS_PREMIUM)).not.toContain('/admin/assets');
    expect(hrefs(VENDORS_ADMIN, VENDORS_METERED_STANDARD)).toContain('/admin/assets');
    expect(hrefs(VENDORS_ADMIN, VENDORS_METERED_STANDARD)).not.toContain('/admin/vendors');
    expect(hrefs([], VENDORS_PREMIUM)).not.toContain('/admin/assets');
  });
  it('has the resident Water usage entry', () => {
    expect(RESIDENT_NAV.find(i => i.href === '/resident/pay/water')).toMatchObject({
      feature: 'assets.resident_consumption_view',
      keys: ['resident.dues.view'],
    });
  });
  it('maps the module 21 notification deep links', () => {
    expect(adminLink('/vendors/31')).toBe('/admin/vendors/31');
    expect(adminLink('/vendors/purchase-orders/418')).toBe('/admin/vendors/purchase-orders/418');
    expect(adminLink('/vendors/bills/207')).toBe('/admin/vendors?tab=bills&open=207');
    expect(adminLink('/vendors/contracts/9')).toBe('/admin/vendors?tab=contracts&open=9');
    expect(adminLink('/assets/work-orders/9121')).toBe('/admin/assets?tab=work-orders&open=9121');
    expect(adminLink('/work-orders/9121')).toBe('/admin/assets?tab=work-orders&open=9121');
    expect(adminLink('/assets/meters')).toBe('/admin/assets?tab=meters');
    expect(adminLink('/assets/502')).toBe('/admin/assets/502');
    expect(adminLink('/vendors/list')).toBe('/admin/vendors');
    expect(adminLink('/vendors/assets')).toBe('/admin/assets');
    expect(adminLink('/vendors/meters')).toBe('/admin/assets?tab=meters');
    expect(residentLink('/me/utility-readings')).toBe('/resident/pay/water');
  });
});

describe('format helpers', () => {
  it('checks GSTINs with the BR-21-2 check character and fills the PAN', () => {
    expect(gstinCheckChar('27AAPFU0939F1Z')).toBe('V');
    expect(checkGstin('27aapfu0939f1zv')).toMatchObject({
      ok: true,
      stateCode: '27',
      stateName: 'Maharashtra',
    });
    expect(checkGstin('27AAPFU0939F1ZX')).toEqual({ ok: false, reason: 'CHECK' });
    expect(checkGstin('99AAPFU0939F1ZV')).toEqual({ ok: false, reason: 'STATE' });
    expect(checkGstin('27AAPFU0939')).toEqual({ ok: false, reason: 'FORMAT' });
    const g = checkGstin('27AAPFU0939F1ZV');
    expect(g.ok && g.pan).toBe('AAPFU0939F');
    expect(isPan('AAPFU0939F')).toBe(true);
    expect(isPan('AAPFU0939')).toBe(false);
    expect(panMatchesGstin('AAPFU0939F', '27AAPFU0939F1ZV')).toBe(true);
    expect(panMatchesGstin('AABCS9999F', '27AAPFU0939F1ZV')).toBe(false);
  });

  it('computes line amounts like BR-21-21 (spec 8.3.2 example)', () => {
    expect(lineAmounts({ quantityMilli: 4000, ratePaise: 450000, gstRatePct: '18.0000' }, false)).toEqual({
      taxable: 1800000,
      cgst: 162000,
      sgst: 162000,
      igst: 0,
      total: 2124000,
    });
    expect(lineAmounts({ quantityMilli: 1000, ratePaise: 250000, gstRatePct: '18.0000' }, true)).toEqual({
      taxable: 250000,
      cgst: 0,
      sgst: 0,
      igst: 45000,
      total: 295000,
    });
    expect(roundDiv(5, 1, 2)).toBe(3);
    expect(roundDiv(-5, 1, 2)).toBe(-3);
    expect(roundDiv(4, 1, 3)).toBe(1);
  });

  it('reads milli-units and recurrence lines', () => {
    expect(toMilli('1252.96')).toBe(1252960);
    expect(toMilli('18')).toBe(18000);
    expect(toMilli('1.2345')).toBeNull();
    expect(toMilli('-1')).toBeNull();
    expect(milliWithUom(18400, 'KL')).toBe('18.4 kL');
    expect(recurrenceLabel({ frequency: 'MONTHLY', intervalCount: 1, dayOfMonth: 5 })).toBe(
      'Every 1 month on day 5',
    );
    expect(recurrenceLabel({ frequency: 'WEEKLY', intervalCount: 2, weekday: 1 })).toBe(
      'Every 2 weeks on Monday',
    );
    expect(recurrenceLabel({ frequency: null, intervalCount: 1 })).toBe('By meter reading');
  });

  it('reads error texts, warnings and the existing vendor id', () => {
    const e = new ApiError(409, 'VENDOR_GSTIN_EXISTS', 'x', [
      { field: 'gstin', message: 'exists', vendorId: 12 } as never,
    ]);
    expect(vendorsError(e)).toMatch(/already has this GSTIN/);
    expect(existingVendorId(e)).toBe(12);
    expect(
      vendorsError(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [{ field: 'lines.1.quantityMilli', message: 'too big' }]),
      ),
    ).toBe('Row 2, quantity: too big.');
    expect(fieldLabel('readings[3].readingMilli')).toBe('Row 4, reading');
    expect(warningText({ code: 'BANK_ACCOUNT_SHARED', vendorCode: 'VEN-0007' })).toMatch(/VEN-0007/);
  });
});
