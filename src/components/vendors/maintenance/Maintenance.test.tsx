import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { mapSchedule } from '@/services/vendorsMappers';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  VENDORS_ADMIN,
  VENDORS_PREMIUM,
  assetRaw,
  pageOf,
  scheduleRaw,
  workOrderRaw,
} from '@/test/vendorsFixtures';
import { MaintenanceTab, calendarEntries, monthGrid, monthRange, shiftMonth } from './MaintenanceTab';
import {
  emptyScheduleForm,
  occurrences,
  occurrencesIn,
  scheduleBody,
  scheduleFormErrors,
  scheduleFormOf,
} from './scheduleForm';

vi.mock('next/navigation', () => navigationMock());
// Long user-event flows; the default 5 s is too short when the whole suite runs in parallel.
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-10T06:00:00.000Z'));
});
afterEach(() => vi.useRealTimers());

type Routes = Parameters<typeof mockApi>[0];
const PREVIEW = {
  occurrences: ['2026-12-05', '2027-01-05', '2027-02-05'],
  meterTarget: null,
};
const base = (extra: Routes = {}): Routes => ({
  'GET /maintenance-schedules': ok([scheduleRaw({ nextDueDate: '2026-11-05' })], 'OK', pageOf(1)),
  'GET /work-orders': ok(
    [workOrderRaw({ dueAt: '2026-11-20T12:00:00.000Z', status: 'ASSIGNED' })],
    'OK',
    pageOf(1),
  ),
  'GET /maintenance-schedules/61': ok(scheduleRaw()),
  'GET /maintenance-schedules/61/preview': ok(PREVIEW),
  'GET /assets': ok([assetRaw({ status: 'ACTIVE' })], 'OK', pageOf(1)),
  'GET /vendors/options': ok([]),
  'GET /staff': ok(
    [{ id: 301, name: 'Imran Shaikh', category: 'TECHNICIAN', status: 'ACTIVE' }],
    'OK',
    pageOf(1),
  ),
  'GET /utility-meters': ok([], 'OK', pageOf(0)),
  ...extra,
});
function show(extra: Routes = {}, perms = VENDORS_ADMIN, features = VENDORS_PREMIUM) {
  signInAs(perms, features);
  const api = mockApi(base(extra));
  render(
    <ToastProvider>
      <MaintenanceTab />
    </ToastProvider>,
  );
  return api;
}

describe('recurrence (BR-21-53)', () => {
  const r = { frequency: 'MONTHLY' as const, intervalCount: 1, dayOfMonth: 5, startDate: '2026-04-05' };
  it('lists monthly dates from a day on', () => {
    expect(occurrences(r, '2026-11-02', 3)).toEqual(['2026-11-05', '2026-12-05', '2027-01-05']);
  });
  it('clamps day 31 to the month end and honours the end date', () => {
    expect(
      occurrences({ ...r, dayOfMonth: 31, startDate: '2027-01-01', endDate: '2027-04-15' }, '2027-01-01'),
    ).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
  });
  it('steps quarterly and weekly', () => {
    expect(occurrences({ ...r, frequency: 'QUARTERLY', intervalCount: 2 }, '2026-04-01', 3)).toEqual([
      '2026-04-05',
      '2026-10-05',
      '2027-04-05',
    ]);
    // 2026-11-04 is a Wednesday; weekday 1 = Monday.
    expect(
      occurrences(
        { frequency: 'WEEKLY', intervalCount: 2, weekday: 1, startDate: '2026-11-04' },
        '2026-11-04',
        3,
      ),
    ).toEqual(['2026-11-09', '2026-11-23', '2026-12-07']);
    expect(
      occurrences({ frequency: 'DAILY', intervalCount: 3, startDate: '2026-11-01' }, '2026-11-05', 2),
    ).toEqual(['2026-11-07', '2026-11-10']);
  });
  it('gives nothing for settings that do not fit', () => {
    expect(occurrences({ ...r, dayOfMonth: null }, '2026-11-01')).toEqual([]);
    expect(occurrences({ ...r, intervalCount: 13 }, '2026-11-01')).toEqual([]);
    expect(
      occurrences({ frequency: 'WEEKLY', intervalCount: 1, startDate: '2026-11-01' }, '2026-11-01'),
    ).toEqual([]);
  });
  it('puts only active calendar schedules on the calendar, from the next due date', () => {
    const s = mapSchedule(scheduleRaw({ nextDueDate: '2026-12-05' }));
    expect(occurrencesIn(s, '2026-11-01', '2026-11-30')).toEqual([]);
    expect(occurrencesIn(s, '2026-12-01', '2026-12-31')).toEqual(['2026-12-05']);
    expect(occurrencesIn({ ...s, status: 'PAUSED' }, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(occurrencesIn({ ...s, triggerType: 'METER' }, '2026-12-01', '2026-12-31')).toEqual([]);
  });
});

describe('calendar helpers', () => {
  it('builds month ranges and grids (Monday first)', () => {
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    const grid = monthGrid('2026-11');
    // 1 November 2026 is a Sunday.
    expect(grid[0]).toEqual([null, null, null, null, null, null, '2026-11-01']);
    expect(grid.at(-1)?.[0]).toBe('2026-11-30');
  });
  it('places work orders on their India date', () => {
    const map = calendarEntries(
      [],
      [{ ...workOrderRawMapped(), dueAt: '2026-11-20T19:00:00.000Z' }],
      '2026-11',
    );
    expect([...map.keys()]).toEqual(['2026-11-21']);
  });
});
function workOrderRawMapped() {
  return {
    id: 1,
    workOrderNo: 'WO/1',
    title: 'x',
    source: 'ADHOC' as const,
    workType: 'OTHER' as const,
    priority: 'P3' as const,
    status: 'OPEN' as const,
    isOverdue: false,
    dueAt: '',
    asset: null,
    locationLabel: null,
    assignee: null,
    slaBreached: false,
  };
}

describe('schedule form', () => {
  const caps = { meterTrigger: true, checklists: true };
  it('checks the target, recurrence, meter trigger and assignee', () => {
    const f = { ...emptyScheduleForm(), title: 'DG service', dayOfMonth: '0' };
    expect(scheduleFormErrors(f, caps, true)).toMatchObject({
      assetId: 'Choose an asset.',
      dayOfMonth: 'Enter a day from 1 to 31.',
    });
    const meter = {
      ...f,
      assetId: 5,
      dayOfMonth: '5',
      triggerType: 'METER' as const,
      meterInterval: '250',
      earlyWarning: '300',
    };
    expect(scheduleFormErrors(meter, caps, true)).toEqual({
      meterId: 'Choose the meter.',
      earlyWarningMilli: 'Enter 0 up to the interval.',
    });
    expect(
      scheduleFormErrors(
        { ...meter, meterId: 7, earlyWarning: '20' },
        { ...caps, meterTrigger: false },
        true,
      ),
    ).toEqual({
      triggerType: 'Meter-based plans are not in your plan.',
    });
    expect(
      scheduleFormErrors({ ...f, assetId: 5, dayOfMonth: '5', assigneeType: 'VENDOR' }, caps, true)
        .assigneeVendorId,
    ).toBe('Choose the vendor.');
  });
  it('builds the body for a meter plan in milli-units', () => {
    const body = scheduleBody(
      {
        ...emptyScheduleForm(502),
        title: 'DG service every 250 h',
        triggerType: 'METER',
        meterId: 9,
        meterInterval: '250',
        earlyWarning: '20',
        lastServiceMeter: '4820',
        checklistTemplateId: '12',
      },
      caps,
    );
    expect(body).toMatchObject({
      assetId: 502,
      triggerType: 'METER',
      frequency: null,
      dayOfMonth: null,
      meterId: 9,
      meterIntervalMilli: 250000,
      earlyWarningMilli: 20000,
      lastServiceMeterMilli: 4820000,
      checklistTemplateId: 12,
    });
    const plain = scheduleBody(
      { ...emptyScheduleForm(502), title: 'x' },
      { meterTrigger: false, checklists: false },
    );
    expect(plain).not.toHaveProperty('meterId');
    expect(plain).not.toHaveProperty('checklistTemplateId');
  });
  it('reads a saved schedule back', () => {
    expect(scheduleFormOf(mapSchedule(scheduleRaw()))).toMatchObject({
      assetId: 502,
      frequency: 'MONTHLY',
      dayOfMonth: '5',
      assigneeType: 'VENDOR',
      assigneeVendorId: 31,
      checklistTemplateId: '12',
      photoRequired: true,
    });
  });
});

describe('Maintenance tab (S10)', () => {
  it('shows the month calendar and the schedules table', async () => {
    show();
    expect(await screen.findByTestId('calendar-month')).toHaveTextContent('November 2026');
    const table = await screen.findByRole('table', { name: 'Maintenance schedules' });
    const row = within(table).getAllByRole('row')[1]!;
    expect(row).toHaveTextContent('Monthly lift servicing');
    expect(row).toHaveTextContent('LIFT-002 · Lift 2, Tower A');
    expect(row).toHaveTextContent('Every 1 month on day 5');
    expect(row).toHaveTextContent('Shree Ganesh Lift Services Pvt Ltd');
    const cal = screen.getByRole('region', { name: 'Maintenance calendar' });
    await waitFor(() =>
      expect(cal.querySelector('[data-date="2026-11-20"]')).toHaveTextContent('WO/2026-27/000120'),
    );
    // Next due 5 Nov: not generated yet, so it shows on day 5; nothing earlier.
    expect(cal.querySelector('[data-date="2026-11-05"]')).toHaveTextContent('Monthly lift servicing');
    expect(cal.querySelector('[data-date="2026-11-04"]')).not.toHaveTextContent('Monthly lift servicing');
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await waitFor(() =>
      expect(cal.querySelector('[data-date="2026-12-05"]')).toHaveTextContent('Monthly lift servicing'),
    );
  });

  it('shows the empty state and the plan prompt', async () => {
    show({ 'GET /maintenance-schedules': ok([], 'OK', pageOf(0)) });
    expect(
      await screen.findByText('Plan the monthly lift service, DG service and fire system checks.'),
    ).toBeInTheDocument();
    resetAll();
    document.body.innerHTML = '';
    show({ 'GET /maintenance-schedules': err(402, 'FEATURE_NOT_IN_PLAN') });
    expect((await screen.findAllByText('Not available in your plan')).length).toBeGreaterThan(0);
  });

  it('opens `?open=` with the server preview, then pauses with a reason', async () => {
    search.current = new URLSearchParams('tab=maintenance&open=61');
    const api = show({
      'POST /maintenance-schedules/61/status': ok({ id: 61, status: 'PAUSED', version: 4 }),
    });
    const drawer = await screen.findByRole('dialog', { name: 'Monthly lift servicing' });
    const next = await within(drawer).findByRole('region', { name: 'Next dates' });
    expect(next).toHaveTextContent('5 Dec 2026');
    expect(next).toHaveTextContent('5 Feb 2027');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Pause' }));
    const ask = await screen.findByRole('dialog', { name: 'Pause this schedule?' });
    await userEvent.type(within(ask).getByLabelText(/Reason/), 'Lift under repair');
    await userEvent.click(within(ask).getByRole('button', { name: 'Pause' }));
    await waitFor(() =>
      expect(api.last('POST', '/maintenance-schedules/61/status')?.body).toEqual({
        status: 'PAUSED',
        reason: 'Lift under repair',
        version: 3,
      }),
    );
  });

  it('adds a schedule with a live preview of the next dates', async () => {
    const api = show({
      'POST /maintenance-schedules': ok({
        id: 62,
        title: 'Fire pump test',
        nextDueDate: '2026-11-15',
        preview: [],
        version: 1,
      }),
      'GET /maintenance-schedules/62': ok(scheduleRaw({ id: 62, title: 'Fire pump test' })),
      'GET /maintenance-schedules/62/preview': ok(PREVIEW),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'New schedule' }));
    const drawer = await screen.findByRole('dialog', { name: 'New maintenance schedule' });
    await userEvent.type(within(drawer).getByLabelText(/^Title/), 'Fire pump test');
    await userEvent.selectOptions(within(drawer).getByRole('combobox', { name: /^Asset/ }), '502');
    const day = within(drawer).getByLabelText('Day of month');
    await userEvent.clear(day);
    await userEvent.type(day, '15');
    expect(within(drawer).getByTestId('recurrence-line')).toHaveTextContent('Every 1 month on day 15');
    expect(within(drawer).getByRole('region', { name: 'Next dates' })).toHaveTextContent('15 Nov 2026');
    expect(within(drawer).getByRole('region', { name: 'Next dates' })).toHaveTextContent('15 Dec 2026');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Add schedule' }));
    await waitFor(() => expect(api.last('POST', '/maintenance-schedules')).toBeDefined());
    expect(api.last('POST', '/maintenance-schedules')?.body).toMatchObject({
      title: 'Fire pump test',
      assetId: 502,
      triggerType: 'CALENDAR',
      frequency: 'MONTHLY',
      dayOfMonth: 15,
      startDate: '2026-11-10',
      leadDays: 3,
      graceDays: 7,
      priority: 'P3',
      photoRequired: true,
    });
    expect(await screen.findByRole('dialog', { name: 'Fire pump test' })).toBeInTheDocument();
  });

  it('offers only the calendar trigger without the meter plan key and hides New schedule without create', async () => {
    show(
      {},
      VENDORS_ADMIN,
      VENDORS_PREMIUM.filter(k => k !== 'assets.meter_based_pm_plans'),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'New schedule' }));
    const drawer = await screen.findByRole('dialog', { name: 'New maintenance schedule' });
    expect(
      within(within(drawer).getByLabelText(/^Trigger/))
        .getAllByRole('option')
        .map(o => o.textContent),
    ).toEqual(['By calendar']);
    cleanup();
    resetAll();
    show({}, ['vendors.assets.view']);
    await screen.findByRole('table', { name: 'Maintenance schedules' });
    expect(screen.queryByRole('button', { name: 'New schedule' })).toBeNull();
  });
});
