/** Install flow (spec 25 section 11.2, BR-25-19). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countVisit,
  installPlatform,
  installStore,
  isIos,
  listenForInstall,
  promptInstall,
  resetInstallForTests,
  shouldOfferInstall,
} from './install';

beforeEach(() => {
  resetInstallForTests();
  localStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('install flow', () => {
  it('tells iPhone and iPad (also iPadOS desktop mode) apart', () => {
    expect(isIos('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)')).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIos('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIos('Mozilla/5.0 (Linux; Android 14)')).toBe(false);
  });

  it('offers the card after the first payment or from the second visit, never when installed', () => {
    expect(shouldOfferInstall(1, false, 'PROMPT')).toBe(false);
    expect(shouldOfferInstall(2, false, 'PROMPT')).toBe(true);
    expect(shouldOfferInstall(1, true, 'IOS')).toBe(true);
    expect(shouldOfferInstall(9, true, 'INSTALLED')).toBe(false);
    expect(countVisit()).toBe(1);
    expect(countVisit()).toBe(1); // once per page load
  });

  it('keeps beforeinstallprompt for our card, prompts on tap and hides the card after appinstalled', async () => {
    const onInstalled = vi.fn();
    listenForInstall(onInstalled);
    expect(installPlatform()).toBe('MANUAL');
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: vi.fn(async () => undefined),
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(installPlatform()).toBe('PROMPT');
    expect(await promptInstall()).toBe(true);
    expect(e.prompt).toHaveBeenCalled();
    window.dispatchEvent(new Event('appinstalled'));
    expect(onInstalled).toHaveBeenCalled();
    expect(installStore.get().installed).toBe(true);
    expect(installPlatform()).toBe('INSTALLED');
  });

  it('shows the three steps on an iPhone in Safari', () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
      maxTouchPoints: 5,
    });
    expect(installPlatform()).toBe('IOS');
  });

  it('never shows the card in standalone mode', () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('standalone') }));
    expect(installPlatform()).toBe('INSTALLED');
  });
});
