import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/Toast';
import { ApiError } from '@/lib/apiClient';
import { err, mockApi, navigationMock, ok, resetAll } from '@/test/helpers';
import {
  RESIDENT_PERMS,
  listOf,
  myDeliveryRaw,
  myPassRaw,
  routesWith,
  secretsRaw,
  signInResident,
  visitRaw,
} from '@/test/residentPartBFixtures';
import { mapMyVisit } from '@/services/residentVisitors.service';
import { ApprovalCard, LEAVE_AT_GATE_REASON, fromPoll, stateAfterError, stateOf } from './ApprovalCard';
import { ApprovalPage } from './ApprovalPage';
import { DeliveriesScreen } from './DeliveriesScreen';
import { HistoryScreen } from './HistoryScreen';
import { NewPassScreen, draftErrors, emptyDraft, passBody, passDraftKey } from './NewPassScreen';
import { NowScreen, passToday } from './NowScreen';
import { PassDetail } from './PassDetail';
import { PassesScreen } from './PassesScreen';
import { visibleSections } from './common';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,QR' } }));

type Routes = Parameters<typeof mockApi>[0];
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const setOnline = (on: boolean) =>
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => on });
const urls = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.endsWith(path))
    .map(u => u.searchParams);
const keys = (api: ReturnType<typeof mockApi>, path: string) =>
  api.fn.mock.calls
    .filter(c => new URL(String(c[0])).pathname.endsWith(path) && (c[1] as RequestInit)?.method === 'POST')
    .map(c => ((c[1] as RequestInit).headers as Record<string, string>)['Idempotency-Key']);

beforeEach(() => {
  resetAll();
  setOnline(true);
});
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
  vi.unstubAllGlobals();
});

describe('approval card states (spec 6.4)', () => {
  it('maps the server visit to a card state', () => {
    expect(stateOf(mapMyVisit(visitRaw())).kind).toBe('PENDING');
    expect(stateOf(mapMyVisit(visitRaw({ approvalExpiresAt: '2020-01-01T00:00:00Z' }))).kind).toBe('EXPIRED');
    expect(stateOf(mapMyVisit(visitRaw({ status: 'TIMED_OUT' }))).kind).toBe('EXPIRED');
    expect(stateOf(mapMyVisit(visitRaw({ status: 'INSIDE', decidedByName: 'Meena' })))).toMatchObject({
      kind: 'DECIDED_ALLOWED',
      by: 'Meena',
    });
    expect(
      stateOf(mapMyVisit(visitRaw({ status: 'DENIED', decisionNote: LEAVE_AT_GATE_REASON }))),
    ).toMatchObject({ kind: 'DECIDED_DENIED', leave: true });
  });

  it('turns decision errors into states: decided by another member, expired, else back to pending', () => {
    expect(
      stateAfterError(
        new ApiError(409, 'VISITOR_ALREADY_DECIDED', 'x', [
          { field: 'status', message: 'APPROVED', decidedByName: 'Meena' } as never,
        ]),
      ),
    ).toEqual({ kind: 'DECIDED_OTHER', by: 'Meena', status: 'APPROVED' });
    expect(stateAfterError(new ApiError(409, 'APPROVAL_TIMED_OUT', 'x'))).toEqual({ kind: 'EXPIRED' });
    expect(stateAfterError(new ApiError(0, 'NETWORK_ERROR', 'x'))).toEqual({ kind: 'PENDING', error: true });
  });

  it('a poll that shows a decision while pending means another member decided', () => {
    expect(
      fromPoll({ kind: 'PENDING' }, mapMyVisit(visitRaw({ status: 'APPROVED', decidedByName: 'Meena' }))),
    ).toEqual({ kind: 'DECIDED_OTHER', by: 'Meena', status: 'APPROVED' });
    expect(fromPoll({ kind: 'DECIDED_ALLOWED', by: 'Me', at: null }, mapMyVisit(visitRaw()))).toMatchObject({
      kind: 'DECIDED_ALLOWED',
    });
  });
});

describe('Visitors › Now (spec 11.7)', () => {
  const routes = (
    waiting: unknown[],
    extra: Routes = {},
    features: Record<string, boolean> = {},
  ): Routes => ({
    ...routesWith(features),
    'GET /me/visitors': () => listOf(waiting),
    'GET /me/visitor-passes': listOf([]),
    'GET /me/deliveries': ok([myDeliveryRaw()], 'OK', {
      pagination: { page: 1, limit: 1, total: 2, totalPages: 2 },
    }),
    ...extra,
  });

  it('shows the approval card with countdown; Allow approves and shows who decided', async () => {
    signInResident();
    const api = mockApi(
      routes([visitRaw()], {
        'POST /me/visitors/9012/approve': ok(
          visitRaw({
            status: 'APPROVED',
            decidedByName: 'Rajesh Kulkarni',
            decidedAt: new Date().toISOString(),
          }),
        ),
      }),
    );
    wrap(<NowScreen />);
    const card = await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    expect(within(card).getByRole('timer')).toHaveTextContent(/^[12]:\d\d$/);
    expect(within(card).getByRole('link', { name: 'Call guard' })).toHaveAttribute('href', 'tel:9820099999');
    await userEvent.click(within(card).getByRole('button', { name: 'Allow' }));
    expect(await within(card).findByText(/Approved by Rajesh Kulkarni at/)).toBeInTheDocument();
    expect(api.last('POST', '/me/visitors/9012/approve')?.body).toEqual({});
    expect(urls(api, '/me/visitors')[0].get('unitId')).toBe('51');
    expect(urls(api, '/me/visitors').map(q => q.get('status'))).toEqual(
      expect.arrayContaining(['WAITING', 'INSIDE', 'APPROVED']),
    );
    expect(screen.getByRole('link', { name: '2 parcels at the gate' })).toBeInTheDocument();
  });

  it('shows "decided by another member" on 409 VISITOR_ALREADY_DECIDED', async () => {
    signInResident();
    mockApi(
      routes([visitRaw()], {
        'POST /me/visitors/9012/deny': err(409, 'VISITOR_ALREADY_DECIDED', [
          { field: 'status', message: 'APPROVED', decidedByName: 'Meena' },
        ]),
      }),
    );
    wrap(<NowScreen />);
    const card = await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    await userEvent.click(within(card).getByRole('button', { name: 'Deny' }));
    expect(await within(card).findByText('Meena already answered: allowed.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Allow' })).toBeNull();
  });

  it('shows "expired" on 409 APPROVAL_TIMED_OUT and the gate error otherwise', async () => {
    signInResident();
    mockApi(
      routes([visitRaw(), visitRaw({ id: 9013, visitor: { id: 1, name: 'Sunil', visitCount: 1 } })], {
        'POST /me/visitors/9012/approve': err(409, 'APPROVAL_TIMED_OUT'),
        'POST /me/visitors/9013/approve': err(500, 'INTERNAL_ERROR'),
      }),
    );
    wrap(<NowScreen />);
    const a = await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    await userEvent.click(within(a).getByRole('button', { name: 'Allow' }));
    expect(await within(a).findByText('This request has expired.')).toBeInTheDocument();
    const b = screen.getByRole('article', { name: 'Visitor Sunil' });
    await userEvent.click(within(b).getByRole('button', { name: 'Allow' }));
    expect(
      await within(b).findByText('Gate did not receive your response. Try again or call guard.'),
    ).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: 'Allow' })).toBeEnabled();
  });

  it('offers "Leave at gate" for deliveries (a deny with the leave-at-gate note)', async () => {
    signInResident();
    const api = mockApi(
      routes([visitRaw({ visitorType: 'DELIVERY', visitor: { id: 2, name: 'Swiggy', visitCount: 1 } })], {
        'POST /me/visitors/9012/deny': ok(visitRaw({ status: 'DENIED', decisionNote: LEAVE_AT_GATE_REASON })),
      }),
    );
    wrap(<NowScreen />);
    const card = await screen.findByRole('article', { name: 'Visitor Swiggy' });
    await userEvent.click(within(card).getByRole('button', { name: 'Leave at gate' }));
    expect(await within(card).findByText('The parcel will be kept at the gate.')).toBeInTheDocument();
    expect(api.last('POST', '/me/visitors/9012/deny')?.body).toEqual({ reason: LEAVE_AT_GATE_REASON });
  });

  it('members without resident.visitors.approve see the card read only', async () => {
    signInResident(RESIDENT_PERMS.filter(p => p !== 'resident.visitors.approve'));
    mockApi(routes([visitRaw()]));
    wrap(<NowScreen />);
    const card = await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    expect(within(card).getByText('Ask the primary member of your flat to approve.')).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Allow' })).toBeNull();
    expect(within(card).getByRole('link', { name: 'Call guard' })).toBeInTheDocument();
  });

  it('offline: Allow and Deny disabled, Call guard still works', async () => {
    signInResident();
    setOnline(false);
    mockApi(routes([visitRaw()]));
    wrap(<NowScreen />);
    const card = await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    expect(within(card).getByRole('button', { name: 'Allow' })).toBeDisabled();
    expect(within(card).getByRole('button', { name: 'Deny' })).toBeDisabled();
    expect(within(card).getByText('Needs internet')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Call guard' })).toBeInTheDocument();
  });

  it('empty and plan states; the section links follow app-config', async () => {
    signInResident();
    mockApi(routes([], {}, { deliveries: false, domesticHelp: false }));
    wrap(<NowScreen />);
    expect(await screen.findByText('No one is waiting at the gate.')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Visitor sections' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map(l => l.textContent),
    ).toEqual(['Now', 'Passes', 'History']);
    expect(visibleSections({}).map(s => s.key)).toEqual(['now']);
  });

  it('polls the waiting list every 30 s while visible (BR-25-17)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signInResident();
    const api = mockApi(routes([]));
    wrap(<NowScreen />);
    await screen.findByText('No one is waiting at the gate.');
    const before = urls(api, '/me/visitors').length;
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    await waitFor(() => expect(urls(api, '/me/visitors').length).toBeGreaterThan(before));
    const bg = api.fn.mock.calls
      .filter(c => new URL(String(c[0])).pathname.endsWith('/me/visitors'))
      .at(-1)?.[1] as RequestInit;
    expect((bg.headers as Record<string, string>)['X-User-Activity']).toBe('0');
  });

  it('passToday: one-time passes of today, recurring passes on their days', () => {
    const now = new Date('2026-12-11T09:00:00');
    const one = (from: string, until: string) =>
      ({ status: 'ACTIVE', passType: 'ONE_TIME', validFrom: from, validUntil: until }) as never;
    expect(passToday(one('2026-12-11T10:00:00', '2026-12-11T12:00:00'), now)).toBe(true);
    expect(passToday(one('2026-12-12T10:00:00', '2026-12-12T12:00:00'), now)).toBe(false);
    const rec = {
      status: 'ACTIVE',
      passType: 'RECURRING',
      startDate: '2026-12-01',
      endDate: '2026-12-31',
      daysOfWeek: ['FRI'],
    } as never;
    expect(passToday(rec, now)).toBe(true); // 11 Dec 2026 is a Friday
  });
});

describe('approval page', () => {
  it('shows the full card with deny reason and creates an "always allow" recurring pass', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith(),
      'GET /me/visitors/9012': ok(visitRaw()),
      'POST /me/visitors/9012/deny': ok(visitRaw({ status: 'DENIED', decidedByName: 'Rajesh Kulkarni' })),
      'POST /me/visitor-passes': ok(secretsRaw({ id: 90, passType: 'RECURRING' })),
    });
    wrap(<ApprovalPage entryId={9012} />);
    await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
    await userEvent.type(screen.getByLabelText('Reason for denying (optional)'), 'Not expecting');
    await userEvent.click(screen.getByRole('button', { name: 'Deny' }));
    expect(await screen.findByText(/Denied by Rajesh Kulkarni/)).toBeInTheDocument();
    expect(api.last('POST', '/me/visitors/9012/deny')?.body).toEqual({ reason: 'Not expecting' });
    expect(screen.queryByRole('button', { name: 'Always allow this visitor' })).toBeNull();
  });

  it('"Always allow" creates a recurring pass for every day', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith(),
      'GET /me/visitors/9012': ok(visitRaw()),
      'POST /me/visitor-passes': ok(secretsRaw({ id: 90, passType: 'RECURRING' })),
    });
    wrap(<ApprovalPage entryId={9012} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Always allow this visitor' }));
    expect(await screen.findByRole('link', { name: 'See the pass' })).toHaveAttribute(
      'href',
      '/resident/visitors/passes/90',
    );
    expect(api.last('POST', '/me/visitor-passes')?.body).toMatchObject({
      passType: 'RECURRING',
      unitId: 51,
      visitorName: 'Ramesh Kumar',
      daysOfWeek: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
      windowStart: '06:00',
      windowEnd: '22:00',
    });
  });

  it('does not offer "Always allow" on an approved or expired request opened later', async () => {
    signInResident();
    for (const status of ['APPROVED', 'TIMED_OUT']) {
      mockApi({ ...routesWith(), 'GET /me/visitors/9012': ok(visitRaw({ status })) });
      const { unmount } = wrap(<ApprovalPage entryId={9012} />);
      await screen.findByRole('article', { name: 'Visitor Ramesh Kumar' });
      expect(screen.queryByRole('button', { name: 'Always allow this visitor' }), status).toBeNull();
      unmount();
    }
  });

  it('a visit of another flat is "no longer available"', async () => {
    signInResident();
    mockApi({ ...routesWith(), 'GET /me/visitors/5': err(404, 'VISITOR_ENTRY_NOT_FOUND') });
    wrap(<ApprovalPage entryId={5} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });

  it('renders the card standalone in its decided state', () => {
    signInResident();
    mockApi(routesWith());
    wrap(<ApprovalCard visit={mapMyVisit(visitRaw({ status: 'TIMED_OUT' }))} />);
    expect(screen.getByText('This request has expired.')).toBeInTheDocument();
  });
});

describe('passes', () => {
  it('lists passes by status with chips and an Invite guest button', async () => {
    signInResident();
    const api = mockApi({ ...routesWith(), 'GET /me/visitor-passes': listOf([myPassRaw()]) });
    wrap(<PassesScreen />);
    const row = await screen.findByTestId('pass-row');
    expect(row).toHaveTextContent('Anita Rao');
    expect(row).toHaveAttribute('href', '/resident/visitors/passes/77');
    expect(screen.getAllByRole('link', { name: 'Invite guest' })[0]).toHaveAttribute(
      'href',
      '/resident/visitors/passes/new',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Expired' }));
    await waitFor(() => expect(urls(api, '/me/visitor-passes').at(-1)?.get('status')).toBe('EXPIRED'));
  });

  it('draft helpers: errors, and the body of one-time and recurring passes', () => {
    const d = { ...emptyDraft(new Date('2026-12-11T09:05:00')), visitorName: 'A' };
    expect(draftErrors(d).visitorName).toBe('visitors.new.err.name');
    const ok1 = {
      ...d,
      visitorName: 'Anita',
      date: '2099-01-01',
      time: '10:00',
      vehicleNumber: 'mh12ab1234',
    };
    expect(draftErrors(ok1)).toEqual({});
    const body = passBody(ok1, 51);
    expect(body).toMatchObject({
      passType: 'ONE_TIME',
      unitId: 51,
      maxEntries: 1,
      noteForGuard: 'Vehicle MH12AB1234',
    });
    expect(Date.parse(body.validUntil!) - Date.parse(body.validFrom!)).toBe(2 * 3_600_000);
    const rec = passBody({ ...ok1, passType: 'RECURRING', days: ['SUN', 'MON'] }, 51);
    expect(rec).toMatchObject({ daysOfWeek: ['MON', 'SUN'], windowStart: '07:00', windowEnd: '10:00' });
    expect(rec).not.toHaveProperty('validFrom');
    expect(draftErrors({ ...ok1, passType: 'RECURRING', days: [] }).days).toBe('visitors.new.err.days');
  });

  it('creates a pass with one Idempotency-Key per intent and shows the code and QR', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith(),
      'POST /me/visitor-passes': [err(500, 'INTERNAL_ERROR'), ok(secretsRaw())],
    });
    wrap(<NewPassScreen />);
    await userEvent.type(await screen.findByLabelText('Guest name'), 'Anita Rao');
    await userEvent.clear(screen.getByLabelText('Date'));
    await userEvent.type(screen.getByLabelText('Date'), '2099-01-01');
    expect(JSON.parse(localStorage.getItem(passDraftKey(51)) ?? '{}').visitorName).toBe('Anita Rao');
    await userEvent.click(screen.getByRole('button', { name: 'Create pass' }));
    await screen.findByText('Something went wrong. Try again.');
    await userEvent.click(screen.getByRole('button', { name: 'Create pass' }));
    expect(await screen.findByTestId('pass-code')).toHaveTextContent('482913');
    expect(await screen.findByRole('img', { name: 'QR code of the pass for Anita Rao' })).toBeInTheDocument();
    const [k1, k2] = keys(api, '/me/visitor-passes');
    expect(k1).toBeTruthy();
    expect(k2).toBe(k1);
    expect(localStorage.getItem(passDraftKey(51))).toBeNull();
  });

  it('offline: the draft is kept and Create pass waits for the network', async () => {
    signInResident();
    setOnline(false);
    mockApi(routesWith());
    wrap(<NewPassScreen />);
    await screen.findByLabelText('Guest name');
    expect(screen.getByRole('button', { name: 'Create pass' })).toBeDisabled();
    expect(screen.getByText(/A pass exists only after you send it online/)).toBeInTheDocument();
  });

  it('recurring passes need features.recurringPasses', async () => {
    signInResident();
    mockApi(routesWith({ recurringPasses: false }));
    wrap(<NewPassScreen />);
    await screen.findByLabelText('Guest name');
    expect(screen.queryByRole('button', { name: 'Recurring' })).toBeNull();
  });

  it('pass detail: shares, regenerates the code and cancels with version', async () => {
    signInResident();
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: share });
    const api = mockApi({
      ...routesWith(),
      'GET /me/visitor-passes/77': ok({
        ...myPassRaw(),
        code: '482913',
        qrToken: 'qr1',
        shareUrl: 'https://x/p/1',
      }),
      'POST /me/visitor-passes/77/regenerate-code': ok(secretsRaw({ code: '111222', version: 2 })),
      'POST /me/visitor-passes/77/cancel': ok(myPassRaw({ status: 'CANCELLED', version: 3 })),
    });
    wrap(<PassDetail passId={77} />);
    expect(await screen.findByTestId('pass-code')).toHaveTextContent('482913');
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(share.mock.calls[0][0]).toMatchObject({ url: 'https://x/p/1' });
    expect(share.mock.calls[0][0].text).toContain('482913');

    await userEvent.click(screen.getByRole('button', { name: 'New code' }));
    await userEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'New code' }),
    );
    await waitFor(() => expect(screen.getByTestId('pass-code')).toHaveTextContent('111222'));
    expect(api.last('POST', '/me/visitor-passes/77/regenerate-code')?.body).toEqual({ version: 1 });

    await userEvent.click(screen.getByRole('button', { name: 'Cancel pass' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('Reason (optional)'), 'Plans changed');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel pass' }));
    expect(await screen.findByText('This pass can no longer be used at the gate.')).toBeInTheDocument();
    expect(api.last('POST', '/me/visitor-passes/77/cancel')?.body).toEqual({
      version: 2,
      reason: 'Plans changed',
    });
    Object.defineProperty(window.navigator, 'share', { configurable: true, value: undefined });
  });
});

describe('deliveries and history', () => {
  it('shows parcels at the gate with the code and allows a handover by name', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith(),
      'GET /me/deliveries': listOf([myDeliveryRaw()]),
      'POST /me/deliveries/41/allow-handover': ok(myDeliveryRaw()),
    });
    wrap(<DeliveriesScreen />);
    const row = await screen.findByTestId('delivery-row');
    expect(within(row).getByTestId('collect-code')).toHaveTextContent('7731');
    expect(row).toHaveTextContent('2 packages');
    await userEvent.click(within(row).getByRole('button', { name: 'Allow handover' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Allow handover' }));
    expect(within(dialog).getByText('Enter the name of the person collecting.')).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText('Name of the person collecting'), 'Raju');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Allow handover' }));
    await waitFor(() =>
      expect(api.last('POST', '/me/deliveries/41/allow-handover')?.body).toEqual({ collectorName: 'Raju' }),
    );
    expect(urls(api, '/me/deliveries')[0].get('status')).toBe('AT_GATE');
  });

  it('deliveries off in the plan: not available', async () => {
    signInResident();
    mockApi(routesWith({ deliveries: false }));
    wrap(<DeliveriesScreen />);
    expect(await screen.findByText('Not available')).toBeInTheDocument();
  });

  it('history asks for the date range of the active flat and filters by type', async () => {
    signInResident();
    const api = mockApi({
      ...routesWith(),
      'GET /me/visitors': listOf([
        visitRaw({ status: 'EXITED', decidedByName: 'Meena' }),
        visitRaw({
          id: 2,
          status: 'DENIED',
          visitorType: 'CAB',
          visitor: { id: 9, name: 'Ola', visitCount: 1 },
        }),
      ]),
    });
    wrap(<HistoryScreen />);
    expect(await screen.findAllByTestId('history-row')).toHaveLength(2);
    const q = urls(api, '/me/visitors')[0];
    expect(q.get('unitId')).toBe('51');
    expect(q.get('from')).toMatch(/^\d{4}-\d\d-\d\d$/);
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'CAB');
    expect(screen.getAllByTestId('history-row')).toHaveLength(1);
    expect(screen.getByText('Ola')).toBeInTheDocument();
  });
});
