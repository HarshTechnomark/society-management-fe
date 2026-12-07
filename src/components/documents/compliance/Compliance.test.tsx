import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { err, mockApi, navigationMock, ok, resetAll, router, search } from '@/test/helpers';
import { fakeUploader, signInAs } from '@/test/residentsHelpers';
import {
  DOCUMENTS_ADMIN,
  DOCUMENTS_AUDITOR,
  DOCUMENTS_PREMIUM,
  complianceItemDetailRaw,
  complianceItemRaw,
  complianceSummaryRaw,
  complianceTemplateRaw,
  occurrenceRaw,
  pageOf,
} from '@/test/documentsFixtures';
import {
  ComplianceCalendarScreen,
  monthGrid,
  monthRange,
  occurrenceQuery,
  shiftMonth,
} from './ComplianceCalendarScreen';
import { VERIFY_LOCALLY_TEXT } from '../format';
import { ComplianceItemScreen } from './ComplianceItemScreen';
import {
  completeErrors,
  emptyItemForm,
  itemErrors,
  itemFieldErrors,
  itemInput,
  itemPatch,
  readDays,
  type ItemForm,
} from './itemForm';
import { ApiError } from '@/lib/apiClient';
import { mapComplianceItemDetail } from '@/services/documentsMappers';

vi.mock('next/navigation', () => navigationMock());
vi.setConfig({ testTimeout: 30000 });
beforeEach(() => {
  resetAll();
  signInAs(DOCUMENTS_ADMIN, DOCUMENTS_PREMIUM);
});

const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const base = (over: Record<string, unknown> = {}) => ({
  'GET /compliance/summary': ok(complianceSummaryRaw()),
  'GET /compliance/occurrences': ok([occurrenceRaw()], 'OK', pageOf(1)),
  'GET /compliance/occurrences/3001': ok(occurrenceRaw()),
  'GET /compliance/items': ok([complianceItemRaw()], 'OK', pageOf(1)),
  'GET /compliance/items/201': ok(complianceItemDetailRaw()),
  'GET /compliance/templates': ok([complianceTemplateRaw()]),
  ...over,
});
const urlOf = (api: ReturnType<typeof mockApi>, path: string) =>
  new URL(
    String(
      api.fn.mock.calls
        .map(c => c[0])
        .reverse()
        .find(u => new URL(String(u)).pathname.endsWith(path)),
    ),
  );

describe('compliance rules', () => {
  it('lets a template pick its own date and shows RECURRENCE_INVALID on the date field', () => {
    const f = {
      ...emptyItemForm(),
      title: 'Income tax return',
      category: 'FINANCIAL',
      itemType: 'OTHER',
      recurrence: 'YEARLY',
    } as ItemForm;
    expect(itemErrors(f).anchorDate).toBeDefined();
    expect(itemErrors(f, { anchorOptional: true }).anchorDate).toBeUndefined();
    expect(
      itemErrors({ ...f, anchorDate: '2026-02-30x' }, { anchorOptional: true }).anchorDate,
    ).toBeDefined();
    const e = new ApiError(422, 'RECURRENCE_INVALID', 'x');
    expect(itemFieldErrors(e, false).anchorDate).toMatch(/first due date/);
    expect(itemFieldErrors(e, true).relativeMonths).toMatch(/first due date/);
    expect(
      itemFieldErrors(
        new ApiError(400, 'VALIDATION_FAILED', 'x', [{ field: 'title', message: 'short' }]),
        false,
      ),
    ).toEqual({ title: 'short' });
  });

  it('builds months, queries and checks the forms (BR-23-61, BR-23-62, BR-23-67)', () => {
    expect(monthRange('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    const g = monthGrid('2026-12'); // 1 Dec 2026 is a Tuesday
    expect(g[0]).toEqual([
      null,
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ]);
    expect(g.every(w => w.length === 7)).toBe(true);
    expect(occurrenceQuery('open', 'SAFETY', 2)).toEqual({
      status: ['UPCOMING', 'DUE', 'OVERDUE'],
      category: 'SAFETY',
      page: 2,
      limit: 20,
      sortBy: 'dueDate',
      sortOrder: 'asc',
    });
    expect(occurrenceQuery('completed', '', 1)).toMatchObject({ status: 'COMPLETED', sortOrder: 'desc' });
    expect(readDays('30, 7,1')).toEqual([30, 7, 1]);
    expect(
      itemErrors({
        ...emptyItemForm(),
        title: 'AG',
        recurrence: 'YEARLY',
        reminderDays: '7, 7',
        leadDays: '200',
      }),
    ).toEqual({
      title: 'Enter a title of 3 to 150 characters.',
      category: 'Choose a category.',
      itemType: 'Choose the kind of obligation.',
      anchorDate: 'Choose the first due date.',
      leadDays: 'Use 0 to 180 days.',
      reminderDays: 'Use each reminder day once.',
    });
    const agm = {
      ...emptyItemForm(),
      title: 'AGM',
      category: 'LEGAL' as const,
      itemType: 'AGM' as const,
      recurrence: 'FY_END_RELATIVE' as const,
      relativeMonths: '6',
      relativeDays: '0',
    };
    expect(itemErrors(agm)).toEqual({});
    expect(itemInput(agm)).toEqual({
      title: 'AGM',
      category: 'LEGAL',
      itemType: 'AGM',
      recurrence: 'FY_END_RELATIVE',
      relativeMonths: 6,
      relativeDays: 0,
      leadDays: 30,
      reminderDays: [30, 7, 1],
      evidenceRequired: true,
    });
    const item = mapComplianceItemDetail(complianceItemDetailRaw());
    expect(
      itemPatch(item, {
        ...emptyItemForm(),
        ...{
          title: 'Fire NOC renewal',
          category: 'SAFETY',
          itemType: 'FIRE_NOC',
          recurrence: 'YEARLY',
          anchorDate: '2026-01-15',
          leadDays: '60',
          reminderDays: '30, 7, 1',
          owner: null,
          guidance: 'Renew with the fire department before expiry.',
        },
      }),
    ).toEqual({ version: 1, anchorDate: '2026-01-15', ownerUserId: null });
    const ok1 = {
      completedOn: '2026-12-08',
      fileIds: [null],
      certificateNo: '',
      validUntil: '2026-12-01',
      note: '',
    };
    expect(
      completeErrors(ok1, {
        dueDate: '2026-12-20',
        today: '2026-12-07',
        evidenceRequired: true,
        minDate: '2025-12-20',
      }),
    ).toEqual({
      completedOn: 'The date cannot be in the future.',
      evidenceFileIds: 'Attach the evidence (a certificate, receipt or report).',
      validUntil: 'Valid until must be after the date it was done.',
    });
  });
});

describe('Compliance calendar', () => {
  it('shows the counts, the health tile and the month with status colours', async () => {
    const api = mockApi(base());
    wrap(<ComplianceCalendarScreen />);
    expect(await screen.findByText('82')).toBeInTheDocument();
    expect(screen.getByTestId('health-score')).toHaveTextContent('9 on time, 2 late of 11');
    expect(await screen.findAllByText('Fire NOC renewal')).not.toHaveLength(0);
    const u = urlOf(api, '/compliance/occurrences');
    expect(u.searchParams.get('from')).toMatch(/^\d{4}-\d{2}-01$/);
    expect(u.searchParams.get('limit')).toBe('100');
    await userEvent.click(screen.getByRole('button', { name: 'Next month' }));
    await waitFor(() =>
      expect(urlOf(api, '/compliance/occurrences').searchParams.get('from')).not.toBe(
        u.searchParams.get('from'),
      ),
    );
  });

  it('hides the health tile without the plan and the New item button without create', async () => {
    signInAs(
      DOCUMENTS_AUDITOR,
      DOCUMENTS_PREMIUM.filter(k => k !== 'documents.compliance_health_score'),
    );
    mockApi(
      base({ 'GET /compliance/summary': ok(complianceSummaryRaw({ score: null, scoreBreakdown: null })) }),
    );
    wrap(<ComplianceCalendarScreen />);
    expect(await screen.findByText('Done in the last year')).toBeInTheDocument();
    expect(screen.queryByTestId('health-score')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New item' })).toBeNull();
  });

  it('filters the list view and lists items', async () => {
    const api = mockApi(base());
    wrap(<ComplianceCalendarScreen />);
    await screen.findByText('82');
    await userEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(await screen.findByText('Due in 13 days')).toBeInTheDocument();
    expect(urlOf(api, '/compliance/occurrences').searchParams.get('status')).toBe('UPCOMING,DUE,OVERDUE');
    await userEvent.click(screen.getByRole('button', { name: 'Overdue' }));
    await waitFor(() =>
      expect(urlOf(api, '/compliance/occurrences').searchParams.get('status')).toBe('OVERDUE'),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Items' }));
    expect(await screen.findByRole('link', { name: 'Fire NOC renewal' })).toHaveAttribute(
      'href',
      '/admin/compliance/items/201',
    );
  });

  it('opens a due date from ?open= and marks it done with evidence', async () => {
    fakeUploader();
    search.current = new URLSearchParams('open=3001');
    const api = mockApi(
      base({
        'POST /compliance/occurrences/3001/complete': ok(
          occurrenceRaw({ status: 'COMPLETED', completedOn: '2026-12-05', evidenceDocumentId: 415 }),
        ),
      }),
    );
    wrap(<ComplianceCalendarScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'Fire NOC renewal' });
    expect(await within(drawer).findByText(/Rules vary by state and building/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Mark done' }));
    const dlg = screen.getByRole('dialog', { name: 'Mark as done' });
    await userEvent.click(within(dlg).getByRole('button', { name: 'Mark done' }));
    expect(
      within(dlg).getAllByText('Attach the evidence (a certificate, receipt or report).').length,
    ).toBeGreaterThan(0);
    expect(api.last('POST', '/compliance/occurrences/3001/complete')).toBeUndefined();
    await userEvent.upload(
      within(dlg).getByLabelText('File 1'),
      new File(['x'], 'noc.pdf', { type: 'application/pdf' }),
    );
    await within(dlg).findByText('Attached: noc.pdf');
    await userEvent.type(within(dlg).getByLabelText(/Certificate number/), 'FN-2026-88');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Mark done' }));
    await waitFor(() =>
      expect(api.last('POST', '/compliance/occurrences/3001/complete')?.body).toMatchObject({
        version: 1,
        evidenceFileIds: [55],
        certificateNo: 'FN-2026-88',
      }),
    );
    expect(api.last('POST', '/compliance/occurrences/3001/complete')?.body).toHaveProperty('completedOn');
  });

  it('follows the occurrence: no "Mark done" without canComplete, evidence flag from the occurrence', async () => {
    search.current = new URLSearchParams('open=3001');
    mockApi(base({ 'GET /compliance/occurrences/3001': ok(occurrenceRaw({ canComplete: false })) }));
    const a = wrap(<ComplianceCalendarScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'Fire NOC renewal' });
    expect(await within(drawer).findByRole('button', { name: 'Not applicable' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Mark done' })).toBeNull();
    a.unmount();
    mockApi(base({ 'GET /compliance/occurrences/3001': ok(occurrenceRaw({ evidenceRequired: false })) }));
    wrap(<ComplianceCalendarScreen />);
    const d2 = await screen.findByRole('dialog', { name: 'Fire NOC renewal' });
    await userEvent.click(await within(d2).findByRole('button', { name: 'Mark done' }));
    expect(screen.getByRole('dialog', { name: 'Mark as done' })).toHaveTextContent('Evidence (optional)');
  });

  it('marks a due date not applicable with a reason', async () => {
    search.current = new URLSearchParams('open=3001');
    const api = mockApi(
      base({
        'POST /compliance/occurrences/3001/not-applicable': err(409, 'INVALID_STATE'),
      }),
    );
    wrap(<ComplianceCalendarScreen />);
    const drawer = await screen.findByRole('dialog', { name: 'Fire NOC renewal' });
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Not applicable' }));
    const dlg = screen.getByRole('dialog', { name: 'Mark as not applicable' });
    await userEvent.type(within(dlg).getByRole('textbox'), 'Building is under redevelopment');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Not applicable' }));
    await waitFor(() =>
      expect(api.last('POST', '/compliance/occurrences/3001/not-applicable')?.body).toEqual({
        version: 1,
        reason: 'Building is under redevelopment',
      }),
    );
    expect(await within(drawer).findByText('This cannot be done in the current state.')).toBeInTheDocument();
  });

  it('adds an item from a template and opens it', async () => {
    const api = mockApi(
      base({
        'POST /compliance/items': ok(complianceItemDetailRaw({ id: 202, title: 'Annual general meeting' })),
      }),
    );
    wrap(<ComplianceCalendarScreen />);
    await screen.findByText('82');
    await userEvent.click(screen.getByRole('button', { name: 'New item' }));
    const dlg = screen.getByRole('dialog', { name: 'New compliance item' });
    const pick = within(dlg).getByLabelText('Start from a template');
    await waitFor(() =>
      expect(within(pick).getByRole('option', { name: 'Annual general meeting' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(pick, 'AGM_ANNUAL');
    expect(within(dlg).getByText(/Rules vary by state and building/)).toBeInTheDocument();
    expect(within(dlg).getByLabelText(/^Months after year end/)).toHaveValue(6);
    await userEvent.click(within(dlg).getByRole('button', { name: 'Add item' }));
    await waitFor(() =>
      expect(api.last('POST', '/compliance/items')?.body).toEqual({
        templateKey: 'AGM_ANNUAL',
        title: 'Annual general meeting',
        category: 'LEGAL',
        itemType: 'AGM',
        recurrence: 'FY_END_RELATIVE',
        relativeMonths: 6,
        relativeDays: 0,
        leadDays: 45,
        reminderDays: [30, 7, 1],
        evidenceRequired: true,
        guidance: 'Hold the AGM within six months of the financial year end.',
      }),
    );
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/admin/compliance/items/202'));
  });
});

describe('Compliance item', () => {
  it('shows the schedule and due dates, pauses and edits the owner', async () => {
    const api = mockApi(
      base({
        'POST /compliance/items/201/pause': ok(complianceItemDetailRaw({ status: 'PAUSED', version: 2 })),
        'PATCH /compliance/items/201': ok(complianceItemDetailRaw({ version: 2 })),
        'GET /members': ok([{ id: 1, userId: 9, name: 'Rajesh Kulkarni' }], 'OK', pageOf(1)),
      }),
    );
    wrap(<ComplianceItemScreen itemId={201} />);
    expect(await screen.findByRole('heading', { name: 'Fire NOC renewal' })).toBeInTheDocument();
    expect(screen.getByText('Every year, from 20 Dec 2025')).toBeInTheDocument();
    expect(screen.getByText(/Rules vary by state and building/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '2027' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close item' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Pause' }));
    const p = screen.getByRole('dialog', { name: 'Pause this item' });
    await userEvent.type(within(p).getByRole('textbox'), 'Building repairs');
    await userEvent.click(within(p).getByRole('button', { name: 'Pause' }));
    await waitFor(() =>
      expect(api.last('POST', '/compliance/items/201/pause')?.body).toEqual({
        version: 1,
        reason: 'Building repairs',
      }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dlg = screen.getByRole('dialog', { name: 'Edit compliance item' });
    await userEvent.click(within(dlg).getAllByRole('button', { name: 'Change' })[0]);
    await userEvent.type(within(dlg).getByLabelText('Owner'), 'Ra');
    await userEvent.click(await within(dlg).findByRole('button', { name: 'Rajesh Kulkarni' }));
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/compliance/items/201')?.body).toEqual({ version: 1, ownerUserId: 9 }),
    );
  });

  it('closes a custom item and links a source item to its asset', async () => {
    const custom = complianceItemDetailRaw({ templateKey: null, canClose: true });
    const api = mockApi(
      base({
        'GET /compliance/items/201': ok(custom),
        'POST /compliance/items/201/close': ok({ ...custom, status: 'CLOSED' }),
      }),
    );
    const { unmount } = wrap(<ComplianceItemScreen itemId={201} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Close item' }));
    const dlg = screen.getByRole('dialog', { name: 'Close this item' });
    await userEvent.type(within(dlg).getByRole('textbox'), 'Generator sold');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Close item' }));
    await waitFor(() => expect(api.last('POST', '/compliance/items/201/close')).toBeTruthy());
    unmount();
    mockApi(
      base({
        'GET /compliance/items/201': ok(
          complianceItemDetailRaw({
            templateKey: null,
            recurrence: 'SOURCE',
            source: { module: 'vendors', type: 'asset', id: 77, reference: 'LIFT-LIC-12' },
            verifyLocally: true,
            guidance: VERIFY_LOCALLY_TEXT,
          }),
        ),
      }),
    );
    wrap(<ComplianceItemScreen itemId={201} />);
    expect(await screen.findByRole('link', { name: 'LIFT-LIC-12' })).toHaveAttribute(
      'href',
      '/admin/assets/77',
    );
    expect(screen.getByText('From the linked record')).toBeInTheDocument();
    // A linked item carries the "verify locally" note as its guidance: shown once.
    expect(screen.getAllByText(VERIFY_LOCALLY_TEXT)).toHaveLength(1);
  });

  it('keeps the not-eligible error under the chosen owner and searches office staff only', async () => {
    const api = mockApi(
      base({
        'PATCH /compliance/items/201': err(422, 'OWNER_NOT_ELIGIBLE', [
          { field: 'ownerUserId', message: 'Not eligible' },
        ]),
        'GET /members': ok([{ id: 1, userId: 9, name: 'Rajesh Kulkarni' }], 'OK', pageOf(1)),
      }),
    );
    wrap(<ComplianceItemScreen itemId={201} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dlg = screen.getByRole('dialog', { name: 'Edit compliance item' });
    await userEvent.click(within(dlg).getAllByRole('button', { name: 'Change' })[0]);
    await userEvent.type(within(dlg).getByLabelText('Owner'), 'Ra');
    await userEvent.click(await within(dlg).findByRole('button', { name: 'Rajesh Kulkarni' }));
    expect(
      new URL(
        String(
          api.fn.mock.calls
            .map(c => c[0])
            .filter(u => String(u).includes('/members'))
            .at(-1),
        ),
      ).searchParams.get('scope'),
    ).toBe('society');
    await userEvent.click(within(dlg).getByRole('button', { name: 'Save' }));
    const owner = await within(dlg).findByText(/Owner:/);
    expect(owner.parentElement).toHaveTextContent('Rajesh Kulkarni');
    expect(within(owner.parentElement!).getByRole('alert')).toBeInTheDocument();
  });

  it('shows the error state with the request id', async () => {
    mockApi({ 'GET /compliance/items/201': err(404, 'NOT_FOUND') });
    wrap(<ComplianceItemScreen itemId={201} />);
    expect(await screen.findByText(/req_test/)).toBeInTheDocument();
  });
});
