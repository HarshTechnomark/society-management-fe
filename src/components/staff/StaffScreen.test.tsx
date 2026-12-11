import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, resetAll, sampleMe, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { STAFF_ADMIN, STAFF_PREMIUM, STAFF_STANDARD } from '@/test/staffFixtures';
import { ADMIN_NAV, visibleAdminNav } from '@/components/setup/AdminNav';
import { RESIDENT_DESTINATIONS as RESIDENT_NAV } from '@/components/resident/destinations';
import { adminLink, residentLink } from '@/components/notifications/format';
import { ApiError } from '@/lib/apiClient';
import {
  clashId,
  daysToMask,
  fieldLabel,
  loginRolesFor,
  maskLabel,
  maskToDays,
  minutesLabel,
  ratingLabel,
  staffError,
  verificationFeature,
  visitState,
} from './format';
import { StaffPlanGate } from './StaffPlanGate';
import { StaffScreen } from './StaffScreen';

vi.mock('next/navigation', () => navigationMock());
// Block real network for every test: an unmocked request would reach whatever answers on the test origin
// (localhost:3000), and a 401 from it signs the test session out in a later test.
beforeEach(() => {
  resetAll();
  mockApi({});
});

describe('Staff shell (11.1)', () => {
  it('shows the seven tabs in spec order on Premium with every staff permission', async () => {
    signInAs(STAFF_ADMIN, STAFF_PREMIUM);
    render(<StaffScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual([
      'Society staff',
      'Domestic help',
      'Roster',
      'Attendance',
      'Leave',
      'Verifications',
      'Reviews',
    ]);
    expect(screen.getByRole('tabpanel')).toHaveAttribute('id', 'panel-staff');
  });

  it('hides Reviews on Standard and tabs without their permission', async () => {
    signInAs(['staff.domestic_help.view'], STAFF_STANDARD);
    render(<StaffScreen />);
    const tabs = await screen.findAllByRole('tab');
    expect(tabs.map(t => t.textContent)).toEqual(['Domestic help', 'Verifications']);
  });

  it('opens `?tab=` directly', async () => {
    signInAs(STAFF_ADMIN, STAFF_PREMIUM);
    search.current = new URLSearchParams('tab=roster');
    render(<StaffScreen />);
    expect(await screen.findByRole('tab', { name: 'Roster' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the plan prompt without `staff.worker_master`', async () => {
    signInAs(STAFF_ADMIN, []);
    render(<StaffScreen />);
    expect(await screen.findByText(/Staff is not (part of|available in) your/)).toBeInTheDocument();
  });

  it('gates a resident page by permission and plan', async () => {
    signInAs(['resident.household.view'], []);
    const { unmount } = render(
      <StaffPlanGate>
        <p>inside</p>
      </StaffPlanGate>,
    );
    expect(await screen.findByText(/Daily help is not (part of|available in) your/)).toBeInTheDocument();
    unmount();
    signInAs(['resident.household.view'], STAFF_STANDARD);
    render(
      <StaffPlanGate>
        <p>inside</p>
      </StaffPlanGate>,
    );
    expect(await screen.findByText('inside')).toBeInTheDocument();
  });
});

describe('nav entries', () => {
  it('lists Staff after Parking and shows it with any staff view on a Standard plan', () => {
    const titles = ADMIN_NAV.map(g => g.title);
    expect(titles.indexOf('Staff')).toBe(titles.indexOf('Parking') + 1);
    const hrefs = (perms: string[], features: string[]) => {
      signInAs(perms, features);
      return visibleAdminNav(sampleMe({ permissions: perms, features })).flatMap(g =>
        g.items.map(i => i.href),
      );
    };
    expect(hrefs(['staff.domestic_help.view'], STAFF_STANDARD)).toContain('/admin/staff');
    expect(hrefs(['staff.domestic_help.view'], [])).not.toContain('/admin/staff');
    expect(hrefs([], STAFF_STANDARD)).not.toContain('/admin/staff');
  });
  it('maps the module 20 notification deep links', () => {
    expect(adminLink('/staff?tab=leave')).toBe('/admin/staff?tab=leave');
    expect(residentLink('/me/daily-help')).toBe('/resident/visitors/help');
    expect(residentLink('/me/daily-help/9101')).toBe('/resident/visitors/help/9101');
  });
  it('has the resident Daily help entry', () => {
    expect(RESIDENT_NAV.find(i => i.href === '/resident/visitors/help')).toMatchObject({
      feature: 'staff.multi_flat_help_linking',
    });
  });
});

describe('format helpers', () => {
  it('converts weekday masks (bit 0 = Sunday)', () => {
    expect(maskToDays(126)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(daysToMask([1, 2, 3, 4, 5, 6])).toBe(126);
    expect(maskLabel(126)).toBe('Mon-Sat');
    expect(maskLabel(127)).toBe('Every day');
    expect(maskLabel(0)).toBe('None');
    expect(maskLabel(1 | 4 | 16)).toBe('Tue, Thu, Sun');
  });
  it('labels minutes, ratings, visit states and plan keys', () => {
    expect(minutesLabel(516)).toBe('8h 36m');
    expect(minutesLabel(45)).toBe('45m');
    expect(minutesLabel(120)).toBe('2h');
    expect(ratingLabel('4.33', 3)).toBe('4.3 (3)');
    expect(ratingLabel(null)).toBe('No ratings');
    expect(visitState({ voided: false, outAt: null })).toBe('OPEN');
    expect(visitState({ voided: true, outAt: 'x' })).toBe('VOID');
    expect(verificationFeature('POLICE')).toBe('staff.police_verification_tracking');
    expect(verificationFeature('ID_PROOF')).toBe('staff.document_expiry_tracking');
    expect(loginRolesFor('PLUMBER')).toEqual(['maintenance_staff']);
    expect(loginRolesFor('SECURITY_GUARD')).toContain('guard');
  });
  it('reads error texts and the clash id', () => {
    const e = new ApiError(409, 'STAFF_MOBILE_EXISTS', 'x', [
      { field: 'mobile', message: 'exists', staffId: 12 } as never,
    ]);
    expect(staffError(e)).toMatch(/already uses this mobile/);
    expect(clashId(e)).toBe(12);
    expect(
      staffError(new ApiError(400, 'VALIDATION_FAILED', 'x', [{ field: 'name', message: 'too short' }])),
    ).toBe('Name: too short.');
    expect(
      staffError(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [
          { field: 'month', message: 'Choose this month or an earlier one' },
        ]),
      ),
    ).toBe('Month: Choose this month or an earlier one.');
    expect(fieldLabel('shifts.3.startTime')).toBe('Row 4, start time');
    expect(staffError(new ApiError(422, 'VISIT_RANGE_INVALID', 'x'))).toMatch(/62 days/);
    expect(staffError(new ApiError(422, 'ROSTER_RANGE_TOO_LONG', 'x'))).toMatch(/31 days/);
  });
});
