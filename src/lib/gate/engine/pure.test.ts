/** Pure engine rules: response reading, scrubbing, batch cutting, envelope, 5.9 decisions, incident offers. */
import { describe, expect, it } from 'vitest';
import type { OutboxRecord } from '../db';
import {
  batchEventOf,
  codeMessageKey,
  conflictOf,
  cutBatch,
  decisionOutcome,
  entityIdOf,
  envelopeOf,
  incidentOffer,
  isDecisionRace,
  maskMobile,
  routeFor,
  scrubPayload,
  staffAlreadyInside,
} from './pure';
import { withFileId } from './media';

describe('responses', () => {
  it('reads the entity id of each route shape', () => {
    expect(entityIdOf('VISITOR_ENTRY_CREATE', { entries: [{ id: 9 }, { id: 10 }] })).toBe(9);
    expect(entityIdOf('PASS_ADMIT', { entry: { id: 4 }, pass: { id: 1 } })).toBe(4);
    expect(entityIdOf('VISITOR_ENTRY_EXIT', { id: 7 })).toBe(7);
    expect(entityIdOf('SHIFT_END', { shiftId: 3 })).toBe(3);
    expect(entityIdOf('STAFF_ENTRY', { entry: { id: 5 } })).toBe(5);
    expect(entityIdOf('BUILDING_ISSUE', null)).toBeNull();
  });
  it('treats a stored syncConflict as CONFLICT, but not CLOCK_SKEW', () => {
    expect(conflictOf('PASS_ADMIT', { entry: { id: 1, syncConflict: 'PASS_OVERUSED' } })).toBe(
      'PASS_OVERUSED',
    );
    expect(conflictOf('VISITOR_ENTRY_EXIT', { id: 1, syncConflict: 'CLOCK_SKEW' })).toBeNull();
    expect(conflictOf('VISITOR_ENTRY_EXIT', { id: 1, syncConflict: null })).toBeNull();
  });
});

describe('BR-27-18 scrubbing', () => {
  it('masks typed mobiles like BR-17-59', () => {
    expect(maskMobile('9812345678')).toBe('98XXXXX678');
    expect(scrubPayload({ mobile: '9812345678', name: 'A' })).toEqual({ mobile: '98XXXXX678', name: 'A' });
    expect(scrubPayload({ issuedToMobile: '9812345678' }).issuedToMobile).toBe('98XXXXX678');
    const p = { name: 'A' };
    expect(scrubPayload(p)).toBe(p);
  });
});

describe('batches (BR-27-26, spec 8.3)', () => {
  it('cuts at 50 events or 256 KB, at least one', () => {
    expect(cutBatch(Array(60).fill(100))).toBe(50);
    expect(cutBatch(Array(10).fill(100_000))).toBe(2);
    expect(cutBatch([400_000, 10])).toBe(1);
    expect(cutBatch([10, 10, 10], 2)).toBe(2);
  });
  it('builds events and the envelope; targetId wins over targetClientEventId', () => {
    const rec = {
      seq: 5,
      clientEventId: 'c',
      type: 'VISITOR_ENTRY_EXIT',
      deviceRecordedAt: '2026-11-05T09:00:00.000Z',
      recordedByUserId: 8,
      targetId: 12,
      targetClientEventId: 'x',
    } as OutboxRecord;
    expect(batchEventOf(rec, {})).toEqual({
      seq: 5,
      clientEventId: 'c',
      type: 'VISITOR_ENTRY_EXIT',
      deviceRecordedAt: '2026-11-05T09:00:00.000Z',
      recordedByUserId: 8,
      targetId: 12,
      payload: {},
    });
    const env = envelopeOf('b', [], { appVersion: '1.0.0', nowMs: Date.UTC(2026, 0, 1), offsetMs: 1e9 });
    expect(env).toEqual({
      clientBatchId: 'b',
      schemaVersion: 1,
      appVersion: '1.0.0',
      deviceSentAt: '2026-01-01T00:00:00.000Z',
      clockOffsetMs: 86_400_000,
      events: [],
    });
  });
  it('fills :id only when the target is known', () => {
    expect(routeFor('VISITOR_ENTRY_EXIT', 4)).toBe('/gate/visitors/entries/4/exit');
    expect(routeFor('VISITOR_ENTRY_EXIT', null)).toBeNull();
    expect(routeFor('SOS_RAISE', null)).toBe('/gate/sos');
  });
});

describe('5.9 handlers', () => {
  it('decides from the fetched entry', () => {
    expect(isDecisionRace('VISITOR_ENTRY_DECISION', 'INVALID_STATE', { decision: 'PHONE_APPROVED' })).toBe(
      true,
    );
    expect(isDecisionRace('VISITOR_ENTRY_DECISION', 'INVALID_STATE', { decision: 'DENY' })).toBe(false);
    expect(decisionOutcome({ status: 'APPROVED', decisionSource: 'APP' })).toEqual({
      kind: 'SUPERSEDED',
      checkIn: true,
    });
    expect(decisionOutcome({ status: 'INSIDE', decisionSource: 'APP' })).toEqual({
      kind: 'SUPERSEDED',
      checkIn: false,
    });
    expect(decisionOutcome({ status: 'DENIED', decisionSource: 'APP' })).toEqual({ kind: 'DENIED' });
    expect(decisionOutcome({ status: 'WAITING', decisionSource: null })).toEqual({ kind: 'KEEP' });
  });
  it('offers incidents only for the 5.9 / BR-27-53 cases', () => {
    const v = {
      type: 'DELIVERY_COLLECT' as const,
      status: 'REJECTED' as const,
      resultCode: 'DELIVERY_CODE_INVALID',
      payload: { collectedByName: 'Ravi' },
      deviceRecordedAt: '2026-11-05T09:00:00.000Z',
    };
    expect(incidentOffer(v, 'A-412')).toMatchObject({
      category: 'OTHER',
      occurredAt: v.deviceRecordedAt,
      description: expect.stringContaining('A-412'),
    });
    expect(incidentOffer({ ...v, resultCode: 'UNIT_NOT_FOUND' })).toBeNull();
    expect(incidentOffer({ ...v, status: 'APPLIED' })).toBeNull();
  });
});

describe('codes', () => {
  it('maps known codes to gate.code.* and the rest to the generic text', () => {
    expect(codeMessageKey('TARGET_REJECTED')).toBe('gate.code.TARGET_REJECTED');
    expect(codeMessageKey('SOMETHING_NEW')).toBe('gate.error.generic');
    expect(codeMessageKey(null)).toBe('gate.error.generic');
  });

  it('every known code has a text in all 4 languages', async () => {
    const { CODE_KEYS, CLIENT_CODE } = await import('./pure');
    expect(CODE_KEYS).toEqual(expect.arrayContaining(Object.values(CLIENT_CODE)));
    for (const locale of ['en-IN', 'hi-IN', 'mr-IN', 'gu-IN']) {
      const texts = (await import(`../../../../messages/${locale}.json`)).default as Record<string, string>;
      for (const code of CODE_KEYS) expect(texts[`gate.code.${code}`], `${locale} ${code}`).toBeTruthy();
    }
  });
});

describe('27.5 rules', () => {
  it('staff IN answered ALREADY_INSIDE is superseded only when the open visit began at or before it', () => {
    const inside = [{ personType: 'HELP', personId: 7, inAt: '2026-12-16T08:00:00.000Z' }];
    const p = (over: Record<string, unknown>) => ({
      personType: 'HELP',
      personId: 7,
      direction: 'IN',
      ...over,
    });
    expect(staffAlreadyInside(inside, p({ occurredAt: '2026-12-16T09:00:00.000Z' }), 'x')).toBe(true);
    expect(staffAlreadyInside(inside, p({ occurredAt: '2026-12-16T07:00:00.000Z' }), 'x')).toBe(false);
    expect(staffAlreadyInside(inside, p({}), '2026-12-16T08:00:00.000Z')).toBe(true);
    expect(staffAlreadyInside(inside, p({ direction: 'OUT' }), '2026-12-16T09:00:00.000Z')).toBe(false);
    expect(staffAlreadyInside(inside, p({ personType: 'STAFF' }), '2026-12-16T09:00:00.000Z')).toBe(false);
  });

  it('a building issue photo goes into fileIds, once', () => {
    expect(withFileId({ urgency: 'NORMAL' }, 'BUILDING_ISSUE', 5)).toEqual({
      urgency: 'NORMAL',
      fileIds: [5],
    });
    expect(withFileId({ fileIds: [5] }, 'BUILDING_ISSUE', 5)).toEqual({ fileIds: [5] });
    expect(withFileId({}, 'DELIVERY_RECEIVE', 5)).toEqual({ photoFileId: 5 });
  });
});
