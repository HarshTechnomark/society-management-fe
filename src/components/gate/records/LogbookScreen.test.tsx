import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import type { OutboxView } from '@/lib/gate/engine.types';
import { renderGate, testEngine, testEntry } from '../home/testing';
import { LogbookScreen } from './LogbookScreen';

vi.mock('next/navigation', () => navigationMock());

const recent = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const item = (over: Partial<OutboxView>): OutboxView => ({
  seq: 1,
  clientEventId: 'c-1',
  type: 'DELIVERY_RECEIVE',
  lane: 'A',
  status: 'PENDING',
  attempts: 0,
  deviceRecordedAt: recent(5),
  recordedByUserId: null,
  resultCode: null,
  resultEntityId: null,
  timeSuspect: false,
  payload: { unitId: 12, courierName: 'Amazon' },
  ...over,
});
const page = (total: number) => ({
  pagination: { page: 1, limit: 20, total, totalPages: Math.ceil(total / 20) },
});

describe('Gate Logbook (F21)', () => {
  it('online: server entries (all 8 statuses) merged with local events; filters; offline shows the stored copy', async () => {
    const api = mockApi({
      'GET /gate/visitors/entries': ok(
        [testEntry({ id: 901, status: 'EXITED', createdAt: recent(30) })],
        'OK',
        page(1),
      ),
    });
    const engine = testEngine();
    engine.fake.items.push(
      item({}),
      item({
        seq: 2,
        clientEventId: 'k-1',
        type: 'KEY_ISSUE',
        payload: { keyLabel: 'Terrace', issuedToName: 'Raju' },
      }),
    );
    const first = renderGate(<LogbookScreen />, {}, engine);
    await waitFor(() => expect(screen.getAllByTestId('gate-log-row')).toHaveLength(3));
    const url = new URL(String(api.fn.mock.calls[0][0]));
    expect(url.searchParams.get('status')).toBe(
      'WAITING,APPROVED,DENIED,TIMED_OUT,CANCELLED,INSIDE,EXITED,AUTO_EXITED',
    );
    expect(url.searchParams.get('limit')).toBe('20');
    const rows = screen.getAllByTestId('gate-log-row');
    expect(rows.map(r => r.getAttribute('data-source'))).toEqual(['local', 'local', 'server']);
    expect(rows[2]).toHaveTextContent('Rakesh Kumar');
    expect(rows[2]).toHaveTextContent('98XXXXX210');
    expect(rows[2]).toHaveTextContent('Left');
    expect(rows[0]).toHaveTextContent('Waiting to send');
    expect(rows[0]).toHaveTextContent('This tablet');

    // type filter: keys only (no server call needed)
    const calls = api.calls.length;
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'KEY' } });
    await waitFor(() => expect(screen.getAllByTestId('gate-log-row')).toHaveLength(1));
    expect(screen.getByTestId('gate-log-row')).toHaveTextContent('Raju');
    expect(api.calls.length).toBe(calls);
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'ALL' } });
    // search goes to the server too
    fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'Rakesh' } });
    await waitFor(() =>
      expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('q')).toBe('Rakesh'),
    );
    await waitFor(() => expect(screen.getAllByTestId('gate-log-row')).toHaveLength(1));
    first.unmount();

    // offline: the local part plus the stored server page, marked as maybe outdated
    engine.fake.setOnline(false);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    renderGate(<LogbookScreen />, {}, engine);
    expect(await screen.findByTestId('gate-log-outdated')).toHaveTextContent('It may be outdated');
    await waitFor(() => expect(screen.getAllByTestId('gate-log-row')).toHaveLength(3));
    expect(fetchSpy.mock.calls.filter(c => String(c[0]).includes('/gate/visitors'))).toEqual([]);
  });

  it('pages with Show more and shows the empty text', async () => {
    const api = mockApi({
      'GET /gate/visitors/entries': [
        ok([testEntry({ id: 1, createdAt: recent(10) })], 'OK', {
          pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
        }),
        ok([testEntry({ id: 2, createdAt: recent(20) })], 'OK', {
          pagination: { page: 2, limit: 20, total: 21, totalPages: 2 },
        }),
      ],
    });
    renderGate(<LogbookScreen />);
    fireEvent.click(await screen.findByTestId('gate-log-more'));
    await waitFor(() => expect(screen.getAllByTestId('gate-log-row')).toHaveLength(2));
    expect(new URL(String(api.fn.mock.calls.at(-1)![0])).searchParams.get('page')).toBe('2');
    expect(screen.queryByTestId('gate-log-more')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'FAILED' } });
    expect(await screen.findByTestId('gate-log-empty')).toHaveTextContent('Nothing in the logbook');
  });
});
