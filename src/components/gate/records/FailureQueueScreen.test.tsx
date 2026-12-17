import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { navigationMock } from '@/test/helpers';
import type { OutboxView } from '@/lib/gate/engine.types';
import { incidentDraft } from '../safety/incident';
import { renderGate, testEngine } from '../home/testing';
import { FailureQueueScreen } from './FailureQueueScreen';

vi.mock('next/navigation', () => navigationMock());

const item = (over: Partial<OutboxView>): OutboxView => ({
  seq: 1,
  clientEventId: 'c-1',
  type: 'VISITOR_ENTRY_CREATE',
  lane: 'A',
  status: 'REJECTED',
  attempts: 1,
  deviceRecordedAt: '2026-12-16T05:00:00.000Z',
  recordedByUserId: null,
  resultCode: 'UNIT_NOT_FOUND',
  resultEntityId: null,
  timeSuspect: false,
  payload: {
    name: 'Rakesh Kumar',
    mobile: '9812345210',
    unitIds: [12],
    visitorType: 'GUEST',
    admitMode: 'GUARD_DISCRETION',
  },
  errorDetail: { requestId: 'req_77' },
  ...over,
});

const cardOf = (text: string) =>
  screen.getAllByTestId('gate-fail-item').find(c => c.textContent?.includes(text))!;

describe('Failure Queue (F25, BR-27-31)', () => {
  it('plain words per code, conflicts apart, actions follow the matrix', async () => {
    const engine = testEngine({
      cache: {
        units: [
          { id: 12, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 },
          { id: 14, label: 'A-102', buildingId: 1, floor: 1, approverCount: 1 },
        ],
      },
    });
    engine.fake.items.push(
      item({}),
      item({
        seq: 2,
        clientEventId: 's-1',
        type: 'STAFF_ENTRY',
        lane: 'B',
        status: 'CONFLICT',
        resultCode: 'STAFF_ALREADY_INSIDE',
        payload: { direction: 'IN' },
        errorDetail: undefined,
      }),
      item({
        seq: 3,
        clientEventId: 'a-1',
        type: 'SOS_ACK',
        status: 'CONFLICT',
        resultCode: 'SOS_ALREADY_ACKNOWLEDGED',
        payload: {},
      }),
      item({
        seq: 4,
        clientEventId: 'p-1',
        type: 'PATROL_SCAN',
        resultCode: 'ROUND_CLOSED',
        payload: { roundId: 4, token: 'tok' },
      }),
      item({
        seq: 5,
        clientEventId: 'b-1',
        resultCode: 'VISITOR_BLACKLISTED',
        payload: { name: 'Bad Guy', unitIds: [12] },
      }),
      item({
        seq: 6,
        clientEventId: 'r-1',
        type: 'KEY_ISSUE',
        resultCode: 'PERMISSION_DENIED',
        payload: { keyLabel: 'Terrace' },
      }),
    );
    renderGate(<FailureQueueScreen />, {}, engine);
    await waitFor(() => expect(screen.getAllByTestId('gate-fail-item')).toHaveLength(6));
    expect(
      screen.getByText('Already inside: this person was let in on another entry. Nothing more to do.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Another guard acknowledged this SOS first. It is handled.')).toBeInTheDocument();
    expect(screen.getByText('Scan too late. The round was closed.')).toBeInTheDocument();
    expect(
      within(cardOf('This flat is no longer active')).getByText('Reference: req_77'),
    ).toBeInTheDocument();
    // a conflict: view and discard only
    const sos = cardOf('SOS acknowledged');
    expect(within(sos).queryByRole('button', { name: /Retry|Edit/ })).not.toBeInTheDocument();
    // View never shows the full mobile
    const unit = cardOf('This flat is no longer active');
    fireEvent.click(within(unit).getByRole('button', { name: 'View' }));
    expect(unit).toHaveTextContent('98XXXXX210');
    expect(unit).not.toHaveTextContent('9812345210');
    // blacklisted: one tap Report incident fills the incident draft
    const bl = cardOf('Blocked visitor was let in');
    fireEvent.click(within(bl).getByRole('button', { name: /Report incident/ }));
    expect(incidentDraft.peek()).toMatchObject({ category: 'TRESPASS', title: 'Blocked visitor was let in' });
    // retry after asking the supervisor
    const retry = vi.spyOn(engine, 'retry');
    const perm = cardOf('Key given');
    fireEvent.click(within(perm).getByRole('button', { name: /Retry/ }));
    expect(perm).toHaveTextContent('Ask your supervisor');
    await act(async () => fireEvent.click(within(perm).getByRole('button', { name: 'Send again' })));
    expect(retry).toHaveBeenCalledWith('r-1');
  });

  it('discard needs a reason chip; edit and resend records a new event and links the old one', async () => {
    const engine = testEngine({
      online: false,
      cache: {
        units: [
          { id: 12, label: 'A-101', buildingId: 1, floor: 1, approverCount: 1 },
          { id: 14, label: 'A-102', buildingId: 1, floor: 1, approverCount: 1 },
        ],
      },
    });
    engine.fake.items.push(
      item({
        type: 'KEY_ISSUE',
        lane: 'B',
        payload: { keyLabel: 'Store room', issuedToName: 'Rakesh Kumar', unitId: 12 },
      }),
      item({ seq: 2, clientEventId: 'd-1', resultCode: 'CLIENT_EVENT_CONFLICT' }),
      item({ seq: 3, clientEventId: 'v-1' }),
    );
    const discard = vi.spyOn(engine, 'discard');
    renderGate(<FailureQueueScreen />, {}, engine);
    await waitFor(() => expect(screen.getAllByTestId('gate-fail-item')).toHaveLength(3));
    // BR-27-31: a new visitor opens the New visitor screen prefilled
    const visitor = screen
      .getAllByTestId('gate-fail-item')
      .find(c => c.textContent?.includes('New visitor') && c.textContent.includes('no longer active'))!;
    expect(within(visitor).getByTestId('gate-fail-edit-open')).toHaveAttribute(
      'href',
      '/gate/visitors/new?resend=v-1',
    );
    const bad = cardOf('App error');
    expect(within(bad).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    fireEvent.click(within(bad).getByRole('button', { name: /Remove/ }));
    await act(async () => fireEvent.click(within(bad).getByRole('button', { name: 'Duplicate' })));
    expect(discard).toHaveBeenCalledWith('d-1', 'DUPLICATE');

    const unit = screen.getAllByTestId('gate-fail-item').find(c => c.textContent?.includes('Key given'))!;
    fireEvent.click(within(unit).getByRole('button', { name: /Edit and send again/ }));
    const form = within(unit).getByTestId('gate-fail-edit');
    await within(form).findByRole('option', { name: 'A-102' });
    fireEvent.change(within(form).getByLabelText('Flat'), { target: { value: '14' } });
    fireEvent.change(within(form).getByLabelText(/Given to/), { target: { value: 'Rakesh K' } });
    await act(async () => fireEvent.click(within(form).getByRole('button', { name: 'Save and send' })));
    await waitFor(() => expect(discard).toHaveBeenCalledTimes(2));
    const fresh = engine.fake.items.find(i => !['c-1', 'd-1', 'v-1'].includes(i.clientEventId))!;
    // a new id, the time of the physical event kept (BR-27-22, 5.9)
    expect(fresh).toMatchObject({
      type: 'KEY_ISSUE',
      status: 'PENDING',
      deviceRecordedAt: '2026-12-16T05:00:00.000Z',
    });
    expect(fresh.payload).toMatchObject({ issuedToName: 'Rakesh K', unitId: 14, keyLabel: 'Store room' });
    expect(fresh.clientEventId).not.toBe('c-1');
    expect(discard).toHaveBeenLastCalledWith('c-1', 'MISTAKE', { linkedClientEventId: fresh.clientEventId });
  });

  it('expired items: paper register text; empty queue says all good', async () => {
    const engine = testEngine();
    engine.fake.items.push(item({ status: 'EXPIRED', resultCode: null }));
    const { unmount } = renderGate(<FailureQueueScreen />, {}, engine);
    expect(
      await screen.findByText('Older than 72 hours. Copy it to the paper register.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Copy to paper register/ }));
    const text = screen.getByTestId('gate-fail-paper-text').textContent!;
    expect(text).toContain('Rakesh Kumar');
    expect(text).toContain('98XXXXX210');
    expect(text).not.toContain('9812345210');
    unmount();
    renderGate(<FailureQueueScreen />);
    expect(await screen.findByTestId('gate-fail-empty')).toHaveTextContent('Nothing failed');
  });
});
