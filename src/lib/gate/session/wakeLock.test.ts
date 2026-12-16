import { describe, expect, it, vi } from 'vitest';
import { holdWakeLock, wakeLockSupported, type WakeLockEnv } from './wakeLock';

function fakeEnv() {
  const sentinels: { released: boolean; release: () => Promise<void> }[] = [];
  const listeners = new Set<() => void>();
  const doc = {
    visibilityState: 'visible' as DocumentVisibilityState,
    addEventListener: (_: string, fn: () => void) => listeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => listeners.delete(fn),
  };
  const request = vi.fn(async () => {
    const s = {
      released: false,
      release: async () => {
        s.released = true;
      },
    };
    sentinels.push(s);
    return s;
  });
  const env = { wakeLock: { request }, document: doc } as unknown as WakeLockEnv;
  return { env, doc, request, sentinels, fire: () => listeners.forEach(l => l()), listeners };
}
const flush = () => new Promise(r => setTimeout(r, 0));

describe('wake lock (BR-27-12)', () => {
  it('feature detection', () => {
    expect(wakeLockSupported({})).toBe(false);
    expect(wakeLockSupported(fakeEnv().env)).toBe(true);
    const h = holdWakeLock({});
    expect(h.held()).toBe(false);
    h.release();
  });

  it('requests at start and again when the page becomes visible after the browser dropped it', async () => {
    const f = fakeEnv();
    const h = holdWakeLock(f.env);
    await flush();
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(h.held()).toBe(true);
    f.sentinels[0].released = true; // hidden: the browser released it
    f.doc.visibilityState = 'hidden';
    f.fire();
    await flush();
    expect(f.request).toHaveBeenCalledTimes(1);
    f.doc.visibilityState = 'visible';
    f.fire();
    await flush();
    expect(f.request).toHaveBeenCalledTimes(2);
    h.release();
    expect(f.sentinels[1].released).toBe(true);
    expect(f.listeners.size).toBe(0);
  });

  it('a refused request does not throw', async () => {
    const f = fakeEnv();
    f.request.mockRejectedValueOnce(new Error('NotAllowedError'));
    const h = holdWakeLock(f.env);
    await flush();
    expect(h.held()).toBe(false);
    h.release();
  });
});
