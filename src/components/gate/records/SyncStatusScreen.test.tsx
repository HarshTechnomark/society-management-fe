import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import type { OutboxView } from '@/lib/gate/engine.types';
import { renderGate, testEngine } from '../home/testing';
import { SyncStatusScreen } from './SyncStatusScreen';

vi.mock('next/navigation', () => navigationMock());

const batch = (id: number, over: object = {}) => ({
  id,
  clientBatchId: `b-${id}`,
  status: 'PARTIAL',
  eventCount: 3,
  appliedCount: 1,
  duplicateCount: 0,
  conflictCount: 1,
  rejectedCount: 1,
  receivedAt: '2026-12-16T05:42:10.120Z',
  completedAt: '2026-12-16T05:42:10.480Z',
  attemptCount: 1,
  ...over,
});
const conflict = (): OutboxView => ({
  seq: 1,
  clientEventId: 'e-1',
  type: 'VISITOR_ENTRY_EXIT',
  lane: 'A',
  status: 'CONFLICT',
  attempts: 1,
  deviceRecordedAt: '2026-12-16T05:00:00.000Z',
  recordedByUserId: null,
  resultCode: 'EXIT_DUPLICATE',
  resultEntityId: 901,
  timeSuspect: false,
  payload: {},
});

describe('Sync Status (F25)', () => {
  it('counts per state, device facts, conflicts, server history, Sync now; offline uses the stored history', async () => {
    mockApi({
      'GET /gate/sync/batches': ok([
        batch(318),
        batch(317, { status: 'COMPLETED', conflictCount: 0, rejectedCount: 0, appliedCount: 3 }),
      ]),
    });
    const engine = testEngine();
    const now = Date.now();
    const at = (h: number) => new Date(now - h * 3_600_000).toISOString();
    const q = (clientEventId: string, status: OutboxView['status'], h: number): OutboxView => ({
      ...conflict(),
      clientEventId,
      status,
      resultCode: status === 'REJECTED' ? 'UNIT_NOT_FOUND' : null,
      deviceRecordedAt: at(h),
    });
    engine.fake.items.push(
      q('p-1', 'PENDING', 3),
      q('p-2', 'PENDING', 1),
      q('h-1', 'HELD', 1),
      q('r-1', 'REJECTED', 1),
      conflict(),
    );
    const first = renderGate(<SyncStatusScreen />, {}, engine);
    act(() =>
      engine.fake.setState({
        lastSyncAt: now - 5 * 60_000,
        clock: { trust: 'DRIFT', offsetMs: -42_000, measuredAt: now },
        cache: { state: 'FRESH', lastBootstrapAt: now - 10 * 60_000, vehiclesAt: null },
      }),
    );
    expect(screen.getByTestId('gate-sync-summary')).toHaveTextContent('Failed: 1');
    expect(screen.getByTestId('gate-sync-oldest')).toHaveTextContent('Oldest waiting entry: 3 h');
    expect(screen.getByTestId('gate-sync-count-pending')).toHaveTextContent('2');
    expect(screen.getByTestId('gate-sync-count-held')).toHaveTextContent('On hold');
    expect(screen.getByTestId('gate-sync-last')).toHaveTextContent('5 min ago');
    expect(screen.getByTestId('gate-sync-net')).toHaveTextContent('Online');
    expect(screen.getByTestId('gate-sync-clock')).toHaveTextContent(
      'Tablet clock is wrong (corrected) · -42 s',
    );
    expect(screen.getByTestId('gate-sync-failed-link')).toHaveAttribute('href', '/gate/sync/failed');
    expect(await screen.findByTestId('gate-sync-conflicts')).toHaveTextContent('Exit was already recorded.');
    await waitFor(() => expect(screen.getAllByTestId('gate-sync-batch')).toHaveLength(2));
    expect(screen.getAllByTestId('gate-sync-batch')[0]).toHaveTextContent(
      '3 entries · 1 saved · 1 already done · 1 failed',
    );
    expect(screen.getAllByTestId('gate-sync-batch')[0]).toHaveTextContent('Some failed');
    // vehicles never loaded: outdated
    expect(screen.getByTestId('gate-sync-ages')).toHaveTextContent('Data may be outdated');

    const sync = vi.spyOn(engine, 'syncNow');
    await act(async () => fireEvent.click(screen.getByTestId('gate-sync-now')));
    expect(sync).toHaveBeenCalledTimes(1);
    first.unmount();

    // offline: Sync now off, the history is the stored copy
    engine.fake.setOnline(false);
    renderGate(<SyncStatusScreen />, {}, engine);
    expect(screen.getByTestId('gate-sync-now')).toBeDisabled();
    expect(await screen.findByTestId('gate-sync-history-cached')).toHaveTextContent('It may be outdated');
    expect(screen.getAllByTestId('gate-sync-batch')).toHaveLength(2);
  });

  it('nothing waiting: All synced', async () => {
    mockApi({ 'GET /gate/sync/batches': ok([]) });
    renderGate(<SyncStatusScreen />);
    expect(screen.getByTestId('gate-sync-summary')).toHaveTextContent('All synced');
    expect(await screen.findByTestId('gate-sync-history-empty')).toHaveTextContent('Nothing sent');
  });
});
