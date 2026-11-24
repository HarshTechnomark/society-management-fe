import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GATE_FEATURES,
  cardRaw,
  deviceRaw,
  incidentRaw,
  keyRaw,
  roundRaw,
  shiftRaw,
  sosRaw,
} from '@/test/gateFixtures';
import { err, mockApi, navigationMock, ok, resetAll, search } from '@/test/helpers';
import { signInAs } from '@/test/residentsHelpers';
import { ToastProvider } from '@/components/ui/Toast';
import { entitlementsStore } from '@/lib/entitlements';
import { SecurityScreen } from './SecurityScreen';

vi.mock('next/navigation', () => navigationMock());
beforeEach(resetAll);

const GUARDS = [
  'security.guards.view',
  'security.guards.create',
  'security.guards.edit',
  'security.guards.delete',
];
const INC = ['security.incidents.view', 'security.incidents.edit'];
const CARDS = [
  'security.access_cards.view',
  'security.access_cards.create',
  'security.access_cards.edit',
  'security.access_cards.delete',
];
const base = {
  'GET /locations': ok([{ id: 1, nodeType: 'AREA', areaType: 'GATE', name: 'Main Gate', children: [] }]),
  'GET /members': ok([{ id: 1, userId: 88, name: 'Pradeep Singh' }]),
};
const wrap = (tab?: string) => {
  if (tab) search.current = new URLSearchParams(`tab=${tab}`);
  return render(
    <ToastProvider>
      <SecurityScreen />
    </ToastProvider>,
  );
};
/** The query string of the last GET to `path`. */
const queryOf = (api: ReturnType<typeof mockApi>, path: string) => {
  const urls = api.fn.mock.calls
    .map(c => new URL(String(c[0])))
    .filter(u => u.pathname.replace(/^\/api\/v1/, '') === path);
  return urls[urls.length - 1]?.searchParams;
};
const reference = () => screen.findByText('req_test');

describe('Guards and devices tab', () => {
  it('shows skeleton rows first, then the empty state with Add device', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/guard-devices': ok([]) });
    wrap();
    expect(screen.getAllByTestId('skeleton-row').length).toBeGreaterThan(0);
    expect(await screen.findByText('No gate devices')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Add device' }).length).toBe(2);
  });
  it('shows ErrorState with the request reference', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/guard-devices': err(500, 'INTERNAL_ERROR') });
    wrap();
    expect(await reference()).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
  it('asks for a pairing code with the version and shows it large', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-devices': ok([deviceRaw({ status: 'PENDING_PAIRING', online: false })]),
      'POST /security/guard-devices/9/pairing-code': ok({
        pairingCode: 'ABCD-EFGH',
        pairingCodeExpiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
      }),
    });
    wrap();
    expect(await screen.findByRole('img', { name: 'Offline' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Pairing code' }));
    expect(await screen.findByTestId('pairing-code')).toHaveTextContent('ABCD-EFGH');
    expect(api.last('POST', '/security/guard-devices/9/pairing-code')?.body).toEqual({ version: 3 });
  });
  it('resets a guard PIN with the user and the device version', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-devices': ok([deviceRaw()]),
      'POST /security/guard-devices/9/reset-pin': ok(deviceRaw({ enrolledGuards: [] })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Reset PIN' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Reset PIN' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/guard-devices/9/reset-pin')?.body).toEqual({
        userId: 88,
        version: 3,
      }),
    );
  });
  it('renames a device and makes it roving', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-devices': ok([deviceRaw({ gate: { id: 1, name: 'Main Gate' } })]),
      'PATCH /security/guard-devices/9': ok(deviceRaw({ name: 'Tower gate tablet', gate: null })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText(/^Name/);
    await userEvent.clear(name);
    await userEvent.type(name, 'Tower gate tablet');
    await userEvent.selectOptions(within(dialog).getByLabelText('Gate'), '');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/security/guard-devices/9')?.body).toEqual({
        name: 'Tower gate tablet',
        gateNodeId: null,
        version: 3,
      }),
    );
  });
});

describe('Roster tab', () => {
  it('asks for the week as ISO instants in India time', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({ ...base, 'GET /security/guard-shifts': ok([]) });
    wrap('roster');
    expect(await screen.findByText('No shifts this week')).toBeInTheDocument();
    const q = queryOf(api, '/security/guard-shifts')!;
    expect(q.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+05:30$/);
    expect(q.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}T23:59:59\+05:30$/);
    expect(q.get('limit')).toBe('100');
    expect(screen.getAllByRole('button', { name: 'Add shifts' })).toHaveLength(2);
  });
  it('shows ErrorState with the reference', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/guard-shifts': err(500, 'INTERNAL_ERROR') });
    wrap('roster');
    expect(await reference()).toBeInTheDocument();
  });
  it('shows the upgrade card when shift handover is not in the plan', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/guard-shifts': err(402, 'FEATURE_NOT_IN_PLAN') });
    wrap('roster');
    expect(await screen.findByText(/The shift roster is not available in your plan/)).toBeInTheDocument();
  });
  it('adds shifts in bulk for the ticked days', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-shifts': ok([]),
      'POST /security/guard-shifts': ok([shiftRaw()]),
    });
    wrap('roster');
    await screen.findByText('No shifts this week');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add shifts' })[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Guard'), '88');
    await userEvent.selectOptions(within(dialog).getByLabelText('Gate'), '1');
    const days = within(dialog).getAllByRole('checkbox');
    await userEvent.click(days[0]);
    await userEvent.click(days[1]);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add shifts' }));
    await waitFor(() => expect(api.last('POST', '/security/guard-shifts')).toBeTruthy());
    const body = api.last('POST', '/security/guard-shifts')!.body as { shifts: Record<string, unknown>[] };
    expect(body.shifts).toHaveLength(2);
    expect(body.shifts[0]).toMatchObject({ guardUserId: 88, gateNodeId: 1 });
    expect(String(body.shifts[0].plannedStart)).toMatch(/T08:00:00\+05:30$/);
  });
  it('shows missed chips and handover notes, and cancels a scheduled shift', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const now = new Date().toISOString();
    const api = mockApi({
      ...base,
      'GET /security/guard-shifts': ok([
        shiftRaw({
          id: 302,
          plannedStart: now,
          plannedEnd: now,
          gate: { id: 1, name: 'Main Gate' },
          status: 'MISSED',
        }),
        shiftRaw({
          plannedStart: now,
          plannedEnd: now,
          gate: { id: 1, name: 'Main Gate' },
          guardName: 'Ravi Kumar',
          handoverNote: 'Gate 2 light fused',
        }),
      ]),
      'POST /security/guard-shifts/301/cancel': ok(shiftRaw({ status: 'CANCELLED' })),
    });
    wrap('roster');
    const table = await screen.findByRole('table', { name: 'Shift roster' });
    expect(within(table).getByText('Missed')).toBeInTheDocument();
    expect(within(table).getByText(/Gate 2 light fused/)).toBeInTheDocument();
    await userEvent.click(within(table).getByText('Ravi Kumar'));
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel shift' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel shift' });
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Guard on leave');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel shift' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/guard-shifts/301/cancel')?.body).toEqual({
        reason: 'Guard on leave',
        version: 1,
      }),
    );
  });
});

describe('Patrol tab', () => {
  const patrol = {
    'GET /security/patrol-checkpoints': ok([
      {
        id: 41,
        locationNodeId: 1,
        locationName: 'Main Gate',
        name: 'Pump room',
        scanToken: 'Ab12Cd34Ef56Gh78',
        qrUrl: 'https://gate.societyapp.in/cp/Ab12Cd34Ef56Gh78',
        nfcUid: '04A1B2C3',
        status: 'ACTIVE',
        version: 2,
      },
    ]),
    'GET /security/patrol-plans': ok({ plans: [], version: 0 }),
  };
  it('shows empty states with their actions and asks rounds in ISO instants', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/patrol-checkpoints': ok([]),
      'GET /security/patrol-plans': ok({ plans: [], version: 0 }),
      'GET /security/patrol-rounds': ok({
        items: [],
        compliance: { rounds: 0, completed: 0, partial: 0, missed: 0, scanPct: null },
      }),
    });
    wrap('patrol');
    expect(await screen.findByText('No checkpoints')).toBeInTheDocument();
    expect(await screen.findByText('No patrol plans')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add plan' })).toBeInTheDocument();
    expect(await screen.findByText('No rounds in these days')).toBeInTheDocument();
    const q = queryOf(api, '/security/patrol-rounds')!;
    expect(q.get('from')).toMatch(/T00:00:00\+05:30$/);
    expect(q.get('to')).toMatch(/T23:59:59\+05:30$/);
  });
  it('opens Print QR and clears the NFC tag on edit with null', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      ...patrol,
      'GET /security/patrol-rounds': ok({ items: [], compliance: { rounds: 0, scanPct: null } }),
      'PATCH /security/patrol-checkpoints/41': ok({ id: 41, name: 'Pump room', version: 3 }),
    });
    wrap('patrol');
    await userEvent.click(await screen.findByRole('button', { name: 'Print QR' }));
    const qr = await screen.findByRole('dialog', { name: 'Pump room' });
    expect(within(qr).getByRole('button', { name: 'Print' })).toBeInTheDocument();
    await userEvent.click(within(qr).getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit checkpoint' });
    await userEvent.clear(within(dialog).getByLabelText(/NFC tag/));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/security/patrol-checkpoints/41')?.body).toEqual({
        locationNodeId: 1,
        name: 'Pump room',
        nfcUid: null,
        version: 2,
      }),
    );
  });
  it('saves a new plan with PUT and the setting version', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      ...patrol,
      'GET /security/patrol-rounds': ok({ items: [], compliance: { rounds: 0, scanPct: null } }),
      'PUT /security/patrol-plans': ok({ plans: [], version: 1 }),
    });
    wrap('patrol');
    await userEvent.click(await screen.findByRole('button', { name: 'Add plan' }));
    await userEvent.type(screen.getByLabelText('Name'), 'Night round');
    await userEvent.type(screen.getByLabelText(/Start times/), '22:00, 02:00');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Pump room' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save plans' }));
    await waitFor(() =>
      expect(api.last('PUT', '/security/patrol-plans')?.body).toEqual({
        plans: [
          {
            key: 'night-round',
            name: 'Night round',
            startTimes: ['22:00', '02:00'],
            windowMinutes: 45,
            checkpointIds: [41],
            ordered: false,
            active: true,
          },
        ],
        version: 0,
      }),
    );
  });
  it('opens the round drawer with checkpoints and scans', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({
      ...base,
      ...patrol,
      'GET /security/patrol-rounds': ok({
        items: [roundRaw({ status: 'PARTIAL', validScanCount: 1, expectedCount: 2 })],
        compliance: { rounds: 1, completed: 0, partial: 1, missed: 0, scanPct: 50 },
      }),
      'GET /security/patrol-rounds/700': ok({
        ...roundRaw({ status: 'PARTIAL', validScanCount: 1, expectedCount: 2 }),
        checkpoints: [
          { id: 41, name: 'Pump room', scanned: true, valid: true },
          { id: 42, name: 'Terrace', scanned: false, valid: false },
        ],
        scans: [
          {
            id: 1,
            checkpointId: 41,
            checkpointName: 'Pump room',
            guardName: 'Pradeep Singh',
            scannedAt: '2026-11-18T16:40:00.000Z',
            distanceMeters: 8,
            isValid: true,
            observation: 'WATER_LEAK',
          },
        ],
      }),
    });
    wrap('patrol');
    expect(await screen.findByTestId('compliance')).toHaveTextContent('Compliance 50%');
    await userEvent.click(screen.getByRole('button', { name: 'Night round' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByText('Terrace: not scanned')).toBeInTheDocument();
    expect(within(drawer).getByText(/8 m away · Water leak/)).toBeInTheDocument();
  });
  it('shows ErrorState with the reference for rounds', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, ...patrol, 'GET /security/patrol-rounds': err(500, 'INTERNAL_ERROR') });
    wrap('patrol');
    expect(await reference()).toBeInTheDocument();
  });
});

describe('Incidents tab', () => {
  it('shows the empty state with Report incident, skeleton first', async () => {
    signInAs(INC, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/incidents': ok([]) });
    wrap();
    expect(screen.getAllByTestId('skeleton-row').length).toBeGreaterThan(0);
    expect(await screen.findByText('No incidents')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Report incident' }).length).toBe(2);
  });
  it('shows the upgrade card and ErrorState with the reference', async () => {
    signInAs(INC, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/incidents': err(402, 'FEATURE_NOT_IN_PLAN') });
    const { unmount } = wrap();
    expect(await screen.findByText(/Incident reports is not available in your plan/)).toBeInTheDocument();
    unmount();
    mockApi({ ...base, 'GET /security/incidents': err(500, 'INTERNAL_ERROR') });
    wrap();
    expect(await reference()).toBeInTheDocument();
  });
  it('reports an incident with an Idempotency-Key', async () => {
    signInAs(INC, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/incidents': ok([]),
      'POST /security/incidents': ok(incidentRaw()),
    });
    wrap();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Report incident' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Title/), 'Bicycle stolen');
    await userEvent.selectOptions(within(dialog).getByLabelText('Category'), 'THEFT');
    await userEvent.type(within(dialog).getByLabelText('What happened'), 'A blue bicycle was taken.');
    await userEvent.type(within(dialog).getByLabelText('Or describe the place'), 'B wing parking');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Report' }));
    await waitFor(() => expect(api.last('POST', '/security/incidents')).toBeTruthy());
    expect(api.last('POST', '/security/incidents')?.body).toMatchObject({
      title: 'Bicycle stolen',
      category: 'THEFT',
      severity: 'MEDIUM',
      locationText: 'B wing parking',
    });
    const init = api.fn.mock.calls.find(c => String(c[0]).endsWith('/security/incidents'))?.[1];
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
  });
  it('unassigns and raises severity in one PATCH; filters by severity', async () => {
    signInAs(INC, GATE_FEATURES);
    const assigned = incidentRaw({ assignedToUserId: 88, assignedToName: 'Pradeep Singh' });
    const api = mockApi({
      ...base,
      'GET /security/incidents': ok([assigned]),
      'GET /security/incidents/61': ok(assigned),
      'PATCH /security/incidents/61': ok(incidentRaw({ severity: 'CRITICAL' })),
    });
    wrap();
    await userEvent.selectOptions(await screen.findByLabelText('Severity'), 'HIGH');
    await waitFor(() => expect(queryOf(api, '/security/incidents')?.get('severity')).toBe('HIGH'));
    await userEvent.click(await screen.findByRole('button', { name: 'Bicycle stolen from B wing' }));
    const drawer = await screen.findByRole('dialog');
    await within(drawer).findByRole('option', { name: 'Pradeep Singh' });
    await userEvent.selectOptions(within(drawer).getByLabelText('Assigned to'), '');
    await userEvent.selectOptions(within(drawer).getAllByLabelText('Severity')[0], 'CRITICAL');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/security/incidents/61')?.body).toEqual({
        severity: 'CRITICAL',
        assignedToUserId: null,
        version: 1,
      }),
    );
  });
  it('shows evidence photos and the timeline in the drawer', async () => {
    signInAs(INC, GATE_FEATURES);
    const withFiles = incidentRaw({
      files: [{ fileId: 5, url: 'https://files.example/5.jpg', name: 'cctv.jpg' }],
      timeline: [
        { at: '2026-11-18T20:05:00.000Z', label: 'Reported', byName: 'Pradeep Singh' },
        { at: '2026-11-18T21:00:00.000Z', label: 'Under review', byName: 'Office' },
      ],
    });
    mockApi({
      ...base,
      'GET /security/incidents': ok([withFiles]),
      'GET /security/incidents/61': ok(withFiles),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Bicycle stolen from B wing' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByRole('img', { name: 'cctv.jpg' })).toHaveAttribute(
      'src',
      'https://files.example/5.jpg',
    );
    const timeline = within(drawer).getByRole('list', { name: 'Incident timeline' });
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(2);
  });
});

describe('SOS tab', () => {
  it('shows the history empty state with Raise SOS', async () => {
    signInAs(INC, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/sos': ok([]) });
    wrap('sos');
    expect(await screen.findByText('No SOS alerts yet')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Raise SOS' }).length).toBe(2);
  });
  it('shows ErrorState with the reference for open alerts and history', async () => {
    signInAs(INC, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/sos': err(500, 'INTERNAL_ERROR') });
    wrap('sos');
    await waitFor(() => expect(screen.getAllByText('req_test')).toHaveLength(2));
  });
  it('asks open alerts by status, oldest first', async () => {
    signInAs(INC, GATE_FEATURES);
    const api = mockApi({ ...base, 'GET /security/sos': ok([]) });
    wrap('sos');
    await screen.findByText('No SOS alerts yet');
    const statuses = api.fn.mock.calls
      .map(c => new URL(String(c[0])))
      .filter(u => u.pathname.endsWith('/security/sos'))
      .map(u => `${u.searchParams.get('status')}:${u.searchParams.get('sortOrder')}`);
    expect(statuses).toEqual(expect.arrayContaining(['RAISED:asc', 'ACKNOWLEDGED:asc']));
  });
  it('raises an SOS for a common place', async () => {
    signInAs(INC, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/sos': ok([]),
      'POST /security/sos': ok({
        id: 9002,
        status: 'RAISED',
        duplicate: false,
        notified: { guardsOnDuty: 2, committee: 3, emergencyContacts: 0 },
      }),
    });
    wrap('sos');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Raise SOS' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Where'), 'place');
    await userEvent.selectOptions(within(dialog).getByLabelText('Place'), '1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Raise SOS' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/sos')?.body).toEqual({ category: 'SECURITY', locationNodeId: 1 }),
    );
  });
  it('shows the history and the detail timeline', async () => {
    signInAs(INC, GATE_FEATURES);
    const closed = sosRaw({
      status: 'RESOLVED',
      acknowledgedByName: 'Pradeep Singh',
      resolutionNote: 'Ambulance came',
    });
    mockApi({
      ...base,
      'GET /security/sos': [ok([]), ok([]), ok([closed])],
      'GET /security/sos/9001': ok({
        ...closed,
        timeline: [
          { at: '2026-11-19T09:58:00.000Z', label: 'Raised', byName: 'Suman Rao' },
          { at: '2026-11-19T10:00:00.000Z', label: 'Acknowledged', byName: 'Pradeep Singh' },
          { at: '2026-11-19T10:20:00.000Z', label: 'Resolved', note: 'Ambulance came' },
        ],
      }),
    });
    wrap('sos');
    const table = await screen.findByRole('table', { name: 'SOS history' });
    await userEvent.click(within(table).getByRole('button', { name: /Medical · B-504/ }));
    const drawer = await screen.findByRole('dialog');
    const timeline = await within(drawer).findByRole('list', { name: 'SOS timeline' });
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(3);
    expect(within(drawer).queryByText('Emergency profiles')).not.toBeInTheDocument();
  });
});

describe('Access cards tab', () => {
  it('shows the empty state with Issue card, the upgrade card and ErrorState', async () => {
    signInAs(CARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/access-cards': ok([]) });
    const first = wrap();
    expect(await screen.findByText('No cards')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Issue card' }).length).toBe(2);
    first.unmount();
    mockApi({ ...base, 'GET /security/access-cards': err(402, 'FEATURE_NOT_IN_PLAN') });
    const second = wrap();
    expect(
      await screen.findByText(/Access cards and the key register is not available in your plan/),
    ).toBeInTheDocument();
    second.unmount();
    mockApi({ ...base, 'GET /security/access-cards': err(500, 'INTERNAL_ERROR') });
    wrap();
    expect(await reference()).toBeInTheDocument();
  });
  it('returns a card with a deduction in paise', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([cardRaw()]),
      'POST /security/access-cards/12/return': ok(cardRaw({ status: 'RETURNED' })),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Return' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/The rest of the ₹500 deposit is refunded/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Moving out of B-1203');
    await userEvent.type(within(dialog).getByLabelText(/Deduction/), '100');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Card returned' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/access-cards/12/return')?.body).toEqual({
        deductionPaise: 10000,
        reason: 'Moving out of B-1203',
        version: 2,
      }),
    );
  });
  it('refuses a deduction above the deposit without calling the API', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({ ...base, 'GET /security/access-cards': ok([cardRaw()]) });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Return' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Moving out');
    await userEvent.type(within(dialog).getByLabelText(/Deduction/), '600');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Card returned' }));
    expect(await within(dialog).findByText('The deduction is more than the deposit.')).toBeInTheDocument();
    expect(api.last('POST', '/security/access-cards/12/return')).toBeUndefined();
  });
  it('reports a card lost with a replacement fee', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([cardRaw()]),
      'POST /security/access-cards/12/report-lost': ok(cardRaw({ status: 'LOST' })),
    });
    wrap();
    const table = await screen.findByRole('table', { name: 'Access cards' });
    await userEvent.click(within(table).getByRole('button', { name: 'Lost' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/The ₹500 deposit is kept/)).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText(/^Note/), 'Lost in the gym');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /replacement fee/ }));
    await userEvent.type(within(dialog).getByLabelText(/Fee in rupees/), '250');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Report lost' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/access-cards/12/report-lost')?.body).toEqual({
        note: 'Lost in the gym',
        chargeReplacementFee: true,
        replacementFeePaise: 25000,
        version: 2,
      }),
    );
  });
  it('cancels a card waiting for its deposit', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([cardRaw({ status: 'PENDING_DEPOSIT' })]),
      'POST /security/access-cards/12/cancel': ok(cardRaw({ status: 'CANCELLED' })),
    });
    wrap();
    expect(await screen.findByText('Deposit pending', { selector: 'span' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Reason/), 'Resident changed mind');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel card' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/access-cards/12/cancel')?.body).toEqual({
        reason: 'Resident changed mind',
        version: 2,
      }),
    );
  });
});

describe('Key register tab', () => {
  it('asks keys out by due time and shows the empty state with Issue key', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([]),
      'GET /security/key-register': ok([]),
    });
    wrap('keys');
    expect(await screen.findByText('No keys out')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Issue key' }).length).toBe(2);
    const q = queryOf(api, '/security/key-register')!;
    expect(q.get('status')).toBe('OUT');
    expect(q.get('sortBy')).toBe('dueBackAt');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Overdue only' }));
    await waitFor(() => expect(queryOf(api, '/security/key-register')?.get('overdueOnly')).toBe('true'));
  });
  it('shows the upgrade card and ErrorState with the reference', async () => {
    signInAs(CARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/key-register': err(402, 'FEATURE_NOT_IN_PLAN') });
    const first = wrap('keys');
    expect(
      await screen.findByText(/Access cards and the key register is not available in your plan/),
    ).toBeInTheDocument();
    first.unmount();
    mockApi({ ...base, 'GET /security/key-register': err(500, 'INTERNAL_ERROR') });
    wrap('keys');
    expect(await reference()).toBeInTheDocument();
  });
  it('issues a key to a vendor with the mobile and an Idempotency-Key', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/key-register': ok([]),
      'POST /security/key-register': ok(keyRaw()),
    });
    wrap('keys');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Issue key' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Key/), 'Terrace door');
    await userEvent.type(within(dialog).getByLabelText(/^Tag number/), 'k-12');
    await userEvent.selectOptions(within(dialog).getByLabelText('Given to'), 'VENDOR');
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Lift Co');
    await userEvent.type(within(dialog).getByLabelText('Mobile'), '9822012345');
    await userEvent.type(within(dialog).getByLabelText(/^Purpose/), 'Lift motor check');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Issue key' }));
    await waitFor(() => expect(api.last('POST', '/security/key-register')).toBeTruthy());
    expect(api.last('POST', '/security/key-register')?.body).toMatchObject({
      keyLabel: 'Terrace door',
      keyTag: 'K-12',
      issuedToType: 'VENDOR',
      issuedToName: 'Lift Co',
      issuedToMobile: '9822012345',
      purpose: 'Lift motor check',
    });
    const init = api.fn.mock.calls.find(
      c => String(c[0]).endsWith('/security/key-register') && (c[1] as RequestInit)?.method === 'POST',
    )?.[1];
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBeTruthy();
  });
  it('reports a key lost with a note and the version', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/key-register': ok([keyRaw()]),
      'POST /security/key-register/31/report-lost': ok(keyRaw({ status: 'LOST' })),
    });
    wrap('keys');
    const table = await screen.findByRole('table', { name: 'Key register' });
    await userEvent.click(within(table).getByRole('button', { name: 'Lost' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Note/), 'Vendor lost it');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Report lost' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/key-register/31/report-lost')?.body).toEqual({
        note: 'Vendor lost it',
        version: 1,
      }),
    );
  });
});

describe('plan gates and form checks', () => {
  const ALL_SECURITY = [...GUARDS, ...INC, ...CARDS];
  const starter = (limit: number | null) =>
    entitlementsStore.set({
      planCode: 'STARTER',
      status: 'ACTIVE',
      generation: 1,
      features: [],
      readOnlyFeatures: [],
      flags: {},
      limits: { 'limit.guard_devices': { limit, used: 0 } },
    });

  it('shows the upgrade card, not Add device, when the plan allows no guard devices', async () => {
    signInAs([...GUARDS, 'settings.subscription.view'], []);
    starter(0);
    mockApi({ ...base, 'GET /security/guard-devices': ok([]) });
    wrap();
    expect(await screen.findByText(/Guard devices is not part of your current plan/)).toBeInTheDocument();
    expect(screen.queryByText('No gate devices')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add device' })).not.toBeInTheDocument();
  });

  it('switches to the upgrade card when Add device answers 402 with a limit of 0', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({
      ...base,
      'GET /security/guard-devices': ok([]),
      'POST /security/guard-devices': err(402, 'USAGE_LIMIT_EXCEEDED', [
        { field: 'limitKey', message: 'limit.guard_devices', limit: 0, used: 0, requested: 1 },
      ]),
    });
    wrap();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add device' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Gate 3 tablet');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add device' }));
    expect(await screen.findByText(/Guard devices is not available in your plan/)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add device' })).not.toBeInTheDocument();
  });

  it('hides Add shifts, Report incident, Issue card and Issue key on Starter', async () => {
    signInAs(ALL_SECURITY, []);
    const plan = err(402, 'FEATURE_NOT_IN_PLAN');
    mockApi({
      ...base,
      'GET /security/guard-shifts': plan,
      'GET /security/incidents': plan,
      'GET /security/access-cards': plan,
      'GET /security/key-register': plan,
    });
    const views: [string, string][] = [
      ['roster', 'Add shifts'],
      ['incidents', 'Report incident'],
      ['cards', 'Issue card'],
      ['keys', 'Issue key'],
    ];
    for (const [tab, label] of views) {
      const r = wrap(tab);
      expect(await screen.findByText(/is not available in your plan/)).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: label })).not.toBeInTheDocument();
      r.unmount();
    }
  });

  it('offers only holders of security.incidents.edit as incident assignees', async () => {
    signInAs(INC, GATE_FEATURES);
    const open = incidentRaw();
    mockApi({
      ...base,
      'GET /members': ok([
        {
          id: 1,
          userId: 88,
          name: 'Pradeep Singh',
          role: { id: 3, key: 'security_head', name: 'Security head' },
        },
        { id: 2, userId: 89, name: 'Ravi Kumar', role: { id: 4, key: 'treasurer', name: 'Treasurer' } },
      ]),
      'GET /roles': ok([
        { id: 3, key: 'security_head', name: 'Security head', memberCount: 1 },
        { id: 4, key: 'treasurer', name: 'Treasurer', memberCount: 1 },
        { id: 5, key: 'unused', name: 'Unused', memberCount: 0 },
      ]),
      'GET /roles/3': ok({ id: 3, permissionKeys: ['security.incidents.view', 'security.incidents.edit'] }),
      'GET /roles/4': ok({ id: 4, permissionKeys: ['security.incidents.view'] }),
      'GET /security/incidents': ok([open]),
      'GET /security/incidents/61': ok(open),
    });
    wrap('incidents');
    await userEvent.click(await screen.findByRole('button', { name: 'Bicycle stolen from B wing' }));
    const drawer = await screen.findByRole('dialog');
    expect(await within(drawer).findByRole('option', { name: 'Pradeep Singh' })).toBeInTheDocument();
    expect(within(drawer).queryByRole('option', { name: 'Ravi Kumar' })).not.toBeInTheDocument();
  });

  it('checks the rounds range before calling: over 31 days shows a field message', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/patrol-checkpoints': ok([]),
      'GET /security/patrol-plans': ok({ plans: [], version: 0 }),
      'GET /security/patrol-rounds': ok({
        items: [],
        compliance: { rounds: 0, completed: 0, partial: 0, missed: 0, scanPct: null },
      }),
    });
    wrap('patrol');
    expect(await screen.findByText('No rounds in these days')).toBeInTheDocument();
    const calls = () =>
      api.fn.mock.calls.filter(c => String(c[0]).includes('/security/patrol-rounds')).length;
    const before = calls();
    const from = screen.getByLabelText('From');
    await userEvent.clear(from);
    await userEvent.type(from, '2026-01-01');
    const to = screen.getByLabelText(/^To/);
    await userEvent.clear(to);
    await userEvent.type(to, '2026-03-01');
    expect(await screen.findByText('Choose a range of up to 31 days.')).toBeInTheDocument();
    expect(to).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText(/Something went wrong/)).not.toBeInTheDocument();
    expect(calls()).toBe(before);
  });

  it('Issue key with an empty tag shows the tag error', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({ ...base, 'GET /security/key-register': ok([]) });
    wrap('keys');
    await userEvent.click((await screen.findAllByRole('button', { name: 'Issue key' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Key/), 'Terrace door');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Issue key' }));
    expect(await within(dialog).findByText('Enter the tag number.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/^Tag number/)).toHaveAttribute('aria-invalid', 'true');
    expect(api.last('POST', '/security/key-register')).toBeUndefined();
  });

  it('Add shifts with nothing filled names the guard and the days', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({ ...base, 'GET /security/guard-shifts': ok([]) });
    wrap('roster');
    await screen.findByText('No shifts this week');
    await userEvent.click(screen.getAllByRole('button', { name: 'Add shifts' })[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add shifts' }));
    expect(await within(dialog).findByText('Choose a guard.')).toBeInTheDocument();
    expect(within(dialog).getByText('Tick at least one day.')).toBeInTheDocument();
    expect(api.last('POST', '/security/guard-shifts')).toBeUndefined();
  });
});
