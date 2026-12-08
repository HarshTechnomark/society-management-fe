import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import {
  REPORTS_COMMITTEE,
  REPORTS_PREMIUM,
  REPORTS_TREASURER,
  definitionRaw,
  pageOf,
  savedReportRaw,
} from '@/test/reportsFixtures';
import { mapDefinition, mapSavedReport } from '@/services/reportsMappers';
import type { ReportSetup } from '@/types/reports';
import { ColumnPicker, initialColumns } from './ColumnPicker';
import { SaveReportDialog, savedFormErrors } from './SaveReportDialog';
import { SavedReportsTab, openHref } from './SavedReportsTab';

vi.mock('next/navigation', () => navigationMock());
beforeEach(() => resetAll());

const ROLES = ok(
  [
    { id: 1, key: 'treasurer', name: 'Treasurer', scope: 'society' },
    { id: 2, key: 'chairman', name: 'Chairman', scope: 'society' },
    { id: 3, key: 'guard', name: 'Guard', scope: 'gate' },
  ],
  'OK',
  pageOf(3),
);

const setup: ReportSetup = {
  reportKey: 'finance.defaulters',
  params: { minDaysOverdue: 90, page: 1 },
  columns: ['unitLabel', 'overduePaise'],
  sortBy: 'overduePaise',
  sortDir: 'DESC',
  savedReportId: null,
};

describe('saved report rules', () => {
  it('checks the name and the shared roles', () => {
    expect(savedFormErrors('a', 'PRIVATE', [])).toEqual({ name: 'Use 2 to 80 characters.' });
    expect(savedFormErrors('x'.repeat(81), 'PRIVATE', []).name).toBeDefined();
    expect(savedFormErrors('Big ones', 'SHARED', [])).toEqual({ sharedRoleKeys: 'Pick 1 to 10 roles.' });
    expect(savedFormErrors('Big ones', 'SHARED', ['treasurer'])).toEqual({});
    expect(openHref(mapSavedReport(savedReportRaw()))).toBe(
      '/admin/reports/finance.defaulters?savedReportId=31',
    );
  });
});

describe('SaveReportDialog', () => {
  it('saves a private report with the setup, columns and sort, and no paging', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ 'GET /roles': ROLES, 'POST /reports/saved': ok(savedReportRaw({ id: 50 })) });
    const onSaved = vi.fn();
    const onClose = vi.fn();
    render(<SaveReportDialog open onClose={onClose} setup={setup} onSaved={onSaved} />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Big defaulters');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.last('POST', '/reports/saved')?.body).toEqual({
      name: 'Big defaulters',
      reportKey: 'finance.defaulters',
      params: { minDaysOverdue: 90 },
      columns: ['unitLabel', 'overduePaise'],
      sortBy: 'overduePaise',
      sortDir: 'DESC',
      visibility: 'PRIVATE',
    });
    expect(onClose).toHaveBeenCalled();
  });

  it('shares with roles and shows name-taken and limit errors', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /roles': ROLES,
      'POST /reports/saved': [err(409, 'SAVED_REPORT_NAME_TAKEN'), err(422, 'SAVED_REPORT_LIMIT_REACHED')],
    });
    render(<SaveReportDialog open onClose={() => {}} setup={setup} />);
    await userEvent.type(screen.getByLabelText(/Name/), 'Big defaulters');
    await userEvent.click(screen.getByRole('button', { name: 'Shared with roles' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Pick 1 to 10 roles.')).toBeInTheDocument();
    expect(api.calls.some(c => c.method === 'POST')).toBe(false);
    await userEvent.click(await screen.findByLabelText('Treasurer'));
    expect(screen.queryByLabelText('Guard')).not.toBeInTheDocument(); // gate roles are not offered
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('You already have a saved report with this name.')).toBeInTheDocument();
    expect(api.last('POST', '/reports/saved')?.body).toMatchObject({
      visibility: 'SHARED',
      sharedRoleKeys: ['treasurer'],
    });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/limit of saved reports/);
  });

  it('cannot share without export permission and drops columns without the column picker', async () => {
    signInAs(
      REPORTS_COMMITTEE,
      REPORTS_PREMIUM.filter(f => f !== 'reports.custom_report_builder'),
    );
    const api = mockApi({ 'GET /roles': ROLES, 'POST /reports/saved': ok(savedReportRaw()) });
    render(<SaveReportDialog open onClose={() => {}} setup={setup} />);
    expect(screen.queryByRole('button', { name: 'Shared with roles' })).not.toBeInTheDocument();
    expect(screen.getByText(/column choice is not saved/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Name/), 'Mine');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(api.last('POST', '/reports/saved')).toBeTruthy());
    expect(api.last('POST', '/reports/saved')?.body).not.toHaveProperty('columns');
  });

  it('renames with the version and sends only what changed; a stale version says so', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const saved = mapSavedReport(savedReportRaw());
    const api = mockApi({
      'GET /roles': ROLES,
      'PATCH /reports/saved/31': [
        err(409, 'STALE_VERSION'),
        ok(savedReportRaw({ name: 'Huge', version: 3 })),
      ],
    });
    const same: ReportSetup = {
      reportKey: saved.reportKey,
      params: saved.params,
      columns: saved.columns,
      sortBy: saved.sortBy,
      sortDir: saved.sortDir,
      savedReportId: saved.id,
    };
    render(<SaveReportDialog open onClose={() => {}} setup={same} saved={saved} />);
    expect(screen.getByRole('dialog', { name: 'Edit saved report' })).toBeInTheDocument();
    const name = screen.getByLabelText(/Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Huge');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Someone else changed this');
    expect(api.last('PATCH', '/reports/saved/31')?.body).toEqual({ version: 2, name: 'Huge' });
  });
});

describe('ColumnPicker', () => {
  const columns = mapDefinition(definitionRaw()).columns;

  it('starts from the default columns, then the rest', () => {
    const items = initialColumns(columns, null);
    expect(items.filter(i => i.on).map(i => i.key)).toEqual([
      'unitLabel',
      'ownerName',
      'ownerMobile',
      'overduePaise',
      'daysOverdue',
    ]);
    expect(initialColumns(columns, ['overduePaise', 'gone', 'unitLabel'])[0]).toEqual({
      key: 'overduePaise',
      on: true,
    });
  });

  it('ticks, orders and applies; needs at least one column; resets to default', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const onChange = vi.fn();
    const r = render(
      <ColumnPicker
        open
        onClose={() => {}}
        columns={columns}
        value={['unitLabel', 'overduePaise']}
        onChange={onChange}
      />,
    );
    expect(screen.getByText(/masked/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Move Overdue up' }));
    await userEvent.click(screen.getByLabelText('Days late'));
    await userEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(onChange).toHaveBeenLastCalledWith(['overduePaise', 'unitLabel', 'daysOverdue']);
    r.unmount();
    render(
      <ColumnPicker open onClose={() => {}} columns={columns} value={['unitLabel']} onChange={onChange} />,
    );
    await userEvent.click(screen.getByLabelText('Flat'));
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Use default columns' }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it('is locked without the Premium column picker', () => {
    signInAs(
      REPORTS_TREASURER,
      REPORTS_PREMIUM.filter(f => f !== 'reports.custom_report_builder'),
    );
    render(<ColumnPicker open onClose={() => {}} columns={columns} value={null} onChange={() => {}} />);
    expect(screen.getByText('Choosing columns is part of the Premium plan.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeDisabled();
  });
});

describe('SavedReportsTab', () => {
  const list = [
    savedReportRaw(),
    savedReportRaw({
      id: 32,
      name: 'Treasurer view',
      isMine: false,
      ownerName: 'Arun Iyer',
      visibility: 'SHARED',
      sharedRoleKeys: ['treasurer'],
      warnings: ["Filter 'x' is no longer available"],
    }),
    savedReportRaw({ id: 33, name: 'Old one', visibility: 'PRIVATE', unavailable: true }),
  ];

  it('lists saved reports with visibility, owner, warnings and actions by right', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ 'GET /roles': ROLES, 'GET /reports/saved': ok(list, 'OK', pageOf(3)) });
    render(<SavedReportsTab />);
    const mine = await screen.findByRole('row', { name: 'Big defaulters' });
    expect(within(mine).getByText('Shared with Treasurer, Chairman')).toBeInTheDocument();
    expect(within(mine).getByText('You')).toBeInTheDocument();
    for (const b of ['Open', 'Rename', 'Share', 'Delete'])
      expect(within(mine).getByRole('button', { name: `${b} Big defaulters` })).toBeInTheDocument();
    const theirs = screen.getByRole('row', { name: 'Treasurer view' });
    expect(within(theirs).getByText('Arun Iyer')).toBeInTheDocument();
    expect(within(theirs).getByText("Filter 'x' is no longer available")).toBeInTheDocument();
    expect(within(theirs).queryByRole('button', { name: /Rename|Delete/ })).not.toBeInTheDocument();
    const old = screen.getByRole('row', { name: 'Old one' });
    expect(within(old).getByRole('button', { name: 'Open Old one' })).toBeDisabled();
    expect(within(old).getByText(/no longer exists/)).toBeInTheDocument();
    await userEvent.click(within(mine).getByRole('button', { name: 'Open Big defaulters' }));
    expect(router.push).toHaveBeenCalledWith('/admin/reports/finance.defaulters?savedReportId=31');
    expect(api.calls.find(c => c.path === '/reports/saved')).toBeTruthy();
  });

  it('lets a members.edit holder delete a shared report of someone else', async () => {
    signInAs([...REPORTS_TREASURER, 'settings.members.edit'], REPORTS_PREMIUM);
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/saved': ok(list, 'OK', pageOf(3)),
      'DELETE /reports/saved/32': ok(null),
    });
    render(<SavedReportsTab />);
    const theirs = await screen.findByRole('row', { name: 'Treasurer view' });
    await userEvent.click(within(theirs).getByRole('button', { name: 'Delete Treasurer view' }));
    expect(screen.getByText(/belongs to Arun Iyer/)).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(api.last('DELETE', '/reports/saved/32')).toBeTruthy());
  });

  it('renames from the tab', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({
      'GET /roles': ROLES,
      'GET /reports/saved': ok(list, 'OK', pageOf(3)),
      'PATCH /reports/saved/31': ok(savedReportRaw({ name: 'Bigger' })),
    });
    render(<SavedReportsTab />);
    await userEvent.click(await screen.findByRole('button', { name: 'Rename Big defaulters' }));
    const name = screen.getByLabelText(/Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Bigger');
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/reports/saved/31')?.body).toEqual({ version: 2, name: 'Bigger' }),
    );
  });

  it('shows the empty text, the plan-lost text and errors', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    mockApi({ 'GET /roles': ROLES, 'GET /reports/saved': ok([], 'OK', pageOf(0)) });
    const a = render(<SavedReportsTab />);
    expect(await screen.findByText('Save a filter to run it again in one tap.')).toBeInTheDocument();
    a.unmount();
    mockApi({ 'GET /roles': ROLES, 'GET /reports/saved': err(402, 'FEATURE_NOT_IN_PLAN') });
    const b = render(<SavedReportsTab />);
    expect(await screen.findByText('Saved reports are not in your plan')).toBeInTheDocument();
    b.unmount();
    mockApi({ 'GET /roles': ROLES, 'GET /reports/saved': err(500, 'INTERNAL_ERROR') });
    render(<SavedReportsTab />);
    expect(await screen.findByText('Could not load saved reports')).toBeInTheDocument();
    expect(screen.getByText('req_test')).toBeInTheDocument();
  });

  it('filters by scope', async () => {
    signInAs(REPORTS_TREASURER, REPORTS_PREMIUM);
    const api = mockApi({ 'GET /roles': ROLES, 'GET /reports/saved': ok(list, 'OK', pageOf(3)) });
    render(<SavedReportsTab />);
    await screen.findByRole('row', { name: 'Big defaulters' });
    const n = api.calls.filter(c => c.path === '/reports/saved').length;
    await userEvent.click(screen.getByRole('button', { name: 'Shared with me' }));
    await waitFor(() => expect(api.calls.filter(c => c.path === '/reports/saved').length).toBe(n + 1));
  });
});
