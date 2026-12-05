import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { leaveRaw, pageOf, staffRaw, STAFF_ADMIN, STAFF_STANDARD } from '@/test/staffFixtures';
import { affectedText } from '../format';
import { addDaysIST, todayIST } from '../roster/time';
import { leaveDaysOf, leaveProblem } from './LeaveDialogs';
import { LeaveTab } from './LeaveTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const today = todayIST();
const approved = () =>
  leaveRaw({
    id: 6102,
    name: 'Anil Kumar',
    personId: 302,
    leaveType: 'SICK',
    leaveFrom: addDaysIST(today, 3),
    leaveTo: addDaysIST(today, 3),
    isHalfDay: true,
    leaveDays: '0.5',
    leaveStatus: 'APPROVED',
    requestedVia: 'ADMIN',
    requestedByName: 'Priya Sharma',
    decidedByName: 'Priya Sharma',
    affectedShifts: 0,
    version: 2,
  });
const routes = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /staff/leave': ok([leaveRaw(), approved()], 'OK', pageOf(2)),
    'GET /staff': ok([staffRaw()], 'OK', pageOf(1)),
    ...extra,
  });
const renderTab = () =>
  render(
    <ToastProvider>
      <LeaveTab />
    </ToastProvider>,
  );
const lastQuery = (api: ReturnType<typeof mockApi>) =>
  new URL(
    String(
      [...api.fn.mock.calls].reverse().find(c => new URL(String(c[0])).pathname.endsWith('/staff/leave'))![0],
    ),
  ).searchParams;

describe('Leave rules (BR-20-41)', () => {
  it('checks the range, the 31-day look-back and half days', () => {
    expect(leaveProblem('2026-11-05', '2026-11-06', false, '2026-11-01')).toEqual({});
    expect(leaveProblem('2026-11-06', '2026-11-05', false, '2026-11-01').toDate).toMatch(/on or after/);
    expect(leaveProblem('2026-11-01', '2026-12-31', false, '2026-11-01').toDate).toMatch(/60 days/);
    expect(leaveProblem('2026-11-01', '2026-12-30', false, '2026-11-01')).toEqual({});
    expect(leaveProblem('2026-09-01', '2026-09-02', false, '2026-11-01').fromDate).toMatch(/31 days ago/);
    expect(leaveProblem('2026-11-05', '2026-11-06', true, '2026-11-01').isHalfDay).toMatch(/one day/);
    expect(leaveDaysOf('2026-11-05', '2026-11-06', false)).toBe(2);
    expect(leaveDaysOf('2026-11-05', '2026-11-05', true)).toBe(0.5);
  });

  it('words the shift line by status (pending would move, decided affected)', () => {
    expect(affectedText('PENDING', 2)).toBe('Would move 2 shifts');
    expect(affectedText('PENDING', 1)).toBe('Would move 1 shift');
    expect(affectedText('PENDING', 0)).toBe('No shifts to move');
    expect(affectedText('APPROVED', 1)).toBe('1 shift affected');
    expect(affectedText('APPROVED', 0)).toBe('No shifts affected');
  });
});

describe('Admin staff Leave tab (11.1, 8.18, 6.5)', () => {
  it('shows pending leave cards with dates, days and affected shifts', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    renderTab();
    const card = await screen.findByTestId('leave-6101');
    expect(within(card).getByText('Ramesh Yadav')).toBeInTheDocument();
    expect(within(card).getByText('Casual')).toBeInTheDocument();
    expect(within(card).getByText('Pending')).toBeInTheDocument();
    expect(within(card).getByText(/5 Nov 2026 to 6 Nov 2026 · 2.0 days/)).toBeInTheDocument();
    expect(within(card).getByText('Would move 2 shifts')).toBeInTheDocument();
    expect(within(card).getByText(/Asked by Ramesh Yadav via staff app/)).toBeInTheDocument();
    expect(within(screen.getByTestId('leave-6102')).getByText(/\(half day\) · 0.5 days/)).toBeInTheDocument();
    expect(lastQuery(api).get('leaveStatus')).toBe('PENDING');
    expect(lastQuery(api).get('personType')).toBe('STAFF');

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(lastQuery(api).get('leaveStatus')).toBeNull());
    await user.click(screen.getByRole('button', { name: 'Help absences' }));
    await waitFor(() => expect(lastQuery(api).get('personType')).toBe('HELP'));
  });

  it('approves with an optional note and the version', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/leave/6101/approve': ok(leaveRaw({ leaveStatus: 'APPROVED' })) });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Approve leave of Ramesh Yadav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve leave of Ramesh Yadav?' });
    expect(within(dialog).getByText(/2 shifts on these days will be marked on leave/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(api.last('POST', '/staff/leave/6101/approve')).toBeTruthy());
    expect(api.last('POST', '/staff/leave/6101/approve')!.body).toEqual({ version: 1 });
    expect(await screen.findByText('Leave approved.')).toBeInTheDocument();
  });

  it('shows the maker-checker refusal in words', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    routes({ 'POST /staff/leave/6101/approve': err(409, 'MAKER_CHECKER_VIOLATION') });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Approve leave of Ramesh Yadav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve leave of Ramesh Yadav?' });
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByText('Someone else must approve this.')).toBeInTheDocument();
  });

  it('hides Approve and Reject from the admin who asked for the leave (BR-20-42)', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    mockApi({
      'GET /staff/leave': ok(
        [
          leaveRaw({ requestedVia: 'ADMIN', requestedByName: 'Rajesh Kulkarni', requestedByUserId: 101 }),
          leaveRaw({ id: 6103, name: 'Anil Kumar', requestedByUserId: 302 }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    renderTab();
    const mine = await screen.findByTestId('leave-6101');
    expect(within(mine).queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(within(mine).queryByRole('button', { name: /Reject/ })).not.toBeInTheDocument();
    expect(within(mine).getByText(/another admin decides it/)).toBeInTheDocument();
    expect(within(mine).getByRole('button', { name: 'Cancel leave of Ramesh Yadav' })).toBeInTheDocument();
    const other = screen.getByTestId('leave-6103');
    expect(within(other).getByRole('button', { name: 'Approve leave of Anil Kumar' })).toBeInTheDocument();
  });

  it('hides Approve and Reject from the staff member whose leave it is', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    mockApi({
      'GET /staff/leave': ok(
        [
          leaveRaw({ requestedByUserId: 302, staffUserId: 101 }),
          leaveRaw({ id: 6103, name: 'Anil Kumar', requestedByUserId: 302, staffUserId: null }),
        ],
        'OK',
        pageOf(2),
      ),
    });
    renderTab();
    const own = await screen.findByTestId('leave-6101');
    expect(within(own).queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    expect(within(own).queryByRole('button', { name: /Reject/ })).not.toBeInTheDocument();
    expect(within(own).getByText('This is your own leave; another admin decides it.')).toBeInTheDocument();
    const other = screen.getByTestId('leave-6103');
    expect(within(other).getByRole('button', { name: 'Approve leave of Anil Kumar' })).toBeInTheDocument();
    expect(within(other).getByRole('button', { name: 'Reject leave of Anil Kumar' })).toBeInTheDocument();
  });

  it('rejects only with a note of 5 characters or more', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/leave/6101/reject': ok(leaveRaw({ leaveStatus: 'REJECTED' })) });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Reject leave of Ramesh Yadav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Reject leave of Ramesh Yadav?' });
    await user.type(within(dialog).getByLabelText(/Note/), 'No');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    expect(await within(dialog).findByText('Enter at least 5 characters.')).toBeInTheDocument();
    expect(api.last('POST', '/staff/leave/6101/reject')).toBeUndefined();
    await user.type(within(dialog).getByLabelText(/Note/), ' cover available');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => expect(api.last('POST', '/staff/leave/6101/reject')).toBeTruthy());
    expect(api.last('POST', '/staff/leave/6101/reject')!.body).toEqual({
      note: 'No cover available',
      version: 1,
    });
  });

  it('cancels an approved leave with a reason', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/leave/6102/cancel': ok(approved()) });
    const user = userEvent.setup();
    renderTab();
    const card = await screen.findByTestId('leave-6102');
    expect(within(card).queryByRole('button', { name: /Approve/ })).not.toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: 'Cancel leave of Anil Kumar' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel the leave of Anil Kumar?' });
    expect(within(dialog).getByText(/Shifts from now on go back to the roster/)).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Recovered early');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel leave' }));
    await waitFor(() => expect(api.last('POST', '/staff/leave/6102/cancel')).toBeTruthy());
    expect(api.last('POST', '/staff/leave/6102/cancel')!.body).toEqual({
      reason: 'Recovered early',
      version: 2,
    });
  });

  it('adds leave approved at once', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/leave': ok(leaveRaw({ leaveStatus: 'APPROVED' })) });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Add leave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add leave' });
    await within(dialog).findByRole('option', { name: 'Ramesh Yadav · Plumber' });
    await user.selectOptions(within(dialog).getByLabelText(/Staff member/), '301');
    await user.selectOptions(within(dialog).getByLabelText('Leave type'), 'SICK');
    const from = addDaysIST(today, 2);
    fireEvent.change(within(dialog).getByLabelText(/First day/), { target: { value: from } });
    fireEvent.change(within(dialog).getByLabelText(/Last day/), { target: { value: addDaysIST(today, 4) } });
    expect(within(dialog).getByText('3 days of leave.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Half day')).toBeDisabled();
    await user.click(within(dialog).getByLabelText(/Approve now/));
    await user.click(within(dialog).getByRole('button', { name: 'Add leave' }));
    await waitFor(() => expect(api.last('POST', '/staff/leave')).toBeTruthy());
    expect(api.last('POST', '/staff/leave')!.body).toEqual({
      staffId: 301,
      leaveType: 'SICK',
      fromDate: from,
      toDate: addDaysIST(today, 4),
      isHalfDay: false,
      reason: null,
      approveNow: true,
    });
    expect(await screen.findByText('Leave added and approved.')).toBeInTheDocument();
  });

  it('shows LEAVE_OVERLAP from the API in the form', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    routes({ 'POST /staff/leave': err(409, 'LEAVE_OVERLAP') });
    const user = userEvent.setup();
    renderTab();
    await user.click(await screen.findByRole('button', { name: 'Add leave' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add leave' });
    await within(dialog).findByRole('option', { name: 'Ramesh Yadav · Plumber' });
    await user.selectOptions(within(dialog).getByLabelText(/Staff member/), '301');
    await user.click(within(dialog).getByRole('button', { name: 'Add leave' }));
    expect(await within(dialog).findByText('This overlaps another leave or absence.')).toBeInTheDocument();
  });

  it('is read-only without staff.attendance.edit and shows the empty state', async () => {
    signInAs(['staff.attendance.view'], STAFF_STANDARD);
    mockApi({ 'GET /staff/leave': ok([], 'OK', pageOf(0)) });
    renderTab();
    expect(await screen.findByText('No leave waiting for a decision')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add leave' })).not.toBeInTheDocument();
  });
});
