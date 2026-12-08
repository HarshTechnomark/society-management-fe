import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_PREMIUM,
  REPORTS_TREASURER,
  catalogueRaw,
  definitionRaw,
  pageOf,
  scheduleRaw,
} from '@/test/reportsFixtures';
import { entitlementsStore } from '@/lib/entitlements';
import { mapSchedule } from '@/services/reportsMappers';
import type { ReportSetup } from '@/types/reports';
import { ScheduleEditorDrawer } from './ScheduleEditorDrawer';
import { SchedulesTab, pauseText, recipientsText } from './SchedulesTab';
import { nextRunsLocal, scheduleFormErrors, scheduleParams } from './scheduleRules';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const ROLES = ok(
  [
    { id: 1, key: 'treasurer', name: 'Treasurer', scope: 'society' },
    { id: 2, key: 'chairman', name: 'Chairman', scope: 'society' },
  ],
  'OK',
  pageOf(2),
);
const usage = (used: number, limit: number | null) =>
  entitlementsStore.set({
    planCode: 'PREMIUM',
    status: 'ACTIVE',
    generation: 1,
    features: REPORTS_PREMIUM,
    readOnlyFeatures: [],
    flags: {},
    limits: { 'limit.scheduled_reports': { limit, used } },
  } as never);

/** A RANGE report (payments register) for the editor. */
const rangeDef = definitionRaw({
  key: 'finance.payments_register',
  name: 'Payments register',
  dateMode: 'RANGE',
  presets: ['LAST_7_DAYS', 'LAST_MONTH', 'CUSTOM'],
  defaultPreset: 'LAST_MONTH',
  exportFormats: ['CSV', 'XLSX'],
});

describe('schedule rules', () => {
  // Friday 30 Oct 2026 10:05 IST.
  const now = new Date('2026-10-30T04:35:00.000Z');

  it('previews the next runs in society time', () => {
    expect(
      nextRunsLocal({ frequency: 'WEEKLY', dayOfWeek: 1, dayOfMonth: null, timeOfDay: '09:00' }, now),
    ).toEqual(['Mon 2 Nov 2026 09:00', 'Mon 9 Nov 2026 09:00', 'Mon 16 Nov 2026 09:00']);
    expect(
      nextRunsLocal({ frequency: 'DAILY', dayOfWeek: null, dayOfMonth: null, timeOfDay: '10:00' }, now)[0],
    ).toBe('Sat 31 Oct 2026 10:00');
    expect(
      nextRunsLocal({ frequency: 'DAILY', dayOfWeek: null, dayOfMonth: null, timeOfDay: '10:10' }, now)[0],
    ).toBe('Fri 30 Oct 2026 10:10');
    expect(
      nextRunsLocal({ frequency: 'MONTHLY', dayOfWeek: null, dayOfMonth: 1, timeOfDay: '07:30' }, now),
    ).toEqual(['Sun 1 Nov 2026 07:30', 'Tue 1 Dec 2026 07:30', 'Fri 1 Jan 2027 07:30']);
    // 19:00 UTC on 30 Oct is already 31 Oct in India.
    expect(
      nextRunsLocal(
        { frequency: 'DAILY', dayOfWeek: null, dayOfMonth: null, timeOfDay: '06:00' },
        new Date('2026-10-30T19:00:00.000Z'),
      )[0],
    ).toBe('Sat 31 Oct 2026 06:00');
  });

  it('checks the form and keeps presets only', () => {
    const rule = { frequency: 'WEEKLY' as const, dayOfWeek: 1, dayOfMonth: null, timeOfDay: '09:03' };
    expect(scheduleFormErrors({ name: 'x', rule, preset: 'CUSTOM', recipients: 0 })).toEqual({
      name: 'Use 2 to 80 characters.',
      timeOfDay: 'Pick a time in 5 minute steps.',
      preset: 'A schedule needs a date preset, not custom dates.',
      recipients: 'Add at least one role or person.',
    });
    expect(
      scheduleFormErrors({
        name: 'Monthly',
        rule: { frequency: 'MONTHLY', dayOfWeek: null, dayOfMonth: 31, timeOfDay: '09:00' },
        preset: null,
        recipients: 21,
      }),
    ).toEqual({ dayOfMonth: 'Pick a day from 1 to 28.', recipients: 'At most 20 recipients.' });
    expect(
      scheduleParams(
        { preset: 'CUSTOM', from: '2026-10-01', to: '2026-10-20', buildingId: 3, x: null },
        'LAST_MONTH',
      ),
    ).toEqual({ buildingId: 3, preset: 'LAST_MONTH' });
  });

  it('words pause reasons and recipients', () => {
    expect(pauseText('FAILURES')).toMatch(/3 failed runs/);
    expect(pauseText('PLAN_LOST')).toBe('The plan no longer includes this report.');
    expect(recipientsText(mapSchedule(scheduleRaw()), { treasurer: 'Treasurer' })).toBe(
      'Treasurer, Arun Iyer',
    );
  });
});

describe('SchedulesTab', () => {
  const list = [
    scheduleRaw(),
    scheduleRaw({
      id: 42,
      name: 'Daily visitors',
      frequency: 'DAILY',
      dayOfWeek: null,
      timeOfDay: '07:30',
      status: 'AUTO_PAUSED',
      pauseReason: 'OWNER_LOST',
      nextRunAt: null,
      lastRunAt: '2026-10-29T02:00:00.000Z',
      lastRunStatus: 'FAILED',
      lastError: 'NO_RECIPIENTS',
    }),
    scheduleRaw({
      id: 43,
      name: 'Month pack',
      frequency: 'MONTHLY',
      dayOfWeek: null,
      dayOfMonth: 2,
      status: 'PAUSED',
      pauseReason: 'MANUAL',
      lastRunAt: '2026-10-02T03:30:00.000Z',
      lastRunStatus: 'PARTIAL',
      lastRunSkipped: 2,
    }),
  ];

  it('lists schedules with when, status, last and next run, and the usage meter', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    usage(7, 20);
    mockApi({ 'GET /roles': ROLES, 'GET /reports/schedules': ok(list, 'OK', pageOf(3)) });
    render(<SchedulesTab />);
    expect(screen.getByText('7 of 20 schedules')).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'Schedules used' })).toHaveAttribute('aria-valuenow', '7');
    const weekly = await screen.findByRole('row', { name: 'Monday defaulters' });
    expect(within(weekly).getByText('Every Monday 09:00')).toBeInTheDocument();
    expect(within(weekly).getByText('Treasurer, Arun Iyer')).toBeInTheDocument();
    expect(within(weekly).getByText('Active')).toBeInTheDocument();
    expect(within(weekly).getByText('Not run yet')).toBeInTheDocument();
    expect(within(weekly).getByText('2 Nov 2026 09:00')).toBeInTheDocument();
    expect(within(weekly).getByText(/Defaulters · PDF/)).toBeInTheDocument();
    const auto = screen.getByRole('row', { name: 'Daily visitors' });
    expect(within(auto).getByText('Auto-paused')).toBeInTheDocument();
    expect(within(auto).getByText(/lost access/)).toBeInTheDocument();
    expect(within(auto).getByText('Failed')).toBeInTheDocument();
    expect(within(auto).getByText(/No recipient can receive/)).toBeInTheDocument();
    expect(within(auto).queryByRole('button', { name: /Run .* now/ })).not.toBeInTheDocument();
    expect(within(auto).getByRole('button', { name: 'Resume Daily visitors' })).toBeInTheDocument();
    const paused = screen.getByRole('row', { name: 'Month pack' });
    expect(within(paused).getByText('Every month on the 2nd 09:00')).toBeInTheDocument();
    expect(within(paused).getByText('Partial')).toBeInTheDocument();
    expect(within(paused).getByText('2 recipients skipped')).toBeInTheDocument();
    expect(within(paused).getByText('Paused by hand.')).toBeInTheDocument();
  });

  it('pauses, resumes, runs now and deletes', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    usage(7, 20);
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/schedules': ok(list, 'OK', pageOf(3)),
      'POST /reports/schedules/41/pause': ok(scheduleRaw({ status: 'PAUSED' })),
      'POST /reports/schedules/42/resume': ok(scheduleRaw({ id: 42 })),
      'POST /reports/schedules/41/run-now': err(429, 'RATE_LIMITED'),
      'DELETE /reports/schedules/43': ok(null),
      'GET /subscription/entitlements': ok({
        planCode: 'PREMIUM',
        status: 'ACTIVE',
        generation: 2,
        features: REPORTS_PREMIUM,
        readOnlyFeatures: [],
        flags: {},
        limits: { 'limit.scheduled_reports': { limit: 20, used: 6 } },
      }),
    });
    render(<SchedulesTab />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause Monday defaulters' }));
    await waitFor(() => expect(api.last('POST', '/reports/schedules/41/pause')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Resume Daily visitors' }));
    await waitFor(() => expect(api.last('POST', '/reports/schedules/42/resume')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Run Monday defaulters now' }));
    await waitFor(() => expect(api.last('POST', '/reports/schedules/41/run-now')).toBeTruthy());
    await userEvent.click(screen.getByRole('button', { name: 'Delete Month pack' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.last('DELETE', '/reports/schedules/43')).toBeTruthy());
    // bug 13: the usage meter is read again after the delete.
    expect(await screen.findByText('6 of 20 schedules')).toBeInTheDocument();
  });

  it('blocks a new schedule when the plan limit is used up', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    usage(20, 20);
    mockApi({ 'GET /roles': ROLES, 'GET /reports/schedules': ok([], 'OK', pageOf(0)) });
    render(<SchedulesTab />);
    expect(screen.getByRole('button', { name: 'New schedule' })).toBeDisabled();
    expect(screen.getByText(/used all 20 schedules/)).toBeInTheDocument();
    expect(await screen.findByText('No scheduled reports yet')).toBeInTheDocument();
  });

  it('is read only after a downgrade and says so on a 402', async () => {
    signInAs(
      REPORTS_TREASURER,
      REPORTS_PREMIUM.filter(f => f !== 'reports.scheduled_report_emails'),
    );
    entitlementsStore.set({
      planCode: 'STANDARD',
      status: 'ACTIVE',
      generation: 1,
      features: REPORTS_PREMIUM.filter(f => f !== 'reports.scheduled_report_emails'),
      readOnlyFeatures: ['reports.scheduled_report_emails'],
      flags: {},
      limits: {},
    } as never);
    mockApi({ 'GET /roles': ROLES, 'GET /reports/schedules': ok(list, 'OK', pageOf(3)) });
    const a = render(<SchedulesTab />);
    expect(await screen.findByRole('row', { name: 'Monday defaulters' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Pause|Edit|New schedule/ })).not.toBeInTheDocument();
    expect(screen.getByText(/can see the schedules but not change them/)).toBeInTheDocument();
    a.unmount();
    mockApi({ 'GET /roles': ROLES, 'GET /reports/schedules': err(402, 'FEATURE_NOT_IN_PLAN') });
    render(<SchedulesTab />);
    expect(await screen.findByText('Scheduled reports are not in your plan')).toBeInTheDocument();
  });
});

describe('ScheduleEditorDrawer', () => {
  const setup: ReportSetup = {
    reportKey: 'finance.payments_register',
    params: { preset: 'CUSTOM', from: '2026-10-01', to: '2026-10-20', mode: 'UPI' },
    columns: ['receiptNo'],
    sortBy: 'paidAt',
    sortDir: 'DESC',
    savedReportId: 31,
  };

  it('creates a schedule from the viewer: preset instead of custom dates, weekly, roles and people', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    usage(7, 20);
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/finance.payments_register': ok(rangeDef),
      'GET /members': ok([{ id: 5, userId: 12, name: 'Arun Iyer' }], 'OK', pageOf(1)),
      'POST /reports/schedules': ok(scheduleRaw({ id: 60 })),
    });
    const onSaved = vi.fn();
    render(<ScheduleEditorDrawer open onClose={() => {}} setup={setup} onSaved={onSaved} />);
    expect(await screen.findByText('Payments register')).toBeInTheDocument();
    const range = await screen.findByLabelText('Date range');
    expect(range).toHaveValue('LAST_MONTH');
    expect(within(range).queryByRole('option', { name: 'Custom' })).not.toBeInTheDocument();
    expect(screen.getByText(/Custom dates cannot repeat/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'PDF' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Excel' }));
    await userEvent.click(screen.getByRole('button', { name: 'Wed' }));
    await userEvent.selectOptions(screen.getByLabelText('Hour'), '07');
    await userEvent.selectOptions(screen.getByLabelText('Minute'), '30');
    expect(screen.getByText(/^Next runs: Wed/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }));
    expect(await screen.findByText('Add at least one role or person.')).toBeInTheDocument();
    await userEvent.click(await screen.findByLabelText('Treasurer'));
    await userEvent.type(screen.getByLabelText('Add people'), 'Arun');
    await userEvent.click(await screen.findByRole('button', { name: 'Add Arun Iyer' }));
    expect(screen.getByRole('button', { name: 'Remove Arun Iyer' })).toBeInTheDocument();
    expect(
      screen.getByText(/2 of 20 recipients\. Recipients without access to this report are skipped\./),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/Name/)).toHaveValue('Payments register (weekly)');
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.last('POST', '/reports/schedules')?.body).toEqual({
      name: 'Payments register (weekly)',
      reportKey: 'finance.payments_register',
      params: { mode: 'UPI', preset: 'LAST_MONTH' },
      columns: ['receiptNo'],
      sortBy: 'paidAt',
      sortDir: 'DESC',
      savedReportId: 31,
      format: 'XLSX',
      frequency: 'WEEKLY',
      dayOfWeek: 3,
      timeOfDay: '07:30',
      recipients: [
        { type: 'ROLE', roleKey: 'treasurer' },
        { type: 'USER', userId: 12 },
      ],
    });
  });

  it('edits with the version, monthly day 1-28, and shows API errors on the right field', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const schedule = mapSchedule(scheduleRaw());
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/finance.defaulters': ok(definitionRaw()),
      'PATCH /reports/schedules/41': [
        err(409, 'DUPLICATE'),
        err(422, 'SCHEDULE_RECIPIENTS_INVALID'),
        err(409, 'STALE_VERSION'),
      ],
    });
    render(<ScheduleEditorDrawer open onClose={() => {}} schedule={schedule} />);
    expect(screen.getByRole('dialog', { name: 'Edit schedule' })).toBeInTheDocument();
    // Unchanged rule: the API's next runs.
    expect(screen.getByText(/^Next runs: Mon 2 Nov 2026 09:00/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove Arun Iyer' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Monthly' }));
    await userEvent.selectOptions(screen.getByLabelText(/Day of the month/), '28');
    expect(screen.getByLabelText(/Day of the month/).querySelectorAll('option')).toHaveLength(28);
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('A schedule with this name already exists.')).toBeInTheDocument();
    expect(api.last('PATCH', '/reports/schedules/41')?.body).toEqual({
      version: 1,
      name: 'Monday defaulters',
      params: { minDaysOverdue: 90 },
      format: 'PDF',
      frequency: 'MONTHLY',
      dayOfMonth: 28,
      timeOfDay: '09:00',
      recipients: [
        { type: 'ROLE', roleKey: 'treasurer' },
        { type: 'USER', userId: 12 },
      ],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/Check the recipients/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this');
  });

  it('picks a report from the catalogue when opened from the tab and reports a full plan', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    usage(7, 20);
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/catalogue': ok(catalogueRaw()),
      'GET /reports/finance.defaulters': ok(definitionRaw()),
      'POST /reports/schedules': err(402, 'USAGE_LIMIT_EXCEEDED'),
    });
    render(<ScheduleEditorDrawer open onClose={() => {}} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }));
    expect(screen.getByText('Pick a report.')).toBeInTheDocument();
    const select = screen.getByLabelText(/Report/);
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: 'Defaulters' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(select, 'finance.defaulters');
    await userEvent.click(await screen.findByLabelText('Chairman'));
    await userEvent.click(screen.getByRole('button', { name: 'Create schedule' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You have used all the schedules in your plan.',
    );
    expect(api.last('POST', '/reports/schedules')?.body).toMatchObject({
      reportKey: 'finance.defaulters',
      name: 'Defaulters (weekly)',
      recipients: [{ type: 'ROLE', roleKey: 'chairman' }],
    });
  });

  it('keeps the committee pack monthly and PDF only', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({
      'GET /roles': ROLES,
      'GET /reports/advanced.committee_pack': ok(
        definitionRaw({ key: 'advanced.committee_pack', name: 'Committee pack', exportFormats: ['PDF'] }),
      ),
    });
    render(
      <ScheduleEditorDrawer
        open
        onClose={() => {}}
        setup={{
          reportKey: 'advanced.committee_pack',
          params: {},
          columns: null,
          sortBy: null,
          sortDir: null,
          savedReportId: null,
        }}
      />,
    );
    expect(await screen.findByText('The committee pack is sent monthly.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Weekly' })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Day of the month/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'CSV' })).not.toBeInTheDocument();
  });

  it('explains the plan when schedules are not available', () => {
    signInAs(
      REPORTS_TREASURER,
      REPORTS_PREMIUM.filter(f => f !== 'reports.scheduled_report_emails'),
    );
    mockApi({ 'GET /roles': ROLES });
    render(<ScheduleEditorDrawer open onClose={() => {}} setup={setup} />);
    expect(screen.getByText(/part of the Premium plan/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create schedule' })).not.toBeInTheDocument();
  });
});
