import { describe, expect, it, vi } from 'vitest';
import {
  isFullscreen,
  isGateHome,
  isInstalledApp,
  needsKioskHelp,
  requestFullscreen,
  trapBackButton,
  unlockGateAudio,
} from './kiosk';

describe('kiosk checks (BR-27-11)', () => {
  it('installed app by display mode', () => {
    const mm = (hit: string) => (q: string) => ({ matches: q.includes(hit) });
    expect(isInstalledApp({ matchMedia: mm('fullscreen') })).toBe(true);
    expect(isInstalledApp({ matchMedia: mm('standalone') })).toBe(true);
    expect(isInstalledApp({ matchMedia: mm('browser') })).toBe(false);
    expect(isInstalledApp({})).toBe(false);
  });

  it('help card only when fullscreen is required and the app is neither installed nor fullscreen', () => {
    expect(needsKioskHelp({ requireFullscreen: true, installed: false, fullscreen: false })).toBe(true);
    expect(needsKioskHelp({ requireFullscreen: true, installed: true, fullscreen: false })).toBe(false);
    expect(needsKioskHelp({ requireFullscreen: true, installed: false, fullscreen: true })).toBe(false);
    expect(needsKioskHelp({ requireFullscreen: false, installed: false, fullscreen: false })).toBe(false);
  });

  it('requests fullscreen and reports the result', async () => {
    const doc = {
      fullscreenElement: null as Element | null,
      documentElement: {
        requestFullscreen: vi.fn(async () => {
          doc.fullscreenElement = document.body;
        }),
      },
    };
    expect(isFullscreen({ document: doc })).toBe(false);
    expect(await requestFullscreen({ document: doc })).toBe(true);
    expect(doc.documentElement.requestFullscreen).toHaveBeenCalledWith({ navigationUI: 'hide' });
    expect(isFullscreen({ document: doc })).toBe(true);
    expect(await requestFullscreen({ document: doc })).toBe(true);
    const refused = {
      fullscreenElement: null,
      documentElement: { requestFullscreen: vi.fn().mockRejectedValue(new Error('no gesture')) },
    };
    expect(await requestFullscreen({ document: refused })).toBe(false);
    expect(await requestFullscreen({ document: { fullscreenElement: null, documentElement: {} } })).toBe(
      false,
    );
    expect(await requestFullscreen({})).toBe(false);
  });

  it('home paths', () => {
    expect(isGateHome('/')).toBe(true);
    expect(isGateHome('/gate')).toBe(true);
    expect(isGateHome('/gate/vehicles')).toBe(false);
  });

  it('traps Back on Gate Home only', () => {
    const listeners = new Set<() => void>();
    const win = {
      location: { pathname: '/gate' },
      history: {
        state: null as unknown,
        pushState: vi.fn((s: unknown) => {
          win.history.state = s;
        }),
      },
      addEventListener: (_: string, fn: () => void) => listeners.add(fn),
      removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
    };
    const off = trapBackButton(win as unknown as Window);
    expect(win.history.pushState).toHaveBeenCalledTimes(1);
    // Back on Home: the trap entry was popped → pushed again
    win.history.state = null;
    listeners.forEach(l => l());
    expect(win.history.pushState).toHaveBeenCalledTimes(2);
    // Back from another screen lands elsewhere: no push
    win.location.pathname = '/gate/vehicles';
    win.history.state = null;
    listeners.forEach(l => l());
    expect(win.history.pushState).toHaveBeenCalledTimes(2);
    off();
    expect(listeners.size).toBe(0);
  });

  it('audio unlock is safe without Web Audio and plays a silent buffer with it', () => {
    expect(unlockGateAudio()).toBeNull();
    const start = vi.fn();
    class FakeCtx {
      destination = {};
      resume = vi.fn().mockResolvedValue(undefined);
      createBuffer = vi.fn(() => ({}));
      createBufferSource = () => ({ buffer: null, connect: vi.fn(), start });
    }
    vi.stubGlobal('AudioContext', FakeCtx);
    expect(unlockGateAudio()).toBeInstanceOf(FakeCtx);
    expect(start).toHaveBeenCalledWith(0);
    vi.unstubAllGlobals();
  });
});
