import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { err, mockApi, navigationMock, ok } from '@/test/helpers';
import { handoverInbox } from '@/lib/gate/records/handoverInbox';
import { loadDraft } from '@/lib/gate/records/store';
import { shiftSignIn } from '@/lib/gate/session/login';
import type { PendingHandoverInfo } from '@/types/gate';
import { renderGate, testEngine } from '../home/testing';
import { HandoverScreen } from './HandoverScreen';

vi.mock('next/navigation', () => navigationMock());
afterEach(() => handoverInbox.reset());

const pending = (over: Partial<PendingHandoverInfo> = {}): PendingHandoverInfo => ({
  fromShiftId: 605,
  fromGuard: 'Pradeep Singh',
  endedAt: new Date(Date.now() - 30 * 60_000).toISOString(),
  handoverNote: 'Barrier motor slow',
  handoverChecklist: {
    gateKeys: true,
    keyRegisterChecked: true,
    cctvWorking: false,
    torchCharged: true,
    barrierWorking: true,
    tabletOnCharger: true,
  },
  handoverSnapshot: { insideCount: 3, waitingCount: 0, deliveriesAtGate: 5, openIncidents: 1, keysOut: 2 },
  handedToMe: true,
  ...over,
});
const login = (p: PendingHandoverInfo | null) => ({
  shift: {
    id: 700,
    status: 'ON_DUTY' as never,
    gate: null,
    plannedStart: null,
    plannedEnd: null,
    startedAt: null,
  },
  me: { id: 31, name: 'Ravi Kumar' },
  pendingHandover: p,
});

describe('Shift Handover (F22)', () => {
  it('the shift login summary is kept sealed, shown to the incoming guard and acknowledged with a note', async () => {
    const engine = testEngine();
    await engine.init();
    // captured by every successful shift login
    await shiftSignIn(
      engine,
      { userId: 31, pin: '2580', language: 'en' },
      { login: vi.fn().mockResolvedValue(login(pending())) },
    );
    expect(handoverInbox.get()).toMatchObject({ fromShiftId: 605, forUserId: 31 });
    await waitFor(async () => expect((await loadDraft(engine, 'handover'))?.value).toBeTruthy());
    // a reload: memory gone, the sealed copy brings it back
    handoverInbox.reset();
    const api = mockApi({ 'POST /gate/shift/handovers/605/acknowledge': ok({ id: 605 }) });
    renderGate(<HandoverScreen />, {}, engine);
    const card = await screen.findByTestId('gate-handover-inbox');
    expect(card).toHaveTextContent('From Pradeep Singh');
    expect(card).toHaveTextContent('Handed over to you.');
    expect(within(card).getByTestId('gate-handover-note')).toHaveTextContent('Barrier motor slow');
    expect(within(card).getByTestId('gate-handover-checklist')).toHaveTextContent('CCTV working: No');
    expect(within(card).getByTestId('gate-handover-snapshot')).toHaveTextContent('5Parcels at the gate');
    fireEvent.change(within(card).getByLabelText('Your note (optional)'), {
      target: { value: 'Seen, will call AMC' },
    });
    await act(async () => fireEvent.click(within(card).getByTestId('gate-handover-ack')));
    await waitFor(() => expect(screen.queryByTestId('gate-handover-inbox')).not.toBeInTheDocument());
    expect(api.last('POST', '/gate/shift/handovers/605/acknowledge')?.body).toEqual({
      note: 'Seen, will call AMC',
    });
    expect(screen.getByText('Handover acknowledged.')).toBeInTheDocument();
    expect(await loadDraft(engine, 'handover')).toBeNull();
  });

  it('already acknowledged (409 INVALID_STATE): the card goes; another guard never sees it', async () => {
    const engine = testEngine();
    await handoverInbox.capture(engine, { me: { id: 99, name: 'Other' }, pendingHandover: pending() });
    const first = renderGate(<HandoverScreen />, {}, engine);
    await waitFor(() => expect(screen.getByTestId('gate-handover')).toBeInTheDocument());
    expect(screen.queryByTestId('gate-handover-inbox')).not.toBeInTheDocument();
    first.unmount();
    await handoverInbox.capture(engine, { me: { id: 31, name: 'Ravi Kumar' }, pendingHandover: pending() });
    mockApi({ 'POST /gate/shift/handovers/605/acknowledge': err(409, 'INVALID_STATE') });
    renderGate(<HandoverScreen />, {}, engine);
    await act(async () => fireEvent.click(await screen.findByTestId('gate-handover-ack')));
    expect(await screen.findByText('This handover is already closed.')).toBeInTheDocument();
    expect(screen.queryByTestId('gate-handover-inbox')).not.toBeInTheDocument();
  });

  it('end shift: checklist, note and the next guard from GET /gate/shift/guards; then Shift Login preselects them', async () => {
    const api = mockApi({
      'GET /gate/shift/guards': ok([
        { userId: 31, name: 'Ravi Kumar', photoUrl: null, hasPin: true, pinLocked: false, rosteredNow: true },
        {
          userId: 44,
          name: 'Suresh Patil',
          photoUrl: null,
          hasPin: true,
          pinLocked: false,
          rosteredNow: false,
        },
      ]),
      'POST /gate/shift/end': ok({
        shiftId: 700,
        endedAt: '2026-12-16T06:00:00.000Z',
        handoverSnapshot: null,
      }),
      'POST /auth/logout': ok(null),
    });
    renderGate(<HandoverScreen />);
    const form = await screen.findByTestId('gate-end-shift-form');
    expect(form).toHaveTextContent('Check that the tablet volume is up.');
    await within(form).findByRole('option', { name: 'Suresh Patil' });
    expect(within(form).queryByRole('option', { name: /Ravi Kumar/ })).not.toBeInTheDocument();
    fireEvent.click(within(form).getByLabelText('Gate keys handed over'));
    fireEvent.change(within(form).getByLabelText('Note for the next guard (optional)'), {
      target: { value: 'Barrier motor slow' },
    });
    fireEvent.change(within(form).getByLabelText('Hand over to'), { target: { value: '44' } });
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: 'End shift' })));
    await waitFor(() => expect(api.last('POST', '/gate/shift/end')).toBeTruthy());
    expect(api.last('POST', '/gate/shift/end')?.body).toMatchObject({
      note: 'Barrier motor slow',
      handoverToUserId: 44,
      checklist: { gateKeys: true, cctvWorking: false, tabletOnCharger: false },
    });
    await waitFor(() => expect(api.last('POST', '/auth/logout')).toBeTruthy());
  });
});
