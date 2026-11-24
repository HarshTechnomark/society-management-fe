import { beforeEach, describe, expect, it } from 'vitest';
import {
  cardRaw,
  deviceRaw,
  incidentRaw,
  keyRaw,
  list,
  roundRaw,
  shiftRaw,
  sosRaw,
} from '@/test/gateFixtures';
import { mockApi, ok, resetAll } from '@/test/helpers';
import {
  CARD_LIST_KEYS,
  INCIDENT_LIST_KEYS,
  KEY_LIST_KEYS,
  ROUND_LIST_KEYS,
  SHIFT_LIST_KEYS,
  SOS_LIST_KEYS,
  securityService,
} from './security.service';
import {
  computeCompliance,
  mapCheckpoint,
  mapIncident,
  mapKey,
  mapRound,
  mapRoundDetail,
  mapShift,
} from './securityMappers';

beforeEach(resetAll);

const url = (api: ReturnType<typeof mockApi>, i = 0) => new URL(String(api.fn.mock.calls[i][0]));
const key = (api: ReturnType<typeof mockApi>, i = 0) =>
  new Headers((api.fn.mock.calls[i][1] as RequestInit).headers).get('Idempotency-Key');

describe('devices and shifts', () => {
  it('lists devices and creates one with an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /security/guard-devices': ok([deviceRaw()]),
      'POST /security/guard-devices': ok({
        id: 10,
        name: 'Gate 3 tablet',
        status: 'PENDING_PAIRING',
        pairingCode: 'K7PM-2QXD',
        pairingCodeExpiresAt: '2026-10-30T12:40:00.000Z',
        pairUrl: 'https://gate.societyapp.in/pair',
        usage: { used: 3, limit: 3 },
      }),
    });
    const d = await securityService.devices({ status: 'ACTIVE', bogus: 1 } as never);
    expect(d[0].gate?.name).toBe('Gate 2');
    expect(d[0].enrolledGuards[0].name).toBe('Pradeep Singh');
    expect([...url(api).searchParams.keys()]).toEqual(['status']);
    const c = await securityService.createDevice({ name: 'Gate 3 tablet', deviceType: 'TABLET' });
    expect(c.pairingCode).toBe('K7PM-2QXD');
    expect(c.usage).toEqual({ used: 3, limit: 3 });
    expect(key(api, 1)).toBeTruthy();
  });
  it('sends pairing code, PIN reset and revoke with version', async () => {
    const api = mockApi({
      'POST /security/guard-devices/9/pairing-code': ok({
        pairingCode: 'AB23-CD45',
        pairingCodeExpiresAt: 'x',
      }),
      'POST /security/guard-devices/9/reset-pin': ok(null),
      'POST /security/guard-devices/9/revoke': ok(null),
    });
    expect((await securityService.pairingCode(9, { version: 3 })).pairingCode).toBe('AB23-CD45');
    await securityService.resetPin(9, { userId: 88, version: 3 });
    await securityService.revokeDevice(9, { reason: 'Stolen tablet', version: 3 });
    expect(api.calls.map(c => c.body)).toEqual([
      { version: 3 },
      { userId: 88, version: 3 },
      { reason: 'Stolen tablet', version: 3 },
    ]);
  });
  it('rosters shifts in bulk under { shifts } and keeps the list query strict', async () => {
    const api = mockApi({
      'POST /security/guard-shifts': ok([shiftRaw(), shiftRaw({ id: 302 })]),
      'GET /security/guard-shifts': ok([shiftRaw()]),
    });
    const s = await securityService.createShifts([{ guardUserId: 88, plannedStart: 'a', plannedEnd: 'b' }]);
    expect(s).toHaveLength(2);
    expect(api.calls[0].body).toEqual({ shifts: [{ guardUserId: 88, plannedStart: 'a', plannedEnd: 'b' }] });
    expect(key(api)).toBeTruthy();
    await securityService.shifts({ from: '2026-11-16', q: 'x' } as never);
    for (const k of url(api, 1).searchParams.keys()) expect(SHIFT_LIST_KEYS).toContain(k);
  });
});

describe('patrol', () => {
  it('reads compliance from data.compliance', async () => {
    mockApi({
      'GET /security/patrol-rounds': ok({
        items: [roundRaw()],
        compliance: { rounds: 10, completed: 8, partial: 1, missed: 1, scanPct: 91 },
      }),
    });
    const r = await securityService.rounds({ from: '2026-11-12', to: '2026-11-19' });
    expect(r.compliance.scanPct).toBe(91);
  });
  it('works compliance out from the rows of a plain array', async () => {
    const api = mockApi({
      'GET /security/patrol-rounds': ok(
        [
          roundRaw(),
          roundRaw({ id: 701, status: 'PARTIAL', validScanCount: 2 }),
          roundRaw({ id: 702, status: 'IN_PROGRESS', validScanCount: 0 }),
        ],
        'OK',
        list([1, 2, 3]),
      ),
    });
    const r = await securityService.rounds({ planKey: 'night', bogus: 1 } as never);
    expect(r.compliance).toEqual({ rounds: 2, completed: 1, partial: 1, missed: 0, scanPct: 75 });
    for (const k of url(api).searchParams.keys()) expect(ROUND_LIST_KEYS).toContain(k);
  });
  it('replaces plans with PUT and the setting version', async () => {
    const api = mockApi({ 'PUT /security/patrol-plans': ok({ plans: [], version: 5 }) });
    const r = await securityService.savePlans({ plans: [], version: 4 });
    expect(r.version).toBe(5);
    expect(api.calls[0].body).toEqual({ plans: [], version: 4 });
  });
  it('builds the QR content from the scan token when qrUrl is missing', () => {
    expect(mapCheckpoint({ id: 1, scanToken: 'Ab12Cd34Ef56Gh78' }).qrUrl).toBe(
      'https://gate.societyapp.in/cp/Ab12Cd34Ef56Gh78',
    );
    expect(computeCompliance([mapRound(roundRaw({ status: 'SCHEDULED' }))]).scanPct).toBeNull();
  });
});

describe('incidents, SOS, cards and keys', () => {
  it('creates an incident with an Idempotency-Key and patches with version', async () => {
    const api = mockApi({
      'POST /security/incidents': ok(incidentRaw()),
      'PATCH /security/incidents/61': ok(incidentRaw({ status: 'CLOSED' })),
      'GET /security/incidents': ok([incidentRaw()]),
    });
    await securityService.createIncident({
      title: 'Bicycle stolen',
      category: 'THEFT',
      description: 'Blue bicycle taken',
      occurredAt: 'x',
      locationText: 'B wing',
    });
    expect(key(api)).toBeTruthy();
    const i = await securityService.updateIncident(61, {
      status: 'CLOSED',
      closureNote: 'Found it',
      version: 1,
    });
    expect(i.status).toBe('CLOSED');
    await securityService.incidents({ severity: 'HIGH', unitId: 1 } as never);
    for (const k of url(api, 2).searchParams.keys()) expect(INCIDENT_LIST_KEYS).toContain(k);
  });
  it('maps involved flats and evidence files in both shapes', () => {
    const a = mapIncident(
      incidentRaw({ involvedUnits: [{ id: 3, label: 'A-101' }], files: [{ id: 9, url: 'u' }] }),
    );
    expect(a.involvedUnitIds).toEqual([3]);
    expect(a.involvedUnitLabels).toEqual(['A-101']);
    expect(a.files[0]).toEqual({ fileId: 9, url: 'u', name: null });
  });
  it('raises, acknowledges and resolves SOS on the admin routes', async () => {
    const api = mockApi({
      'POST /security/sos': ok({
        id: 9001,
        status: 'RAISED',
        notified: { guardsOnDuty: 3, committee: 5, emergencyContacts: 0 },
        duplicate: false,
      }),
      'POST /security/sos/9001/acknowledge': ok(sosRaw({ status: 'ACKNOWLEDGED' })),
      'POST /security/sos/9001/resolve': ok(sosRaw({ status: 'RESOLVED' })),
      'GET /security/sos': ok([sosRaw()]),
      'GET /sos/9001/emergency-profiles': ok({
        sosId: 9001,
        unitLabel: 'B-504',
        people: [{ name: 'Suman Rao' }],
      }),
    });
    const r = await securityService.raiseSos({ category: 'MEDICAL', unitId: 504 });
    expect(r.notified.guardsOnDuty).toBe(3);
    expect(key(api)).toBeTruthy();
    expect((await securityService.acknowledgeSos(9001)).status).toBe('ACKNOWLEDGED');
    await securityService.resolveSos(9001, { outcome: 'FALSE_ALARM', note: 'Kid pressed it' });
    expect(api.calls[2].body).toEqual({ outcome: 'FALSE_ALARM', note: 'Kid pressed it' });
    await securityService.sosList({ status: 'RAISED', q: 'x' } as never);
    for (const k of url(api, 3).searchParams.keys()) expect(SOS_LIST_KEYS).toContain(k);
    expect((await securityService.emergencyProfiles(9001)).people[0].name).toBe('Suman Rao');
  });
  it('issues a card with an Idempotency-Key and runs card actions with version', async () => {
    const api = mockApi({
      'POST /security/access-cards': ok({
        id: 12,
        cardNumber: 'GYM-0142',
        status: 'PENDING_DEPOSIT',
        depositPaise: 50000,
        depositId: 4,
        paymentOrderId: 8,
      }),
      'POST /security/access-cards/12/return': ok(cardRaw({ status: 'RETURNED' })),
      'GET /security/access-cards': ok([cardRaw()]),
    });
    const c = await securityService.issueCard({
      cardNumber: 'GYM-0142',
      holderType: 'RESIDENT',
      holderName: 'N',
      unitId: 340,
    });
    expect(c.paymentOrderId).toBe(8);
    expect(key(api)).toBeTruthy();
    await securityService.returnCard(12, { deductionPaise: 10000, reason: 'Damaged card', version: 2 });
    expect(api.calls[1].body).toEqual({ deductionPaise: 10000, reason: 'Damaged card', version: 2 });
    const l = await securityService.cards({ status: 'ISSUED', sortBy: 'cardNumber' });
    expect(l.items[0].zoneNames).toEqual(['Gym']);
    for (const k of url(api, 2).searchParams.keys()) expect(CARD_LIST_KEYS).toContain(k);
  });
  it('issues and returns keys; overdue comes from dueBackAt when missing', async () => {
    const api = mockApi({
      'POST /security/key-register': ok(keyRaw()),
      'POST /security/key-register/31/return': ok(keyRaw({ status: 'RETURNED' })),
      'GET /security/key-register': ok([keyRaw()]),
    });
    await securityService.issueKey({
      keyLabel: 'Terrace',
      keyTag: 'K-12',
      issuedToType: 'GUARD',
      issuedToName: 'P',
      purpose: 'Check',
      dueBackAt: 'x',
    });
    expect(key(api)).toBeTruthy();
    await securityService.returnKey(31, { version: 1 });
    await securityService.keys({ overdueOnly: true, holderType: 'x' } as never);
    for (const k of url(api, 2).searchParams.keys()) expect(KEY_LIST_KEYS).toContain(k);
    expect(mapKey(keyRaw(), Date.parse('2026-11-19T09:00:00.000Z')).overdue).toBe(true);
    expect(mapKey(keyRaw({ status: 'RETURNED' }), Date.parse('2026-11-19T09:00:00.000Z')).overdue).toBe(
      false,
    );
  });
});

describe('backend contract shapes (17.1, 17.4)', () => {
  it('maps handover names on a shift and checkpoints of a round detail', () => {
    const s = mapShift(
      shiftRaw({
        handoverToName: 'Ravi Kumar',
        handoverAcknowledgedByName: 'Ravi Kumar',
        cancelReason: null,
        endReason: 'HANDOVER',
      }),
    );
    expect(s.handoverToName).toBe('Ravi Kumar');
    expect(s.handoverAcknowledgedByName).toBe('Ravi Kumar');
    const r = mapRoundDetail({
      ...roundRaw(),
      checkpoints: [
        { id: 41, name: 'Pump room', sortOrder: 1, instructions: null, scanned: true, valid: false },
      ],
      scans: [],
    });
    expect(r.checkpoints).toEqual([{ id: 41, name: 'Pump room', scanned: true, valid: false }]);
  });
  it('sends background SOS polls without bumping the idle timer', async () => {
    const api = mockApi({ 'GET /security/sos': ok([sosRaw()]) });
    await securityService.sosList({ status: 'RAISED' }, { background: true });
    await securityService.sosList({ status: 'RAISED' });
    const header = (i: number) =>
      new Headers((api.fn.mock.calls[i][1] as RequestInit).headers).get('X-User-Activity');
    expect(header(0)).toBe('0');
    expect(header(1)).not.toBe('0');
  });
  it('reads the patrol plans version 0 of a society without a saved setting', async () => {
    mockApi({ 'GET /security/patrol-plans': ok({ plans: [], version: 0 }) });
    expect((await securityService.plans()).version).toBe(0);
  });
});
