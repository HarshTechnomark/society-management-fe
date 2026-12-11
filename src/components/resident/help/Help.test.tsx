import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, router, sampleMe, search } from '@/test/helpers';
import { appConfigRaw, shellRoutes, unitRaw, unitsRaw } from '@/test/residentFixtures';
import { ToastProvider } from '@/components/ui/Toast';
import { setMe } from '@/lib/auth';
import { HelpHub } from './HelpHub';
import { RequestStatusScreen } from './RequestStatusScreen';
import { SOS_COUNTDOWN_S, SosScreen } from './SosScreen';
import { SosStatusScreen } from './SosStatusScreen';

vi.mock('next/navigation', () => navigationMock());
vi.mock('@/components/helpdesk/resident/HelpHome', () => ({
  HelpHome: () => <p>module 15 help home</p>,
}));

const sosRaw = (over: Record<string, unknown> = {}) => ({
  id: 71,
  status: 'RAISED',
  category: 'MEDICAL',
  raisedVia: 'RESIDENT_APP',
  unitId: 51,
  unitLabel: 'B-1204',
  raisedByName: 'Rajesh Kulkarni',
  note: null,
  escalationLevel: 0,
  acknowledgedByName: null,
  acknowledgedAt: null,
  responderStatus: null,
  resolvedAt: null,
  resolutionNote: null,
  version: 1,
  createdAt: '2026-12-11T04:00:00.000Z',
  ...over,
});
const raisedRaw = (over: Record<string, unknown> = {}) => ({
  id: 71,
  status: 'RAISED',
  category: 'MEDICAL',
  unitLabel: 'B-1204',
  createdAt: '2026-12-11T04:00:00.000Z',
  notified: { guardsOnDuty: 2, committee: 3, emergencyContacts: 0 },
  duplicate: false,
  ...over,
});
const list = (rows: unknown[]) => ({
  ...ok(rows),
  extra: { pagination: { page: 1, limit: 20, total: rows.length, totalPages: 1 } },
});

function signIn() {
  const me = sampleMe({ permissions: ['resident.home.view', 'resident.helpdesk.view'] });
  me.session.clientApp = 'RESIDENT';
  setMe(me);
}
const wrap = (ui: React.ReactNode) => render(<ToastProvider>{ui}</ToastProvider>);
const setOnline = (v: boolean) =>
  Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });

beforeEach(() => {
  resetAll();
  signIn();
  setOnline(true);
});
afterEach(() => {
  vi.useRealTimers();
  setOnline(true);
});

describe('Help hub (spec 11.8)', () => {
  it('shows SOS, Call 112, emergency profile and requests from app-config features, then the Help home', async () => {
    mockApi({
      ...shellRoutes(appConfigRaw({ features: { ...appConfigRaw().features, approvalRequests: true } })),
    });
    wrap(<HelpHub />);
    expect(await screen.findByRole('link', { name: 'Emergency profile' })).toHaveAttribute(
      'href',
      '/resident/help/emergency-profile',
    );
    expect(screen.getByRole('link', { name: 'My requests' })).toHaveAttribute(
      'href',
      '/resident/help/requests',
    );
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
    expect(screen.getByRole('button', { name: 'SOS. Press and hold for 2 seconds' })).toBeInTheDocument();
    expect(screen.getByText('module 15 help home')).toBeInTheDocument();
  });

  it('hides entries whose feature is off (never role names)', async () => {
    mockApi({
      ...shellRoutes(
        appConfigRaw({
          features: { ...appConfigRaw().features, emergencyProfile: false, approvalRequests: false },
        }),
      ),
    });
    wrap(<HelpHub />);
    await screen.findByRole('link', { name: 'Call 112' });
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Emergency profile' })).toBeNull());
    expect(screen.queryByRole('link', { name: 'My requests' })).toBeNull();
  });

  it('a tap on the big SOS button opens the SOS screen (tap then confirm)', async () => {
    mockApi(shellRoutes());
    wrap(<HelpHub />);
    fireEvent.click(await screen.findByRole('button', { name: 'SOS. Press and hold for 2 seconds' }));
    expect(router.push).toHaveBeenCalledWith('/resident/help/sos');
  });
});

describe('SOS screen (spec 11.8, module 17 8.8.1)', () => {
  it('tap, confirm, 5 second countdown, then POST /me/sos with the category and one Idempotency-Key', async () => {
    const api = mockApi({
      ...shellRoutes(undefined, unitsRaw([unitRaw()])),
      'GET /me/sos': list([]),
      'POST /me/sos': ok(raisedRaw(), 'Help is on the way'),
    });
    wrap(<SosScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'Fire' }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: 'SOS. Press and hold for 2 seconds' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send SOS' }));
    expect(screen.getByText(`Sending SOS in ${SOS_COUNTDOWN_S} seconds`)).toBeInTheDocument();
    for (let i = 0; i < SOS_COUNTDOWN_S; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/resident/help/sos/71'));
    const call = api.last('POST', '/me/sos');
    expect(call?.body).toEqual({ category: 'FIRE' });
    const headers = (api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/me/sos') && c[1]?.method === 'POST',
    )?.[1]?.headers ?? {}) as Record<string, string>;
    expect(Object.entries(headers).some(([k, v]) => k.toLowerCase() === 'idempotency-key' && !!v)).toBe(true);
  });

  it('Cancel during the countdown sends nothing', async () => {
    const api = mockApi({ ...shellRoutes(), 'GET /me/sos': list([]), 'POST /me/sos': ok(raisedRaw()) });
    search.current = new URLSearchParams('hold=1');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    wrap(<SosScreen />);
    expect(screen.getByText('Sending SOS in 5 seconds')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(() => vi.advanceTimersByTimeAsync(7000));
    expect(api.last('POST', '/me/sos')).toBeUndefined();
    expect(screen.getByRole('button', { name: 'SOS. Press and hold for 2 seconds' })).toBeInTheDocument();
  });

  it('with several flats asks which flat and sends its unitId', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/sos': list([]),
      'POST /me/sos': ok(raisedRaw({ duplicate: true }), 'An SOS for this flat is already open'),
    });
    wrap(<SosScreen />);
    await userEvent.click(await screen.findByRole('button', { name: 'A-0301' }));
    fireEvent.click(screen.getByRole('button', { name: 'SOS. Press and hold for 2 seconds' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Send SOS' }));
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    await waitFor(() => expect(api.last('POST', '/me/sos')?.body).toEqual({ category: 'OTHER', unitId: 77 }));
    expect(await screen.findByText('An SOS for this flat is already open.')).toBeInTheDocument();
    expect(router.replace).toHaveBeenCalledWith('/resident/help/sos/71');
  });

  it('SOS_UNIT_REQUIRED brings back the form with "choose the flat"', async () => {
    mockApi({
      ...shellRoutes(),
      'GET /me/sos': list([]),
      'POST /me/sos': err(422, 'SOS_UNIT_REQUIRED'),
    });
    search.current = new URLSearchParams('hold=1');
    wrap(<SosScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Send now' }));
    expect(await screen.findByText('Choose the flat that needs help, then send again.')).toBeInTheDocument();
  });

  it('points to the open SOS of my flat', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/sos': list([sosRaw()]) });
    wrap(<SosScreen />);
    expect(await screen.findByRole('link', { name: 'See status' })).toHaveAttribute(
      'href',
      '/resident/help/sos/71',
    );
  });

  it('offline: no hold button, "Needs internet", Call 112 and Call the society office', async () => {
    setOnline(false);
    mockApi({ ...shellRoutes(), 'GET /me/sos': list([]) });
    wrap(<SosScreen />);
    expect(await screen.findByText('Needs internet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'SOS. Press and hold for 2 seconds' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Call 112' })).toHaveAttribute('href', 'tel:112');
    expect(await screen.findByRole('link', { name: 'Call the society office' })).toHaveAttribute(
      'href',
      'tel:9820099999',
    );
  });
});

describe('SOS status (spec 11.8)', () => {
  it('shows who is responding and cancels while RAISED', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/sos/71': ok(sosRaw()),
      'POST /me/sos/71/cancel': ok(sosRaw({ status: 'CANCELLED', version: 2 })),
    });
    wrap(<SosStatusScreen id={71} />);
    expect(await screen.findByText('Guards notified')).toBeInTheDocument();
    expect(screen.getByText('Committee notified')).toBeInTheDocument();
    expect(screen.getByText('Waiting for a guard to respond')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel SOS' }));
    await waitFor(() => expect(api.last('POST', '/me/sos/71/cancel')?.body).toEqual({}));
    expect(await screen.findByText('You cancelled this SOS')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel SOS' })).toBeNull();
  });

  it('acknowledged: the guard name, no Cancel', async () => {
    mockApi({
      ...shellRoutes(),
      'GET /me/sos/71': ok(
        sosRaw({ status: 'ACKNOWLEDGED', acknowledgedByName: 'Suresh', responderStatus: 'ON_THE_WAY' }),
      ),
    });
    wrap(<SosStatusScreen id={71} />);
    expect(await screen.findByText('Suresh is responding')).toBeInTheDocument();
    expect(screen.getByText('Help is coming')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel SOS' })).toBeNull();
  });

  it('an alert of another flat (404 SOS_NOT_FOUND) is "no longer available"', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/sos/99': err(404, 'SOS_NOT_FOUND') });
    wrap(<SosStatusScreen id={99} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });
});

describe('Request status (spec 11.8, module 14)', () => {
  const req = (over: Record<string, unknown> = {}) => ({
    id: 301,
    type: 'MOVE_IN',
    typeLabel: 'Move-in',
    title: 'Move-in B-1204 on 20 Dec',
    status: 'PENDING',
    statusLabel: 'Waiting for Secretary',
    submittedAt: '2026-12-10T05:00:00.000Z',
    decidedAt: null,
    reason: null,
    timeline: [{ label: 'Submitted', at: '2026-12-10T05:00:00.000Z' }],
    canCancel: true,
    version: 3,
    ...over,
  });

  it('shows the timeline and withdraws with version and reason', async () => {
    const api = mockApi({
      ...shellRoutes(),
      'GET /me/approval-requests/301': [
        ok(req()),
        ok(req({ status: 'CANCELLED', canCancel: false, statusLabel: 'Withdrawn' })),
      ],
      'POST /me/approval-requests/301/cancel': ok({}),
    });
    wrap(<RequestStatusScreen id={301} />);
    expect(await screen.findByText('Move-in B-1204 on 20 Dec')).toBeInTheDocument();
    expect(screen.getByText('Waiting for Secretary')).toBeInTheDocument();
    expect(screen.getByText('Submitted')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Withdraw' }));
    await userEvent.type(screen.getByRole('textbox'), 'Plans changed');
    const buttons = screen.getAllByRole('button', { name: 'Withdraw' });
    await userEvent.click(buttons[buttons.length - 1]!);
    await waitFor(() =>
      expect(api.last('POST', '/me/approval-requests/301/cancel')?.body).toEqual({
        version: 3,
        reason: 'Plans changed',
      }),
    );
    expect(await screen.findByText('Withdrawn')).toBeInTheDocument();
  });

  it('404 shows "no longer available"', async () => {
    mockApi({ ...shellRoutes(), 'GET /me/approval-requests/5': err(404, 'APPROVAL_NOT_FOUND') });
    wrap(<RequestStatusScreen id={5} />);
    expect(await screen.findByText('This item is no longer available.')).toBeInTheDocument();
  });
});
