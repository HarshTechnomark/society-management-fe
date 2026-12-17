import { describe, expect, it } from 'vitest';
import type { OutboxView } from '@/lib/gate/engine.types';
import type { EntryDto } from '@/types/gate';
import { testEntry } from '@/components/gate/home/testing';
import {
  applyFilter,
  dayRange,
  EMPTY_FILTER,
  lastDays,
  localDay,
  localEntryOf,
  mergeLogbook,
  newestLocal,
  wantsServer,
} from './logbook';
import {
  editedPayload,
  failureActions,
  failureCode,
  failureTone,
  paperLine,
  resendHref,
  viewFields,
} from './failures';

const view = (over: Partial<OutboxView> = {}): OutboxView => ({
  seq: 1,
  clientEventId: 'c-1',
  type: 'VISITOR_ENTRY_CREATE',
  lane: 'A',
  status: 'PENDING',
  attempts: 0,
  deviceRecordedAt: '2026-12-16T05:00:00.000Z',
  recordedByUserId: null,
  resultCode: null,
  resultEntityId: null,
  timeSuspect: false,
  targetId: null,
  targetClientEventId: null,
  payload: { name: 'Rakesh Kumar', mobile: '9812345210', unitIds: [12], visitorType: 'GUEST' },
  ...over,
});
const entry = (id: number, over: Partial<EntryDto> = {}) =>
  testEntry({ id, createdAt: '2026-12-16T04:00:00.000Z', ...over });

describe('logbook merge (F21)', () => {
  it('server rows and local events newest first; local copy masks the mobile', () => {
    const local = [
      localEntryOf(
        view({
          clientEventId: 'd-1',
          type: 'DELIVERY_RECEIVE',
          deviceRecordedAt: '2026-12-16T06:00:00.000Z',
          payload: { unitId: 12, courierName: 'Amazon' },
        }),
      ),
      localEntryOf(view()),
    ];
    expect(local[1].mobileMasked).toBe('98XXXXX210');
    const items = mergeLogbook([entry(901)], local, id => (id === 12 ? 'A-101' : null));
    expect(items.map(i => i.id)).toEqual(['d-1', 'c-1', 'entry:901']);
    expect(items[0]).toMatchObject({
      kind: 'DELIVERY',
      source: 'local',
      unitLabel: 'A-101',
      detail: 'Amazon',
    });
    expect(items[2]).toMatchObject({ kind: 'VISITOR', source: 'server', status: 'WAITING' });
  });

  it('drops a local visitor event the server already lists, keeps one still waiting', () => {
    const applied = localEntryOf(view({ status: 'APPLIED', resultEntityId: 901 }));
    const exit = localEntryOf(
      view({
        clientEventId: 'x-1',
        type: 'VISITOR_ENTRY_EXIT',
        status: 'APPLIED',
        targetId: 901,
        payload: {},
      }),
    );
    const waiting = localEntryOf(
      view({
        clientEventId: 'x-2',
        type: 'VISITOR_ENTRY_EXIT',
        status: 'PENDING',
        targetId: 901,
        payload: {},
      }),
    );
    const discarded = localEntryOf(view({ clientEventId: 'z', status: 'DISCARDED' }));
    const items = mergeLogbook([entry(901)], [applied, exit, waiting, discarded]);
    expect(items.map(i => i.id).sort()).toEqual(['entry:901', 'x-2']);
  });

  it('newest copy wins for the same clientEventId (outbox over stored copy)', () => {
    const stored = localEntryOf(view({ status: 'PENDING' }));
    const now = localEntryOf(view({ status: 'APPLIED' }));
    expect(newestLocal([stored], [now])).toEqual([now]);
  });

  it('filters by kind, status, day and search (name, flat, last digits)', () => {
    const tz = 'Asia/Kolkata';
    const items = mergeLogbook(
      [entry(901, { status: 'INSIDE' }), entry(902, { status: 'EXITED', unitLabel: 'B-202' })],
      [
        localEntryOf(view({ status: 'REJECTED', resultCode: 'UNIT_NOT_FOUND' })),
        localEntryOf(
          view({
            clientEventId: 'k',
            type: 'KEY_ISSUE',
            status: 'PENDING',
            payload: { keyLabel: 'Terrace' },
          }),
        ),
      ],
    );
    expect(applyFilter(items, { ...EMPTY_FILTER, kind: 'KEY' }, tz).map(i => i.id)).toEqual(['k']);
    expect(applyFilter(items, { ...EMPTY_FILTER, status: 'INSIDE' }, tz).map(i => i.id)).toEqual([
      'entry:901',
    ]);
    expect(applyFilter(items, { ...EMPTY_FILTER, status: 'WAITING_TO_SEND' }, tz).map(i => i.id)).toEqual([
      'k',
    ]);
    expect(applyFilter(items, { ...EMPTY_FILTER, status: 'FAILED' }, tz).map(i => i.id)).toEqual(['c-1']);
    expect(applyFilter(items, { ...EMPTY_FILTER, q: 'b-202' }, tz).map(i => i.id)).toEqual(['entry:902']);
    expect(applyFilter(items, { ...EMPTY_FILTER, q: '210' }, tz).length).toBe(3);
    // B2: the last 4 digits the visitor reads out. Local rows keep them; server rows fetched with this q were
    // already searched by the server (their masked mobile shows only 3 digits), stored rows offline are not
    const last4 = { ...EMPTY_FILTER, q: '5210' };
    expect(applyFilter(items, last4, tz).map(i => i.id)).toEqual(['c-1']);
    expect(
      applyFilter(items, last4, tz, { serverSearched: true })
        .map(i => i.id)
        .sort(),
    ).toEqual(['c-1', 'entry:901', 'entry:902']);
    expect(localEntryOf(view({})).mobileLast4).toBe('5210');
    expect(applyFilter(items, { ...EMPTY_FILTER, day: '2026-12-16' }, tz).length).toBe(4);
    expect(applyFilter(items, { ...EMPTY_FILTER, day: '2026-12-15' }, tz).length).toBe(0);
    expect(wantsServer({ ...EMPTY_FILTER, kind: 'KEY' })).toBe(false);
    expect(wantsServer({ ...EMPTY_FILTER, status: 'FAILED' })).toBe(false);
    expect(wantsServer(EMPTY_FILTER)).toBe(true);
  });

  it('society days: local date, the last 7 days and the ISO range with offset', () => {
    expect(localDay('2026-12-15T19:00:00.000Z', 'Asia/Kolkata')).toBe('2026-12-16');
    const days = lastDays(Date.parse('2026-12-16T06:00:00.000Z'), 'Asia/Kolkata');
    expect(days).toHaveLength(7);
    expect(days[0]).toBe('2026-12-16');
    expect(days[6]).toBe('2026-12-10');
    expect(dayRange('2026-12-16', 'Asia/Kolkata')).toEqual({
      from: '2026-12-16T00:00:00.000+05:30',
      to: '2026-12-16T23:59:59.999+05:30',
    });
  });
});

describe('failure actions matrix (BR-27-30, BR-27-31, 5.9)', () => {
  const m = (over: Partial<OutboxView>) => failureActions(view(over));
  it('retry only for "ask the supervisor" codes', () => {
    expect(m({ status: 'REJECTED', resultCode: 'PERMISSION_DENIED' }).retry).toBe(true);
    expect(m({ status: 'REJECTED', resultCode: 'FEATURE_NOT_IN_PLAN' }).retry).toBe(true);
    expect(m({ status: 'REJECTED', resultCode: 'UNIT_NOT_FOUND' }).retry).toBe(false);
    expect(m({ status: 'EXPIRED', resultCode: 'PERMISSION_DENIED' }).retry).toBe(false);
  });
  it('edit and resend for a create with a fixable code and fields; never for expired or programming errors', () => {
    expect(m({ status: 'REJECTED', resultCode: 'UNIT_NOT_FOUND' }).edit).toBe(true);
    expect(m({ status: 'REJECTED', resultCode: 'VALIDATION_FAILED' }).edit).toBe(true);
    expect(m({ status: 'REJECTED', resultCode: 'CLIENT_EVENT_CONFLICT' }).edit).toBe(false);
    expect(m({ status: 'EXPIRED', resultCode: 'UNIT_NOT_FOUND' }).edit).toBe(false);
    expect(m({ status: 'REJECTED', type: 'VISITOR_ENTRY_EXIT', resultCode: 'VALIDATION_FAILED' }).edit).toBe(
      false,
    );
    // no field to fix and no screen to open prefilled
    expect(
      m({ status: 'REJECTED', type: 'PASS_ADMIT', resultCode: 'UNIT_NOT_FOUND', payload: { qrToken: 'x' } })
        .edit,
    ).toBe(false);
    // the original screen opens prefilled (BR-27-31) even when the inline form has nothing to show
    expect(
      m({
        status: 'REJECTED',
        type: 'BUILDING_ISSUE',
        resultCode: 'CATEGORY_ARCHIVED',
        payload: { categoryId: 3 },
      }).edit,
    ).toBe(true);
    expect(resendHref(view({ clientEventId: 'c-1' }))).toBe('/gate/visitors/new?resend=c-1');
    expect(resendHref(view({ type: 'DELIVERY_RECEIVE' }))).toBe('/gate/deliveries?resend=c-1');
    expect(resendHref(view({ type: 'BUILDING_ISSUE' }))).toBe('/gate/issues?resend=c-1');
    expect(resendHref(view({ type: 'KEY_ISSUE' }))).toBeNull();
  });
  it('discard for every queue status; incident only where 5.9 offers one; paper only for expired', () => {
    expect(m({ status: 'REJECTED', resultCode: 'ROUND_CLOSED' })).toMatchObject({
      discard: true,
      incident: false,
      paper: false,
    });
    expect(m({ status: 'CONFLICT', resultCode: 'SOS_ALREADY_ACKNOWLEDGED' })).toMatchObject({
      discard: true,
      retry: false,
      edit: false,
      incident: false,
    });
    expect(m({ status: 'REJECTED', resultCode: 'VISITOR_BLACKLISTED' }).incident).toBe(true);
    expect(m({ status: 'REJECTED', resultCode: 'ENTERED_AFTER_DENIED' }).incident).toBe(true);
    expect(m({ status: 'EXPIRED' })).toMatchObject({ paper: true, discard: true, incident: false });
    expect(m({ status: 'PENDING' }).discard).toBe(false);
  });
  it('code, tone, safe view fields, edited payload and the paper line', () => {
    expect(failureCode({ status: 'EXPIRED', resultCode: null })).toBe('OFFLINE_EVENT_TOO_OLD');
    expect(failureTone({ status: 'REJECTED', resultCode: 'VISITOR_BLACKLISTED' })).toBe('red');
    expect(failureTone({ status: 'CONFLICT', resultCode: 'EXIT_DUPLICATE' })).toBe('blue');
    const fields = Object.fromEntries(
      viewFields({ name: 'Rakesh', mobile: '9812345210', code: '1234', qrToken: 'tok', clientEventId: 'c' }),
    );
    expect(fields).toEqual({ name: 'Rakesh', mobile: '98XXXXX210' });
    expect(
      editedPayload(
        view({ payload: { name: ' x ', unitIds: [12], clientEventId: 'c', deviceRecordedAt: 'd' } }),
        {
          unitId: 14,
          texts: { name: ' Rakesh K ' },
        },
      ),
    ).toEqual({ name: 'Rakesh K', unitIds: [14], clientEventId: '', deviceRecordedAt: '' });
    expect(paperLine(view(), { time: () => '10:30', typeLabel: 'New visitor', flat: 'A-101' })).toBe(
      '10:30 · New visitor · Rakesh Kumar · 98XXXXX210 · A-101',
    );
  });
});
