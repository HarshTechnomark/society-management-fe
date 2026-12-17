/** 27.6 pure helpers: checkpoint tokens, slide to confirm, SOS view, alarm timing, roll-call, patrol progress, incident checks. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { GateRollUnit, PatrolRound } from '@/services/gate/safety.service';
import { createAlarm, sirenSamples, type AlarmSound } from './alarm';
import { formFrom, incidentBody, incidentErrors, type IncidentForm } from './incident';
import {
  canStart,
  checkpointName,
  nfcToken,
  oneShotLocation,
  progressOf,
  queuedTokens,
  roundsDue,
  scanNoteValid,
  stripToken,
} from './patrol';
import { countsOf, groupByFloor, helpNoteValid, withLocal } from './rollCall';
import { CONFIRM_AT, dragProgress, holdProgress, isConfirmed, keyProgress } from './slide';
import { ALARM_RESOUND_MS, isMine, resolveNoteValid, sosPlace, sosView, VIBRATE_PATTERN } from './sosState';
import { sos } from './testData';
import { fromLocalInput, hhmm, localInputValue, safetyErrKey } from './text';

afterEach(() => vi.useRealTimers());

describe('checkpoint tokens (BR-27-50)', () => {
  it('strips the QR prefix and keeps only a 16-character token', () => {
    expect(stripToken('https://gate.societyapp.in/cp/AB12cd34EF56gh78')).toBe('AB12cd34EF56gh78');
    expect(stripToken('  HTTPS://GATE.SOCIETYAPP.IN/cp/AB12cd34EF56gh78/?x=1 ')).toBe('AB12cd34EF56gh78');
    expect(stripToken('AB12cd34EF56gh78')).toBe('AB12cd34EF56gh78');
    expect(stripToken('https://evil.example/cp/AB12cd34EF56gh78')).toBeNull();
    expect(stripToken('https://gate.societyapp.in/cp/short')).toBeNull();
    expect(stripToken('AB12-cd34-EF56-gh78')).toBeNull();
  });

  it('reads an NFC serial as 8 to 32 hex digits', () => {
    expect(nfcToken('04:a2:3b:4c:5d:6e:7f')).toBe('04a23b4c5d6e7f');
    expect(nfcToken('04A23B4C')).toBe('04A23B4C');
    expect(nfcToken('04:a2')).toBeNull();
    expect(nfcToken('zz:zz:zz:zz')).toBeNull();
    expect(nfcToken(undefined)).toBeNull();
  });
});

describe('slide to confirm (BR-27-57)', () => {
  it('slides, holds 1.5 s, or uses keys', () => {
    expect(dragProgress(10, 110, 200)).toBe(0.5);
    expect(dragProgress(10, 500, 200)).toBe(1);
    expect(dragProgress(10, -50, 200)).toBe(0);
    expect(dragProgress(0, 50, 0)).toBe(0);
    expect(isConfirmed(CONFIRM_AT)).toBe(true);
    expect(isConfirmed(0.5)).toBe(false);
    expect(holdProgress(750)).toBe(0.5);
    expect(holdProgress(1500)).toBe(1);
    expect(keyProgress('ArrowRight', 0)).toBe(0.25);
    expect(keyProgress('ArrowRight', 0.75)).toBe('confirm');
    expect(keyProgress('ArrowLeft', 0.25)).toBe(0);
    expect(keyProgress('Enter', 0)).toBe('confirm');
    expect(keyProgress(' ', 0)).toBe('confirm');
    expect(keyProgress('Escape', 0.5)).toBe(0);
    expect(keyProgress('a', 0.5)).toBeNull();
  });
});

describe('SOS view (F11)', () => {
  const none = new Set<number>();
  const base = { myUserId: 31, ackedHere: none, raisedHere: none, closedHere: none, openId: null };

  it('a RAISED alert takes over (forced, alarm); the oldest first', () => {
    const v = sosView([sos({ id: 2, createdAt: '2026-12-16T06:05:00Z' }), sos({ id: 1 })], base);
    expect(v.current?.id).toBe(1);
    expect(v.forced).toBe(true);
    expect(v.alarm).toBe(true);
    expect(v.others.map(a => a.id)).toEqual([2]);
  });

  it('acknowledged here, raised here or closed here does not ring', () => {
    expect(sosView([sos()], { ...base, ackedHere: new Set([9001]) }).alarm).toBe(false);
    expect(sosView([sos()], { ...base, raisedHere: new Set([9001]) }).current).toBeNull();
    expect(sosView([sos()], { ...base, closedHere: new Set([9001]) }).others).toEqual([]);
  });

  it('an opened acknowledged alert shows without the alarm and can be closed', () => {
    const a = sos({ status: 'ACKNOWLEDGED', acknowledgedByUserId: 31 });
    const v = sosView([a], { ...base, openId: 9001 });
    expect(v).toMatchObject({ forced: false, alarm: false });
    expect(v.current?.id).toBe(9001);
    expect(sosView([a], base).current).toBeNull();
    expect(sosView([a], base).others).toHaveLength(1);
  });

  it('responder buttons only for the acknowledging guard (BR-17-43)', () => {
    expect(isMine(sos({ status: 'ACKNOWLEDGED', acknowledgedByUserId: 31 }), 31, none)).toBe(true);
    expect(isMine(sos({ status: 'ACKNOWLEDGED', acknowledgedByUserId: 77 }), 31, none)).toBe(false);
    expect(isMine(sos(), 31, new Set([9001]))).toBe(true);
  });

  it('place and resolve note', () => {
    expect(sosPlace(sos())).toBe('A-101 · Tower A');
    expect(sosPlace(sos({ unitLabel: null, locationName: 'Club house' }))).toBe('Club house');
    expect(resolveNoteValid('ok')).toBe(false);
    expect(resolveNoteValid(' Handled ')).toBe(true);
  });
});

describe('SOS alarm (BR-27-58)', () => {
  const fakeSound = () => {
    const s = { plays: 0, stops: 0, suspended: false };
    const sound: AlarmSound = {
      play: () => void s.plays++,
      stop: () => void s.stops++,
      blocked: () => s.suspended,
      resume: async () => {
        s.suspended = false;
        return true;
      },
    };
    return { s, sound };
  };

  it('loops at once, vibrates [600, 300, 600], re-sounds every 30 s while RAISED, stops on acknowledge', () => {
    vi.useFakeTimers();
    const { s, sound } = fakeSound();
    const vibrate = vi.fn();
    const alarm = createAlarm({
      sound: () => sound,
      vibrate,
      setInterval: (fn, ms) => setInterval(fn, ms),
      clearInterval: id => clearInterval(id as ReturnType<typeof setInterval>),
    });
    alarm.set(true);
    expect(s.plays).toBe(1);
    expect(vibrate).toHaveBeenCalledWith(VIBRATE_PATTERN);
    expect(alarm.sounding).toBe(true);
    alarm.silence();
    expect(alarm.sounding).toBe(false);
    vi.advanceTimersByTime(ALARM_RESOUND_MS - 1);
    expect(s.plays).toBe(1);
    vi.advanceTimersByTime(1);
    expect(s.plays).toBe(2);
    expect(alarm.sounding).toBe(true);
    expect(vibrate).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(ALARM_RESOUND_MS);
    expect(s.plays).toBe(3);
    alarm.set(false);
    expect(alarm.sounding).toBe(false);
    vi.advanceTimersByTime(ALARM_RESOUND_MS * 3);
    expect(s.plays).toBe(3);
  });

  it('says "blocked" while the context is suspended; a tap resumes and plays', async () => {
    const { s, sound } = fakeSound();
    s.suspended = true;
    const alarm = createAlarm({
      sound: () => sound,
      vibrate: () => {
        throw new Error('no motor');
      },
      setInterval: () => 1,
      clearInterval: () => undefined,
    });
    alarm.set(true);
    expect(alarm.blocked).toBe(true);
    await alarm.unblock();
    expect(alarm.blocked).toBe(false);
    expect(s.plays).toBe(2);
    alarm.dispose();
    expect(alarm.ringing).toBe(false);
  });

  it('the siren is generated (no sound file)', () => {
    const x = sirenSamples(1000);
    expect(x).toHaveLength(1000);
    expect(Math.max(...x)).toBeLessThanOrEqual(1);
    expect(Math.max(...x)).toBeGreaterThan(0.5);
  });
});

describe('roll-call (BR-27-68)', () => {
  const u = (
    unitId: number,
    unitLabel: string,
    buildingCode: string | null,
    floor: number | null,
    status: GateRollUnit['status'] = 'NO_RESPONSE',
  ): GateRollUnit => ({
    unitId,
    unitLabel,
    buildingCode,
    floor,
    status,
    peopleCount: null,
    note: null,
    respondedAt: null,
    channel: null,
    contacts: [],
  });

  it('groups flats by tower and floor with counts', () => {
    const g = groupByFloor([
      u(3, 'B-101', 'B', 1),
      u(2, 'A-201', 'A', 2, 'SAFE'),
      u(1, 'A-102', 'A', 1, 'NEED_HELP'),
      u(4, 'A-101', 'A', 1),
      u(5, 'Shop 1', null, null),
    ]);
    expect(g.map(x => x.key)).toEqual(['|', 'A|1', 'A|2', 'B|1']);
    expect(g[1].units.map(x => x.unitLabel)).toEqual(['A-101', 'A-102']);
    expect(g[1]).toMatchObject({ safe: 0, needHelp: 1 });
  });

  it('Need help needs 5+ characters; local answers show until the server has them', () => {
    expect(helpNoteValid('help')).toBe(false);
    expect(helpNoteValid(' smoke ')).toBe(true);
    const shown = withLocal([u(1, 'A-101', 'A', 1)], new Map([[1, 'SAFE']]));
    expect(shown[0].status).toBe('SAFE');
    expect(countsOf(shown)).toEqual({ safe: 1, needHelp: 0, noResponse: 0, total: 1 });
  });
});

describe('patrol (F13)', () => {
  const now = Date.parse('2026-12-16T06:30:00Z');
  const round = (over: Partial<PatrolRound> = {}): PatrolRound => ({
    id: 801,
    planKey: 'night',
    planName: 'Night round',
    scheduledStart: '2026-12-16T06:00:00Z',
    windowEnd: '2026-12-16T07:00:00Z',
    ordered: false,
    checkpointIds: [11, 12],
    expectedCount: 2,
    scannedCount: 0,
    validScanCount: 0,
    status: 'SCHEDULED',
    startedAt: null,
    startedByUserId: null,
    startedByName: null,
    completedAt: null,
    closedAt: null,
    missedCheckpointIds: null,
    version: 1,
    checkpoints: [
      { id: 11, name: 'Water tank', sortOrder: 0, instructions: null, scanned: false, valid: false },
      { id: 12, name: 'Back gate', sortOrder: 1, instructions: null, scanned: false, valid: false },
    ],
    ...over,
  });
  const view = (token: string, status: OutboxView['status'] = 'PENDING'): OutboxView => ({
    seq: 1,
    clientEventId: token,
    type: 'PATROL_SCAN',
    lane: 'A',
    status,
    attempts: 0,
    deviceRecordedAt: '2026-12-16T06:10:00Z',
    recordedByUserId: null,
    resultCode: null,
    resultEntityId: null,
    timeSuspect: false,
    payload: { roundId: 801, token },
  });

  it('rounds due and start window', () => {
    const due = roundsDue(
      [
        round({ id: 2, scheduledStart: '2026-12-16T06:20:00Z' }),
        round(),
        round({ id: 3, status: 'MISSED' }),
        round({ id: 4, windowEnd: '2026-12-16T06:00:00Z' }),
      ],
      now,
    );
    expect(due.map(r => r.id)).toEqual([801, 2]);
    expect(canStart(round(), now)).toBe(true);
    expect(canStart(round({ status: 'IN_PROGRESS' }), now)).toBe(false);
    expect(canStart(round({ scheduledStart: '2026-12-16T07:00:00Z' }), now)).toBe(false);
  });

  it('progress counts queued scans by distinct token, never above the expected count', () => {
    const q = queuedTokens([
      view('AAAAAAAAAAAAAAAA'),
      view('AAAAAAAAAAAAAAAA'),
      view('BBBBBBBBBBBBBBBB'),
      view('CCCCCCCCCCCCCCCC', 'REJECTED'),
    ]);
    expect([...(q.get(801) ?? [])]).toEqual(['AAAAAAAAAAAAAAAA', 'BBBBBBBBBBBBBBBB']);
    expect(progressOf(round({ scannedCount: 1 }), q.get(801), {})).toEqual({
      done: 2,
      expected: 2,
      queued: 2,
    });
    // a token known to be an already scanned checkpoint does not count twice
    const r = round({
      scannedCount: 1,
      checkpoints: [
        { id: 11, name: 'Water tank', sortOrder: 0, instructions: null, scanned: true, valid: true },
      ],
    });
    expect(progressOf(r, new Set(['AAAAAAAAAAAAAAAA']), { AAAAAAAAAAAAAAAA: 11 }).done).toBe(1);
  });

  it('checkpoint name only when a past scan taught the token; note rules', () => {
    expect(checkpointName('AAAAAAAAAAAAAAAA', { AAAAAAAAAAAAAAAA: 12 }, [round()])).toBe('Back gate');
    expect(checkpointName('ZZZZZZZZZZZZZZZZ', {}, [round()])).toBeNull();
    expect(scanNoteValid('OTHER', 'ab')).toBe(false);
    expect(scanNoteValid('OTHER', 'abc')).toBe(true);
    expect(scanNoteValid('ALL_OK', '')).toBe(true);
  });

  it('one-shot location: high accuracy, 8 s, 30 s max age; refusal → null', async () => {
    const getCurrentPosition = vi.fn(
      (ok: PositionCallback, _bad: PositionErrorCallback | null, opts?: PositionOptions) => {
        expect(opts).toEqual({ enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
        ok({ coords: { latitude: 18.5, longitude: 73.8, accuracy: 12.4 } } as GeolocationPosition);
      },
    );
    expect(await oneShotLocation({ getCurrentPosition } as unknown as Geolocation)).toEqual({
      latitude: 18.5,
      longitude: 73.8,
      accuracyMeters: 12,
    });
    const refuse = {
      getCurrentPosition: (_o: PositionCallback, bad: PositionErrorCallback) =>
        bad({} as GeolocationPositionError),
    };
    expect(await oneShotLocation(refuse as unknown as Geolocation)).toBeNull();
    expect(await oneShotLocation(undefined)).toBeNull();
  });
});

describe('incident (F14)', () => {
  const now = Date.parse('2026-12-16T06:30:00Z');
  const good: IncidentForm = {
    category: 'DAMAGE',
    severity: 'HIGH',
    title: 'Broken barrier',
    description: 'A car broke the barrier arm.',
    occurredAt: '2026-12-16T06:00:00.000Z',
    atGate: true,
    locationText: '',
    unitIds: [41],
  };

  it('checks fields like the server', () => {
    expect(incidentErrors(good, now, true)).toEqual({});
    expect(
      incidentErrors({ ...good, category: null, title: 'abc', description: 'short' }, now, true),
    ).toEqual({
      category: 'category',
      title: 'title',
      description: 'description',
    });
    expect(incidentErrors({ ...good, occurredAt: '2026-12-16T07:00:00Z' }, now, true).occurredAt).toBe(
      'future',
    );
    expect(incidentErrors({ ...good, occurredAt: '2026-11-01T07:00:00Z' }, now, true).occurredAt).toBe(
      'tooOld',
    );
    expect(incidentErrors({ ...good, occurredAt: null }, now, true).occurredAt).toBe('time');
    expect(incidentErrors(good, now, false).location).toBe('location');
    expect(
      incidentErrors({ ...good, unitIds: Array.from({ length: 11 }, (_, i) => i) }, now, true).unitIds,
    ).toBe('flats');
  });

  it('builds the body: the gate node or the typed place', () => {
    expect(incidentBody(good, 77)).toMatchObject({
      locationNodeId: 77,
      involvedUnitIds: [41],
      severity: 'HIGH',
    });
    const b = incidentBody({ ...good, atGate: false, locationText: ' Car park ', unitIds: [] }, 77);
    expect(b.locationText).toBe('Car park');
    expect(b).not.toHaveProperty('involvedUnitIds');
    expect(b).not.toHaveProperty('locationNodeId');
  });

  it('fills the form from an offer body', () => {
    const f = formFrom(
      {
        clientEventId: '',
        title: 'Blocked visitor was let in',
        category: 'TRESPASS',
        severity: 'HIGH',
        description: 'x',
        occurredAt: '2026-12-16T05:00:00Z',
      },
      '2026-12-16T06:00:00Z',
      true,
    );
    expect(f).toMatchObject({
      category: 'TRESPASS',
      severity: 'HIGH',
      occurredAt: '2026-12-16T05:00:00Z',
      atGate: true,
    });
  });
});

describe('text helpers', () => {
  it('maps codes to sentences and formats the society time', () => {
    expect(safetyErrKey('ROUND_CLOSED')).toBe('gate.safety.err.roundClosed');
    expect(safetyErrKey('OFFLINE')).toBe('gate.visitor.err.offline');
    expect(safetyErrKey('WHATEVER')).toBe('gate.error.generic');
    expect(hhmm('2026-12-16T06:05:00Z', 'Asia/Kolkata')).toBe('11:35');
    expect(hhmm(null)).toBe('');
    expect(localInputValue(Date.parse('2026-12-16T06:05:00Z'), 'Asia/Kolkata')).toBe('2026-12-16T11:35');
    expect(fromLocalInput('2026-12-16T11:35', 'Asia/Kolkata')).toBe('2026-12-16T06:05:00.000Z');
    expect(fromLocalInput('', 'Asia/Kolkata')).toBeNull();
  });
});
