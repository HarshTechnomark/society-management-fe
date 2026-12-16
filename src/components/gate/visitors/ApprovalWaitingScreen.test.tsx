import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { err, mockApi, navigationMock, ok, router } from '@/test/helpers';
import { renderGate, testEntry } from '../home/testing';
import { ApprovalWaitingScreen } from './ApprovalWaitingScreen';

vi.mock('next/navigation', () => navigationMock());

beforeEach(() => {
  router.push.mockReset();
});

const inFuture = (ms: number) => new Date(Date.now() + ms).toISOString();

describe('Approval Waiting', () => {
  it('polls the entry and shows the live status with a countdown', async () => {
    const api = mockApi({
      'GET /gate/visitors/entries/901': ok(testEntry({ approvalExpiresAt: inFuture(150_000) })),
    });
    renderGate(<ApprovalWaitingScreen entryId={901} />);
    // the status element already exists: wait for its text, not for the element (flaky under load)
    await waitFor(() =>
      expect(screen.getByTestId('gate-wait-status')).toHaveTextContent('Waiting for the flat to answer'),
    );
    expect(screen.getByTestId('gate-wait-countdown').textContent).toMatch(/2:[0-5]\d/);
    expect(screen.getByText('Sent to 2 people in the flat')).toBeInTheDocument();
    expect(screen.getByText(/Rakesh Kumar/)).toBeInTheDocument();
    expect(screen.getByText(/98XXXXX210/)).toBeInTheDocument();
    expect(api.calls.filter(c => c.path === '/gate/visitors/entries/901').length).toBeGreaterThan(0);
  });

  it('APPROVED: records the check-in and shows Approved, then goes home', async () => {
    mockApi({ 'GET /gate/visitors/entries/901': ok(testEntry({ status: 'APPROVED' })) });
    const respond = vi.fn(async () => testEntry({ status: 'INSIDE' }));
    const { engine } = renderGate(<ApprovalWaitingScreen entryId={901} />, { respond });
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('Approved, let them in');
    await waitFor(() =>
      expect(engine.fake.items[0]).toMatchObject({ type: 'VISITOR_ENTRY_CHECK_IN', status: 'APPLIED' }),
    );
    expect((respond.mock.calls[0] as unknown as [string, unknown, { targetId: number }])[2].targetId).toBe(
      901,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(router.push).toHaveBeenCalledWith('/gate');
  });

  it('DENIED shows the Denied takeover with who said no', async () => {
    mockApi({
      'GET /gate/visitors/entries/901': ok(testEntry({ status: 'DENIED', decidedByName: 'Neha Shah' })),
    });
    renderGate(<ApprovalWaitingScreen entryId={901} />);
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'DENIED'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('Neha Shah said no.');
  });

  it('TIMED_OUT shows Timed out; Send again is online only and calls resend', async () => {
    const api = mockApi({
      'GET /gate/visitors/entries/901': ok(testEntry({ status: 'TIMED_OUT' })),
      'POST /gate/visitors/entries/901/resend': ok(testEntry({ status: 'WAITING', approvalRequestCount: 2 })),
    });
    renderGate(<ApprovalWaitingScreen entryId={901} />);
    await waitFor(() =>
      expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'TIMED_OUT'),
    );
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('No answer from the flat');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    await waitFor(() => expect(api.last('POST', '/gate/visitors/entries/901/resend')).toBeTruthy());
    // the status element already exists: wait for its text, not for the element (flaky under load)
    await waitFor(() =>
      expect(screen.getByTestId('gate-wait-status')).toHaveTextContent('Waiting for the flat to answer'),
    );
  });

  it('a resend refusal shows a plain sentence', async () => {
    mockApi({
      'GET /gate/visitors/entries/901': ok(testEntry({ status: 'TIMED_OUT' })),
      'POST /gate/visitors/entries/901/resend': err(422, 'APPROVAL_RESEND_LIMIT'),
    });
    renderGate(<ApprovalWaitingScreen entryId={901} />);
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: /Send again/ }));
    expect(await screen.findByTestId('gate-wait-error')).toHaveTextContent(
      'Sent too many times. Call the flat.',
    );
  });

  it('records a phone decision through the engine (queued when offline)', async () => {
    mockApi({ 'GET /gate/visitors/entries/901': ok(testEntry()) });
    const { engine } = renderGate(<ApprovalWaitingScreen entryId={901} />);
    await screen.findByTestId('gate-wait-status');
    engine.fake.setOnline(false);
    expect(await screen.findByTestId('gate-wait-offline')).toHaveTextContent('No internet. Call the flat.');
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Neha Shah' } });
    fireEvent.click(screen.getByRole('button', { name: /Approved on phone/ }));
    await waitFor(() => expect(screen.getByTestId('gate-takeover')).toHaveAttribute('data-kind', 'APPROVED'));
    expect(screen.getByTestId('gate-takeover')).toHaveTextContent('Saved on this tablet.');
    expect(engine.fake.items[0]).toMatchObject({
      type: 'VISITOR_ENTRY_DECISION',
      status: 'PENDING',
      payload: { decision: 'PHONE_APPROVED', decidedByName: 'Neha Shah' },
    });
  });

  it('a rejected decision is explained; deny needs a reason', async () => {
    mockApi({ 'GET /gate/visitors/entries/901': ok(testEntry()) });
    const respond = vi.fn(async () => {
      throw new ApiError(409, 'VISITOR_ALREADY_DECIDED', 'x');
    });
    renderGate(<ApprovalWaitingScreen entryId={901} />, { respond });
    await screen.findByTestId('gate-wait-status');
    fireEvent.click(screen.getByRole('button', { name: /Flat said no/ }));
    fireEvent.click(screen.getByRole('button', { name: /Flat said no/ }));
    expect(await screen.findByTestId('gate-wait-error')).toHaveTextContent('Write why, in 3 to 200 letters.');
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Not expecting anyone' } });
    fireEvent.click(screen.getByRole('button', { name: /Flat said no/ }));
    await waitFor(() =>
      expect(screen.getByTestId('gate-wait-error')).toHaveTextContent('The resident has already answered.'),
    );
  });

  it('says to call the flat when no one there uses the app', async () => {
    mockApi({ 'GET /gate/visitors/entries/902': ok(testEntry({ id: 902, approverCount: 0 })) });
    renderGate(<ApprovalWaitingScreen entryId={902} />);
    expect(await screen.findByTestId('gate-wait-call-flat')).toHaveTextContent(
      'No one in this flat uses the app.',
    );
  });
});
