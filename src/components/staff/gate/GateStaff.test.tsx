import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok, resetAll, sampleMe } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { STAFF_STANDARD, entryRaw, gatePersonRaw } from '@/test/staffFixtures';
import { setMe } from '@/lib/auth';
import { mapEntryResult, mapGatePerson } from '@/services/staffMappers';
import { StaffPlanGate } from '../StaffPlanGate';
import { STAFF_FEATURE, STAFF_PERMS } from '../format';
import { CheckinCodeScreen } from './CheckinCodeScreen';
import { GateInsideScreen, matchesFilter } from './GateInsideScreen';
import { GateStaffScreen } from './GateStaffScreen';
import { EntryQueue, cardWarnings, entryOutcome, scheduleWarning } from './gateFormat';

vi.mock('next/navigation', () => navigationMock());
vi.mock('qrcode', () => ({
  default: { toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,AAAA') },
}));
// the camera is not available in jsdom: the scanner stub hands back what a QR card would contain
const scanText = { current: 'SA1.1.H.701.2.q9Zt0sJx3Lw8bR1mNc2YkA' };
vi.mock('@/components/amenities/gate/QrScanner', () => ({
  canScan: () => false,
  QrScanner: ({ onResult }: { onResult: (t: string) => void }) => (
    <button onClick={() => onResult(scanText.current)}>Simulate scan</button>
  ),
}));
beforeEach(() => resetAll());
afterEach(() => vi.useRealTimers());

const GUARD = ['gate.staff_entry.create'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
type Routes = Parameters<typeof mockApi>[0];
function show(ui: React.ReactElement, routes: Routes, perms = GUARD, features = STAFF_STANDARD) {
  signInAs(perms, features);
  const api = mockApi(routes);
  render(ui);
  return api;
}
const keypad = () => screen.getByRole('group', { name: 'Passcode keypad' });
const tap = async (digits: string) => {
  for (const d of digits) await userEvent.click(within(keypad()).getByRole('button', { name: d }));
};

describe('Guard Staff and help (11.3, 8.23, 8.24)', () => {
  it('resolves a passcode to the person card and records the entry in one tap', async () => {
    const api = show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': ok(gatePersonRaw()),
      'POST /gate/staff/entries': ok(entryRaw()),
    });
    await tap('583104');
    expect(screen.getByLabelText('Passcode')).toHaveValue('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    const card = await screen.findByRole('status', { name: 'Sunita Pawar, Cook' });
    expect(card).toHaveTextContent('A-1203, B-0402');
    expect(card).toHaveTextContent('A-1203 07:30-09:00');
    expect(card).toHaveTextContent('Police: Verified');
    expect(card).toHaveTextContent('98XXXXX221');
    expect(api.last('POST', '/gate/staff/lookup')?.body).toEqual({ passcode: '583104' });
    await userEvent.click(within(card).getByRole('button', { name: 'In' }));
    expect(await screen.findByText('Sunita Pawar entered at 08:02')).toBeInTheDocument();
    expect(screen.getByText('2 flats told.')).toBeInTheDocument();
    const body = api.last('POST', '/gate/staff/entries')?.body as Record<string, unknown>;
    expect(body).toEqual({
      clientEventId: expect.stringMatching(UUID),
      personType: 'HELP',
      personId: 701,
      method: 'GUARD_PASSCODE',
      direction: 'IN',
    });
    const init = api.fn.mock.calls.at(-1)![1] as RequestInit;
    expect(new Headers(init.headers).get('Idempotency-Key')).toBeNull();
    // now inside: the card offers Out
    expect(
      within(screen.getByRole('status', { name: 'Sunita Pawar, Cook' })).getByRole('button', { name: 'Out' }),
    ).toBeInTheDocument();
  });

  it('shows the red Blocked card and alerts security on a tap, recording nothing', async () => {
    const api = show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': ok(
        gatePersonRaw({ status: 'BLACKLISTED', canEnter: false, blockReason: 'BLACKLISTED' }),
      ),
      'POST /gate/staff/entries': err(422, 'PERSON_BLACKLISTED', [
        { field: 'person', message: 'Theft complaint' },
      ]),
    });
    await userEvent.click(screen.getByRole('button', { name: 'Scan QR card' }));
    await userEvent.click(screen.getByRole('button', { name: 'Simulate scan' }));
    const card = await screen.findByRole('alert', { name: 'Sunita Pawar, Cook' });
    expect(card).toHaveAttribute('data-blocked', 'true');
    expect(card).toHaveTextContent('BLOCKED');
    expect(card).toHaveTextContent('Blacklisted. Do not allow entry.');
    expect(within(card).queryByRole('button', { name: 'In' })).toBeNull();
    expect(api.last('POST', '/gate/staff/lookup')?.body).toEqual({ qrPayload: scanText.current });
    await userEvent.click(within(card).getByRole('button', { name: 'Alert security' }));
    expect(await screen.findByText('Theft complaint. Security has been alerted.')).toBeInTheDocument();
    expect((api.last('POST', '/gate/staff/entries')?.body as { method: string }).method).toBe('GUARD_QR');
  });

  it('lets in with a reason when police verification is required (BR-20-26)', async () => {
    const api = show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': ok(
        gatePersonRaw({
          canEnter: false,
          blockReason: 'VERIFICATION_REQUIRED',
          verificationStatus: 'NOT_SUBMITTED',
        }),
      ),
      'POST /gate/staff/entries': ok(entryRaw()),
    });
    await tap('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    const card = await screen.findByRole('status', { name: 'Sunita Pawar, Cook' });
    expect(card).toHaveTextContent('Police verification is not done. Let in only with a reason.');
    expect(within(card).queryByRole('button', { name: 'In' })).toBeNull();
    await userEvent.click(within(card).getByRole('button', { name: 'Let in with a reason' }));
    const dialog = screen.getByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Resident came to the gate');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Let in' }));
    expect(await screen.findByText('Sunita Pawar entered at 08:02')).toBeInTheDocument();
    expect(api.last('POST', '/gate/staff/entries')?.body).toMatchObject({
      direction: 'IN',
      overrideReason: 'Resident came to the gate',
    });
  });

  it('opens the override when the server asks for verification after In', async () => {
    show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': ok(gatePersonRaw()),
      'POST /gate/staff/entries': err(422, 'VERIFICATION_REQUIRED'),
    });
    await tap('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    await userEvent.click(
      within(await screen.findByRole('status', { name: 'Sunita Pawar, Cook' })).getByRole('button', {
        name: 'In',
      }),
    );
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Let Sunita Pawar in without police verification?',
    );
  });

  it('searches by name, opens a staff member and marks them out', async () => {
    const guard = gatePersonRaw({
      personType: 'STAFF',
      personId: 5001,
      name: 'Ramesh Yadav',
      label: 'SECURITY_GUARD',
      units: [],
      todaySchedule: [{ shiftName: 'General', startTime: '09:00:00', endTime: '18:00:00' }],
      insideNow: true,
      openVisitId: 88001,
    });
    const api = show(<GateStaffScreen />, {
      'GET /gate/staff/search': ok({ items: [guard] }),
      'POST /gate/staff/entries': ok(
        entryRaw({
          personType: 'STAFF',
          personId: 5001,
          direction: 'OUT',
          outAt: '2026-10-30T12:40:00.000Z',
          notifiedUnits: 0,
        }),
      ),
    });
    await userEvent.type(screen.getByLabelText('Name or last 4 digits of the mobile'), 'Ra');
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Society staff' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Search' }));
    const results = await screen.findByRole('list', { name: 'Search results' });
    const q = new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams;
    expect(q.get('q')).toBe('Ra');
    expect(q.get('personType')).toBe('STAFF');
    expect(results).toHaveTextContent('General 09:00-18:00');
    await userEvent.click(within(results).getByRole('button', { name: 'Open Ramesh Yadav' }));
    const cards = screen.getAllByRole('status', { name: 'Ramesh Yadav, Security guard' });
    await userEvent.click(within(cards[0]!).getByRole('button', { name: 'Out' }));
    expect(await screen.findByText('Ramesh Yadav left at 18:10')).toBeInTheDocument();
    expect(api.last('POST', '/gate/staff/entries')?.body).toMatchObject({
      personType: 'STAFF',
      personId: 5001,
      method: 'GUARD_SEARCH',
      direction: 'OUT',
    });
  });

  it('keeps an entry on the console when offline and sends it later with the same id and time', async () => {
    let down = true;
    const api = show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': ok(gatePersonRaw()),
      'POST /gate/staff/entries': () => {
        if (down) throw new TypeError('Failed to fetch');
        return ok(entryRaw({ isOfflineCapture: true }));
      },
    });
    await tap('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    await userEvent.click(
      within(await screen.findByRole('status', { name: 'Sunita Pawar, Cook' })).getByRole('button', {
        name: 'In',
      }),
    );
    expect(await screen.findByText('Sunita Pawar: saved on this console')).toBeInTheDocument();
    const first = api.calls.filter(c => c.path === '/gate/staff/entries')[0]!.body as Record<string, string>;
    down = false;
    await userEvent.click(screen.getByRole('button', { name: 'Send saved entries (1)' }));
    expect(await screen.findByText('1 saved entry sent')).toBeInTheDocument();
    const second = api.calls.filter(c => c.path === '/gate/staff/entries')[1]!.body as Record<string, string>;
    expect(second.clientEventId).toBe(first.clientEventId);
    expect(second.occurredAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(screen.queryByRole('button', { name: /Send saved entries/ })).toBeNull();
  });

  it('reports an unknown card and a bad QR, and already inside', async () => {
    show(<GateStaffScreen />, {
      'POST /gate/staff/lookup': [err(404, 'CREDENTIAL_NOT_RECOGNISED'), ok(gatePersonRaw())],
      'POST /gate/staff/entries': err(409, 'ALREADY_INSIDE'),
    });
    await tap('111111');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    expect(await screen.findByText('Card or passcode not recognised.')).toBeInTheDocument();
    scanText.current = 'x'.repeat(121);
    await userEvent.click(screen.getByRole('button', { name: 'Scan QR card' }));
    await userEvent.click(screen.getByRole('button', { name: 'Simulate scan' }));
    expect(screen.getByText('This QR code is not a staff or help card')).toBeInTheDocument();
    scanText.current = 'SA1.1.H.701.2.q9Zt0sJx3Lw8bR1mNc2YkA';
    await tap('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    await userEvent.click(
      within(await screen.findByRole('status', { name: 'Sunita Pawar, Cook' })).getByRole('button', {
        name: 'In',
      }),
    );
    expect(await screen.findByText('Already inside.')).toBeInTheDocument();
    expect(
      within(screen.getByRole('status', { name: 'Sunita Pawar, Cook' })).getByRole('button', { name: 'Out' }),
    ).toBeInTheDocument();
  });

  it('shows the card without In / Out when the plan keeps gate entry read-only, and links the check-in code', async () => {
    show(
      <GateStaffScreen />,
      { 'POST /gate/staff/lookup': ok(gatePersonRaw()) },
      GUARD,
      STAFF_STANDARD.filter(f => f !== STAFF_FEATURE.gateEntry),
    );
    expect(screen.getByRole('link', { name: 'Check-in code' })).toHaveAttribute(
      'href',
      '/gate/staff/checkin-code',
    );
    expect(screen.getByRole('link', { name: 'Inside now' })).toHaveAttribute('href', '/gate/staff/inside');
    await tap('583104');
    await userEvent.click(screen.getByRole('button', { name: 'Check passcode' }));
    const card = await screen.findByRole('status', { name: 'Sunita Pawar, Cook' });
    expect(within(card).queryByRole('button', { name: 'In' })).toBeNull();
  });

  it('asks for access without gate.staff_entry.create', async () => {
    signInAs(['gate.visitors.view'], STAFF_STANDARD);
    mockApi({});
    render(
      <StaffPlanGate title="Staff and help entry" view={STAFF_PERMS.gate} feature={STAFF_FEATURE.gateEntry}>
        <GateStaffScreen />
      </StaffPlanGate>,
    );
    expect(await screen.findByText('You do not have access')).toBeInTheDocument();
  });
});

describe('Inside now (11.3)', () => {
  const inside = ok({
    staff: [
      {
        visitId: 88001,
        personType: 'STAFF',
        personId: 5001,
        name: 'Ramesh Yadav',
        label: 'SECURITY_GUARD',
        photoFileId: null,
        inAt: '2026-10-30T03:25:00.000Z',
        gate: 'Main gate',
        units: [],
      },
    ],
    help: [
      {
        visitId: 88031,
        personType: 'HELP',
        personId: 701,
        name: 'Sunita Pawar',
        label: 'COOK',
        photoFileId: null,
        inAt: '2026-10-30T02:32:00.000Z',
        gate: null,
        units: ['A-1203', 'B-0402'],
      },
    ],
  });

  it('lists staff and help with the time in, filters, and marks out', async () => {
    const api = show(<GateInsideScreen />, {
      'GET /gate/staff/inside': inside,
      'POST /gate/staff/entries': ok(
        entryRaw({ direction: 'OUT', outAt: '2026-10-30T03:41:00.000Z', notifiedUnits: 0 }),
      ),
    });
    const help = await screen.findByRole('list', { name: 'Domestic help' });
    expect(help).toHaveTextContent('Sunita Pawar');
    expect(help).toHaveTextContent('Cook · A-1203, B-0402');
    expect(help).toHaveTextContent('In 08:02');
    expect(screen.getByRole('list', { name: 'Society staff' })).toHaveTextContent(
      'Security guard · Main gate',
    );
    expect(screen.getByText('Society staff (1)')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('Filter by name or flat'), 'b-04');
    expect(screen.getByText('Society staff (0)')).toBeInTheDocument();
    expect(screen.getByText('Domestic help (1)')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Mark Sunita Pawar out' }));
    expect(await screen.findByText('Sunita Pawar left at 09:11')).toBeInTheDocument();
    expect(api.last('POST', '/gate/staff/entries')?.body).toMatchObject({
      personType: 'HELP',
      personId: 701,
      method: 'GUARD_SEARCH',
      direction: 'OUT',
    });
    expect(api.calls.filter(c => c.path === '/gate/staff/inside').length).toBe(2);
  });

  it('offline: a plain sentence, the entry screen link and Home (no generic error)', async () => {
    show(<GateInsideScreen />, {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Promise.reject(new TypeError('Failed to fetch'))),
    );
    expect(await screen.findByTestId('gate-staff-inside-offline')).toHaveTextContent(
      'The staff inside list needs the internet.',
    );
    expect(screen.getByTestId('gate-home-link')).toHaveAttribute('href', '/gate');
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
  });

  it('shows the error of a failed Mark out', async () => {
    show(<GateInsideScreen />, {
      'GET /gate/staff/inside': inside,
      'POST /gate/staff/entries': err(409, 'NOT_INSIDE'),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Mark Ramesh Yadav out' }));
    expect(await screen.findByText('Ramesh Yadav: Not inside.')).toBeInTheDocument();
  });
});

describe('Self check-in code (11.3, BR-20-33)', () => {
  it('shows the code with the society name and fetches a new one every 50 seconds', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signInAs(GUARD, STAFF_STANDARD);
    setMe(
      sampleMe({
        permissions: GUARD,
        features: STAFF_STANDARD,
        memberships: [
          {
            societyId: 1,
            societyName: 'Sky Heights',
            city: 'Pune',
            societyStatus: 'ACTIVE',
            memberId: 1,
            roleKey: 'guard',
            roleName: 'Guard',
            roleScope: 'SOCIETY',
            status: 'ACTIVE',
          },
        ],
      }),
    );
    const expires = () => new Date(Date.now() + 120_000).toISOString();
    const api = mockApi({
      'GET /gate/staff/checkin-code': () => ok({ payload: 'SAA1.1.29844213.Xk3vQ9', expiresAt: expires() }),
    });
    render(<CheckinCodeScreen />);
    expect(await screen.findByRole('img', { name: 'Self check-in code' })).toBeInTheDocument();
    expect(screen.getByText('Sky Heights')).toBeInTheDocument();
    expect(api.calls).toHaveLength(1);
    await act(() => vi.advanceTimersByTimeAsync(50_000));
    await waitFor(() => expect(api.calls).toHaveLength(2));
  });

  it('says when self check-in is turned off', async () => {
    show(<CheckinCodeScreen />, { 'GET /gate/staff/checkin-code': err(422, 'SELF_CHECKIN_DISABLED') });
    expect(await screen.findByText('Self check-in is turned off for this society.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Self check-in code' })).toBeNull();
  });
});

describe('gate helpers', () => {
  it('notes only an empty schedule; the server decides who may enter', () => {
    expect(scheduleWarning([])).toBe('NONE');
    expect(scheduleWarning([{ unitLabel: 'A-1203', from: '07:30', to: '09:00' }])).toBeNull();
  });

  it('lists the card warnings', () => {
    const p = (o: object) => mapGatePerson(gatePersonRaw(o));
    expect(cardWarnings(p({}))).toEqual([]);
    expect(cardWarnings(p({ onAbsenceToday: true })).map(w => w.text)).toEqual([
      'A flat said this help is away today.',
    ]);
    expect(cardWarnings(p({ canEnter: false, blockReason: 'NO_ACTIVE_UNITS' }))[0]!.text).toBe(
      'Not working for any flat. Do not allow entry.',
    );
    expect(cardWarnings(p({ todaySchedule: [], personType: 'STAFF' }))[0]!.text).toBe('No shift today.');
    expect(cardWarnings(p({ verificationStatus: 'EXPIRED' }))[0]!.text).toBe('Police verification expired.');
  });

  it('writes the outcome and flushes the queue, keeping only what is still offline', async () => {
    expect(
      entryOutcome('Ramesh', mapEntryResult(entryRaw({ lateMinutes: 25, notifiedUnits: 0, replayed: true })))
        .text,
    ).toBe('Already recorded earlier. 25 minutes late for the shift.');
    const q = new EntryQueue();
    const body = (id: string) => ({
      clientEventId: id,
      personType: 'HELP' as const,
      personId: 701,
      method: 'GUARD_QR' as const,
      direction: 'IN' as const,
      occurredAt: '2026-10-30T02:32:00.000Z',
    });
    q.add({ body: body('a'), name: 'A' });
    q.add({ body: body('a'), name: 'A' });
    q.add({ body: body('b'), name: 'B' });
    q.add({ body: body('c'), name: 'C' });
    expect(q.size).toBe(3);
    const { ApiError } = await import('@/lib/apiClient');
    const r = await q.flush(async b => {
      if (b.clientEventId === 'b') throw new ApiError(0, 'NETWORK_ERROR', 'offline');
      if (b.clientEventId === 'c') throw new ApiError(409, 'ALREADY_INSIDE', 'inside');
      return mapEntryResult(entryRaw());
    });
    expect(r.sent).toHaveLength(1);
    expect(r.failed.map(f => f.entry.name)).toEqual(['C']);
    expect(q.items.map(i => i.body.clientEventId)).toEqual(['b']);
  });

  it('filters inside rows by name, label or flat', () => {
    const row = {
      personType: 'HELP' as const,
      personId: 1,
      visitId: 1,
      name: 'Sunita',
      label: 'ELDERLY_CARE',
      photoFileId: null,
      inAt: '',
      gate: null,
      units: ['A-1203'],
    };
    expect(matchesFilter(row, '')).toBe(true);
    expect(matchesFilter(row, 'elderly care')).toBe(true);
    expect(matchesFilter(row, 'a-12')).toBe(true);
    expect(matchesFilter(row, 'ramesh')).toBe(false);
  });
});
