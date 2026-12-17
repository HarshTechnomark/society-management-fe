import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { setMe } from '@/lib/auth';
import type { FakeEngine } from '@/lib/gate/fakeEngine';
import { mockApi, navigationMock, ok, sampleMe } from '@/test/helpers';
import type { ScannerProps } from '../pass/QrScanner';
import { renderGate, testEngine } from '../home/testing';
import { StaffScreen } from './StaffScreen';
import type { StaffPerson } from './types';

vi.mock('next/navigation', () => navigationMock());
afterEach(() => setMe(null));

const raw = (over: Record<string, unknown> = {}) => ({
  personType: 'HELP',
  personId: 7,
  name: 'Sunita Pawar',
  label: 'Maid',
  photoFileId: null,
  status: 'ACTIVE',
  verificationStatus: 'VERIFIED',
  mobile: '98XXXXX678',
  units: ['A-101', 'B-202'],
  todaySchedule: [],
  insideNow: false,
  openVisitId: null,
  canEnter: true,
  blockReason: null,
  onAbsenceToday: false,
  ...over,
});

/** The real engine's staff card cache on the fake engine (BR-27-17). */
function withStaffCache(engine: FakeEngine, initial: StaffPerson[] = []) {
  const cards: StaffPerson[] = [...initial];
  Object.assign(engine.getCache(), {
    staffCards: async () => cards.map(c => ({ stale: false, ...c })),
    rememberStaffCard: async (c: StaffPerson) => {
      const i = cards.findIndex(x => x.personType === c.personType && x.personId === c.personId);
      if (i >= 0) cards.splice(i, 1);
      cards.unshift(c);
    },
  });
  return cards;
}

const card = (over: Partial<StaffPerson> = {}): StaffPerson => ({
  personType: 'HELP',
  personId: 7,
  name: 'Sunita Pawar',
  label: 'Maid',
  mobile: '98XXXXX678',
  units: ['A-101'],
  insideNow: false,
  canEnter: true,
  blockReason: null,
  verificationStatus: 'VERIFIED',
  ...over,
});

describe('Staff and Help (F09)', () => {
  it('online: search, remember the cards, IN as a lane B STAFF_ENTRY with its own clientEventId', async () => {
    mockApi({ 'GET /gate/staff/search': ok([raw()]) });
    const respond = vi.fn(async () => ({ visitId: 3, direction: 'IN', replayed: false }));
    const engine = testEngine({ respond });
    const cards = withStaffCache(engine);
    renderGate(<StaffScreen scanSupported={false} />, {}, engine);
    fireEvent.change(screen.getByLabelText('Name or last 4 digits of mobile'), { target: { value: '5678' } });
    const row = await screen.findByTestId('gate-staff-row');
    expect(row).toHaveTextContent('Sunita Pawar');
    expect(row).toHaveTextContent('98XXXXX678');
    await waitFor(() => expect(cards[0]).toMatchObject({ personId: 7, last4: '5678' }));

    fireEvent.click(within(row).getByRole('button', { name: 'Open' }));
    const panel = screen.getByTestId('gate-staff-person');
    expect(within(panel).getByTestId('gate-staff-state')).toHaveTextContent('Outside');
    expect(within(panel).getByRole('button', { name: /OUT/ })).toBeDisabled();
    fireEvent.click(within(panel).getByRole('button', { name: /IN/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Marked IN.');
    const item = engine.fake.items[0];
    expect(item).toMatchObject({
      type: 'STAFF_ENTRY',
      lane: 'B',
      status: 'APPLIED',
      payload: { personType: 'HELP', personId: 7, method: 'GUARD_SEARCH', direction: 'IN' },
    });
    expect(item.payload.clientEventId).toBe(item.clientEventId);
    expect(typeof item.payload.occurredAt).toBe('string');
    expect(item.payload).not.toHaveProperty('deviceRecordedAt');
    await waitFor(() => expect(cards[0]).toMatchObject({ insideNow: true }));
  });

  it('offline: only cached cards; IN is queued and then only OUT is offered (BR-27-52)', async () => {
    const engine = testEngine({ online: false });
    withStaffCache(engine, [card({ last4: '4321' }), card({ personId: 8, name: 'Ramesh Kale' })]);
    renderGate(<StaffScreen />, {}, engine);
    expect(screen.getByTestId('gate-staff-offline')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /passcode/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Name or last 4 digits of mobile'), { target: { value: '4321' } });
    const rows = await screen.findAllByTestId('gate-staff-row');
    expect(rows).toHaveLength(1);
    fireEvent.click(within(rows[0]).getByRole('button', { name: 'Open' }));
    // a cached card: the console does not know where the person is
    expect(screen.getByTestId('gate-staff-state')).toHaveTextContent('Not known');
    fireEvent.click(screen.getByRole('button', { name: /IN/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Saved on this tablet');
    expect(engine.fake.items[0]).toMatchObject({ status: 'PENDING', payload: { method: 'GUARD_SEARCH' } });

    fireEvent.change(screen.getByLabelText('Name or last 4 digits of mobile'), { target: { value: 'sun' } });
    fireEvent.click(
      within(await screen.findByTestId('gate-staff-row')).getByRole('button', { name: 'Open' }),
    );
    await waitFor(() => expect(screen.getByTestId('gate-staff-state')).toHaveTextContent('Inside'));
    expect(screen.getByRole('button', { name: /IN/ })).toBeDisabled();
    expect(screen.getByText('Already inside: only OUT can be marked.')).toBeInTheDocument();
  });

  it('offline with an expired cache: the search is locked (BR-27-14)', async () => {
    renderGate(<StaffScreen />, {
      online: false,
      state: { cache: { state: 'EXPIRED', lastBootstrapAt: 1, vehiclesAt: null } },
    });
    expect(screen.getByTestId('gate-daily-locked')).toBeInTheDocument();
    expect(screen.getByLabelText('Name or last 4 digits of mobile')).toBeDisabled();
  });

  it('online QR scan and passcode lookups set the method', async () => {
    const api = mockApi({ 'POST /gate/staff/lookup': ok(raw({ insideNow: true })) });
    const respond = vi.fn(async () => ({ visitId: 3 }));
    const engine = testEngine({ respond });
    withStaffCache(engine);
    function FakeScanner({ onResult }: ScannerProps) {
      useEffect(() => onResult('STAFF-QR-123'), [onResult]);
      return null;
    }
    renderGate(<StaffScreen Scanner={FakeScanner} scanSupported />, {}, engine);
    fireEvent.click(screen.getByRole('button', { name: /Scan QR/ }));
    const panel = await screen.findByTestId('gate-staff-person');
    expect(api.last('POST', '/gate/staff/lookup')?.body).toEqual({ qrPayload: 'STAFF-QR-123' });
    expect(within(panel).getByTestId('gate-staff-state')).toHaveTextContent('Inside');
    fireEvent.click(within(panel).getByRole('button', { name: /OUT/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Marked OUT.');
    expect(engine.fake.items[0].payload).toMatchObject({ method: 'GUARD_QR', direction: 'OUT' });

    fireEvent.click(screen.getByRole('button', { name: /passcode/ }));
    const pad = screen.getByTestId('gate-staff-passcode');
    for (const d of '123456') fireEvent.click(within(pad).getByRole('button', { name: d }));
    fireEvent.click(within(pad).getByRole('button', { name: 'Find' }));
    await screen.findByTestId('gate-staff-person');
    expect(api.last('POST', '/gate/staff/lookup')?.body).toEqual({ passcode: '123456' });
  });

  it('verification required: asks a reason and sends it as overrideReason; blocked people cannot enter', async () => {
    mockApi({
      'GET /gate/staff/search': ok([
        raw(),
        raw({ personId: 9, name: 'Suresh Blocked', canEnter: false, blockReason: 'BLACKLISTED' }),
      ]),
    });
    const respond = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(422, 'VERIFICATION_REQUIRED', 'x'))
      .mockResolvedValue({ visitId: 4 });
    const engine = testEngine({ respond });
    withStaffCache(engine);
    renderGate(<StaffScreen scanSupported={false} />, {}, engine);
    fireEvent.change(screen.getByLabelText('Name or last 4 digits of mobile'), { target: { value: 'su' } });
    const rows = await screen.findAllByTestId('gate-staff-row');
    fireEvent.click(within(rows[1]).getByRole('button', { name: 'Open' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Blocked. Do not let in.');
    expect(screen.getByRole('button', { name: /IN/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));

    fireEvent.click(
      within((await screen.findAllByTestId('gate-staff-row'))[0]).getByRole('button', { name: 'Open' }),
    );
    fireEvent.click(screen.getByRole('button', { name: /IN/ }));
    expect(await screen.findByTestId('gate-daily-error')).toHaveTextContent('Police check is not done');
    fireEvent.change(screen.getByLabelText('Why are you letting them in?'), {
      target: { value: 'Known for 5 years' },
    });
    fireEvent.click(screen.getByRole('button', { name: /IN/ }));
    expect(await screen.findByTestId('gate-daily-notice')).toHaveTextContent('Marked IN.');
    expect(engine.fake.items[1].payload).toMatchObject({ overrideReason: 'Known for 5 years' });
  });

  it('is hidden without gate.staff_entry.create', async () => {
    setMe(sampleMe({ permissions: ['gate.visitors.view'] }));
    renderGate(<StaffScreen />);
    expect(await screen.findByTestId('gate-daily-hidden')).toBeInTheDocument();
  });
});
