import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { mapViolation } from '@/services/documentsMappers';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import { flat, resident } from '@/test/residentsFixtures';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_PREMIUM,
  pageOf,
  ruleSummaryRaw,
  violationRaw,
} from '@/test/documentsFixtures';
import { ViolationDetailScreen, violationActions } from './ViolationDetailScreen';
import { ViolationsScreen, violationQuery } from './ViolationsScreen';
import { violationSteps } from './parts';
import { configureFileUploader } from '@/lib/fileUpload';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  configureFileUploader(null);
  search.current = new URLSearchParams();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const v = (over: Record<string, unknown> = {}) => mapViolation(violationRaw(over));
const fined = {
  status: 'FINED',
  decision: 'FINE',
  decidedOn: '2026-12-05',
  decidedBy: { id: 3, name: 'Arun Rao' },
  respondedAt: '2026-12-03T05:00:00.000Z',
  responseText: 'Guest car, sorry.',
  baseFinePaise: 50000,
  multiplierPercent: 150,
  finePaise: 75000,
  invoiceId: 7001,
  invoiceNo: 'INV-2026-0412',
  fineDueOn: '2026-12-20',
  appealUntil: '2099-12-20',
};

describe('violation helpers', () => {
  it('builds the list query of a segment', () => {
    expect(violationQuery('all', '', false, 1)).toEqual({ page: 1, limit: 20 });
    expect(violationQuery('open', 'PARKING', true, 2)).toEqual({
      page: 2,
      limit: 20,
      status: ['REPORTED', 'NOTICE_SENT', 'HEARING_SCHEDULED'],
      ruleKey: 'PARKING',
      isRepeatOffender: true,
    });
  });

  it('tracks the steps (6.7)', () => {
    expect(violationSteps(v({ status: 'REPORTED', noticeIssuedAt: null }))).toEqual([
      'done',
      'current',
      'todo',
      'todo',
      'todo',
      'todo',
    ]);
    expect(violationSteps(v())).toEqual(['done', 'done', 'current', 'todo', 'todo', 'todo']);
    expect(violationSteps(v(fined))).toEqual(['done', 'done', 'done', 'skipped', 'done', 'current']);
    // A booked hearing is not done until its time has passed.
    const booked = v({
      status: 'HEARING_SCHEDULED',
      respondedAt: '2026-12-03T05:00:00.000Z',
      hearingAt: '2026-12-10T05:00:00.000Z',
    });
    expect(violationSteps(booked, Date.parse('2026-12-08T00:00:00.000Z'))).toEqual([
      'done',
      'done',
      'done',
      'current',
      'todo',
      'todo',
    ]);
    expect(violationSteps(booked, Date.parse('2026-12-11T00:00:00.000Z'))[3]).toBe('done');
    expect(violationSteps(v({ status: 'DISMISSED', decision: 'DISMISS', noticeIssuedAt: null }))).toEqual([
      'done',
      'skipped',
      'skipped',
      'skipped',
      'done',
      'skipped',
    ]);
  });

  it('offers only the actions the state and permissions allow', () => {
    const all = { edit: true, decide: true };
    expect(violationActions(v({ status: 'REPORTED', noticeIssuedAt: null }), all)).toEqual([
      'edit',
      'notice',
      'decide',
    ]);
    expect(violationActions(v(), all)).toEqual(['response', 'hearing', 'decide']);
    expect(violationActions(v(fined), all, '2026-12-07')).toEqual(['appeal', 'waive']);
    expect(violationActions(v({ ...fined, appealUntil: '2026-12-01' }), all, '2026-12-07')).toEqual([
      'waive',
    ]);
    expect(
      violationActions(v({ ...fined, approval: { id: 5, status: 'PENDING' } }), all, '2026-12-07'),
    ).toEqual(['appeal']);
    expect(
      violationActions(v({ ...fined, status: 'APPEAL_PENDING', appealFiledAt: '2026-12-06T05:00:00Z' }), all),
    ).toEqual(['appealDecision']);
    expect(violationActions(v(), { edit: false, decide: false })).toEqual([]);
  });
});

describe('Violations list', () => {
  it('lists violations with filters and the repeat flag', async () => {
    search.current = new URLSearchParams('ruleKey=PARKING');
    const api = mockApi({
      'GET /rules': ok([ruleSummaryRaw()], 'OK', pageOf(1)),
      'GET /rule-violations': ok(
        [violationRaw({ isRepeatOffender: true }), violationRaw({ id: 902, ...fined, unitLabel: 'B-402' })],
        'OK',
        pageOf(2),
      ),
    });
    wrap(<ViolationsScreen />);
    const table = await screen.findByRole('table', { name: 'Violations' });
    expect(within(table).getByRole('link', { name: 'A-1203' })).toHaveAttribute(
      'href',
      '/admin/rules/violations/901',
    );
    expect(within(table).getByText('Repeat offender')).toBeInTheDocument();
    expect(within(table).getByText('₹750')).toBeInTheDocument();
    const first = api.calls.find(c => c.path === '/rule-violations');
    expect(first).toBeTruthy();
    expect(api.fn.mock.calls.find(c => String(c[0]).includes('/rule-violations'))?.[0]).toContain(
      'ruleKey=PARKING',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() =>
      expect(api.fn.mock.calls.at(-1)?.[0]).toContain(
        `status=${encodeURIComponent('REPORTED,NOTICE_SENT,HEARING_SCHEDULED')}`,
      ),
    );
  });

  it('records a violation with evidence', async () => {
    fakeUploader();
    const api = mockApi({
      'GET /rules': ok([ruleSummaryRaw()], 'OK', pageOf(1)),
      'GET /rule-violations': ok([], 'OK', pageOf(0)),
      'GET /residents/units': ok([flat({ unitId: 412 })], 'OK', pageOf(1)),
      'GET /residents': ok([resident({ id: 88, name: 'Rohan Mehta' })], 'OK', pageOf(1)),
      'POST /rule-violations': ok(violationRaw({ id: 905, status: 'REPORTED' })),
    });
    wrap(<ViolationsScreen />);
    expect(await screen.findByText('No violations')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Record violation' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record violation' }));
    expect(await within(dialog).findByText('Pick the flat.')).toBeInTheDocument();
    expect(within(dialog).getByText('Describe it in 10 to 1000 characters.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText('Search flat'), 'A-12');
    await userEvent.selectOptions(await within(dialog).findByLabelText('Flat'), '412');
    await userEvent.selectOptions(await within(dialog).findByLabelText('Who did it (optional)'), '88');
    await userEvent.selectOptions(within(dialog).getByLabelText('Rule'), 'PARKING');
    await userEvent.type(
      within(dialog).getByLabelText('What happened'),
      'Car in visitor slot V-3 overnight.',
    );
    const file = new File(['x'], 'v3.jpg', { type: 'image/jpeg' });
    await userEvent.upload(within(dialog).getByLabelText('Evidence (optional)'), file);
    expect(await within(dialog).findByText('v3.jpg')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record violation' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/rules/violations/905'));
    expect(api.last('POST', '/rule-violations')?.body).toMatchObject({
      unitId: 412,
      ruleKey: 'PARKING',
      offenderResidentId: 88,
      description: 'Car in visitor slot V-3 overnight.',
      evidenceFileIds: [55],
    });
  });

  it('hides Record violation from the auditor', async () => {
    signInAs(DOCUMENTS_AUDITOR, DOCUMENTS_PREMIUM);
    mockApi({
      'GET /rules': ok([], 'OK', pageOf(0)),
      'GET /rule-violations': ok([violationRaw()], 'OK', pageOf(1)),
    });
    wrap(<ViolationsScreen />);
    expect(await screen.findByRole('table', { name: 'Violations' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record violation' })).toBeNull();
  });
});

describe('Violation detail', () => {
  it('shows the steps, the reporter to staff and downloads evidence', async () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    mockApi({
      'GET /rule-violations/901': ok(violationRaw()),
      'GET /rule-violations/901/evidence/9300/download-url': ok({ url: 'https://files/x', expiresAt: null }),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'A-1203 · Parking in allotted slots only' }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('violation-steps')).toHaveTextContent('Response (now)');
    expect(screen.getByText('Guard Ramesh')).toBeInTheDocument();
    expect(screen.getByText('Please explain why your car was in visitor slot V-3.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'v3-photo.jpg' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('https://files/x', '_blank', 'noopener'));
  });

  it('fines with the suggested amount and asks why for another amount', async () => {
    const api = mockApi({
      'GET /rule-violations/901': [ok(violationRaw()), ok(violationRaw({ ...fined, version: 3 }))],
      'POST /rule-violations/901/decision': ok(violationRaw({ ...fined, version: 3 })),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decide' }));
    const dialog = await screen.findByRole('dialog');
    // Warn first; the fine is a deliberate choice.
    expect(within(dialog).getByLabelText('Decision')).toHaveValue('WARN');
    await userEvent.selectOptions(within(dialog).getByLabelText('Decision'), 'FINE');
    const amount = within(dialog).getByLabelText('Fine (₹)');
    expect(amount).toHaveValue('750');
    await userEvent.clear(amount);
    await userEvent.type(amount, '600');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    expect(await within(dialog).findByText(/Say why the fine differs/)).toBeInTheDocument();
    await userEvent.type(
      within(dialog).getByLabelText('Why this amount'),
      'Guest car, first time this year.',
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    await waitFor(() =>
      expect(api.last('POST', '/rule-violations/901/decision')?.body).toEqual({
        version: 2,
        decision: 'FINE',
        finePaise: 60000,
        decisionNote: 'Guest car, first time this year.',
      }),
    );
    expect(await screen.findByText('INV-2026-0412')).toBeInTheDocument();
  });

  it('suggests the fine for the offence the API computed', async () => {
    mockApi({
      'GET /rule-violations/901': ok(violationRaw({ offenceNo: null, suggestedOffenceNo: 2 })),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decide' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Decision'), 'FINE');
    expect(within(dialog).getByText(/Suggested for offence 2: ₹750/)).toBeInTheDocument();
  });

  it('offers no fine when the first offence gets a warning', async () => {
    mockApi({
      'GET /rule-violations/901': ok(
        violationRaw({ offenceNo: null, suggestedOffenceNo: 1, suggestedFinePaise: null }),
      ),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decide' }));
    const dialog = await screen.findByRole('dialog');
    const decision = within(dialog).getByLabelText('Decision');
    expect(decision).toHaveValue('WARN');
    expect(within(decision).queryByRole('option', { name: 'Fine the flat' })).toBeNull();
    expect(within(dialog).getByText('A first offence gets a warning.')).toBeInTheDocument();
  });

  it('shows the plain error of a guard and keeps the dialog open', async () => {
    mockApi({
      'GET /rule-violations/901': ok(violationRaw()),
      'POST /rule-violations/901/decision': err(422, 'NOTICE_PERIOD_RUNNING'),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decide' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    expect(
      await within(dialog).findByText('Wait for the response or for the response date to pass.'),
    ).toBeInTheDocument();
  });

  it('asks for a waiver', async () => {
    const api = mockApi({
      'GET /rule-violations/901': ok(violationRaw(fined)),
      'POST /rule-violations/901/waive': ok(
        violationRaw({ ...fined, approval: { id: 5, status: 'PENDING' } }),
      ),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Waive fine' }));
    const dialog = await screen.findByRole('dialog');
    const pct = within(dialog).getByLabelText('Waive (%)');
    await userEvent.clear(pct);
    await userEvent.type(pct, '50');
    await userEvent.type(within(dialog).getByLabelText('Reason'), 'Senior citizen, first offence.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Ask for approval' }));
    await waitFor(() =>
      expect(api.last('POST', '/rule-violations/901/waive')?.body).toEqual({
        waivePercent: 50,
        reason: 'Senior citizen, first offence.',
      }),
    );
  });

  it('decides an appeal', async () => {
    const pending = { ...fined, status: 'APPEAL_PENDING', appealFiledAt: '2026-12-06T05:00:00.000Z' };
    const api = mockApi({
      'GET /rule-violations/901': ok(violationRaw({ ...pending, appealText: 'It was a guest car.' })),
      'POST /rule-violations/901/appeal-decision': ok(violationRaw(pending)),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Decide appeal' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Outcome'), 'ALLOW');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    await waitFor(() =>
      expect(api.last('POST', '/rule-violations/901/appeal-decision')?.body).toEqual({
        version: 2,
        outcome: 'ALLOW',
        waivePercent: 100,
      }),
    );
  });

  it('sends a notice from REPORTED', async () => {
    const api = mockApi({
      'GET /rule-violations/901': ok(violationRaw({ status: 'REPORTED', noticeIssuedAt: null })),
      'POST /rule-violations/901/notice': ok(violationRaw()),
    });
    wrap(<ViolationDetailScreen violationId={901} />);
    expect(await screen.findByText('No notice sent yet.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Send notice' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Notice'), 'Please explain the parking.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Send notice' }));
    await waitFor(() =>
      expect(api.last('POST', '/rule-violations/901/notice')?.body).toEqual({
        message: 'Please explain the parking.',
      }),
    );
  });
});
