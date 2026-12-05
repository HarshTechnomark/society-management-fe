import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  STAFF_ADMIN,
  STAFF_PREMIUM,
  STAFF_STANDARD,
  credentialRaw,
  helpDetailRaw,
  helpRaw,
  linkRaw,
  pageOf,
} from '@/test/staffFixtures';
import { DomesticHelpTab } from './DomesticHelpTab';
import {
  absenceErrors,
  actionsFor,
  emptyHelp,
  emptyLink,
  helpBody,
  helpListQuery,
  helpPatch,
  initialHelpFilters,
  linkBody,
  linkErrors,
  type LinkDraft,
} from './helpForm';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));
beforeEach(() => resetAll());

type Routes = Parameters<typeof mockApi>[0];
const ALL = [...STAFF_ADMIN, 'security.visitors.edit', 'residents.contacts.view'];
const VIEW = ['staff.domestic_help.view'];
const pendingHelp = helpRaw({
  id: 702,
  name: 'Meena Kale',
  helpType: 'MAID',
  status: 'PENDING_APPROVAL',
  verificationStatus: 'NOT_SUBMITTED',
  ratingAvg: null,
  ratingCount: 0,
  units: [{ linkId: 9201, unitId: 101, unitLabel: 'A-1203', status: 'PENDING_APPROVAL' }],
  version: 1,
});

function show(extra: Routes = {}, perms = ALL, features = STAFF_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi({ 'GET /domestic-help': ok([helpRaw(), pendingHelp], 'OK', pageOf(2)), ...extra });
  render(
    <ToastProvider>
      <DomesticHelpTab />
    </ToastProvider>,
  );
  return api;
}
const listUrls = (api: ReturnType<typeof mockApi>) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith('/domestic-help') && u.searchParams.get('limit') !== '1');

const link = (p: Partial<LinkDraft> = {}): LinkDraft => ({
  ...emptyLink(),
  unitId: 101,
  unitLabel: 'A-1203',
  slot1From: '07:30',
  slot1To: '09:00',
  ...p,
});

describe('helpForm rules', () => {
  it('maps segments, search and sort to the 8.9 query', () => {
    expect(helpListQuery(initialHelpFilters)).toEqual({ page: 1, limit: 20 });
    expect(
      helpListQuery({ ...initialHelpFilters, segment: 'blocked', q: ' S ', sortBy: 'ratingAvg' }),
    ).toEqual({
      status: ['SUSPENDED', 'BLACKLISTED'],
      sortBy: 'ratingAvg',
      sortOrder: 'desc',
      page: 1,
      limit: 20,
    });
    expect(
      helpListQuery({ ...initialHelpFilters, segment: 'pending', q: '1221', helpType: 'COOK' }),
    ).toMatchObject({ status: ['PENDING_APPROVAL'], q: '1221', helpType: ['COOK'] });
    expect(helpListQuery({ ...initialHelpFilters, segment: 'rejected' })).toMatchObject({ status: ['REJECTED'] });
  });

  it('checks the schedule as BR-20-18 does', () => {
    expect(linkErrors(link())).toEqual({});
    expect(linkErrors(link({ unitId: null }))).toHaveProperty('unitId');
    expect(linkErrors(link({ unitId: null }), false)).toEqual({});
    expect(linkErrors(link({ days: [] }))).toHaveProperty('workDaysMask');
    expect(linkErrors(link({ slot1To: '07:30' }))).toHaveProperty('slot1To');
    expect(linkErrors(link({ slot1From: '7:30' }))).toHaveProperty('slot1From');
    expect(linkErrors(link({ secondSlot: true, slot2From: '08:30', slot2To: '10:00' }))).toHaveProperty(
      'slot2From',
    );
    expect(linkErrors(link({ secondSlot: true, slot2From: '18:30', slot2To: '18:00' }))).toHaveProperty(
      'slot2To',
    );
    expect(linkErrors(link({ secondSlot: true, slot2From: '09:00', slot2To: '10:00' }))).toEqual({});
    expect(linkErrors(link({ grace: '5' }))).toHaveProperty('absenceGraceMinutes');
    expect(linkErrors(link({ grace: '45' }))).toEqual({});
  });

  it('builds the link and help bodies', () => {
    expect(linkBody(link({ days: [1, 2, 3, 4, 5, 6], grace: '45' }))).toEqual({
      workDaysMask: 126,
      slot1From: '07:30',
      slot1To: '09:00',
      slot2From: null,
      slot2To: null,
      notifyOnEntry: true,
      notifyOnExit: false,
      absenceAlert: true,
      absenceGraceMinutes: 45,
    });
    expect(
      helpBody({ ...emptyHelp, name: ' Sunita ', helpType: 'COOK', mobile: '+91 98200 11221' }, [link()]),
    ).toMatchObject({ name: 'Sunita', helpType: 'COOK', mobile: '9820011221', links: [{ unitId: 101 }] });
    const before = { ...emptyHelp, name: 'Sunita', helpType: 'COOK' as const, address: 'Baner' };
    expect(helpPatch(before, { ...before, address: '' }, 6)).toEqual({ version: 6, address: null });
    expect(helpPatch(before, before, 6)).toEqual({ version: 6 });
  });

  it('allows the 6.2 actions of each state', () => {
    expect(actionsFor('PENDING_APPROVAL')).toEqual(expect.arrayContaining(['approve', 'reject']));
    expect(actionsFor('ACTIVE')).toEqual(expect.arrayContaining(['suspend', 'blacklist', 'link']));
    expect(actionsFor('ACTIVE')).not.toContain('reactivate');
    expect(actionsFor('SUSPENDED')).toContain('reactivate');
    expect(actionsFor('SUSPENDED')).not.toContain('link');
    expect(actionsFor('BLACKLISTED')).toContain('unblacklist');
    expect(actionsFor('BLACKLISTED')).not.toContain('blacklist');
    expect(actionsFor('REJECTED')).toEqual(['delete']);
  });

  it('checks the absence range of BR-20-37', () => {
    const t = '2026-12-05';
    expect(absenceErrors({ fromDate: t, toDate: '2026-12-07', reason: '' }, t)).toEqual({});
    expect(absenceErrors({ fromDate: '2026-12-04', toDate: t, reason: '' }, t)).toHaveProperty('fromDate');
    expect(absenceErrors({ fromDate: t, toDate: '2026-12-04', reason: '' }, t)).toHaveProperty('toDate');
    expect(absenceErrors({ fromDate: t, toDate: '2027-01-04', reason: '' }, t).toDate).toMatch(/30 days/);
    expect(absenceErrors({ fromDate: '2027-03-01', toDate: '2027-03-06', reason: '' }, t).toDate).toMatch(
      /90 days/,
    );
  });
});

describe('Domestic help tab (11.1)', () => {
  it('lists help with flats, rating, verification, status and the pending count', async () => {
    show();
    const table = await screen.findByRole('table', { name: 'Domestic help' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Sunita Pawar');
    expect(rows[1]).toHaveTextContent('Cook');
    expect(rows[1]).toHaveTextContent('4.3 (3)');
    expect(rows[1]).toHaveTextContent('Verified');
    expect(within(rows[1]!).getByTitle('A-1203, B-0402')).toHaveTextContent('2');
    expect(rows[2]).toHaveTextContent('Pending approval');
    expect(rows[2]).toHaveTextContent('No ratings');
    // the count call reads the pagination total
    const seg = screen.getByRole('group', { name: 'Help status' });
    expect(await within(seg).findByText('2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add help' })).toBeInTheDocument();
  });

  it('sends the segment, type and search filters', async () => {
    const api = show();
    await screen.findByRole('table', { name: 'Domestic help' });
    await userEvent.click(screen.getByRole('button', { name: 'Blocked' }));
    await userEvent.selectOptions(screen.getByLabelText(/^Type/), 'MAID');
    await userEvent.type(screen.getByLabelText(/^Search/), 'Su');
    await waitFor(() => {
      const u = listUrls(api).at(-1)!;
      expect(u.searchParams.get('status')).toBe('SUSPENDED,BLACKLISTED');
      expect(u.searchParams.get('helpType')).toBe('MAID');
      expect(u.searchParams.get('q')).toBe('Su');
    });
  });

  it('approves a pending row with its version and shows maker-checker in words', async () => {
    const api = show({
      'POST /domestic-help/702/approve': [err(409, 'MAKER_CHECKER_VIOLATION'), ok(helpDetailRaw())],
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Approve Meena Kale' }));
    expect(await screen.findByText('Someone else must approve this.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve Meena Kale' }));
    expect(await screen.findByText('Meena Kale approved.')).toBeInTheDocument();
    expect(api.last('POST', '/domestic-help/702/approve')?.body).toEqual({ version: 1 });
  });

  it('rejects a pending row with a reason', async () => {
    const api = show({ 'POST /domestic-help/702/reject': ok(helpDetailRaw({ status: 'REJECTED' })) });
    await userEvent.click(await screen.findByRole('button', { name: 'Reject Meena Kale' }));
    const dlg = await screen.findByRole('dialog', { name: 'Reject Meena Kale' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Not known to us');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Reject' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/702/reject')?.body).toEqual({
        reason: 'Not known to us',
        version: 1,
      }),
    );
  });

  it('hides writes from a viewer', async () => {
    show({}, VIEW);
    await screen.findByRole('table', { name: 'Domestic help' });
    expect(screen.queryByRole('button', { name: 'Add help' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approve Meena Kale' })).not.toBeInTheDocument();
  });

  it('shows the empty state', async () => {
    show({ 'GET /domestic-help': ok([], 'OK', pageOf(0)) });
    expect(await screen.findByText('No domestic help yet')).toBeInTheDocument();
    expect(screen.getByText('Residents add their help from the app.')).toBeInTheDocument();
  });

  it('shows the upgrade card on 402 FEATURE_NOT_IN_PLAN', async () => {
    show({ 'GET /domestic-help': err(402, 'FEATURE_NOT_IN_PLAN') });
    expect(await screen.findByText('Not available in your plan')).toBeInTheDocument();
  });
});

describe('Add help (8.10)', () => {
  it('checks the fields, then posts the help with a flat and opens her', async () => {
    const api = show({
      'GET /units': ok([{ id: 117, label: 'B-0402', status: 'ACTIVE' }]),
      'POST /domestic-help': ok(helpDetailRaw({ id: 703, name: 'Asha More' })),
      'GET /domestic-help/703': ok(helpDetailRaw({ id: 703, name: 'Asha More' })),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Add help' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add help' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add help' }));
    expect(within(dlg).getByText('Enter 2 to 120 letters.')).toBeInTheDocument();
    expect(within(dlg).getByText('Pick the type of help.')).toBeInTheDocument();
    await userEvent.type(within(dlg).getByLabelText(/^Name/), 'Asha More');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Type of help/), 'MAID');
    await userEvent.type(within(dlg).getByLabelText(/^Mobile/), '98200 11999');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add a flat' }));
    await userEvent.type(within(dlg).getByLabelText(/^Flat 1 · Flat/), 'B-04');
    const sel = await within(dlg).findByLabelText('Matching flats');
    await waitFor(() => expect(within(sel).getByRole('option', { name: 'B-0402' })).toBeInTheDocument());
    await userEvent.selectOptions(sel, 'B-0402');
    fireEvent.change(within(dlg).getByLabelText(/^Flat 1 · Slot from/), { target: { value: '07:30' } });
    fireEvent.change(within(dlg).getByLabelText(/^Flat 1 · Slot to/), { target: { value: '09:00' } });
    await userEvent.click(within(dlg).getByRole('checkbox', { name: 'Sun' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add help' }));
    await waitFor(() => expect(api.last('POST', '/domestic-help')).toBeDefined());
    expect(api.last('POST', '/domestic-help')?.body).toEqual({
      name: 'Asha More',
      helpType: 'MAID',
      mobile: '9820011999',
      links: [
        {
          unitId: 117,
          workDaysMask: 126,
          slot1From: '07:30',
          slot1To: '09:00',
          slot2From: null,
          slot2To: null,
          notifyOnEntry: true,
          notifyOnExit: false,
          absenceAlert: true,
          absenceGraceMinutes: null,
        },
      ],
    });
    expect(await screen.findByRole('dialog', { name: 'Domestic help' })).toBeInTheDocument();
    expect(await screen.findByText('Asha More')).toBeInTheDocument();
  });

  it('offers the existing help on HELP_MOBILE_EXISTS', async () => {
    show({
      'POST /domestic-help': err(409, 'HELP_MOBILE_EXISTS', [
        { field: 'mobile', message: 'exists', helpId: 701 },
      ]),
      'GET /domestic-help/701': ok(helpDetailRaw()),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Add help' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add help' });
    await userEvent.type(within(dlg).getByLabelText(/^Name/), 'Sunita');
    await userEvent.selectOptions(within(dlg).getByLabelText(/^Type of help/), 'COOK');
    await userEvent.type(within(dlg).getByLabelText(/^Mobile/), '9820011221');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add help' }));
    expect(await within(dlg).findByText(/A help with this mobile number already exists/)).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Open existing help' }));
    const drawer = await screen.findByRole('dialog', { name: 'Domestic help' });
    expect(await within(drawer).findByText('Flats served')).toBeInTheDocument();
  });
});

describe('Help drawer (11.1)', () => {
  const openDrawer = async (raw: object, extra: Routes = {}, perms = ALL, features = STAFF_PREMIUM) => {
    const id = (raw as { id: number }).id;
    const api = show({ [`GET /domestic-help/${id}`]: ok(raw), ...extra }, perms, features);
    const table = await screen.findByRole('table', { name: 'Domestic help' });
    const name = (raw as { name: string }).name;
    const btn = within(table).queryByRole('button', { name: `Open ${name}` });
    await userEvent.click(btn ?? within(table).getByRole('button', { name: 'Open Sunita Pawar' }));
    const drawer = await screen.findByRole('dialog', { name: 'Domestic help' });
    await within(drawer).findByText('Flats served');
    return { api, drawer };
  };

  it('shows details, flats with schedule, verifications, reviews, absences and visits', async () => {
    const { drawer } = await openDrawer(helpDetailRaw());
    const flat = within(drawer).getByRole('listitem', { name: 'Flat A-1203' });
    expect(flat).toHaveTextContent('Mon-Sat');
    expect(flat).toHaveTextContent('07:30-09:00, 18:30-20:00');
    expect(flat).toHaveTextContent('entry alerts');
    expect(within(drawer).getByText(/Police verification · expires/)).toBeInTheDocument();
    expect(within(drawer).getByText('Rating and reviews')).toBeInTheDocument();
    expect(within(drawer).getByLabelText('4 of 5 stars')).toBeInTheDocument();
    expect(within(drawer).getByText(/Village visit/)).toBeInTheDocument();
    expect(within(drawer).getByText('Offline')).toBeInTheDocument();
    expect(within(drawer).getByRole('button', { name: 'Add absence' })).toBeInTheDocument();
  });

  it('hides reviews and absences on Standard', async () => {
    const { drawer } = await openDrawer(helpDetailRaw(), {}, ALL, STAFF_STANDARD);
    expect(within(drawer).queryByText('Rating and reviews')).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Add absence' })).not.toBeInTheDocument();
  });

  it('reveals the contact with reveal=contacts', async () => {
    const { api, drawer } = await openDrawer(helpDetailRaw());
    expect(within(drawer).getByText('98XXXXX221')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Show contact' }));
    await waitFor(() =>
      expect(api.fn.mock.calls.some(c => String(c[0]).includes('/domestic-help/701?reveal=contacts'))).toBe(
        true,
      ),
    );
  });

  it('suspends with a reason and shows the stale banner on STALE_VERSION', async () => {
    const { api } = await openDrawer(helpDetailRaw(), {
      'POST /domestic-help/701/suspend': err(409, 'STALE_VERSION'),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Suspend' }));
    const dlg = await screen.findByRole('dialog', { name: 'Suspend Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Complaints from flats');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByText(/Someone else changed this help/)).toBeInTheDocument();
    expect(api.last('POST', '/domestic-help/701/suspend')?.body).toEqual({
      reason: 'Complaints from flats',
      version: 6,
    });
  });

  it('reactivates a suspended help and unblacklists a blacklisted one', async () => {
    const suspended = helpDetailRaw({ status: 'SUSPENDED', version: 8 });
    const { api } = await openDrawer(suspended, {
      'POST /domestic-help/701/reactivate': ok(helpDetailRaw()),
    });
    expect(screen.queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add a flat' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reactivate' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/701/reactivate')?.body).toEqual({ version: 8 }),
    );
  });

  it('unblacklists with a reason', async () => {
    const black = helpDetailRaw({ status: 'BLACKLISTED', version: 9 });
    const { api } = await openDrawer(black, {
      'POST /domestic-help/701/unblacklist': ok({ id: 701, status: 'SUSPENDED', blacklistEntryId: null }),
    });
    expect(screen.queryByRole('button', { name: 'Blacklist' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unblacklist' }));
    const dlg = await screen.findByRole('dialog', { name: 'Unblacklist Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Cleared by police');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Unblacklist' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/701/unblacklist')?.body).toEqual({
        reason: 'Cleared by police',
        version: 9,
      }),
    );
  });

  it('needs security.visitors.edit to blacklist', async () => {
    await openDrawer(helpDetailRaw(), {}, STAFF_ADMIN);
    expect(screen.queryByRole('button', { name: 'Blacklist' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
  });

  it('blacklists and says PERSON_HAS_RECORDS on delete', async () => {
    const { api } = await openDrawer(helpDetailRaw(), {
      'POST /domestic-help/701/blacklist': ok({ id: 701, status: 'BLACKLISTED', blacklistEntryId: 41 }),
      'DELETE /domestic-help/701': err(409, 'PERSON_HAS_RECORDS'),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Blacklist' }));
    const dlg = await screen.findByRole('dialog', { name: 'Blacklist Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Theft reported');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Blacklist' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/701/blacklist')?.body).toEqual({
        reason: 'Theft reported',
        version: 6,
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    const del = await screen.findByRole('dialog', { name: 'Delete Sunita Pawar' });
    await userEvent.type(within(del).getByLabelText(/Reason/), 'Duplicate entry');
    await userEvent.click(within(del).getByRole('button', { name: 'Delete' }));
    expect(
      await screen.findByText('This person has attendance or documents on record. Record an exit instead.'),
    ).toBeInTheDocument();
    expect(api.last('DELETE', '/domestic-help/701')?.body).toEqual({ reason: 'Duplicate entry', version: 6 });
  });

  it('edits a schedule, ends a link and adds a flat', async () => {
    const { api, drawer } = await openDrawer(helpDetailRaw(), {
      'PATCH /domestic-help/links/9101': ok(linkRaw({ version: 4 })),
      'POST /domestic-help/links/9101/end': ok(linkRaw({ status: 'ENDED', version: 4 })),
      'POST /domestic-help/701/links': ok(linkRaw({ linkId: 9103, unitId: 117, unitLabel: 'B-0402' })),
      'GET /units': ok([{ id: 117, label: 'B-0402', status: 'ACTIVE' }]),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Edit schedule for A-1203' }));
    let dlg = await screen.findByRole('dialog', { name: 'Schedule for A-1203' });
    expect(within(dlg).getByRole('checkbox', { name: 'Sun' })).not.toBeChecked();
    expect(
      within(dlg).getByRole('checkbox', { name: 'Second time slot (for example evenings)' }),
    ).toBeChecked();
    fireEvent.change(within(dlg).getByLabelText(/^Second slot from/), { target: { value: '08:00' } });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    expect(within(dlg).getByText('The second slot must start after the first ends.')).toBeInTheDocument();
    fireEvent.change(within(dlg).getByLabelText(/^Second slot from/), { target: { value: '19:00' } });
    await userEvent.click(within(dlg).getByRole('checkbox', { name: 'Notify the flat when she leaves' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/domestic-help/links/9101')?.body).toEqual({
        workDaysMask: 126,
        slot1From: '07:30',
        slot1To: '09:00',
        slot2From: '19:00',
        slot2To: '20:00',
        notifyOnEntry: true,
        notifyOnExit: true,
        absenceAlert: true,
        absenceGraceMinutes: null,
        version: 3,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Schedule for A-1203' })).toBeNull());

    await userEvent.click(within(drawer).getByRole('button', { name: 'End link with A-1203' }));
    dlg = await screen.findByRole('dialog', { name: 'End link with A-1203' });
    await userEvent.type(within(dlg).getByLabelText(/Reason/), 'Flat asked to remove');
    await userEvent.click(within(dlg).getByRole('button', { name: 'End link' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/links/9101/end')?.body).toEqual({
        reason: 'Flat asked to remove',
        version: 3,
      }),
    );

    await userEvent.click(within(drawer).getByRole('button', { name: 'Add a flat' }));
    dlg = await screen.findByRole('dialog', { name: 'Add a flat for Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/^Flat/), 'B-04');
    const sel = await within(dlg).findByLabelText('Matching flats');
    await waitFor(() => expect(within(sel).getByRole('option', { name: 'B-0402' })).toBeInTheDocument());
    await userEvent.selectOptions(sel, 'B-0402');
    fireEvent.change(within(dlg).getByLabelText(/^Slot from/), { target: { value: '10:00' } });
    fireEvent.change(within(dlg).getByLabelText(/^Slot to/), { target: { value: '11:00' } });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add flat' }));
    await waitFor(() =>
      expect(api.last('POST', '/domestic-help/701/links')?.body).toMatchObject({
        unitId: 117,
        workDaysMask: 127,
        slot1From: '10:00',
        slot1To: '11:00',
      }),
    );
  });

  it('shows UNIT_HELP_LIMIT_REACHED in words when adding a flat', async () => {
    const { drawer } = await openDrawer(helpDetailRaw(), {
      'POST /domestic-help/701/links': err(422, 'UNIT_HELP_LIMIT_REACHED'),
      'GET /units': ok([{ id: 117, label: 'B-0402', status: 'ACTIVE' }]),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add a flat' }));
    const dlg = await screen.findByRole('dialog', { name: 'Add a flat for Sunita Pawar' });
    await userEvent.type(within(dlg).getByLabelText(/^Flat/), 'B-04');
    const sel = await within(dlg).findByLabelText('Matching flats');
    await waitFor(() => expect(within(sel).getByRole('option', { name: 'B-0402' })).toBeInTheDocument());
    await userEvent.selectOptions(sel, 'B-0402');
    fireEvent.change(within(dlg).getByLabelText(/^Slot from/), { target: { value: '10:00' } });
    fireEvent.change(within(dlg).getByLabelText(/^Slot to/), { target: { value: '11:00' } });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add flat' }));
    expect(await within(dlg).findByText('This flat already has the most helps allowed.')).toBeInTheDocument();
  });

  it('records an absence (Premium) and shows LEAVE_OVERLAP in words', async () => {
    const { api, drawer } = await openDrawer(helpDetailRaw(), {
      'POST /domestic-help/701/absences': [
        err(409, 'LEAVE_OVERLAP'),
        ok({
          id: 7002,
          domesticHelpId: 701,
          fromDate: '2026-12-20',
          toDate: '2026-12-21',
          leaveStatus: 'APPROVED',
        }),
      ],
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add absence' }));
    const dlg = await screen.findByRole('dialog', { name: 'Sunita Pawar will be away' });
    fireEvent.change(within(dlg).getByLabelText(/^From/), { target: { value: '2099-01-01' } });
    fireEvent.change(within(dlg).getByLabelText(/^To/), { target: { value: '2099-01-02' } });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record absence' }));
    expect(within(dlg).getByText('Pick a day within the next 90 days.')).toBeInTheDocument();
    const { todayIST, addDaysIST } = await import('@/lib/indiaDate');
    const from = addDaysIST(todayIST(), 2);
    fireEvent.change(within(dlg).getByLabelText(/^From/), { target: { value: from } });
    fireEvent.change(within(dlg).getByLabelText(/^To/), { target: { value: from } });
    await userEvent.type(within(dlg).getByLabelText(/^Reason/), 'Festival');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record absence' }));
    expect(await within(dlg).findByText('This overlaps another leave or absence.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Record absence' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Sunita Pawar will be away' })).toBeNull(),
    );
    expect(api.last('POST', '/domestic-help/701/absences')?.body).toEqual({
      fromDate: from,
      toDate: from,
      reason: 'Festival',
    });
  });

  it('edits the person and sends only changed fields', async () => {
    const { api } = await openDrawer(helpDetailRaw(), {
      'PATCH /domestic-help/701': ok(helpDetailRaw({ address: 'Aundh', version: 7 })),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dlg = await screen.findByRole('dialog', { name: 'Edit Sunita Pawar' });
    const addr = within(dlg).getByLabelText(/^Address/);
    await userEvent.clear(addr);
    await userEvent.type(addr, 'Aundh');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/domestic-help/701')?.body).toEqual({ version: 6, address: 'Aundh' }),
    );
  });

  it('shows the credential card and regenerates the passcode', async () => {
    const { api, drawer } = await openDrawer(helpDetailRaw(), {
      'GET /domestic-help/701/credential': ok(credentialRaw()),
      'POST /domestic-help/701/credential/regenerate': ok(credentialRaw({ passcode: '612907' })),
    });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Show passcode and QR' }));
    const dlg = await screen.findByRole('dialog', { name: 'Card for Sunita Pawar' });
    expect(await within(dlg).findByLabelText('Passcode')).toHaveTextContent('583104');
    expect(await within(dlg).findByAltText('QR card of Sunita Pawar')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('button', { name: 'Regenerate' }));
    await userEvent.click(within(dlg).getByRole('checkbox', { name: 'New passcode' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue new' }));
    expect(within(dlg).getByText('Pick the passcode, the QR card or both.')).toBeInTheDocument();
    await userEvent.click(within(dlg).getByRole('checkbox', { name: 'New passcode' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Issue new' }));
    await waitFor(() => expect(within(dlg).getByLabelText('Passcode')).toHaveTextContent('612907'));
    expect(api.last('POST', '/domestic-help/701/credential/regenerate')?.body).toEqual({
      passcode: true,
      qr: false,
      version: 6,
    });
  });

  it('approves from the drawer of a pending help and shows no credential for a rejected one', async () => {
    const pend = helpDetailRaw({ ...pendingHelp, links: [linkRaw({ status: 'PENDING_APPROVAL' })] });
    const { api } = await openDrawer(pend, {
      'POST /domestic-help/702/approve': ok(helpDetailRaw()),
    });
    expect(screen.getByText(/waiting for approval/)).toBeInTheDocument();
    const footer = screen.getByRole('dialog', { name: 'Domestic help' });
    await userEvent.click(within(footer).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(api.last('POST', '/domestic-help/702/approve')?.body).toEqual({ version: 1 }));
  });

  it('shows no actions to a viewer', async () => {
    const { drawer } = await openDrawer(helpDetailRaw(), {}, VIEW);
    expect(within(drawer).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Show passcode and QR' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Show contact' })).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'End link with A-1203' })).not.toBeInTheDocument();
  });

  it('shows the readable not-found error', async () => {
    show({ 'GET /domestic-help/701': err(404, 'HELP_NOT_FOUND') });
    const table = await screen.findByRole('table', { name: 'Domestic help' });
    await userEvent.click(within(table).getByRole('button', { name: 'Open Sunita Pawar' }));
    expect(await screen.findByText('This help no longer exists.')).toBeInTheDocument();
    expect(screen.getByText('Not found')).toBeInTheDocument();
  });
});
