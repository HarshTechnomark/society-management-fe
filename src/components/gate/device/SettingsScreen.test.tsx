import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { gateUpdate } from '@/lib/gate/device';
import { gatePrefs } from '@/lib/gate/theme';
import { localeStore } from '@/lib/i18n';
import { navigationMock } from '@/test/helpers';
import { renderGate, testConfig } from '../home/testing';
import { SettingsScreen } from './SettingsScreen';

vi.mock('next/navigation', () => navigationMock());
const applied = vi.hoisted(() => ({ fn: vi.fn(async () => undefined) }));
vi.mock('@/lib/gate/behaviour/update', async importOriginal => ({
  ...(await importOriginal<typeof import('@/lib/gate/behaviour/update')>()),
  applyGateUpdate: applied.fn,
}));

beforeEach(() => {
  localStorage.clear();
  gatePrefs.reset();
  gateUpdate.set(false);
  applied.fn.mockClear();
});
afterEach(() => {
  localeStore.set('en-IN');
  gatePrefs.set({ theme: 'HIGH_CONTRAST', textSize: 'NORMAL', voice: false });
  gatePrefs.reset();
});

describe('Settings (spec 27 11.2, F28, F29)', () => {
  it('theme and text size change the console at once and are kept for the tablet', async () => {
    renderGate(<SettingsScreen />);
    const root = document.querySelector('.gate-root')!;
    expect(root.getAttribute('data-gate-theme')).toBe('hc');
    expect(screen.getByTestId('gate-theme-HIGH_CONTRAST')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('gate-theme-NIGHT'));
    expect(root.getAttribute('data-gate-theme')).toBe('night');
    expect(screen.getByTestId('gate-theme-NIGHT')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByTestId('gate-size-LARGE'));
    expect(document.documentElement.style.fontSize).toBe('125%');
    expect(root.getAttribute('style')).toContain('--g-cols: 2');
    expect(JSON.parse(localStorage.getItem('sa_gate_prefs')!)).toMatchObject({
      theme: 'NIGHT',
      textSize: 'LARGE',
    });
  });

  it('language: the picked language applies and is said to be saved for the signed-in guard', async () => {
    renderGate(<SettingsScreen />);
    expect(screen.getByTestId('gate-settings-language')).toHaveTextContent(
      'Saved for Ravi Kumar on this tablet.',
    );
    await act(async () => {
      fireEvent.click(screen.getByTestId('gate-lang-hi-IN'));
    });
    await waitFor(() => expect(localeStore.get()).toBe('hi-IN'));
    expect(screen.getByTestId('gate-lang-hi-IN')).toHaveAttribute('aria-pressed', 'true');
  });

  it('sound test reports when the tablet cannot play sound; voice prompts need a voice', () => {
    renderGate(<SettingsScreen />);
    fireEvent.click(screen.getByTestId('gate-sound-test'));
    expect(screen.getByTestId('gate-sound-result')).toHaveTextContent('This tablet cannot play sound.');
    expect(screen.getByTestId('gate-voice')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('gate-voice')).toBeDisabled();
    expect(screen.getByTestId('gate-motion')).toHaveTextContent('Animations are on.');
  });

  it('this tablet: name, gate, app version, last sync and storage; permissions list', async () => {
    renderGate(<SettingsScreen />);
    expect(await screen.findByText('Main Gate tablet')).toBeInTheDocument();
    expect(screen.getByTestId('gate-device-gate')).toHaveTextContent('Main Gate');
    expect(screen.getByTestId('gate-device-version')).toHaveTextContent('1.0.0');
    expect(screen.getByTestId('gate-device-sync')).toHaveTextContent('Never');
    expect(screen.getByTestId('gate-device-storage')).toHaveTextContent('Not known');
    expect(screen.getByTestId('gate-check-camera')).toBeInTheDocument();
    expect(screen.getByTestId('gate-check-storage')).toBeInTheDocument();
  });

  it('about: newest version, or Update now when the config knows a newer one', async () => {
    const config = { ...testConfig(), app: { minAppVersion: '1.0.0', latestAppVersion: '1.4.0' } };
    renderGate(<SettingsScreen />, { cache: { config } });
    await waitFor(() =>
      expect(screen.getByTestId('gate-update-status')).toHaveTextContent('A new version is ready.'),
    );
    fireEvent.click(screen.getByTestId('gate-update-now'));
    expect(applied.fn).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('gate-update-now')).toBeDisabled();
  });

  it('about: current version offers a check instead', async () => {
    renderGate(<SettingsScreen />);
    expect(await screen.findByTestId('gate-update-check')).toBeInTheDocument();
    expect(screen.getByTestId('gate-update-status')).toHaveTextContent('This is the newest version.');
    await act(async () => {
      fireEvent.click(screen.getByTestId('gate-update-check'));
    });
    expect(screen.getByTestId('gate-update-status')).toHaveTextContent(
      'Checked. This is the newest version.',
    );
  });
});
