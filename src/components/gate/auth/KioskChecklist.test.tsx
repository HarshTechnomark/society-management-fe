import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KioskChecklist } from './KioskChecklist';

afterEach(() => vi.unstubAllGlobals());

function stubNavigator(camera: string) {
  const stop = vi.fn();
  const getUserMedia = vi.fn().mockResolvedValue({ getTracks: () => [{ stop }] });
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true });
  Object.defineProperty(navigator, 'permissions', {
    value: { query: vi.fn().mockResolvedValue({ state: camera }) },
    configurable: true,
  });
  return { getUserMedia, stop };
}

describe('install and kiosk checklist (F01, BR-27-59)', () => {
  it('asks for the camera and shows Done; the stream is stopped at once', async () => {
    const { getUserMedia, stop } = stubNavigator('prompt');
    render(<KioskChecklist />);
    const row = screen.getByTestId('gate-check-camera');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'prompt'));
    expect(screen.getByTestId('gate-check-install')).toHaveTextContent('Not set');
    expect(screen.getByTestId('gate-check-pin')).not.toHaveTextContent('Not set');
    act(() => row.querySelector('button')!.click());
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'granted'));
    expect(getUserMedia).toHaveBeenCalledWith({ video: true });
    expect(stop).toHaveBeenCalled();
    expect(row).toHaveTextContent('✓Done');
  });

  it('a blocked camera offers How to fix', async () => {
    stubNavigator('denied');
    render(<KioskChecklist />);
    const row = screen.getByTestId('gate-check-camera');
    await waitFor(() => expect(row).toHaveAttribute('data-state', 'denied'));
    act(() => screen.getAllByRole('button', { name: 'How to fix' })[0].click());
    expect(row).toHaveTextContent('Open Chrome › Settings › Site settings');
  });

  it('without permission rows (Kiosk Help card)', () => {
    render(<KioskChecklist permissions={false} />);
    expect(screen.queryByTestId('gate-check-camera')).not.toBeInTheDocument();
    expect(screen.getByTestId('gate-check-fullscreen')).toBeInTheDocument();
  });
});
