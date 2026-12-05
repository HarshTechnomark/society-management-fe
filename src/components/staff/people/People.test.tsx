import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { addDaysIST, todayIST } from '@/lib/indiaDate';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  STAFF_ADMIN,
  STAFF_PREMIUM,
  STAFF_STANDARD,
  credentialRaw,
  pageOf,
  staffDetailRaw,
  staffRaw,
} from '@/test/staffFixtures';
import { SocietyStaffTab, staffListQuery } from './SocietyStaffTab';
import { StaffHead, headLine } from './StaffHead';
import { emptyStaffForm, staffBody, staffFormErrors, staffFormOf, staffPatch } from './staffForm';
import { mapStaffFull } from '@/services/staffMappers';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
/** Every key the drawer actions need (invite, end login, blacklist, reveal). */
const ALL = [
  ...STAFF_ADMIN,
  'settings.members.create',
  'settings.members.delete',
  'security.visitors.edit',
  'residents.contacts.view',
];
const guard = staffRaw({
  id: 302,
  name: 'Vikram Singh',
  category: 'SECURITY_GUARD',
  employeeCode: null,
  verificationStatus: 'EXPIRED',
  login: null,
  insideNow: false,
  version: 2,
});
const base = (extra: Routes = {}): Routes => ({
  'GET /staff': ok([staffRaw(), guard], 'OK', pageOf(2)),
  'GET /staff/attendance/inside': ok({ staff: [{ personId: 301, name: 'Ramesh Yadav' }], help: [] }),
  'GET /staff/verifications': ok([], 'OK', pageOf(3)),
  ...extra,
});
const wrap = () =>
  render(
    <ToastProvider>
      <SocietyStaffTab />
    </ToastProvider>,
  );
function show(extra: Routes = {}, perms = ALL, features = STAFF_STANDARD) {
  signInAs(perms, features);
  const api = mockApi(base(extra));
  wrap();
  return api;
}
const lastListUrl = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => String(c[0]))
        .filter(u => /\/staff\?/.test(u) && !u.includes('limit=1&') && !u.endsWith('limit=1'))
        .at(-1),
    ),
  );

describe('Society staff tab (11.1)', () => {
  it('lists staff with status, police verification and login chips and the KPI row', async () => {
    show();
    const table = await screen.findByRole('table', { name: 'Society staff' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Ramesh Yadav');
    expect(rows[1]).toHaveTextContent('SH-014 · 98XXXXX145');
    expect(rows[1]).toHaveTextContent('Plumber');
    expect(rows[1]).toHaveTextContent('Login active');
    expect(rows[1]).toHaveTextContent('Inside');
    expect(rows[2]).toHaveTextContent('Security guard');
    expect(rows[2]).toHaveTextContent('Expired');
    expect(rows[2]).toHaveTextContent('No login');
    const kpis = screen.getByRole('group', { name: 'Staff figures' });
    await waitFor(() =>
      expect(within(kpis).getByText('Verification due').previousSibling).toHaveTextContent('3'),
    );
    expect(within(kpis).getByText('Inside now').previousSibling).toHaveTextContent('1');
    expect(within(kpis).getByText('Active').previousSibling).toHaveTextContent('2');
  });

  it('sends the segment and the search (from 2 characters)', async () => {
    const api = show();
    await screen.findByRole('table', { name: 'Society staff' });
    await userEvent.click(screen.getByRole('button', { name: 'Security' }));
    await waitFor(() =>
      expect(lastListUrl(api).searchParams.get('category')).toBe('SECURITY_GUARD,SECURITY_SUPERVISOR'),
    );
    await userEvent.type(screen.getByLabelText(/^Search/), 'R');
    expect(lastListUrl(api).searchParams.get('q')).toBeNull();
    await userEvent.type(screen.getByLabelText(/^Search/), 'a');
    await waitFor(() => expect(lastListUrl(api).searchParams.get('q')).toBe('Ra'));
    await userEvent.click(screen.getByRole('button', { name: 'Exited' }));
    await waitFor(() => expect(lastListUrl(api).searchParams.get('status')).toBe('EXITED'));
    expect(lastListUrl(api).searchParams.get('category')).toBeNull();
  });

  it('shows the empty state and the plan prompt', async () => {
    show({ 'GET /staff': ok([], 'OK', pageOf(0)) });
    expect(
      await screen.findByText('No staff yet. Add your housekeeping, security and maintenance team.'),
    ).toBeInTheDocument();
    resetAll();
    document.body.innerHTML = '';
    signInAs(ALL, STAFF_STANDARD);
    mockApi({ 'GET /staff': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap();
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
  });

  it('hides Add staff for a viewer', async () => {
    show({}, ['staff.society_staff.view']);
    await screen.findByRole('table', { name: 'Society staff' });
    expect(screen.queryByRole('button', { name: 'Add staff' })).not.toBeInTheDocument();
  });
});

describe('Add staff (8.3)', () => {
  it('checks the form, then posts the body with an idempotency key and opens the new record', async () => {
    const api = show({
      'POST /staff': ok(staffDetailRaw({ id: 310, name: 'Meena Kale', category: 'HOUSEKEEPING' })),
      'GET /staff/310': ok(staffDetailRaw({ id: 310, name: 'Meena Kale', category: 'HOUSEKEEPING' })),
    });
    await screen.findByRole('table', { name: 'Society staff' });
    await userEvent.click(screen.getByRole('button', { name: 'Add staff' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add staff' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add staff' }));
    expect(within(dlg).getByText('Enter the name in letters (2 to 120 characters).')).toBeInTheDocument();
    expect(within(dlg).getByText('Pick a category.')).toBeInTheDocument();
    expect(api.last('POST', '/staff')).toBeUndefined();
    await userEvent.type(within(dlg).getByLabelText(/^Name/), 'Meena Kale');
    await userEvent.type(within(dlg).getByLabelText(/^Mobile/), '+91 98200 11221');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Category/), 'HOUSEKEEPING');
    await userEvent.type(within(dlg).getByLabelText(/^Starts/), '07:00');
    await userEvent.type(within(dlg).getByLabelText(/^Ends/), '15:00');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add staff' }));
    await waitFor(() => expect(api.last('POST', '/staff')).toBeDefined());
    expect(api.last('POST', '/staff')!.body).toEqual({
      name: 'Meena Kale',
      mobile: '9820011221',
      category: 'HOUSEKEEPING',
      employerType: 'SOCIETY',
      joiningDate: todayIST(),
      weeklyOffMask: 1,
      defaultShiftStart: '07:00',
      defaultShiftEnd: '15:00',
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/staff') && c[1]?.method === 'POST')![1]!;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByRole('dialog', { name: 'Staff member' })).toBeInTheDocument();
  });

  it('offers to open the staff member who already has the mobile', async () => {
    show({
      'POST /staff': err(409, 'STAFF_MOBILE_EXISTS', [{ field: 'mobile', message: 'exists', staffId: 301 }]),
      'GET /staff/301': ok(staffDetailRaw()),
    });
    await screen.findByRole('table', { name: 'Society staff' });
    await userEvent.click(screen.getByRole('button', { name: 'Add staff' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add staff' });
    await userEvent.type(within(dlg).getByLabelText(/^Name/), 'Ramesh');
    await userEvent.type(within(dlg).getByLabelText(/^Mobile/), '9820011145');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Category/), 'PLUMBER');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add staff' }));
    expect(
      await within(dlg).findByText(/Another staff member already uses this mobile number/),
    ).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Open that staff member' }));
    expect(await screen.findByRole('dialog', { name: 'Staff member' })).toBeInTheDocument();
  });

  it('offers Agency only with `staff.agency_staff`', async () => {
    show(
      {},
      ALL,
      STAFF_STANDARD.filter(k => k !== 'staff.agency_staff'),
    );
    await screen.findByRole('table', { name: 'Society staff' });
    await userEvent.click(screen.getByRole('button', { name: 'Add staff' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add staff' });
    const employer = within(dlg).getByLabelText(/^Employer/);
    expect(within(employer).queryByRole('option', { name: 'Agency' })).not.toBeInTheDocument();
    expect(within(dlg).getByText('Agency staff need a higher plan.')).toBeInTheDocument();
  });
});

describe('Staff drawer (11.1)', () => {
  const openDrawer = async (raw: object, extra: Routes = {}, perms = ALL) => {
    const id = (raw as { id: number }).id;
    const api = show({ [`GET /staff/${id}`]: ok(raw), ...extra }, perms);
    const table = await screen.findByRole('table', { name: 'Society staff' });
    const name = (raw as { name: string }).name;
    await userEvent.click(within(table).getByRole('button', { name: `Open ${name}` }));
    const drawer = await screen.findByRole('dialog', { name: 'Staff member' });
    await within(drawer).findByText('Default shift and weekly off');
    return { api, drawer };
  };

  it('shows details, this month, upcoming shifts, verifications and the login', async () => {
    const { drawer } = await openDrawer(staffDetailRaw());
    expect(within(drawer).getByText('98XXXXX145')).toBeInTheDocument();
    expect(within(drawer).getByText('General 09:00-18:00')).toBeInTheDocument();
    expect(within(drawer).getByText('Sun')).toBeInTheDocument();
    expect(within(drawer).getByText('23 (2 late)')).toBeInTheDocument();
    expect(within(drawer).getByText('185h 35m')).toBeInTheDocument();
    expect(within(drawer).getByText(/29 Oct 2026 · General 09:00-18:00/)).toBeInTheDocument();
    expect(within(drawer).getByText(/Police verification · expires 10 Oct 2028/)).toBeInTheDocument();
    expect(within(drawer).getByText('Login active')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'End login' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Invite to log in' })).not.toBeInTheDocument();
    // a staff member with a login cannot be deleted
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('reveals the contact with `reveal=contacts`', async () => {
    const { api, drawer } = await openDrawer(staffDetailRaw());
    api.fn.mockClear();
    mockApi(base({ 'GET /staff/301': ok(staffDetailRaw({ mobile: '9820011145' })) }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Show contact' }));
    expect(await within(drawer).findByText('9820011145')).toBeInTheDocument();
    const fetchFn = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const url = new URL(String(fetchFn.mock.calls.find(c => String(c[0]).includes('/staff/301'))![0]));
    expect(url.searchParams.get('reveal')).toBe('contacts');
  });

  it('hides Show contact, blacklist and login actions without their second permission', async () => {
    const { drawer } = await openDrawer(staffDetailRaw(), {}, STAFF_ADMIN);
    expect(within(drawer).queryByRole('button', { name: 'Show contact' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'End login' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Blacklist' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
  });

  it('suspends with a reason and the version; a stale version shows the reload banner', async () => {
    const { api } = await openDrawer(staffDetailRaw(), {
      'POST /staff/301/suspend': [err(409, 'STALE_VERSION'), ok(staffDetailRaw({ status: 'SUSPENDED' }))],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    const dlg = await screen.findByRole('dialog', { name: 'Suspend Ramesh Yadav' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Absent without notice');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByText(/Someone else changed this staff member/)).toBeInTheDocument();
    expect(api.last('POST', '/staff/301/suspend')?.body).toEqual({
      reason: 'Absent without notice',
      version: 4,
    });
  });

  it('reactivates a suspended member and unblacklists a blacklisted one', async () => {
    const { api } = await openDrawer(
      staffDetailRaw({ status: 'SUSPENDED', statusReason: 'Absent', version: 7 }),
      {
        'POST /staff/301/reactivate': ok(staffDetailRaw()),
      },
    );
    expect(screen.getByText('Reason: Absent')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reactivate' }));
    await waitFor(() => expect(api.last('POST', '/staff/301/reactivate')?.body).toEqual({ version: 7 }));
  });

  it('blacklists with a reason (`security.visitors.edit`)', async () => {
    const { api } = await openDrawer(staffDetailRaw(), {
      'POST /staff/301/blacklist': ok({ id: 301, status: 'BLACKLISTED', blacklistEntryId: 12 }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Blacklist' }));
    const dlg = await screen.findByRole('dialog', { name: 'Blacklist Ramesh Yadav' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Theft reported');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Blacklist' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/301/blacklist')?.body).toEqual({
        reason: 'Theft reported',
        version: 4,
      }),
    );
    expect(await screen.findByText('Ramesh Yadav blacklisted.')).toBeInTheDocument();
  });

  it('records an exit with date, reason and note and reports what was cancelled', async () => {
    const { api } = await openDrawer(staffDetailRaw(), {
      'POST /staff/301/exit': ok({
        ...staffDetailRaw({ status: 'EXITED' }),
        cancelledShifts: 3,
        cancelledLeave: 1,
        closedVisit: true,
        loginEnded: true,
      }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Exit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Record exit of Ramesh Yadav' });
    expect(within(dlg).getByTestId('exit-effects')).toHaveTextContent('the login is ended');
    const date = within(dlg).getByLabelText(/^Exit date/);
    await userEvent.clear(date);
    await userEvent.type(date, addDaysIST(todayIST(), 45));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record exit' }));
    expect(
      within(dlg).getByText('The exit date must be after joining and at most 30 days ahead.'),
    ).toBeInTheDocument();
    await userEvent.clear(date);
    await userEvent.type(date, todayIST());
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Exit reason/), 'RESIGNED');
    await userEvent.type(within(dlg).getByLabelText(/^Note/), 'Moved to his village');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record exit' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/301/exit')?.body).toEqual({
        exitDate: todayIST(),
        exitReason: 'RESIGNED',
        reason: 'Moved to his village',
        version: 4,
      }),
    );
    expect(
      await screen.findByText(
        'Ramesh Yadav exited. 3 shifts and 1 leave cancelled, open visit closed, login ended.',
      ),
    ).toBeInTheDocument();
  });

  it('shows the pending-invitation error in the exit dialog', async () => {
    await openDrawer(staffDetailRaw(), { 'POST /staff/301/exit': err(409, 'STAFF_INVITATION_PENDING') });
    await userEvent.click(screen.getByRole('button', { name: 'Exit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Record exit of Ramesh Yadav' });
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Exit reason/), 'OTHER');
    await userEvent.type(within(dlg).getByLabelText(/^Note/), 'Contract over');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record exit' }));
    expect(
      await within(dlg).findByText('An invitation is still pending for this staff member.'),
    ).toBeInTheDocument();
  });

  it('invites a guard to the guard console; a plumber only gets the staff app', async () => {
    const guardDetail = staffDetailRaw({ ...guard, login: null, version: 2 });
    const { api, drawer } = await openDrawer(guardDetail, {
      'POST /staff/302/login-invite': ok({
        staffId: 302,
        userId: 77,
        invitation: { id: 9, status: 'PENDING', expiresAt: null },
        loginRoleKey: 'guard',
      }),
    });
    expect(within(drawer).getByText('No login')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Invite to log in' }));
    const dlg = await screen.findByRole('dialog', { name: 'Invite Vikram Singh to log in' });
    const role = within(dlg).getByLabelText('Login for');
    expect(
      within(role)
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['Guard console', 'Staff app']);
    await userEvent.type(within(dlg).getByLabelText(/Email/), 'Vikram@Example.com');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send invitation' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/302/login-invite')?.body).toEqual({
        roleKey: 'guard',
        email: 'vikram@example.com',
        version: 2,
      }),
    );
  });

  it('shows LOGIN_ROLE_NOT_ALLOWED in the invite dialog', async () => {
    const plumber = staffDetailRaw({ login: null });
    await openDrawer(plumber, { 'POST /staff/301/login-invite': err(422, 'LOGIN_ROLE_NOT_ALLOWED') });
    await userEvent.click(screen.getByRole('button', { name: 'Invite to log in' }));
    const dlg = await screen.findByRole('dialog', { name: 'Invite Ramesh Yadav to log in' });
    expect(within(within(dlg).getByLabelText('Login for')).getAllByRole('option')).toHaveLength(1);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Send invitation' }));
    expect(
      await within(dlg).findByText('Only security staff can get a guard console login.'),
    ).toBeInTheDocument();
  });

  it('ends a login with a reason', async () => {
    const { api } = await openDrawer(staffDetailRaw(), {
      'POST /staff/301/login-end': ok({ staffId: 301, loginRoleKey: null }),
    });
    await userEvent.click(screen.getByRole('button', { name: 'End login' }));
    const dlg = await screen.findByRole('dialog', { name: 'End the login of Ramesh Yadav' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Left the job');
    await userEvent.click(within(dlg).getByRole('button', { name: 'End login' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/301/login-end')?.body).toEqual({ reason: 'Left the job', version: 4 }),
    );
  });

  it('says a pending invitation is revoked in Team', async () => {
    const { drawer } = await openDrawer(staffDetailRaw({ login: { roleKey: 'guard', status: 'INVITED' } }));
    expect(within(drawer).getByText('Invited')).toBeInTheDocument();
    expect(within(drawer).getByText(/revoke it in Team/)).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'End login' })).not.toBeInTheDocument();
  });

  it('shows the credential card on request and regenerates the passcode only', async () => {
    const { api, drawer } = await openDrawer(staffDetailRaw(), {
      'GET /staff/301/credential': ok(
        credentialRaw({ personType: 'STAFF', personId: 301, passcode: '214503' }),
      ),
      'POST /staff/301/credential/regenerate': ok(
        credentialRaw({ personType: 'STAFF', personId: 301, passcode: '388120', qrVersion: 2 }),
      ),
    });
    expect(within(drawer).queryByText('214503')).not.toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Show passcode and QR' }));
    expect(await within(drawer).findByText('214503')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Print card' })).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Regenerate' }));
    const dlg = await screen.findByRole('dialog', { name: 'Regenerate the gate card' });
    await userEvent.click(within(dlg).getByLabelText('New QR card'));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Regenerate' }));
    await waitFor(() =>
      expect(api.last('POST', '/staff/301/credential/regenerate')?.body).toEqual({
        passcode: true,
        qr: false,
        version: 4,
      }),
    );
    expect(await within(drawer).findByText('388120')).toBeInTheDocument();
  });

  it('deletes a record without a login; PERSON_HAS_RECORDS says to record an exit', async () => {
    const { api } = await openDrawer(staffDetailRaw({ login: null }), {
      'DELETE /staff/301': err(409, 'PERSON_HAS_RECORDS'),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const dlg = await screen.findByRole('dialog', { name: 'Delete Ramesh Yadav' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Added twice');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText('This person has attendance or documents on record. Record an exit instead.'),
    ).toBeInTheDocument();
    expect(api.last('DELETE', '/staff/301')?.body).toEqual({ reason: 'Added twice', version: 4 });
  });

  it('edits only the changed fields with the version', async () => {
    const { api } = await openDrawer(staffDetailRaw(), {
      'PATCH /staff/301': ok(staffDetailRaw({ designation: 'Senior plumber', version: 5 })),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Edit Ramesh Yadav' });
    await userEvent.type(within(dlg).getByLabelText(/^Designation/), 'Senior plumber');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/staff/301')?.body).toEqual({ designation: 'Senior plumber', version: 4 }),
    );
  });

  it('an exited member has no actions and shows the exit', async () => {
    const { drawer } = await openDrawer(
      staffDetailRaw({
        status: 'EXITED',
        exitDate: '2026-11-30',
        exitReason: 'RESIGNED',
        statusReason: 'Moved away',
        login: null,
      }),
    );
    expect(within(drawer).getByText('Exited on 30 Nov 2026 (Resigned): Moved away')).toBeInTheDocument();
    for (const name of ['Edit', 'Exit', 'Suspend', 'Delete', 'Blacklist'])
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    expect(within(drawer).getByText('Exited staff have no card.')).toBeInTheDocument();
  });
});

describe('Staff page head (11.1)', () => {
  const head = (perms = ALL, features = STAFF_PREMIUM, extra: Routes = {}) => {
    signInAs(perms, features);
    const api = mockApi({
      'GET /staff': ok([staffRaw()], 'OK', pageOf(12)),
      'GET /domestic-help': ok([], 'OK', pageOf(30)),
      'GET /staff/attendance/inside': ok({
        staff: [{ personId: 1 }],
        help: [{ personId: 2 }, { personId: 3 }],
      }),
      ...extra,
    });
    render(
      <ToastProvider>
        <StaffHead />
      </ToastProvider>,
    );
    return api;
  };

  it('shows the live counts and the three actions', async () => {
    head();
    expect(await screen.findByText('12 staff · 30 helps · 3 inside now')).toBeInTheDocument();
    expect(screen.getByText('Live')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Export attendance' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add help' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add staff' })).toBeInTheDocument();
  });

  it('leaves out what the member cannot read or do', async () => {
    head(['staff.society_staff.view'], STAFF_STANDARD);
    expect(await screen.findByText('12 staff')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export attendance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add help' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add staff' })).not.toBeInTheDocument();
  });

  it('hides Export attendance without `staff.payroll_ready_export`', async () => {
    head(
      ALL,
      STAFF_STANDARD.filter(k => k !== 'staff.payroll_ready_export'),
    );
    await screen.findByText(/12 staff/);
    expect(screen.queryByRole('button', { name: 'Export attendance' })).not.toBeInTheDocument();
  });

  it('opens the export dialog and Add staff', async () => {
    head();
    await screen.findByText(/12 staff/);
    await userEvent.click(screen.getByRole('button', { name: 'Export attendance' }));
    expect(await screen.findByRole('dialog', { name: 'Export attendance' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Export attendance' })).not.toBeInTheDocument(),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Add staff' }));
    expect(await screen.findByRole('dialog', { name: 'Add staff' })).toBeInTheDocument();
  });

  it('opens the real Add help dialog', async () => {
    head();
    await screen.findByText(/12 staff/);
    await userEvent.click(screen.getByRole('button', { name: 'Add help' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add help' });
    expect(within(dialog).getByRole('region', { name: 'Flats served' })).toBeInTheDocument();
  });
});

describe('staff form rules', () => {
  it('builds the 8.3 body: trims, normalises the mobile, drops empty optionals, keeps agency fields', () => {
    const f = {
      ...emptyStaffForm(),
      name: ' Ramesh Yadav ',
      mobile: '098200 11145',
      category: 'SECURITY_GUARD' as const,
      employerType: 'AGENCY' as const,
      vendorId: '15',
      agencyStaffRef: 'SF-22',
      weeklyOff: [0, 3],
      joiningDate: '2026-11-01',
    };
    expect(staffFormErrors(f)).toEqual({});
    expect(staffBody(f)).toEqual({
      name: 'Ramesh Yadav',
      mobile: '9820011145',
      category: 'SECURITY_GUARD',
      employerType: 'AGENCY',
      vendorId: 15,
      agencyStaffRef: 'SF-22',
      joiningDate: '2026-11-01',
      weeklyOffMask: 9,
    });
  });

  it('checks BR-20-2 / 4 / 5 and the shift length', () => {
    const e = staffFormErrors({
      ...emptyStaffForm(),
      name: 'R2',
      mobile: '5820011145',
      employeeCode: 'A B',
      category: 'PLUMBER',
      employerType: 'AGENCY',
      defaultShiftStart: '09:00',
      defaultShiftEnd: '09:30',
      emergencyContactMobile: '5820011145',
      joiningDate: addDaysIST(todayIST(), 31),
    });
    expect(Object.keys(e).sort()).toEqual(
      [
        'defaultShiftEnd',
        'emergencyContactMobile',
        'employeeCode',
        'joiningDate',
        'mobile',
        'name',
        'vendorId',
      ].sort(),
    );
    // a night shift 22:00-06:00 is 8 hours
    expect(
      staffFormErrors({
        ...emptyStaffForm(),
        name: 'Ram',
        mobile: '9820011145',
        category: 'SECURITY_GUARD',
        defaultShiftStart: '22:00',
        defaultShiftEnd: '06:00',
      }),
    ).toEqual({});
  });

  it('patches only what changed and never sends a masked mobile back', () => {
    const s = mapStaffFull(staffDetailRaw());
    const before = staffFormOf(s);
    expect(staffFormErrors(before, { editing: true })).toEqual({});
    expect(staffPatch(before, { ...before, defaultShiftEnd: '17:00' }, 4)).toEqual({
      defaultShiftStart: '09:00',
      defaultShiftEnd: '17:00',
      version: 4,
    });
    expect(staffPatch(before, { ...before, mobile: '9820099999', notes: 'x' }, 4)).toEqual({
      mobile: '9820099999',
      notes: 'x',
      version: 4,
    });
    expect(staffPatch(before, { ...before, designation: '' }, 4)).toEqual({ version: 4 });
  });

  it('maps segments to the 8.2 query and the head line', () => {
    expect(staffListQuery('agency', ' x ', 2)).toEqual({ employerType: 'AGENCY', page: 2, limit: 20 });
    expect(staffListQuery('technical', 'Ram', 1)).toEqual({
      category: ['ELECTRICIAN', 'PLUMBER', 'LIFT_OPERATOR'],
      q: 'Ram',
      page: 1,
      limit: 20,
    });
    expect(headLine({ staff: 1, helps: 1, inside: 0 })).toBe('1 staff · 1 help · 0 inside now');
    expect(headLine({ staff: null, helps: null, inside: null })).toMatch(/Society staff/);
  });
});
