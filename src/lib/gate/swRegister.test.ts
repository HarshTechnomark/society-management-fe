import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadedUrls, registerGateServiceWorker, resetGateSwForTests } from './swRegister';

afterEach(() => resetGateSwForTests());

function fakeNav() {
  const active = { postMessage: vi.fn() };
  const register = vi.fn(async () => ({ active }) as unknown as ServiceWorkerRegistration);
  const nav = {
    serviceWorker: { register, ready: Promise.resolve({ active }) },
  } as unknown as Navigator;
  return { nav, register, active };
}

describe('the console registers its service worker', () => {
  it('registers /sw.js with scope / once, then sends GATE_WARM with the files it loaded', async () => {
    const { nav, register, active } = fakeNav();
    await registerGateServiceWorker(nav, window);
    await registerGateServiceWorker(nav, window);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith('/sw.js', { scope: '/' });
    expect(active.postMessage).toHaveBeenCalledWith({
      type: 'GATE_WARM',
      urls: expect.arrayContaining([window.location.href]),
    });
  });

  it('does nothing without service workers, and never throws when registering fails', async () => {
    expect(await registerGateServiceWorker({} as Navigator, window)).toBeNull();
    resetGateSwForTests();
    const nav = {
      serviceWorker: { register: vi.fn().mockRejectedValue(new Error('denied')) },
    } as unknown as Navigator;
    expect(await registerGateServiceWorker(nav, window)).toBeNull();
  });

  it('lists same-origin scripts and styles only', () => {
    const s = document.createElement('script');
    s.src = `${window.location.origin}/_next/static/chunks/a.js`;
    const ext = document.createElement('script');
    ext.src = 'https://cdn.example.com/x.js';
    document.head.append(s, ext);
    const urls = loadedUrls(window);
    expect(urls).toContain(s.src);
    expect(urls).not.toContain(ext.src);
    s.remove();
    ext.remove();
  });
});
