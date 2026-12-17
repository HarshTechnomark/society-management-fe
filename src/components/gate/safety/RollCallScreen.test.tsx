/** Emergency banner and roll-call (F12, BR-27-68, T27-41): banner poll, DRILL label, flats by floor, Safe / Need help in lane B, masked contacts. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok, router, search } from '@/test/helpers';
import type { GateBroadcast, GateRollUnit } from '@/services/gate/safety.service';
import { renderGate, testEngine } from '../home/testing';
import { loadList } from '../daily/listCache';
import { broadcastStore, EmergencyBanner } from './EmergencyBanner';
import { RollCallScreen } from './RollCallScreen';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  broadcastStore.set([]);
  router.push.mockReset();
  search.current = new URLSearchParams();
});
afterEach(() => vi.useRealTimers());

const fire = (over: Partial<GateBroadcast> = {}): GateBroadcast => ({
  id: 31,
  type: 'FIRE',
  title: 'Fire in tower A',
  message: 'Fire on the 2nd floor of tower A',
  isDrill: false,
  startedAt: '2026-12-16T06:05:00.000Z',
  collectResponses: true,
  lastUpdateMessage: null,
  ...over,
});
const unit = (
  unitId: number,
  unitLabel: string,
  floor: number,
  status: GateRollUnit['status'] = 'NO_RESPONSE',
): GateRollUnit => ({
  unitId,
  unitLabel,
  buildingCode: 'A',
  floor,
  status,
  peopleCount: null,
  note: null,
  respondedAt: null,
  channel: null,
  contacts: [{ name: 'Riya Shah', mobile: '98XXXXX678' }],
});
const page = (data: GateRollUnit[]) =>
  ok(data, 'OK', { pagination: { page: 1, limit: 100, total: data.length, totalPages: 1 } });

// the shell's own banner (signed in) shows the same store: the screen's banner is the last one
describe('Emergency banner', () => {
  it('polls every 15 s with a session; shows type, title, DRILL and time; opens the roll-call', async () => {
    const api = mockApi({ 'GET /gate/emergency-broadcasts/active': ok([fire({ isDrill: true })]) });
    renderGate(<EmergencyBanner enabled />);
    const banner = (await screen.findAllByTestId('gate-emergency-banner')).at(-1)!;
    expect(banner).toHaveAttribute('aria-live', 'assertive');
    expect(banner).toHaveTextContent('DRILL');
    expect(banner).toHaveTextContent('Fire · Fire in tower A · 11:35');
    const calls = () => api.calls.filter(c => c.path === '/gate/emergency-broadcasts/active').length;
    expect(calls()).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await waitFor(() => expect(calls()).toBe(2));
    // online only, so a plain link (no personal data in the URL)
    expect(within(banner).getByRole('link', { name: 'Open roll call' })).toHaveAttribute(
      'href',
      '/gate/emergency?broadcast=31',
    );
  });

  it('no session → no call; an empty list ends the banner', async () => {
    const api = mockApi({ 'GET /gate/emergency-broadcasts/active': [ok([fire()]), ok([])] });
    const { unmount } = renderGate(<EmergencyBanner enabled={false} />);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(api.calls.filter(c => c.path.startsWith('/gate/emergency'))).toHaveLength(0);
    unmount();
    renderGate(<EmergencyBanner enabled />);
    (await screen.findAllByTestId('gate-emergency-banner')).at(-1)!;
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await waitFor(() => expect(screen.queryAllByTestId('gate-emergency-banner')).toHaveLength(0));
  });
});

describe('Emergency banner after a reload without internet', () => {
  it('shows the stored broadcasts while signed in offline, until the server says it ended', async () => {
    mockApi({ 'GET /gate/emergency-broadcasts/active': [ok([fire()]), ok([])] });
    const engine = testEngine();
    const first = renderGate(<EmergencyBanner enabled />, {}, engine);
    (await screen.findAllByTestId('gate-emergency-banner')).at(-1)!;
    await waitFor(async () => expect((await loadList(engine, 'broadcasts'))?.value).toHaveLength(1));
    first.unmount();
    // reload offline: memory empty, no server session, a guard signed in
    act(() => broadcastStore.set([]));
    const offline = renderGate(<EmergencyBanner enabled={false} show />, {}, engine);
    expect((await screen.findAllByTestId('gate-emergency-banner')).at(-1)!).toHaveTextContent(
      'Fire in tower A',
    );
    offline.unmount();
    // back online: the server's empty list ends it, also in the stored copy
    renderGate(<EmergencyBanner enabled show />, {}, engine);
    await act(() => vi.advanceTimersByTimeAsync(15_000));
    await waitFor(() => expect(screen.queryAllByTestId('gate-emergency-banner')).toHaveLength(0));
  });
});

describe('Roll-call', () => {
  it('lists flats by floor with masked contacts and polls every 10 s', async () => {
    search.current = new URLSearchParams('broadcast=31');
    const api = mockApi({
      'GET /gate/emergency-broadcasts/active': ok([fire()]),
      'GET /gate/emergency-broadcasts/31/roll-call': page([
        unit(41, 'A-101', 1),
        unit(42, 'A-102', 1, 'SAFE'),
        unit(51, 'A-201', 2),
      ]),
    });
    renderGate(<RollCallScreen />);
    const floor1 = await screen.findByRole('region', { name: 'Tower A · Floor 1' });
    expect(floor1).toHaveTextContent('1 safe, 0 need help, 2 flats');
    expect(within(floor1).getByTestId('gate-roll-41')).toHaveTextContent('Riya Shah 98XXXXX678');
    expect(screen.getByRole('region', { name: 'Tower A · Floor 2' })).toBeInTheDocument();
    expect(screen.getByTestId('gate-roll-counts')).toHaveTextContent('1 safe');
    expect(screen.getByTestId('gate-roll-counts')).toHaveTextContent('2 no answer');
    const polls = () => api.calls.filter(c => c.path === '/gate/emergency-broadcasts/31/roll-call').length;
    const n = polls();
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    await waitFor(() => expect(polls()).toBeGreaterThan(n));
    fireEvent.click(screen.getByRole('button', { name: 'Need help' }));
    expect(screen.queryByTestId('gate-roll-41')).not.toBeInTheDocument();
  });

  it('Safe is a lane B EMERGENCY_RESPONSE for the broadcast; Need help needs 5+ characters', async () => {
    mockApi({
      'GET /gate/emergency-broadcasts/active': ok([fire()]),
      'GET /gate/emergency-broadcasts/31/roll-call': page([unit(41, 'A-101', 1), unit(51, 'A-201', 2)]),
    });
    const respond = vi.fn(async () => ({ responseId: 501, status: 'SAFE' }));
    const { engine } = renderGate(<RollCallScreen />, {}, testEngine({ respond }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mark A-101 safe' }));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({
        type: 'EMERGENCY_RESPONSE',
        lane: 'B',
        status: 'APPLIED',
      }),
    );
    expect(engine.fake.items[0].payload).toEqual({ status: 'SAFE', unitId: 41 });
    expect((respond.mock.calls[0] as unknown as [string, unknown, { targetId: number }])[2].targetId).toBe(
      31,
    );
    await waitFor(() => expect(screen.getByTestId('gate-roll-41')).toHaveTextContent('✓ Safe'));

    const row = screen.getByTestId('gate-roll-51');
    fireEvent.click(within(row).getByRole('button', { name: 'A-201 needs help' }));
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: 'help' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Send: need help' }));
    expect(await within(row).findByText(/5 letters or more/)).toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(1);
    fireEvent.change(within(row).getByRole('textbox'), { target: { value: 'Smoke in the flat' } });
    fireEvent.click(within(row).getByRole('button', { name: 'Send: need help' }));
    await waitFor(() =>
      expect(engine.fake.items[1]?.payload).toEqual({
        status: 'NEED_HELP',
        unitId: 51,
        note: 'Smoke in the flat',
      }),
    );
  });

  it('offline: the answers are off and the screen says the roll call needs the internet', async () => {
    broadcastStore.set([fire()]);
    renderGate(<RollCallScreen />, { online: false });
    expect(await screen.findByText(/The roll call needs the internet/)).toBeInTheDocument();
  });

  it('no active emergency with a roll call', async () => {
    mockApi({ 'GET /gate/emergency-broadcasts/active': ok([fire({ collectResponses: false })]) });
    renderGate(<RollCallScreen />);
    expect(await screen.findByTestId('gate-roll-none')).toBeInTheDocument();
  });
});
