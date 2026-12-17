import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setMe } from '@/lib/auth';
import { err, mockApi, navigationMock, ok, sampleMe } from '@/test/helpers';
import { renderGate, testConfig, testEngine } from '../home/testing';
import { KeysScreen } from './KeysScreen';
import type { KeyEntry } from './types';

vi.mock('next/navigation', () => navigationMock());
afterEach(() => setMe(null));

const key = (over: Partial<KeyEntry> = {}): KeyEntry => ({
  id: 61,
  keyLabel: 'Terrace',
  keyTag: 'T-1',
  issuedToType: 'VENDOR',
  issuedToName: 'Raju Plumber',
  issuedToMobile: '98XXXXX111',
  unitLabel: null,
  purpose: 'Water tank',
  issuedAt: '2026-12-16T04:00:00Z',
  dueBackAt: '2026-12-16T06:00:00Z',
  status: 'OUT',
  overdue: true,
  version: 1,
  ...over,
});

describe('Keys and Access Cards (F19)', () => {
  it('online: keys out with masked numbers; issue a key through the engine (KEY_ISSUE)', async () => {
    mockApi({ 'GET /gate/keys': ok([key()]) });
    const respond = vi.fn(async () => key({ id: 62 }));
    const { engine } = renderGate(<KeysScreen />, { respond });
    const row = await screen.findByTestId('gate-key-row');
    expect(row).toHaveTextContent('Terrace · T-1');
    expect(row).toHaveTextContent('98XXXXX111');
    expect(row).toHaveTextContent('Late');

    fireEvent.click(screen.getByRole('tab', { name: 'Give a key' }));
    const form = screen.getByTestId('gate-key-issue');
    fireEvent.click(within(form).getByRole('button', { name: /Give key/ }));
    expect(await within(form).findByText('Type the key name.')).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Key name'), { target: { value: 'Club house' } });
    fireEvent.change(within(form).getByLabelText('Key tag'), { target: { value: 'ch 2' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Vendor' }));
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Ajay Electricals' } });
    fireEvent.change(within(form).getByLabelText(/Mobile/), { target: { value: '+91 98765 43210' } });
    fireEvent.change(within(form).getByLabelText('Why do they need it?'), {
      target: { value: 'Fix lights' },
    });
    fireEvent.click(within(form).getByRole('button', { name: '8 hours' }));
    fireEvent.click(within(form).getByRole('button', { name: /Give key/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Key given.');
    const item = engine.fake.items[0];
    expect(item).toMatchObject({
      type: 'KEY_ISSUE',
      status: 'APPLIED',
      payload: {
        keyLabel: 'Club house',
        keyTag: 'CH-2',
        issuedToType: 'VENDOR',
        issuedToName: 'Ajay Electricals',
        issuedToMobile: '9876543210',
        purpose: 'Fix lights',
      },
    });
    const due = Date.parse(String(item.payload.dueBackAt));
    expect(due - Date.now()).toBeGreaterThan(7.9 * 3_600_000);
  });

  it('offline: a key issued here is shown and taken back with targetClientEventId', async () => {
    const engine = testEngine({ online: false });
    const issued = await engine.recordEvent('KEY_ISSUE', {
      clientEventId: '',
      keyLabel: 'Gym',
      keyTag: 'G-1',
      issuedToType: 'RESIDENT',
      issuedToName: 'Meena',
      purpose: 'Morning workout',
      dueBackAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
    renderGate(<KeysScreen />, {}, engine);
    const row = await screen.findByTestId('gate-key-row');
    expect(row).toHaveTextContent('Not sent yet');
    fireEvent.click(within(row).getByRole('button', { name: 'Mark key Gym as back' }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Saved on this tablet');
    expect(engine.fake.items[1]).toMatchObject({
      type: 'KEY_RETURN',
      status: 'PENDING',
      targetClientEventId: issued.clientEventId,
    });
    await waitFor(() => expect(screen.queryByTestId('gate-key-row')).not.toBeInTheDocument());
  });

  it('card lookup is online only and never stored', async () => {
    const api = mockApi({
      'GET /gate/keys': ok([]),
      'GET /gate/access-cards/lookup': [
        ok({
          id: 1,
          cardNumber: 'AC-1001',
          status: 'ISSUED',
          holderName: 'Priya Shah',
          holderType: 'RESIDENT',
          unitLabel: 'A-101',
          validUntil: null,
          zones: [{ id: 1, name: 'Gym' }],
        }),
        err(404, 'ACCESS_CARD_NOT_FOUND'),
      ],
    });
    const { engine } = renderGate(<KeysScreen />);
    fireEvent.click(screen.getByRole('tab', { name: 'Card lookup' }));
    fireEvent.change(screen.getByLabelText('Card number'), { target: { value: 'ac-1001' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find card' }));
    const card = await screen.findByTestId('gate-card-result');
    expect(card).toHaveTextContent('Priya Shah');
    expect(card).toHaveTextContent('Active');
    expect(card).toHaveTextContent('Gym');
    expect(
      api.fn.mock.calls.some(c => String(c[0]).includes('/gate/access-cards/lookup?cardNumber=AC-1001')),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Find card' }));
    expect(await screen.findByTestId('gate-daily-error')).toHaveTextContent(
      'No active card with this number.',
    );
    engine.fake.setOnline(false);
    expect(await screen.findByTestId('gate-daily-online-only')).toBeInTheDocument();
  });

  it('vendor needs a mobile and a resident needs the flat before anything is sent', async () => {
    mockApi({ 'GET /gate/keys': ok([]) });
    const { engine } = renderGate(<KeysScreen />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Give a key' }));
    const form = screen.getByTestId('gate-key-issue');
    fireEvent.change(within(form).getByLabelText('Key name'), { target: { value: 'Club house' } });
    fireEvent.change(within(form).getByLabelText('Key tag'), { target: { value: 'CH-2' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Vendor' }));
    fireEvent.change(within(form).getByLabelText('Name'), { target: { value: 'Ajay Electricals' } });
    fireEvent.change(within(form).getByLabelText('Why do they need it?'), {
      target: { value: 'Fix lights' },
    });
    expect(within(form).getByLabelText('Mobile')).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: /Give key/ }));
    expect(
      await within(form).findByText('Type the mobile number of a vendor or other person.'),
    ).toBeInTheDocument();
    fireEvent.click(within(form).getByRole('button', { name: 'Resident' }));
    fireEvent.click(within(form).getByRole('button', { name: /Give key/ }));
    expect(await within(form).findByText('Choose the flat.')).toBeInTheDocument();
    expect(engine.fake.items).toHaveLength(0);
  });

  it('card statuses use the module 17 values', async () => {
    const { cardStatusText } = await import('./KeysScreen');
    const t = (k: string) => k;
    expect(cardStatusText('ISSUED', t as never)).toBe('✓ gate.daily.keys.cardStatus.ISSUED');
    expect(cardStatusText('LOST', t as never)).toBe('⚠ gate.daily.keys.cardStatus.LOST');
    expect(cardStatusText('WHATEVER', t as never)).toBe('⚠ gate.daily.keys.cardInactive');
  });

  it('with gate.visitors.view only: the keys out list, no Give a key tab and no Key back button', async () => {
    setMe(sampleMe({ permissions: ['gate.visitors.view'] }));
    mockApi({ 'GET /gate/keys': ok([key()]) });
    renderGate(<KeysScreen />);
    expect(await screen.findByTestId('gate-key-row')).toHaveTextContent('Terrace · T-1');
    expect(screen.queryByRole('tab', { name: 'Give a key' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Mark key Terrace as back/ })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Card lookup' })).toBeInTheDocument();
  });

  it('is hidden when the plan has no keys and cards', async () => {
    renderGate(<KeysScreen />, { cache: { config: testConfig({ keysAndCards: false }) } });
    expect(await screen.findByTestId('gate-daily-hidden')).toBeInTheDocument();
  });
});
