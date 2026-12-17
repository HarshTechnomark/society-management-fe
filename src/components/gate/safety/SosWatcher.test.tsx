/** SOS takeover (F11, BR-27-18, 27-51, 27-57, 27-58, 27-63, 27-67; T27-40): polling, alarm, acknowledge, responder, resolve, lock. */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, navigationMock, ok } from '@/test/helpers';
import { GateShell } from '@/components/gate/shell/GateShell';
import { ApiError } from '@/lib/apiClient';
import type { FakeEngine } from '@/lib/gate/fakeEngine';
import { createSessionStore } from '@/lib/gate/sessionState';
import { testDevice, testEngine } from '../home/testing';
import type { Alarm } from './alarm';
import { sosBus } from './sosBus';
import { safetyEnv, SosWatcher } from './SosWatcher';
import { sos } from './testData';

vi.mock('next/navigation', () => navigationMock());

const realAlarm = safetyEnv.alarm;
let alarm: { on: boolean; silenced: number; sets: boolean[] };
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  sosBus.reset();
  alarm = { on: false, silenced: 0, sets: [] };
  safetyEnv.alarm = (onChange): Alarm => ({
    set: on => {
      alarm.sets.push(on);
      if (alarm.on !== on) {
        alarm.on = on;
        onChange();
      }
    },
    silence: () => void alarm.silenced++,
    unblock: async () => undefined,
    get ringing() {
      return alarm.on;
    },
    get sounding() {
      return alarm.on;
    },
    blocked: false,
    dispose: () => {
      alarm.on = false;
    },
  });
});
afterEach(() => {
  safetyEnv.alarm = realAlarm;
  vi.useRealTimers();
});

function show(engine: FakeEngine = testEngine()) {
  const session = createSessionStore();
  session.dispatch({ type: 'PAIRED', device: testDevice });
  session.dispatch({ type: 'SIGNED_IN', guard: { userId: 31, name: 'Ravi Kumar' } });
  render(
    <GateShell engine={engine} session={session} boot={false}>
      <SosWatcher enabled />
    </GateShell>,
  );
  return { engine, session };
}

const profiles = {
  sosId: 9001,
  unitLabel: 'A-101',
  people: [
    {
      name: 'Suman Rao',
      age: 72,
      bloodGroup: 'B_POS',
      isSeniorCitizen: true,
      isDifferentlyAbled: false,
      mobilityNote: 'Uses a walker',
      medicalNotes: 'Diabetic',
      preferredHospital: 'Ruby Hall Clinic',
      contacts: [{ name: 'Arvind Rao', relation: 'Son', mobile: '9822012345' }],
    },
  ],
};

const polls = (api: ReturnType<typeof mockApi>) =>
  api.calls.filter(c => c.path === '/gate/sos/active').length;

describe('SOS takeover', () => {
  it('a RAISED alert takes over with the alarm, unmasked caller number and no Close; polls every 5 s while open', async () => {
    const api = mockApi({
      'GET /gate/sos/active': ok([sos()]),
      'GET /gate/sos/9001/emergency-profiles': ok(profiles),
    });
    show();
    const take = await screen.findByTestId('gate-sos-takeover');
    expect(take).toHaveAttribute('aria-live', 'assertive');
    expect(take).toHaveAttribute('data-forced', 'true');
    // solid danger red with white text (gate.css .g-sos-takeover), not the pale tone
    expect(take).toHaveClass('g-sos-takeover');
    expect(take).not.toHaveClass('g-tone-red');
    expect(take).toHaveTextContent('Medical · A-101 · Tower A');
    expect(within(take).getByRole('link', { name: /9812345678/ })).toHaveAttribute('href', 'tel:9812345678');
    expect(within(take).getByRole('slider', { name: 'Slide to acknowledge' })).toBeInTheDocument();
    expect(within(take).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
    await waitFor(() => expect(alarm.on).toBe(true));
    // emergency profile: online, unmasked contacts with call buttons (BR-27-67)
    expect(
      await within(take).findByRole('link', { name: /Arvind Rao \(Son\) · 9822012345/ }),
    ).toHaveAttribute('href', 'tel:9822012345');
    expect(take).toHaveTextContent('Blood B+');
    const before = polls(api);
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await waitFor(() => expect(polls(api)).toBeGreaterThan(before));
    // Silence stops the sound; the controller re-sounds it after 30 s (alarm.ts)
    fireEvent.click(within(take).getByRole('button', { name: /Silence for 30 seconds/ }));
    expect(alarm.silenced).toBe(1);
  });

  it('polls every 10 s with nothing open, and shows nothing', async () => {
    const api = mockApi({ 'GET /gate/sos/active': ok([]) });
    show();
    await waitFor(() => expect(polls(api)).toBe(1));
    await act(() => vi.advanceTimersByTimeAsync(9_000));
    expect(polls(api)).toBe(1);
    await act(() => vi.advanceTimersByTimeAsync(1_500));
    await waitFor(() => expect(polls(api)).toBe(2));
    expect(screen.queryByTestId('gate-sos-takeover')).not.toBeInTheDocument();
  });

  it('keyboard acknowledge (BR-27-57) → SOS_ACK; then On the way for the acknowledging guard only', async () => {
    const acked = sos({ status: 'ACKNOWLEDGED', acknowledgedByUserId: 31, acknowledgedByName: 'Ravi Kumar' });
    const api = mockApi({
      'GET /gate/sos/active': [ok([sos()]), ok([acked])],
      'GET /gate/sos/9001/emergency-profiles': ok(profiles),
      'POST /gate/sos/9001/responder-status': ok({ id: 9001 }),
    });
    const respond = vi.fn(async () => ({ id: 9001, status: 'ACKNOWLEDGED' }));
    const { engine } = show(testEngine({ respond }));
    const slider = await screen.findByRole('slider', { name: 'Slide to acknowledge' });
    fireEvent.keyDown(slider, { key: 'Enter' });
    await waitFor(() => expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_ACK', status: 'APPLIED' }));
    expect((respond.mock.calls[0] as unknown as [string, unknown, { targetId: number }])[2].targetId).toBe(
      9001,
    );
    await waitFor(() => expect(alarm.on).toBe(false));
    expect(await screen.findByText(/You acknowledged this SOS/)).toBeInTheDocument();
    const onTheWay = await screen.findByRole('button', { name: /On the way/ });
    fireEvent.click(onTheWay);
    await waitFor(() =>
      expect(api.calls.find(c => c.path === '/gate/sos/9001/responder-status')?.body).toEqual({
        responderStatus: 'ON_THE_WAY',
      }),
    );
    expect(await screen.findByText(/Marked: on the way\./)).toBeInTheDocument();
  });

  it('another guard acknowledged: no responder buttons, who acknowledged, Close', async () => {
    mockApi({
      'GET /gate/sos/active': ok([
        sos({
          status: 'ACKNOWLEDGED',
          acknowledgedByUserId: 77,
          acknowledgedByName: 'Pradeep Singh',
          responderStatus: 'ON_THE_WAY',
        }),
      ]),
      'GET /gate/sos/9001/emergency-profiles': ok(profiles),
    });
    show();
    const line = await screen.findByTestId('gate-sos-line');
    fireEvent.click(within(line).getByRole('button', { name: /Medical · A-101/ }));
    const take = await screen.findByTestId('gate-sos-takeover');
    expect(within(take).getByTestId('gate-sos-acked-by')).toHaveTextContent(
      'Acknowledged by Pradeep Singh · on the way',
    );
    expect(within(take).queryByRole('button', { name: /On the way/ })).not.toBeInTheDocument();
    expect(alarm.on).toBe(false);
    fireEvent.click(within(take).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByTestId('gate-sos-takeover')).not.toBeInTheDocument());
  });

  it('press and hold 1.5 s acknowledges; offline the ack is queued and the alarm stops', async () => {
    mockApi({ 'GET /gate/sos/active': ok([sos()]), 'GET /gate/sos/9001/emergency-profiles': ok(profiles) });
    const { engine } = show(testEngine({ respond: async () => ({}) }));
    const slider = await screen.findByRole('slider', { name: 'Slide to acknowledge' });
    act(() => engine.fake.setOnline(false));
    fireEvent.pointerDown(slider, { clientX: 0, pointerId: 1 });
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(engine.fake.items).toHaveLength(0);
    await act(() => vi.advanceTimersByTimeAsync(600));
    await waitFor(() => expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_ACK', status: 'PENDING' }));
    expect(await screen.findByText(/Acknowledged on this tablet/)).toBeInTheDocument();
    await waitFor(() => expect(alarm.on).toBe(false));
  });

  it('a failed acknowledge is a translated sentence and keeps ringing', async () => {
    mockApi({ 'GET /gate/sos/active': ok([sos()]), 'GET /gate/sos/9001/emergency-profiles': ok(profiles) });
    const respond = async () => {
      throw new ApiError(404, 'SOS_NOT_FOUND', 'server text');
    };
    show(testEngine({ respond }));
    fireEvent.keyDown(await screen.findByRole('slider', { name: 'Slide to acknowledge' }), { key: ' ' });
    expect(await screen.findByText(/This SOS was not found/)).toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
    expect(alarm.on).toBe(true);
  });

  it('on the Lock screen: the alarm and card show, acknowledge needs unlock; the profile is not shown (BR-27-18)', async () => {
    mockApi({ 'GET /gate/sos/active': ok([sos()]), 'GET /gate/sos/9001/emergency-profiles': ok(profiles) });
    // the test mounts the watcher as page content (aria-hidden under the Lock screen); the console mounts it
    // in the banner stack, outside the locked page
    const { session } = show();
    await screen.findByTestId('gate-sos-profile');
    act(() => session.dispatch({ type: 'LOCK' }));
    const take = await screen.findByTestId('gate-sos-takeover');
    expect(within(take).queryByRole('slider', { hidden: true })).not.toBeInTheDocument();
    expect(within(take).queryByTestId('gate-sos-profile')).not.toBeInTheDocument();
    expect(take).toHaveTextContent('Unlock the console to acknowledge this SOS.');
    expect(alarm.on).toBe(true);
    fireEvent.click(within(take).getByRole('button', { name: 'Unlock to respond', hidden: true }));
    await waitFor(() => expect(screen.queryByTestId('gate-sos-takeover')).not.toBeInTheDocument());
    expect(screen.getByTestId('gate-sos-line')).toBeInTheDocument();
    act(() => session.dispatch({ type: 'UNLOCK' }));
    expect(await screen.findByRole('slider', { name: 'Slide to acknowledge' })).toBeInTheDocument();
  });

  it('resolve with outcome, note and incident → SOS_RESOLVE; the card and profile go away', async () => {
    const acked = sos({ status: 'ACKNOWLEDGED', acknowledgedByUserId: 31, acknowledgedByName: 'Ravi Kumar' });
    mockApi({
      'GET /gate/sos/active': [ok([acked]), ok([])],
      'GET /gate/sos/9001/emergency-profiles': ok(profiles),
    });
    const { engine } = show(testEngine({ respond: async () => ({ id: 9001, status: 'RESOLVED' }) }));
    fireEvent.click(within(await screen.findByTestId('gate-sos-line')).getByRole('button'));
    fireEvent.click(await screen.findByRole('button', { name: /Close this SOS/ }));
    const form = screen.getByTestId('gate-sos-resolve');
    fireEvent.click(within(form).getByRole('button', { name: /False alarm/ }));
    fireEvent.click(within(form).getByRole('button', { name: 'Close SOS' }));
    expect(await within(form).findByText(/Write a short note/)).toBeInTheDocument();
    fireEvent.change(within(form).getByRole('textbox'), { target: { value: 'Child pressed the button' } });
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Also report an incident' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Close SOS' }));
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'SOS_RESOLVE', status: 'APPLIED' }),
    );
    expect(engine.fake.items[0].payload).toMatchObject({
      outcome: 'FALSE_ALARM',
      note: 'Child pressed the button',
      createIncident: true,
    });
    await waitFor(() => expect(screen.queryByTestId('gate-sos-takeover')).not.toBeInTheDocument());
    expect(screen.queryByTestId('gate-sos-profile')).not.toBeInTheDocument();
  });

  it("the tablet's own SOS (from the tile) opens no takeover and no alarm", async () => {
    mockApi({ 'GET /gate/sos/active': ok([sos({ raisedVia: 'GATE' })]) });
    show();
    // the tile tells the watcher after its online raise (the shell's idle safety layer resets the bus on mount)
    act(() => sosBus.markRaised(9001));
    expect(await screen.findByTestId('gate-sos-line')).toHaveTextContent('waiting');
    expect(screen.queryByTestId('gate-sos-takeover')).not.toBeInTheDocument();
    expect(alarm.on).toBe(false);
  });
});
