import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/lib/apiClient';
import { offlineHandover } from '@/lib/gate/session/handover';
import { authService } from '@/services/auth.service';
import { gateShiftService } from '@/services/gate/shift.service';
import { EndShiftButton } from './EndShiftButton';
import { asInstalledApp, paired, renderShell, shellEngine, signedIn } from './testShell';

vi.mock('@/services/gate/shift.service', () => ({
  gateShiftService: { guards: vi.fn().mockResolvedValue([]), login: vi.fn(), setPin: vi.fn(), end: vi.fn() },
}));
vi.mock('@/services/auth.service', () => ({
  authService: { logout: vi.fn().mockResolvedValue(null), me: vi.fn().mockResolvedValue(null) },
}));

const end = vi.mocked(gateShiftService.end);
const show = (online = true) => renderShell(signedIn, {}, shellEngine({ online }), <EndShiftButton />);

beforeEach(() => {
  asInstalledApp();
  end.mockReset();
  vi.mocked(authService.logout).mockClear();
});
afterEach(() => {
  vi.unstubAllGlobals();
  offlineHandover.set(null);
});

describe('simple End shift (BR-27-6)', () => {
  it('ticks, note, ends the shift with every checklist key, logs out, Shift Login', async () => {
    end.mockResolvedValue({ shiftId: 1, endedAt: 'x', handoverSnapshot: null });
    const { session } = show();
    act(() => screen.getByTestId('gate-end-shift').click());
    const dialog = screen.getByTestId('gate-end-shift-dialog');
    expect(dialog).toHaveTextContent('End your shift?');
    act(() => screen.getByLabelText('CCTV working').click());
    const note = screen.getByLabelText('Note for the next guard (optional)');
    fireEvent.change(note, { target: { value: 'Gate 2 light off' } });
    act(() =>
      within(screen.getByTestId('gate-end-shift-dialog')).getByRole('button', { name: 'End shift' }).click(),
    );
    await waitFor(() => expect(session.get().phase).toBe('LOGGED_OUT'));
    expect(end.mock.calls[0][0]).toMatchObject({
      note: 'Gate 2 light off',
      checklist: {
        gateKeys: false,
        keyRegisterChecked: false,
        cctvWorking: true,
        torchCharged: false,
        barrierWorking: false,
        tabletOnCharger: false,
      },
    });
    expect(authService.logout).toHaveBeenCalled();
  });

  it('no network: handover saved, the console locks for the next guard', async () => {
    end.mockRejectedValue(new ApiError(0, 'NETWORK_ERROR', 'x'));
    const { session, engine } = show(false);
    act(() => screen.getByTestId('gate-end-shift').click());
    act(() =>
      within(screen.getByTestId('gate-end-shift-dialog')).getByRole('button', { name: 'End shift' }).click(),
    );
    await waitFor(() => expect(session.get().phase).toBe('LOCKED'));
    expect(engine.fake.items[0]).toMatchObject({ type: 'SHIFT_END', status: 'PENDING' });
    expect(offlineHandover.get()).toMatchObject({ outgoing: { userId: 31 } });
    expect(screen.getByText('✓ Handover saved')).toBeInTheDocument();
    expect(authService.logout).not.toHaveBeenCalled();
    // the engine sends the stored end later: logout and Shift Login
    act(() =>
      engine.fake.emit('itemSettled', {
        clientEventId: engine.fake.items[0].clientEventId,
        type: 'SHIFT_END',
        status: 'APPLIED',
        code: null,
      }),
    );
    await waitFor(() => expect(session.get().phase).toBe('LOGGED_OUT'));
    expect(authService.logout).toHaveBeenCalled();
  });

  it('a refusal shows the reference and keeps the guard signed in', async () => {
    end.mockRejectedValue(new ApiError(500, 'INTERNAL', 'x', undefined, 'req-9'));
    const { session } = show();
    act(() => screen.getByTestId('gate-end-shift').click());
    act(() =>
      within(screen.getByTestId('gate-end-shift-dialog')).getByRole('button', { name: 'End shift' }).click(),
    );
    expect(
      await screen.findByText('! Could not end the shift. Try again. Reference: req-9'),
    ).toBeInTheDocument();
    expect(session.get().phase).toBe('UNLOCKED');
    act(() => screen.getByRole('button', { name: 'Cancel' }).click());
    expect(screen.queryByTestId('gate-end-shift-dialog')).not.toBeInTheDocument();
  });

  it('hidden without a signed-in guard', () => {
    renderShell(paired, {}, shellEngine(), <EndShiftButton />);
    expect(screen.queryByTestId('gate-end-shift')).not.toBeInTheDocument();
  });
});
