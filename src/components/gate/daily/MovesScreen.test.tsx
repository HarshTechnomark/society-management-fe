import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok } from '@/test/helpers';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { loadList } from './listCache';
import { MovesScreen } from './MovesScreen';
import type { MoveItem } from './types';

vi.mock('next/navigation', () => navigationMock());

const move = (over: Partial<MoveItem> = {}): MoveItem => ({
  id: 71,
  unitLabel: 'C-303',
  type: 'MOVE_IN',
  slotStart: '10:00',
  slotEnd: '13:00',
  liftLabel: 'Service lift',
  vehicleNumber: 'MH12TT1111',
  moverCompany: 'Quick Movers',
  helperCount: 4,
  itemsNote: null,
  status: 'APPROVED',
  version: 3,
  ...over,
});
const reno = {
  id: 81,
  unitLabel: 'D-404',
  contractorName: 'Sunil',
  contractorCompany: 'BuildRight',
  contractorMobile: '98XXXXX222',
  workerCount: 3,
  dailyStartTime: '09:00',
  dailyEndTime: '18:00',
  status: 'IN_PROGRESS',
  conditions: 'No drilling after 1 pm',
};

const headerOf = (call: unknown[] | undefined, name: string): string | undefined => {
  const h = (call?.[1] as RequestInit | undefined)?.headers;
  if (!h) return undefined;
  return h instanceof Headers ? (h.get(name) ?? undefined) : (h as Record<string, string>)[name];
};

describe('Moves and Renovations (F16)', () => {
  it('start needs the gate pass code and version, online only, with an Idempotency-Key', async () => {
    const api = mockApi({
      'GET /gate/move-requests': ok([move()]),
      'POST /gate/move-requests/71/start': ok({ ...move({ status: 'IN_PROGRESS' }), startedAt: 'x' }),
    });
    renderGate(<MovesScreen />);
    const row = await screen.findByTestId('gate-move-row');
    expect(row).toHaveTextContent('Moving in · C-303');
    expect(row).toHaveTextContent('4 helpers');
    fireEvent.click(within(row).getByRole('button', { name: 'Start' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Start move' }));
    expect(await within(row).findByTestId('gate-daily-error')).toHaveTextContent('8-character');
    fireEvent.change(within(row).getByLabelText(/Gate pass code/), { target: { value: 'ab12 cd34' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Start move' }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Move started.');
    expect(api.last('POST', '/gate/move-requests/71/start')?.body).toEqual({
      gatePassCode: 'AB12CD34',
      version: 3,
    });
    const call = api.fn.mock.calls.find(c => String(c[0]).includes('/start'));
    expect(headerOf(call, 'Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('a retry after a lost answer sends the same Idempotency-Key (no double start)', async () => {
    const api = mockApi({
      'GET /gate/move-requests': ok([move()]),
      'POST /gate/move-requests/71/start': [
        err(500, 'INTERNAL_ERROR'),
        ok({ ...move({ status: 'IN_PROGRESS' }), startedAt: 'x' }),
      ],
    });
    renderGate(<MovesScreen />);
    const row = await screen.findByTestId('gate-move-row');
    fireEvent.click(within(row).getByRole('button', { name: 'Start' }));
    fireEvent.change(within(row).getByLabelText(/Gate pass code/), { target: { value: 'AB12CD34' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Start move' }));
    await within(row).findByTestId('gate-daily-error');
    fireEvent.click(within(row).getByRole('button', { name: 'Start move' }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Move started.');
    const keys = api.fn.mock.calls
      .filter(c => String(c[0]).includes('/start'))
      .map(c => headerOf(c, 'Idempotency-Key'));
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  it('a 423 while suspended shows a plain sentence and nothing is queued', async () => {
    mockApi({
      'GET /gate/move-requests': ok([move({ status: 'IN_PROGRESS' })]),
      'POST /gate/move-requests/71/complete': err(423, 'SOCIETY_SUSPENDED'),
    });
    const { engine } = renderGate(<MovesScreen />);
    const row = await screen.findByTestId('gate-move-row');
    fireEvent.click(within(row).getByRole('button', { name: 'Done' }));
    fireEvent.click(within(row).getByRole('button', { name: 'Mark move done' }));
    expect(await within(row).findByTestId('gate-daily-error')).toHaveTextContent(
      'The society account is on hold.',
    );
    expect(engine.fake.items).toHaveLength(0);
    expect((await engine.listOutbox()).length).toBe(0);
  });

  it('offline: the stored list is readable, start and complete are disabled; renovations are read only', async () => {
    mockApi({ 'GET /gate/move-requests': ok([move()]), 'GET /gate/renovation-permits': ok([reno]) });
    const engine = testEngine();
    const first = renderGate(<MovesScreen />, {}, engine);
    await screen.findByTestId('gate-move-row');
    fireEvent.click(screen.getByRole('tab', { name: 'Renovations' }));
    const r = await screen.findByTestId('gate-renovation-row');
    expect(r).toHaveTextContent('D-404 · Sunil (BuildRight)');
    expect(r).toHaveTextContent('98XXXXX222');
    expect(r).toHaveTextContent('Work allowed');
    expect(within(r).queryByRole('button')).not.toBeInTheDocument();
    await waitFor(async () => expect(await loadList(engine, 'renovations')).not.toBeNull());
    await waitFor(async () => expect(await loadList(engine, 'moves')).not.toBeNull());
    first.unmount();

    engine.fake.setOnline(false);
    renderGate(<MovesScreen />, {}, engine);
    const row = await screen.findByTestId('gate-move-row');
    expect(screen.getByTestId('gate-daily-cached')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(row).toHaveTextContent('This needs the internet.');
  });

  it('locked when the cache is expired; tabs follow the plan', async () => {
    const locked = renderGate(<MovesScreen />, {
      online: false,
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null } },
    });
    expect(await screen.findByTestId('gate-daily-locked')).toBeInTheDocument();
    locked.unmount();
    mockApi({ 'GET /gate/renovation-permits': ok([]) });
    renderGate(<MovesScreen />, { cache: { config: testConfig({ moves: false }) } });
    expect(await screen.findByTestId('gate-renovations-empty')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Moves today' })).not.toBeInTheDocument();
  });
});
