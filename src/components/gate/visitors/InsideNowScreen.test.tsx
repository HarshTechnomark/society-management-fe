import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { OutboxView } from '@/lib/gate/engine.types';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import { renderGate, testEngine, testEntry } from '../home/testing';
import { mergeInside } from './insideNow';
import { InsideNowScreen, resetInsideSession } from './InsideNowScreen';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  resetInsideSession();
});

const units = [{ id: 21, label: 'B-201', buildingId: 2, floor: 2, approverCount: 1 }];
const inside = [
  testEntry({ id: 1, status: 'INSIDE', checkedInAt: '2026-12-16T05:00:00Z' }),
  testEntry({
    id: 2,
    status: 'INSIDE',
    unitLabel: 'A-102',
    checkedInAt: '2026-12-16T05:30:00Z',
    visitor: { id: 6, name: 'Meena Joshi', mobileMasked: '91XXXXX111', visitCount: 2, lastVisitAt: null },
  }),
];

describe('Inside Now', () => {
  it('online: server list plus entries not sent yet, masked numbers only', async () => {
    const engine = testEngine({ online: false, cache: { units } });
    await engine.recordEvent('VISITOR_ENTRY_CREATE', {
      clientEventId: '',
      visitorType: 'GUEST',
      name: 'Local Guest',
      mobile: '9876543210',
      unitIds: [21],
      admitMode: 'GUARD_DISCRETION',
    });
    engine.fake.setOnline(true);
    mockApi({ 'GET /gate/visitors/entries': ok(inside) });
    renderGate(<InsideNowScreen />, {}, engine);
    await waitFor(() => expect(screen.getAllByTestId('gate-inside-row')).toHaveLength(3));
    const rows = screen.getAllByTestId('gate-inside-row');
    const local = rows.find(r => r.textContent?.includes('Local Guest'))!;
    expect(local).toHaveTextContent('B-201');
    expect(local).toHaveTextContent('Not sent yet');
    expect(screen.getByText(/91XXXXX111/)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('9876543210');
    expect(screen.getByTestId('gate-inside-count')).toHaveTextContent('3 visitors');
  });

  it('exit records VISITOR_ENTRY_EXIT for the entry and removes the row', async () => {
    mockApi({ 'GET /gate/visitors/entries': ok(inside) });
    const respond = vi.fn(async () => testEntry({ id: 2, status: 'EXITED' }));
    const { engine } = renderGate(<InsideNowScreen />, { respond });
    await waitFor(() => expect(screen.getAllByTestId('gate-inside-row')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Mark Meena Joshi as left' }));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'VISITOR_ENTRY_EXIT', status: 'APPLIED' }),
    );
    expect((respond.mock.calls[0] as unknown as [string, unknown, { targetId: number }])[2].targetId).toBe(2);
    await waitFor(() => expect(screen.getAllByTestId('gate-inside-row')).toHaveLength(1));
    expect(screen.getByTestId('gate-inside-notice')).toHaveTextContent('Marked as left.');
  });

  it('bulk exit asks once and records one exit per visitor', async () => {
    const { engine } = renderGate(<InsideNowScreen />, {
      online: false,
      cache: {
        insideNow: [
          {
            entryId: 1,
            clientEventId: null,
            visitorName: 'Rakesh Kumar',
            unitLabel: 'A-101',
            checkedInAt: null,
          },
          {
            entryId: 2,
            clientEventId: null,
            visitorName: 'Meena Joshi',
            unitLabel: 'A-102',
            checkedInAt: null,
          },
        ],
      },
    });
    await waitFor(() => expect(screen.getAllByTestId('gate-inside-row')).toHaveLength(2));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Rakesh Kumar' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select Meena Joshi' }));
    fireEvent.click(screen.getByRole('button', { name: /Exit selected \(2\)/ }));
    expect(screen.getByText('Mark 2 visitors as left?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, they left' }));
    await waitFor(() => expect(engine.fake.items).toHaveLength(2));
    expect(engine.fake.items.every(i => i.type === 'VISITOR_ENTRY_EXIT' && i.status === 'PENDING')).toBe(
      true,
    );
    expect(await screen.findByTestId('gate-inside-notice')).toHaveTextContent('Saved on this tablet.');
    await waitFor(() => expect(screen.getByTestId('gate-inside-empty')).toBeInTheDocument());
  });

  it('offline with an EXPIRED cache: the list is locked', async () => {
    renderGate(<InsideNowScreen />, {
      online: false,
      cache: {
        insideNow: [
          { entryId: 1, clientEventId: null, visitorName: 'X Y', unitLabel: null, checkedInAt: null },
        ],
      },
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null } },
    });
    expect(await screen.findByTestId('gate-inside-locked')).toBeInTheDocument();
    expect(screen.queryByText('X Y')).not.toBeInTheDocument();
  });

  it('pure merge: local creates and pass admits are added, exits taken away', () => {
    const view = (p: Partial<OutboxView>): OutboxView => ({
      seq: 1,
      clientEventId: 'c1',
      type: 'VISITOR_ENTRY_CREATE',
      lane: 'A',
      status: 'PENDING',
      attempts: 0,
      deviceRecordedAt: '2026-12-16T06:00:00Z',
      recordedByUserId: null,
      resultCode: null,
      resultEntityId: null,
      timeSuspect: false,
      payload: {},
      ...p,
    });
    const token = `${Buffer.from(JSON.stringify({ p: 41, s: 2, n: 'n', e: 1 })).toString('base64url')}.sig`;
    const rows = mergeInside({
      server: [
        { entryId: 7, clientEventId: null, visitorName: 'Server', unitLabel: 'A-1', checkedInAt: null },
      ],
      outbox: [
        view({ clientEventId: 'c1', payload: { name: 'Walk', admitMode: 'PHONE_APPROVED', unitIds: [21] } }),
        view({ clientEventId: 'c2', payload: { name: 'Wait', admitMode: 'REQUEST_APPROVAL' } }),
        view({ clientEventId: 'c3', type: 'PASS_ADMIT', payload: { qrToken: token } }),
        view({
          clientEventId: 'c4',
          status: 'REJECTED',
          payload: { name: 'Bad', admitMode: 'GUARD_DISCRETION' },
        }),
        { ...view({ clientEventId: 'x1', type: 'VISITOR_ENTRY_EXIT' }), targetId: 7 } as OutboxView,
      ],
      unitLabels: new Map([[21, 'B-201']]),
      passes: [{ id: 41, visitorName: 'Pass Guest', unitId: 21 } as never],
      since: null,
      exited: new Set(),
    });
    expect(rows.map(r => [r.visitorName, r.unitLabel, r.local])).toEqual([
      ['Walk', 'B-201', true],
      ['Pass Guest', 'B-201', true],
    ]);
    const exitedHere = mergeInside({
      server: [
        { entryId: 7, clientEventId: null, visitorName: 'Server', unitLabel: null, checkedInAt: null },
      ],
      outbox: [],
      unitLabels: new Map(),
      passes: [],
      since: null,
      exited: new Set(['e:7']),
    });
    expect(exitedHere).toEqual([]);
  });
});
