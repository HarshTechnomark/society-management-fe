import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  helpRaw,
  pageOf,
  staffRaw,
  STAFF_ADMIN,
  STAFF_STANDARD,
  summaryRaw,
  visitRaw,
} from '@/test/staffFixtures';
import { addDaysIST, monthIST, todayIST } from '../roster/time';
import { AttendanceTab } from './AttendanceTab';
import { ExportAttendanceDialog } from './ExportAttendanceDialog';
import { visitTimesProblem } from './VisitDialogs';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const yesterday = addDaysIST(todayIST(), -1);
const visits = () => [
  visitRaw(),
  visitRaw({
    id: 88013,
    personType: 'HELP',
    personId: 701,
    name: 'Sunita Pawar',
    workDate: yesterday,
    inAt: `${yesterday}T02:30:00.000Z`,
    outAt: `${yesterday}T02:30:00.000Z`,
    inMethod: 'GUARD_QR',
    outMethod: 'AUTO_CLOSE',
    shift: null,
    lateMinutes: null,
    isLate: false,
    workedMinutes: 0,
    missingExit: true,
    version: 3,
  }),
];
const routes = (extra: Parameters<typeof mockApi>[0] = {}) =>
  mockApi({
    'GET /staff/attendance/summary': ok(summaryRaw()),
    'GET /staff/attendance': ok(visits(), 'OK', pageOf(2)),
    'GET /staff': ok([staffRaw()], 'OK', pageOf(1)),
    'GET /domestic-help': ok([helpRaw()], 'OK', pageOf(1)),
    ...extra,
  });
const renderTab = () =>
  render(
    <ToastProvider>
      <AttendanceTab />
    </ToastProvider>,
  );
const row = (text: string) => screen.getByText(text).closest('tr')!;
const openVisits = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(await screen.findByRole('button', { name: 'Visits register' }));
  return screen.findByText('Sunita Pawar');
};

describe('Visit time rules (BR-20-40)', () => {
  it('needs in before out, out not in the future, at most 24 hours', () => {
    const now = Date.parse('2026-11-10T12:00:00Z');
    expect(visitTimesProblem('2026-11-10T03:00:00Z', '2026-11-10T11:00:00Z', now)).toEqual({});
    expect(visitTimesProblem('2026-11-10T03:00:00Z', '2026-11-10T02:00:00Z', now).outAt).toMatch(/after/);
    expect(visitTimesProblem('2026-11-10T03:00:00Z', '2026-11-10T13:00:00Z', now).outAt).toMatch(/future/);
    expect(visitTimesProblem('2026-11-08T03:00:00Z', '2026-11-09T04:00:00Z', now).outAt).toMatch(/24 hours/);
    expect(visitTimesProblem('2026-08-01T03:00:00Z', null, now).inAt).toMatch(/62 days/);
  });
});

describe('Admin staff Attendance tab (11.1, 8.17)', () => {
  it('shows the monthly summary with totals, late, absent and missing exits', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    renderTab();
    expect(await screen.findByText('Ramesh Yadav')).toBeInTheDocument();
    expect(screen.getByTestId('summary-totals')).toHaveTextContent(
      '1 staff · 26 scheduled · 23 present · 1 absent · 1 on leave · 1 upcoming',
    );
    expect(screen.getByTestId('summary-totals')).toHaveTextContent('more than 10 minutes');
    const r = row('Ramesh Yadav');
    expect(within(r).getByText('185h 35m')).toBeInTheDocument();
    expect(within(r).getByText('+1h 35m extra')).toBeInTheDocument();
    expect(within(r).getByText('1.0 days')).toBeInTheDocument();
    const url = new URL(String(api.fn.mock.calls[0]![0]));
    expect(url.searchParams.get('month')).toBe(monthIST());

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('Employer'), 'AGENCY');
    await waitFor(() =>
      expect(
        api.fn.mock.calls.some(c => new URL(String(c[0])).searchParams.get('employerType') === 'AGENCY'),
      ).toBe(true),
    );
  });

  it('lists visits with late chips, missing exits and the daily register filter', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    const user = userEvent.setup();
    renderTab();
    await openVisits(user);
    const ramesh = row('Ramesh Yadav');
    expect(within(ramesh).getByText('25m late')).toBeInTheDocument();
    expect(within(ramesh).getByText('09:25')).toBeInTheDocument();
    expect(within(ramesh).getByText('Self check-in')).toBeInTheDocument();
    expect(within(ramesh).getByText('General 09:00')).toBeInTheDocument();
    const sunita = row('Sunita Pawar');
    expect(within(sunita).getByText('Missing exit')).toBeInTheDocument();
    expect(within(sunita).getByText('Auto-closed')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Today' }));
    await user.click(screen.getByLabelText('Missing exits only'));
    await waitFor(() => {
      const u = new URL(String(api.fn.mock.calls.at(-1)![0]));
      expect(u.pathname).toMatch(/\/staff\/attendance$/);
      expect(u.searchParams.get('fromDate')).toBe(todayIST());
      expect(u.searchParams.get('toDate')).toBe(todayIST());
      expect(u.searchParams.get('missingExit')).toBe('true');
    });
  });

  it('refuses a range longer than 62 days without asking the API', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes();
    const user = userEvent.setup();
    renderTab();
    await openVisits(user);
    const before = api.calls.length;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: addDaysIST(todayIST(), -70) } });
    expect(await screen.findByText('Pick at most 62 days.')).toBeInTheDocument();
    expect(api.calls.slice(before).some(c => c.path === '/staff/attendance')).toBe(false);
  });

  it('adds a manual visit for a help in India time', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/attendance/visits': ok(visitRaw({ id: 88020 })) });
    const user = userEvent.setup();
    renderTab();
    await openVisits(user);
    await user.click(screen.getByRole('button', { name: 'Add visit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add visit' });
    await user.click(within(dialog).getByRole('button', { name: 'Domestic help' }));
    await within(dialog).findByRole('option', { name: 'Sunita Pawar · Cook' });
    await user.selectOptions(within(dialog).getByLabelText(/Domestic help/, { selector: 'select' }), '701');
    fireEvent.change(within(dialog).getByLabelText(/Time in/), { target: { value: `${yesterday}T08:00` } });
    fireEvent.change(within(dialog).getByLabelText(/Time out/), { target: { value: `${yesterday}T09:15` } });
    await user.click(within(dialog).getByRole('button', { name: 'Add visit' }));
    expect(await within(dialog).findByText('Enter at least 5 characters.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Gate tablet was down');
    await user.click(within(dialog).getByRole('button', { name: 'Add visit' }));
    await waitFor(() => expect(api.last('POST', '/staff/attendance/visits')).toBeTruthy());
    expect(api.last('POST', '/staff/attendance/visits')!.body).toEqual({
      personType: 'HELP',
      personId: 701,
      inAt: `${yesterday}T02:30:00.000Z`,
      outAt: `${yesterday}T03:45:00.000Z`,
      reason: 'Gate tablet was down',
    });
    expect(await screen.findByText('Visit added.')).toBeInTheDocument();
  });

  it('corrects a missing exit with the version and shows VISIT_OVERLAP in words', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({
      'PATCH /staff/attendance/visits/88013': [err(409, 'VISIT_OVERLAP'), ok(visitRaw({ id: 88013 }))],
    });
    const user = userEvent.setup();
    renderTab();
    await openVisits(user);
    await user.click(screen.getByRole('button', { name: /^Correct visit of Sunita Pawar/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct visit · Sunita Pawar' });
    expect(within(dialog).getByLabelText(/Time in/)).toHaveValue(`${yesterday}T08:00`);
    expect(within(dialog).getByLabelText(/Time out/)).toHaveValue('');
    fireEvent.change(within(dialog).getByLabelText(/Time out/), { target: { value: `${yesterday}T10:00` } });
    await user.type(within(dialog).getByLabelText(/Reason/), 'Left by the back gate');
    await user.click(within(dialog).getByRole('button', { name: 'Save correction' }));
    expect(await within(dialog).findByText('This visit overlaps another visit.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save correction' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.last('PATCH', '/staff/attendance/visits/88013')!.body).toEqual({
      outAt: `${yesterday}T04:30:00.000Z`,
      reason: 'Left by the back gate',
      version: 3,
    });
  });

  it('voids a visit with a reason', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/attendance/visits/88012/void': ok(visitRaw({ voided: true })) });
    const user = userEvent.setup();
    renderTab();
    await openVisits(user);
    await user.click(screen.getByRole('button', { name: /^Void visit of Ramesh Yadav/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Void the visit of Ramesh Yadav?' });
    await user.type(within(dialog).getByLabelText(/Reason/), 'Duplicate entry');
    await user.click(within(dialog).getByRole('button', { name: 'Void visit' }));
    await waitFor(() => expect(api.last('POST', '/staff/attendance/visits/88012/void')).toBeTruthy());
    expect(api.last('POST', '/staff/attendance/visits/88012/void')!.body).toEqual({
      reason: 'Duplicate entry',
      version: 2,
    });
  });

  it('hides writes without staff.attendance.edit and Export without the plan key', async () => {
    signInAs(
      ['staff.attendance.view', 'staff.attendance.export'],
      STAFF_STANDARD.filter(f => f !== 'staff.payroll_ready_export'),
    );
    routes();
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('Ramesh Yadav');
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    await openVisits(user);
    expect(screen.queryByRole('button', { name: 'Add visit' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Correct visit/ })).not.toBeInTheDocument();
  });

  it('exports the month from the tab', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = routes({ 'POST /staff/attendance/exports': ok({ jobId: 'job-7' }) });
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('Ramesh Yadav');
    await user.click(screen.getByRole('button', { name: 'Export' }));
    const dialog = await screen.findByRole('dialog', { name: 'Export attendance' });
    await user.selectOptions(within(dialog).getByLabelText('File type'), 'CSV');
    await user.click(within(dialog).getByLabelText(/include every visit/));
    await user.click(within(dialog).getByRole('button', { name: 'Export' }));
    await waitFor(() => expect(api.last('POST', '/staff/attendance/exports')).toBeTruthy());
    expect(api.last('POST', '/staff/attendance/exports')!.body).toEqual({
      month: monthIST(),
      format: 'CSV',
      includeVisits: true,
    });
    expect(await screen.findByText(/You will get a notification when the file is ready/)).toBeInTheDocument();
  });
});

describe('Export attendance dialog (page head action)', () => {
  it('starts with the given month and explains the rate limit', async () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    const api = mockApi({ 'POST /staff/attendance/exports': err(429, 'RATE_LIMITED') });
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ExportAttendanceDialog open month="2026-10" onClose={onClose} />
      </ToastProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Export attendance' });
    expect(within(dialog).getByLabelText(/Month/)).toHaveValue('2026-10');
    await user.click(within(dialog).getByRole('button', { name: 'Export' }));
    expect(
      await within(dialog).findByText('Too many tries. Wait a moment and try again.'),
    ).toBeInTheDocument();
    expect(api.last('POST', '/staff/attendance/exports')!.body).toMatchObject({
      month: '2026-10',
      format: 'XLSX',
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it('renders nothing while closed', () => {
    signInAs(STAFF_ADMIN, STAFF_STANDARD);
    render(<ExportAttendanceDialog open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
