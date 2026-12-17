/** Patrol (F13, BR-27-50, BR-27-59): rounds due, cached for offline, scan by code, PATROL_SCAN online / offline, Scan too late, plan gating. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { gateClock } from '@/lib/gate/clock';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import type { PatrolRound } from '@/services/gate/safety.service';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { readPatrolCache, writePatrolCache } from './patrol';
import { PatrolScreen } from './PatrolScreen';

vi.mock('next/navigation', () => navigationMock());

const NOW = Date.parse('2026-12-16T06:30:00Z');
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(NOW);
  // corrected time = the test clock (no server offset)
  vi.spyOn(gateClock, 'now').mockImplementation(() => Date.now());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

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
const TOKEN = 'AB12cd34EF56gh78';

const typeCode = async (code: string) => {
  fireEvent.click(await screen.findByRole('button', { name: /Scan checkpoint/ }));
  fireEvent.change(screen.getByRole('textbox', { name: /Checkpoint code/ }), { target: { value: code } });
  fireEvent.click(screen.getByRole('button', { name: 'Use this code' }));
};

describe('Patrol', () => {
  it('shows the rounds due with progress, caches them, polls every 5 minutes; Start round is online', async () => {
    const api = mockApi({
      'GET /gate/patrol/rounds': ok([round(), round({ id: 700, status: 'COMPLETED' })]),
      'POST /gate/patrol/rounds/801/start': ok(round({ status: 'IN_PROGRESS' })),
    });
    const { engine } = renderGate(<PatrolScreen />);
    const card = await screen.findByTestId('gate-round-801');
    expect(card).toHaveTextContent('Night round');
    expect(card).toHaveTextContent('11:30 to 12:30');
    expect(card).toHaveTextContent('0 of 2 checkpoints');
    expect(card).toHaveTextContent('Water tank');
    expect(screen.queryByTestId('gate-round-700')).not.toBeInTheDocument();
    await waitFor(async () => expect((await readPatrolCache(engine))?.rounds).toHaveLength(2));
    fireEvent.click(
      within(screen.getByTestId('gate-round-801')).getByRole('button', { name: /Start round/ }),
    );
    await waitFor(() => expect(api.calls.some(c => c.path === '/gate/patrol/rounds/801/start')).toBe(true));
    expect(await screen.findByText(/Round started/)).toBeInTheDocument();
    // (the console idle-locks after 120 s of fake time; the poll goes on under the Lock screen)
    const polls = () => api.calls.filter(c => c.path === '/gate/patrol/rounds').length;
    const n = polls();
    await act(() => vi.advanceTimersByTimeAsync(299_000));
    expect(polls()).toBe(n);
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await waitFor(() => expect(polls()).toBe(n + 1));
  });

  it('online scan by typed code (prefix stripped) → PATROL_SCAN with observation; the name comes back', async () => {
    mockApi({ 'GET /gate/patrol/rounds': ok([round()]) });
    const respond = vi.fn(async () => ({
      scan: {
        id: 5001,
        checkpointId: 12,
        isValid: true,
        invalidReason: null,
        distanceMeters: 12,
        outOfOrder: false,
      },
      round: { id: 801, status: 'IN_PROGRESS', validScanCount: 1, expectedCount: 2 },
      incidentId: null,
      duplicate: false,
    }));
    const { engine } = renderGate(<PatrolScreen />, {}, testEngine({ respond }));
    await typeCode(`https://gate.societyapp.in/cp/${TOKEN}`);
    expect(await screen.findByTestId('gate-cp-read')).toHaveTextContent('Checkpoint read.');
    fireEvent.click(screen.getByRole('button', { name: 'Door open' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Also report an incident' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save scan' }));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'PATROL_SCAN', status: 'APPLIED' }),
    );
    expect(engine.fake.items[0].payload).toMatchObject({
      roundId: 801,
      method: 'QR',
      token: TOKEN,
      observation: 'DOOR_OPEN',
      createIncident: true,
      scannedAt: expect.any(String),
    });
    expect(engine.fake.items[0].payload).not.toHaveProperty('latitude');
    expect(await screen.findByText(/Checkpoint Back gate saved/)).toBeInTheDocument();
    await waitFor(async () => expect((await readPatrolCache(engine))?.tokens).toEqual({ [TOKEN]: 12 }));
  });

  it('offline: rounds from the cache; the scan is queued; the name only when cached; progress counts it', async () => {
    const engine = testEngine({ online: false });
    await writePatrolCache(engine, { at: NOW - 60_000, rounds: [round()], tokens: { [TOKEN]: 11 } });
    renderGate(<PatrolScreen />, {}, engine);
    expect(await screen.findByText(/Rounds as saved at 11:59/)).toBeInTheDocument();
    await typeCode(TOKEN);
    expect(await screen.findByTestId('gate-cp-read')).toHaveTextContent('Water tank');
    fireEvent.click(screen.getByRole('button', { name: 'Save scan' }));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'PATROL_SCAN', status: 'PENDING' }),
    );
    expect(await screen.findByText(/Scan of Water tank saved/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('gate-round-801')).toHaveTextContent('1 of 2 checkpoints'));
    // an unknown token offline: "Name appears after sync"
    await typeCode('ZZ12cd34EF56gh78');
    expect(await screen.findByTestId('gate-cp-read')).toHaveTextContent('The name appears after sync');
    fireEvent.click(screen.getByRole('button', { name: 'Save scan' }));
    expect(await screen.findByText(/Scan saved. Name appears after sync/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('gate-round-801')).toHaveTextContent('2 of 2 checkpoints'));
  });

  it('a wrong code and the OTHER note are checked; ROUND_CLOSED says Scan too late', async () => {
    mockApi({ 'GET /gate/patrol/rounds': ok([round()]) });
    const respond = async () => {
      throw new ApiError(409, 'ROUND_CLOSED', 'server text');
    };
    renderGate(<PatrolScreen />, {}, testEngine({ respond }));
    await typeCode('not-a-code');
    expect(await screen.findByText(/Check the code/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: /Checkpoint code/ }), { target: { value: TOKEN } });
    fireEvent.click(screen.getByRole('button', { name: 'Use this code' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Other' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save scan' }));
    expect(await screen.findByText(/For Other, write a short note/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole('textbox', { name: /Note/ }), {
      target: { value: 'Gate latch broken' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save scan' }));
    expect(await screen.findByText(/Scan too late/)).toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it('hidden without the plan feature', async () => {
    const engine = testEngine({ cache: { config: testConfig({ patrol: false }) } });
    const api = mockApi({ 'GET /gate/patrol/rounds': ok([]) });
    renderGate(<PatrolScreen />, {}, engine);
    expect(await screen.findByText(/Patrol is not in the society's plan/)).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/gate/patrol/rounds')).toHaveLength(0);
  });
});
