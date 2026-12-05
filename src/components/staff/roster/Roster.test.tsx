import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { pageOf, shiftRaw, staffRaw, STAFF_ADMIN, STAFF_STANDARD } from '@/test/staffFixtures';
import { RosterTab } from './RosterTab';
import { localClashes } from './ShiftDialog';
import { addDaysIST, dayLabel, shiftMinutes, todayIST, weekStartOf } from './time';
import { mapShift } from '@/services/staffMappers';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const today = todayIST();
const ws = weekStartOf(today);
const day = (i: number) => addDaysIST(ws, i);
const future = new Date(Date.now() + 20 * 86_400_000).toISOString();
const past = new Date(Date.now() - 20 * 86_400_000).toISOString();

const week = () => [
  shiftRaw({ id: 4401, dutyDate: day(0), endAt: past, attendance: 'LATE', postLabel: 'Pump room' }),
  shiftRaw({ id: 4402, dutyDate: day(2), status: 'DRAFT', attendance: null, endAt: future, version: 1 }),
  shiftRaw({
    id: 4403,
    staffId: 302,
    staffName: 'Anil Kumar',
    category: 'SECURITY_GUARD',
    dutyDate: day(1),
    shiftName: 'Night',
    startTime: '22:00:00',
    endTime: '06:00:00',
    endAt: future,
    attendance: 'UPCOMING',
    postLabel: 'Main gate',
  }),
];
const people = () => [
  staffRaw(),
  staffRaw({ id: 302, name: 'Anil Kumar', category: 'SECURITY_GUARD' }),
  staffRaw({ id: 303, name: 'Meena Joshi', category: 'HOUSEKEEPING' }),
];
const routes = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /staff/shifts': ok({ items: week() }),
    'GET /society/settings': ok([]),
    'GET /staff': ok(people(), 'OK', pageOf(3)),
    ...extra,
  });
const renderTab = () =>
  render(
    <ToastProvider>
      <RosterTab />
    </ToastProvider>,
  );

describe('Roster rules', () => {
  it('computes overnight lengths and overlaps across midnight', () => {
    expect(shiftMinutes('22:00', '06:00')).toBe(480);
    expect(shiftMinutes('09:00', '18:00')).toBe(540);
    const night = mapShift(shiftRaw({ id: 1, dutyDate: '2026-11-02', startTime: '14:00', endTime: '22:00' }));
    // T20-13: 14:00-22:00 against 20:00-04:00 the same day
    expect(localClashes([night], 301, '2026-11-02', '20:00', '04:00').map(s => s.id)).toEqual([1]);
    expect(localClashes([night], 301, '2026-11-02', '22:00', '06:00')).toEqual([]);
    expect(localClashes([night], 302, '2026-11-02', '20:00', '04:00')).toEqual([]);
  });
});

describe('Admin staff Roster tab (11.1, 8.16)', () => {
  it('shows the week grid with chips coloured by attendance, drafts and posts', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    renderTab();
    const late = await screen.findByTestId('shift-4401');
    expect(late).toHaveAccessibleName('General 09:00-18:00, Late');
    expect(screen.getByTestId('shift-4402')).toHaveAccessibleName('General 09:00-18:00, Draft');
    expect(screen.getByTestId('shift-4402').className).toContain('border-dashed');
    expect(screen.getByTestId('shift-4403')).toHaveAccessibleName('Night 22:00-06:00, Upcoming');
    // active staff without a shift still get a row so a shift can be added
    expect(screen.getByRole('rowheader', { name: 'Meena Joshi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Publish week (1)' })).toBeEnabled();
    const q = new URL(String(api.fn.mock.calls.find(c => String(c[0]).includes('/staff/shifts'))![0]));
    expect(q.searchParams.get('fromDate')).toBe(ws);
    expect(q.searchParams.get('toDate')).toBe(day(6));

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Post'), 'Main gate');
    expect(screen.queryByTestId('shift-4401')).not.toBeInTheDocument();
    expect(screen.getByTestId('shift-4403')).toBeInTheDocument();
  });

  it('is read-only without staff.attendance.edit: no actions, chips open details', async () => {
    signInAs(['staff.attendance.view'], STAFF_STANDARD);
    routes();
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByTestId('shift-4402'));
    const dialog = await screen.findByRole('dialog', { name: 'General · Ramesh Yadav' });
    expect(within(dialog).getByText('Draft')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Generate week' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add shift for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('rowheader', { name: 'Meena Joshi' })).not.toBeInTheDocument();
  });

  it('adds a shift from a day cell with a template and publishes it', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({
      'POST /staff/shifts': ok({ created: 1, items: [shiftRaw({ id: 4410 })] }),
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByTestId('shift-4401');
    await user.click(
      screen.getByRole('button', { name: `Add shift for Meena Joshi on ${dayLabel(day(4))}` }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Add shift' });
    await user.selectOptions(within(dialog).getByLabelText('Template'), 'Night');
    expect(within(dialog).getByText('Ends the next day.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Post'), 'Tower B');
    await user.click(within(dialog).getByLabelText(/Publish now/));
    await user.click(within(dialog).getByRole('button', { name: 'Add shift' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.last('POST', '/staff/shifts')!.body).toEqual({
      shifts: [
        {
          staffId: 303,
          dutyDate: day(4),
          shiftName: 'Night',
          startTime: '22:00',
          endTime: '06:00',
          postLabel: 'Tower B',
          note: null,
        },
      ],
      publish: true,
    });
    expect(await screen.findByText('Shift added and published.')).toBeInTheDocument();
  });

  it('checks the shift length before sending', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Add shift' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add shift' });
    await user.selectOptions(within(dialog).getByLabelText(/Staff member/), '301');
    await user.selectOptions(within(dialog).getByLabelText('Template'), '');
    const end = within(dialog).getByLabelText(/Ends/);
    await user.clear(within(dialog).getByLabelText(/Starts/));
    await user.type(within(dialog).getByLabelText(/Starts/), '09:00');
    await user.clear(end);
    await user.type(end, '09:30');
    await user.click(within(dialog).getByRole('button', { name: 'Add shift' }));
    expect(await within(dialog).findByText('A shift lasts 1 to 16 hours.')).toBeInTheDocument();
    expect(api.last('POST', '/staff/shifts')).toBeUndefined();
  });

  it('warns about a local overlap and marks the clash the server names (409 SHIFT_OVERLAP)', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    routes({
      'POST /staff/shifts': err(409, 'SHIFT_OVERLAP', [
        { field: 'shifts.0.startTime', message: 'Overlaps', index: 0, shiftIds: [4403] },
      ]),
    });
    const user = userEvent.setup();
    renderTab();
    await screen.findByTestId('shift-4403');
    await user.click(screen.getByRole('button', { name: `Add shift for Anil Kumar on ${dayLabel(day(1))}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Add shift' });
    await user.selectOptions(within(dialog).getByLabelText('Template'), 'Night');
    expect(within(dialog).getByText(/Overlaps Night 22:00-06:00/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add shift' }));
    expect(
      await within(dialog).findByText(/overlaps another shift of the same person\. The clashing shifts/),
    ).toBeInTheDocument();
    expect(screen.getByTestId('shift-4403')).toHaveAttribute('data-clash', 'true');
    expect(screen.getByText(/1 shift overlaps another shift/)).toBeInTheDocument();
  });

  it('edits a draft with its version and cancels a shift with a reason', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({
      'PATCH /staff/shifts/4402': ok(shiftRaw({ id: 4402, status: 'DRAFT', version: 2 })),
      'POST /staff/shifts/4403/cancel': ok(shiftRaw({ id: 4403, status: 'CANCELLED' })),
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByTestId('shift-4402'));
    let dialog = await screen.findByRole('dialog', { name: 'Edit shift · Ramesh Yadav' });
    await user.type(within(dialog).getByLabelText('Note'), 'Tank cleaning');
    await user.click(within(dialog).getByRole('button', { name: 'Save shift' }));
    await waitFor(() => expect(api.last('PATCH', '/staff/shifts/4402')).toBeTruthy());
    expect(api.last('PATCH', '/staff/shifts/4402')!.body).toMatchObject({
      dutyDate: day(2),
      shiftName: 'General',
      startTime: '09:00',
      endTime: '18:00',
      note: 'Tank cleaning',
      version: 1,
    });

    await user.click(await screen.findByTestId('shift-4403'));
    dialog = await screen.findByRole('dialog', { name: 'Edit shift · Anil Kumar' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel this shift' }));
    const confirm = await screen.findByRole('dialog', { name: /^Cancel Night on/ });
    expect(within(confirm).getByText('Anil Kumar is told that the shift is cancelled.')).toBeInTheDocument();
    await user.type(within(confirm).getByLabelText(/Reason/), 'Guard on training');
    await user.click(within(confirm).getByRole('button', { name: 'Cancel shift' }));
    await waitFor(() => expect(api.last('POST', '/staff/shifts/4403/cancel')).toBeTruthy());
    expect(api.last('POST', '/staff/shifts/4403/cancel')!.body).toEqual({
      reason: 'Guard on training',
      version: 2,
    });
  });

  it('opens a finished shift as details even for an editor', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    routes();
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByTestId('shift-4401'));
    const dialog = await screen.findByRole('dialog', { name: 'General · Ramesh Yadav' });
    expect(within(dialog).getByText('Pump room')).toBeInTheDocument();
    expect(within(dialog).getByText('Late')).toBeInTheDocument();
  });

  it('generates the week from today and shows the skipped counts', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({
      'POST /staff/shifts/generate': ok({
        created: 17,
        skipped: { weeklyOff: 3, onLeave: 1, existing: 0, holiday: 0, noDefault: 2 },
      }),
    });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Generate week' }));
    const dialog = await screen.findByRole('dialog', { name: 'Generate week' });
    await user.click(within(dialog).getByRole('button', { name: 'Generate' }));
    expect(await within(dialog).findByText('17 draft shifts created.')).toBeInTheDocument();
    expect(within(dialog).getByText('Weekly off: 3')).toBeInTheDocument();
    expect(within(dialog).getByText('No default shift: 2')).toBeInTheDocument();
    expect(api.last('POST', '/staff/shifts/generate')!.body).toEqual({
      fromDate: today,
      toDate: day(6),
      skipHolidays: true,
    });
  });

  it('publishes the week', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/shifts/publish': ok({ published: 1 }) });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Publish week (1)' }));
    const dialog = await screen.findByRole('dialog', { name: 'Publish week' });
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(await screen.findByText('1 shift published.')).toBeInTheDocument();
    expect(api.last('POST', '/staff/shifts/publish')!.body).toEqual({ fromDate: ws, toDate: day(6) });
  });

  it('copies the week to the next one as drafts and moves there', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/shifts': ok({ created: 3, items: [] }) });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Copy to next week' }));
    const dialog = await screen.findByRole('dialog', { name: 'Copy to next week' });
    await user.click(within(dialog).getByRole('button', { name: 'Copy shifts' }));
    await waitFor(() => expect(api.last('POST', '/staff/shifts')).toBeTruthy());
    const body = api.last('POST', '/staff/shifts')!.body as { shifts: { dutyDate: string }[] };
    expect(body.shifts.map(s => s.dutyDate)).toEqual([day(7), day(9), day(8)]);
    await waitFor(() => {
      const urls = api.fn.mock.calls.map(c => new URL(String(c[0])));
      expect(
        urls.some(u => u.pathname.endsWith('/staff/shifts') && u.searchParams.get('fromDate') === day(7)),
      ).toBe(true);
    });
  });
});
