import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { gateSignals } from '@/lib/gate/api';
import { DEVICE, pairResult } from '@/lib/gate/session/testUtils';
import { gateDevicesService } from '@/services/gate/devices.service';
import { gateShiftService } from '@/services/gate/shift.service';
import { asInstalledApp, renderShell } from './testShell';

vi.mock('@/services/gate/devices.service', () => ({ gateDevicesService: { pair: vi.fn() } }));
vi.mock('@/services/gate/shift.service', () => ({
  gateShiftService: { guards: vi.fn(), login: vi.fn(), setPin: vi.fn(), end: vi.fn() },
}));

const pair = vi.mocked(gateDevicesService.pair);
const notPaired = [{ type: 'NOT_PAIRED' as const, at: 1 }];

beforeEach(() => {
  asInstalledApp();
  pair.mockReset();
  vi.mocked(gateShiftService.guards).mockResolvedValue([]);
});
afterEach(() => vi.unstubAllGlobals());

const typeCode = (v: string) =>
  fireEvent.change(screen.getByLabelText('Pairing code'), { target: { value: v } });

describe('Pairing screen (F01, US-27-01)', () => {
  it('formats the code, pairs, shows the checklist, then Shift Login', async () => {
    pair.mockResolvedValue(pairResult());
    const { engine } = renderShell(notPaired, { cache: { device: null } });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    const button = screen.getByRole('button', { name: 'Pair tablet' });
    typeCode('k7m29qx');
    expect(screen.getByLabelText('Pairing code')).toHaveValue('K7M2-9QX');
    expect(button).toBeDisabled();
    typeCode('k7m29qxa');
    expect(button).toBeEnabled();
    act(() => button.click());
    expect(await screen.findByText('✓ Tablet paired')).toBeInTheDocument();
    expect(pair).toHaveBeenCalledWith(expect.objectContaining({ pairingCode: 'K7M29QXA' }));
    expect(screen.getByText('Sky Heights CHS · Main Gate')).toBeInTheDocument();
    expect(screen.getByTestId('gate-kiosk-checklist')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId('gate-check-install')).toHaveAttribute('data-state', 'granted'),
    );
    expect(await engine.getCache().device()).toEqual(DEVICE);
    act(() => screen.getByRole('button', { name: 'Go to shift login' }).click());
    expect(screen.getByTestId('gate-shift-login')).toBeInTheDocument();
  });

  it('offline: "Internet needed once to pair" and the button is disabled', async () => {
    renderShell(notPaired, { online: false, cache: { device: null } });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    typeCode('K7M29QXA');
    expect(screen.getByTestId('gate-pair-offline')).toHaveTextContent('Internet needed once to pair.');
    expect(screen.getByRole('button', { name: 'Pair tablet' })).toBeDisabled();
  });

  it('an expired code says to ask for a new one', async () => {
    pair.mockRejectedValue(new ApiError(400, 'PAIRING_CODE_EXPIRED', 'server text'));
    renderShell(notPaired, { cache: { device: null } });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    typeCode('K7M29QXA');
    act(() => screen.getByRole('button', { name: 'Pair tablet' }).click());
    expect(await screen.findByText('! Code expired, ask the admin for a new code.')).toBeInTheDocument();
    expect(screen.queryByText('server text')).not.toBeInTheDocument();
  });

  it('a brand-new tablet (never paired, nothing saved) sees the normal pairing text', async () => {
    renderShell(notPaired, { cache: { device: null } });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    expect(await screen.findByText('Pair this tablet')).toBeInTheDocument();
    await act(async () => undefined);
    expect(screen.queryByTestId('gate-not-paired')).not.toBeInTheDocument();
  });

  it('lost pairing: says data is kept 24 hours with the unsent count', async () => {
    const { engine } = renderShell(notPaired, { online: false });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    await act(() => engine.recordEvent('SOS_RAISE', { clientEventId: 'a', category: 'OTHER' }));
    engine.fake.setOnline(true);
    expect(await screen.findByTestId('gate-not-paired')).toHaveTextContent(
      'Saved data is kept for 24 hours. Pair it again with the same society to keep it.',
    );
    expect(screen.getByTestId('gate-not-paired')).toHaveTextContent('Entries not sent yet: 1.');
  });

  it('another society: asks with the unsent count; cancel keeps everything, confirm wipes', async () => {
    pair.mockResolvedValue(pairResult(9, 'Green Park CHS'));
    const { engine } = renderShell(notPaired, { online: false });
    await screen.findByTestId('gate-pairing'); // lazy chunk (BR-27-64)
    await act(() => engine.recordEvent('SOS_RAISE', { clientEventId: 'a', category: 'OTHER' }));
    act(() => engine.fake.setOnline(true));
    typeCode('K7M29QXA');
    act(() => screen.getByRole('button', { name: 'Pair tablet' }).click());
    const dialog = await screen.findByTestId('gate-pair-other');
    expect(dialog).toHaveTextContent('This code is for Green Park CHS.');
    expect(dialog).toHaveTextContent('Everything saved for Sky Heights CHS will be deleted');
    expect(dialog).toHaveTextContent('Entries never sent: 1. They will be lost.');
    const signals: string[] = [];
    const off = gateSignals.on(sig => signals.push(sig));
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    off();
    expect(engine.fake.items).toHaveLength(1);
    // the old society's data stays locked: not paired, still on the Pairing screen
    expect(signals).toEqual(['notPaired']);
    expect(screen.getByTestId('gate-pairing')).toBeInTheDocument();
    typeCode('K7M29QXA');
    act(() => screen.getByRole('button', { name: 'Pair tablet' }).click());
    const del = await screen.findByRole('button', { name: 'Delete and pair' });
    act(() => del.click());
    await waitFor(() => expect(screen.getByText('✓ Tablet paired')).toBeInTheDocument());
    expect(engine.fake.items).toHaveLength(0);
    expect((await engine.getCache().device())?.societyId).toBe(9);
  });
});
