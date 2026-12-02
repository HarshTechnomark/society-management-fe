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
import { cardBody, depositPreview, type CardForm } from './CardsTab';
import { smallestGap } from './format';
import { incidentErrors, statusPatch } from './IncidentsTab';
import { keyBody, type KeyForm } from './KeysTab';
import { planErrors } from './PatrolTab';
import { gatesOf } from './pickers';
import { bulkShifts } from './RosterTab';
import { SecurityScreen } from './SecurityScreen';
import { mapIncident } from '@/services/securityMappers';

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
const wrap = () =>
  render(
    <ToastProvider>
      <SecurityScreen />
    </ToastProvider>,
  );
const base = {
  'GET /locations': ok([
    {
      id: 1,
      nodeType: 'AREA',
      areaType: 'GATE',
      name: 'Main Gate',
      children: [],
    },
  ]),
  'GET /members': ok([{ id: 1, userId: 88, name: 'Pradeep Singh' }]),
};

describe('Security page tabs', () => {
  it('shows only the tabs the keys allow and opens ?tab=sos', async () => {
    signInAs(INC, GATE_FEATURES);
    search.current = new URLSearchParams('tab=sos');
    mockApi({ ...base, 'GET /security/sos': ok([]) });
    wrap();
    expect(screen.queryByRole('tab', { name: 'Guards and devices' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'SOS' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('No open SOS alerts.')).toBeInTheDocument();
  });
  it('says so when no area is allowed', () => {
    signInAs([]);
    wrap();
    expect(screen.getByText('You do not have access to any security area.')).toBeInTheDocument();
  });
});

describe('Guards and devices', () => {
  it('lists devices with the online dot and enrolled guards', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({ ...base, 'GET /security/guard-devices': ok([deviceRaw()]) });
    wrap();
    expect(await screen.findByText('Gate 2 tablet')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Online' })).toBeInTheDocument();
    expect(screen.getAllByText('Pradeep Singh').length).toBeGreaterThan(0);
  });
  it('adds a device and shows the pairing code with a countdown', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-devices': ok([]),
      'POST /security/guard-devices': ok({
        id: 10,
        name: 'Gate 3 tablet',
        status: 'PENDING_PAIRING',
        pairingCode: 'K7PM-2QXD',
        pairingCodeExpiresAt: new Date(Date.now() + 30 * 60000).toISOString(),
      }),
    });
    wrap();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add device' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Gate 3 tablet');
    await userEvent.selectOptions(within(dialog).getByLabelText('Gate'), '1');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add device' }));
    expect(await screen.findByTestId('pairing-code')).toHaveTextContent('K7PM-2QXD');
    expect(screen.getByText(/Expires in (29|30):/)).toBeInTheDocument();
    expect(api.last('POST', '/security/guard-devices')?.body).toEqual({
      name: 'Gate 3 tablet',
      deviceType: 'TABLET',
      gateNodeId: 1,
    });
  });
  it('shows a plain message when the device limit is reached', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({
      ...base,
      'GET /security/guard-devices': ok([]),
      'POST /security/guard-devices': err(402, 'USAGE_LIMIT_EXCEEDED'),
    });
    wrap();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Add device' }))[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/^Name/), 'Gate 3 tablet');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Add device' }));
    expect(await within(dialog).findByText(/allows no more guard devices/)).toBeInTheDocument();
  });
  it('revokes a device with a reason and the version', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/guard-devices': ok([deviceRaw()]),
      'POST /security/guard-devices/9/revoke': ok(null),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: 'Revoke' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Tablet stolen');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/guard-devices/9/revoke')?.body).toEqual({
        reason: 'Tablet stolen',
        version: 3,
      }),
    );
  });
});

describe('Roster and patrol', () => {
  it('puts shifts on the week grid under their gate', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    const now = new Date().toISOString();
    mockApi({
      ...base,
      'GET /security/guard-devices': ok([]),
      'GET /security/guard-shifts': ok([
        shiftRaw({
          plannedStart: now,
          plannedEnd: now,
          gate: { id: 1, name: 'Main Gate' },
          status: 'ON_DUTY',
        }),
      ]),
    });
    wrap();
    await userEvent.click(screen.getByRole('tab', { name: 'Roster' }));
    const table = await screen.findByRole('table', { name: 'Shift roster' });
    expect(within(table).getByText('Pradeep Singh')).toBeInTheDocument();
    expect(within(table).getByText('On duty')).toBeInTheDocument();
  });
  it('shows the upgrade card when patrol is not in the plan, and rounds with compliance otherwise', async () => {
    signInAs(GUARDS, GATE_FEATURES);
    mockApi({
      ...base,
      'GET /security/guard-devices': ok([]),
      'GET /security/patrol-checkpoints': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /security/patrol-plans': err(402, 'FEATURE_NOT_IN_PLAN'),
      'GET /security/patrol-rounds': ok({
        items: [roundRaw()],
        compliance: { rounds: 1, completed: 1, partial: 0, missed: 0, scanPct: 100 },
      }),
    });
    wrap();
    await userEvent.click(screen.getByRole('tab', { name: 'Patrol' }));
    expect(
      (await screen.findAllByText(/Guard patrolling is not available in your plan/)).length,
    ).toBeGreaterThan(0);
    expect(await screen.findByTestId('compliance')).toHaveTextContent('Compliance 100%');
  });
});

describe('Incidents and SOS', () => {
  it('lists incidents and closes one with a note', async () => {
    signInAs(INC, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/incidents': ok([incidentRaw()]),
      'GET /security/incidents/61': ok(incidentRaw()),
      'PATCH /security/incidents/61': ok(incidentRaw({ status: 'CLOSED' })),
      'GET /security/sos': ok([]),
    });
    wrap();
    await userEvent.click(await screen.findByText('Bicycle stolen from B wing'));
    const drawer = await screen.findByRole('dialog');
    await within(drawer).findByText('Reported');
    await userEvent.selectOptions(within(drawer).getByLabelText('Change status'), 'CLOSED');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Update status' }));
    expect(await within(drawer).findByText(/closing note/)).toBeInTheDocument();
    await userEvent.type(within(drawer).getByLabelText('Closing note'), 'Cycle found near gate');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Update status' }));
    await waitFor(() =>
      expect(api.last('PATCH', '/security/incidents/61')?.body).toEqual({
        status: 'CLOSED',
        closureNote: 'Cycle found near gate',
        version: 1,
      }),
    );
  });
  it('acknowledges an open SOS and shows emergency profiles in the drawer', async () => {
    signInAs(INC, GATE_FEATURES);
    search.current = new URLSearchParams('tab=sos');
    const api = mockApi({
      ...base,
      'GET /security/sos': ok([sosRaw()]),
      'POST /security/sos/9001/acknowledge': ok(sosRaw({ status: 'ACKNOWLEDGED' })),
      'GET /security/sos/9001': ok({ ...sosRaw(), timeline: [{ at: sosRaw().createdAt, label: 'Raised' }] }),
      'GET /sos/9001/emergency-profiles': ok({
        sosId: 9001,
        people: [
          {
            name: 'Suman Rao',
            age: 72,
            contacts: [{ name: 'Arvind Rao', relation: 'Son', mobile: '9822012345' }],
          },
        ],
      }),
    });
    wrap();
    const open = await screen.findByRole('list', { name: 'Open SOS alerts' });
    await userEvent.click(within(open).getAllByRole('button', { name: 'Acknowledge' })[0]);
    await waitFor(() => expect(api.last('POST', '/security/sos/9001/acknowledge')).toBeTruthy());
    await userEvent.click(within(open).getAllByText(/SOS Medical · B-504/)[0]);
    expect(await screen.findByText('Suman Rao, 72')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Arvind Rao/ })).toHaveAttribute('href', 'tel:9822012345');
  });
  it('resolves an SOS as a false alarm with a note', async () => {
    signInAs(INC, GATE_FEATURES);
    search.current = new URLSearchParams('tab=sos');
    const api = mockApi({
      ...base,
      'GET /security/sos': ok([sosRaw()]),
      'POST /security/sos/9001/resolve': ok(sosRaw({ status: 'FALSE_ALARM' })),
    });
    wrap();
    const open = await screen.findByRole('list', { name: 'Open SOS alerts' });
    await userEvent.click(within(open).getAllByRole('button', { name: 'Resolve' })[0]);
    const dialog = await screen.findByRole('dialog');
    await userEvent.selectOptions(within(dialog).getByLabelText('Outcome'), 'FALSE_ALARM');
    await userEvent.type(within(dialog).getByLabelText('Note'), 'Child pressed it');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Resolve' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/sos/9001/resolve')?.body).toEqual({
        outcome: 'FALSE_ALARM',
        note: 'Child pressed it',
      }),
    );
  });
});

describe('Access cards and keys', () => {
  it('lists cards and blocks one', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([cardRaw()]),
      'POST /security/access-cards/12/block': ok(cardRaw({ status: 'BLOCKED' })),
    });
    wrap();
    expect(await screen.findByText('GYM-0142')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Block' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/Reason/), 'Lost wallet');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Block card' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/access-cards/12/block')?.body).toEqual({
        reason: 'Lost wallet',
        version: 2,
      }),
    );
  });
  it('shows keys out with an overdue chip and returns one', async () => {
    signInAs(CARDS, GATE_FEATURES);
    const api = mockApi({
      ...base,
      'GET /security/access-cards': ok([]),
      'GET /security/key-register': ok([keyRaw({ overdue: true })]),
      'POST /security/key-register/31/return': ok(keyRaw({ status: 'RETURNED' })),
    });
    wrap();
    await userEvent.click(screen.getByRole('tab', { name: 'Key register' }));
    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Return' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark returned' }));
    await waitFor(() =>
      expect(api.last('POST', '/security/key-register/31/return')?.body).toEqual({ version: 1 }),
    );
  });
});

describe('rules', () => {
  const card: CardForm = {
    cardNumber: 'gym-0142',
    rfidUid: '',
    holderType: 'RESIDENT',
    holderName: 'Neha Shah',
    unitId: 340,
    unitLabel: 'B-1203',
    deposit: '500',
    validUntil: '',
    replacesCardId: '',
  };
  it('card body uppercases and turns rupees into paise; preview names the flat', () => {
    expect(cardBody(card).body).toEqual({
      cardNumber: 'GYM-0142',
      holderType: 'RESIDENT',
      holderName: 'Neha Shah',
      unitId: 340,
      depositPaise: 50000,
    });
    expect(depositPreview(card)).toBe('₹500 deposit will be billed to B-1203.');
    expect(cardBody({ ...card, unitId: null }).errors.unitId).toBeDefined();
    expect(cardBody({ ...card, holderType: 'VENDOR', unitId: null }).errors.depositPaise).toBe(
      'A deposit needs a flat.',
    );
  });
  it('key body checks the due time and the vendor mobile', () => {
    const now = Date.parse('2026-11-19T04:30:00.000Z');
    const f: KeyForm = {
      keyLabel: 'Terrace door',
      keyTag: 'k-12',
      place: '',
      issuedToType: 'VENDOR',
      issuedToName: 'Lift Co',
      issuedToMobile: '',
      unitId: null,
      purpose: 'Motor check',
      dueBackAt: '2026-11-19T12:00',
      deposit: '',
    };
    expect(keyBody(f, now).errors.issuedToMobile).toBeDefined();
    const ok2 = keyBody({ ...f, issuedToMobile: '9820011111' }, now);
    expect(ok2.body?.keyTag).toBe('K-12');
    expect(ok2.body?.dueBackAt).toBe('2026-11-19T12:00:00+05:30');
    expect(
      keyBody({ ...f, issuedToMobile: '9820011111', dueBackAt: '2026-11-19T10:05' }, now).errors.dueBackAt,
    ).toBeDefined();
  });
  it('bulk shifts cross midnight into the next day', () => {
    expect(
      bulkShifts({ guardUserId: '88', gateNodeId: '', start: '20:00', end: '08:00', days: ['2026-11-20'] }),
    ).toEqual([
      { guardUserId: 88, plannedStart: '2026-11-20T20:00:00+05:30', plannedEnd: '2026-11-21T08:00:00+05:30' },
    ]);
  });
  it('plan rules and the gap between start times', () => {
    expect(smallestGap(['22:00', '01:00', '04:00'])).toBe(180);
    expect(smallestGap(['22:00'])).toBeNull();
    const plan = {
      key: 'night',
      name: 'Night round',
      startTimes: ['22:00', '23:00'],
      windowMinutes: 90,
      checkpointIds: [1],
      ordered: false,
      active: true,
    };
    expect(planErrors([plan])).toEqual([
      'Plan 1: the window must be shorter than the gap between start times.',
    ]);
    expect(planErrors([{ ...plan, windowMinutes: 45 }])).toEqual([]);
    expect(planErrors([{ ...plan, windowMinutes: 45, key: 'adhoc' }]).length).toBe(1);
  });
  it('incident rules and status notes', () => {
    const f = {
      title: 'Cyc',
      category: '' as const,
      severity: 'MEDIUM' as const,
      description: 'short',
      occurredAt: '',
      place: '',
      locationText: '',
    };
    expect(Object.keys(incidentErrors(f))).toEqual([
      'title',
      'category',
      'description',
      'occurredAt',
      'locationNodeId',
    ]);
    const inc = mapIncident(incidentRaw());
    expect(statusPatch(inc, 'ACTION_TAKEN', 'x').error).toBeDefined();
    expect(statusPatch(inc, 'UNDER_REVIEW', '').body).toEqual({ status: 'UNDER_REVIEW', version: 1 });
  });
  it('gates are the active AREA nodes of type GATE', () => {
    expect(
      gatesOf([
        {
          id: 1,
          nodeType: 'BUILDING',
          name: 'A',
          children: [{ id: 2, nodeType: 'AREA', areaType: 'GATE', name: 'Back gate', children: [] }],
        },
        { id: 3, nodeType: 'AREA', areaType: 'GATE', name: 'Old gate', status: 'ARCHIVED', children: [] },
      ] as never),
    ).toEqual([{ id: 2, name: 'Back gate' }]);
  });
});
