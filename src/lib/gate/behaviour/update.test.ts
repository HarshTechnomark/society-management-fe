import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyCounts } from '../state';
import {
  applyUpdate,
  canApplySoftUpdate,
  resumeUpdate,
  UPDATE_ASKED_KEY,
  updateStatus,
  watchServiceWorkerUpdates,
  type RegistrationLike,
  type SwContainerLike,
} from './update';

const app = (min: string, latest: string) => ({ minAppVersion: min, latestAppVersion: latest });

describe('updateStatus (BR-27-66)', () => {
  it('below minAppVersion is required; below latestAppVersion is available; equal is current', () => {
    expect(updateStatus('1.0.0', app('1.2.0', '1.4.0'))).toEqual({
      required: true,
      available: true,
      waiting: false,
    });
    expect(updateStatus('1.3.9', app('1.0.0', '1.4.0'))).toMatchObject({ required: false, available: true });
    expect(updateStatus('1.4.0', app('1.0.0', '1.4.0'))).toMatchObject({ required: false, available: false });
    expect(updateStatus('1.10.0', app('1.9.0', '1.9.5'))).toMatchObject({
      required: false,
      available: false,
    });
  });

  it('a waiting worker is available; unknown config or bad version strings never block', () => {
    expect(updateStatus('1.0.0', null, true)).toEqual({ required: false, available: true, waiting: true });
    expect(updateStatus('1.0.0', undefined, false).available).toBe(false);
    expect(updateStatus('1.0.0', app('two', 'x.y.z'), false)).toMatchObject({
      required: false,
      available: false,
    });
  });
});

describe('canApplySoftUpdate (update gating)', () => {
  const base = {
    phase: 'UNLOCKED' as const,
    onHome: true,
    engine: { counts: emptyCounts(), connectivity: 'ONLINE' as const },
    takeover: false,
    alert: false,
  };
  it('applies only on Gate Home, online, with an empty outbox and nothing on screen', () => {
    expect(canApplySoftUpdate(base)).toBe(true);
    expect(canApplySoftUpdate({ ...base, onHome: false })).toBe(false);
    expect(canApplySoftUpdate({ ...base, phase: 'LOCKED' })).toBe(false);
    expect(canApplySoftUpdate({ ...base, takeover: true })).toBe(false);
    expect(canApplySoftUpdate({ ...base, alert: true })).toBe(false);
    expect(canApplySoftUpdate({ ...base, engine: { ...base.engine, connectivity: 'OFFLINE' } })).toBe(false);
    expect(
      canApplySoftUpdate({ ...base, engine: { ...base.engine, counts: { ...emptyCounts(), queued: 1 } } }),
    ).toBe(false);
    // failed items are not "waiting to send": they stay in the Failure Queue across the reload
    expect(
      canApplySoftUpdate({ ...base, engine: { ...base.engine, counts: { ...emptyCounts(), failed: 2 } } }),
    ).toBe(true);
  });
});

// ------------------------------------------------------------------ service worker handshake

function fakeWorker(state = 'installed') {
  const listeners: (() => void)[] = [];
  return {
    state,
    postMessage: vi.fn(),
    addEventListener: (_t: 'statechange', fn: () => void) => listeners.push(fn),
    fire(next: string) {
      this.state = next;
      listeners.forEach(l => l());
    },
  };
}
function fakeReg(waiting: ReturnType<typeof fakeWorker> | null = null) {
  const found: (() => void)[] = [];
  const reg = {
    waiting: waiting as RegistrationLike['waiting'],
    installing: null as RegistrationLike['installing'],
    update: vi.fn(async () => undefined),
    addEventListener: (_t: 'updatefound', fn: () => void) => found.push(fn),
    removeEventListener: vi.fn(),
    found: () => found.forEach(f => f()),
  };
  return reg;
}
function fakeContainer(controller: unknown = {}) {
  const ls = new Set<() => void>();
  return {
    controller,
    addEventListener: (_t: 'controllerchange', fn: () => void) => ls.add(fn),
    removeEventListener: (_t: 'controllerchange', fn: () => void) => ls.delete(fn),
    change: () => [...ls].forEach(l => l()),
    size: () => ls.size,
  } satisfies SwContainerLike & Record<string, unknown>;
}

afterEach(() => vi.useRealTimers());

describe('watchServiceWorkerUpdates', () => {
  it('marks a worker that waits at start or finishes installing later; not the first install', () => {
    const mark = vi.fn();
    watchServiceWorkerUpdates(fakeReg(fakeWorker()), fakeContainer(), mark);
    expect(mark).toHaveBeenCalledWith(true);

    const first = vi.fn();
    watchServiceWorkerUpdates(fakeReg(fakeWorker()), fakeContainer(null), first);
    expect(first).not.toHaveBeenCalled();

    const later = vi.fn();
    const reg = fakeReg();
    const off = watchServiceWorkerUpdates(reg, fakeContainer(), later);
    const w = fakeWorker('installing');
    reg.installing = w;
    reg.found();
    expect(later).not.toHaveBeenCalled();
    reg.waiting = w;
    w.fire('installed');
    expect(later).toHaveBeenCalledWith(true);
    off();
    expect(reg.removeEventListener).toHaveBeenCalled();
  });
});

describe('applyUpdate', () => {
  it('sends SKIP_WAITING to the waiting worker and reloads when it takes control', async () => {
    const w = fakeWorker();
    const container = fakeContainer();
    const reload = vi.fn();
    const p = applyUpdate({ reg: fakeReg(w), container, reload });
    await vi.waitFor(() => expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
    expect(reload).not.toHaveBeenCalled();
    container.change();
    await p;
    expect(reload).toHaveBeenCalledTimes(1);
    expect(container.size()).toBe(0);
  });

  it('reloads anyway after the timeout, and looks for a new version first when none waits', async () => {
    vi.useFakeTimers();
    const w = fakeWorker();
    const reload = vi.fn();
    const p = applyUpdate({ reg: fakeReg(w), container: fakeContainer(), reload, timeoutMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(reload).toHaveBeenCalledTimes(1);
    vi.useRealTimers();

    const reg = fakeReg();
    const reload2 = vi.fn();
    await applyUpdate({ reg, container: fakeContainer(), reload: reload2 });
    expect(reg.update).toHaveBeenCalled();
    expect(reload2).toHaveBeenCalledTimes(1);

    const reload3 = vi.fn();
    await applyUpdate({ reg: null, container: null, reload: reload3 });
    expect(reload3).toHaveBeenCalledTimes(1);
  });
});

function memStore() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  };
}

describe('Update now while sends fail (browser test B4)', () => {
  it('posts SKIP_WAITING before the engine settle, and reloads only after both', async () => {
    vi.useFakeTimers();
    const order: string[] = [];
    const w = fakeWorker();
    w.postMessage.mockImplementation(() => order.push('skip'));
    const container = fakeContainer();
    const store = memStore();
    const p = applyUpdate({
      reg: fakeReg(w),
      container,
      store,
      reload: () => order.push('reload'),
      // sends keep failing: the engine stays busy for the whole settle (3 s)
      settle: () => new Promise(r => setTimeout(() => r(order.push('settled')), 3000)),
      timeoutMs: 4000,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(order).toEqual(['skip']);
    expect(store.m.has(UPDATE_ASKED_KEY)).toBe(true);
    // the worker activates during the settle
    await vi.advanceTimersByTimeAsync(1500);
    w.fire('activated');
    await vi.advanceTimersByTimeAsync(1500);
    await p;
    expect(order).toEqual(['skip', 'settled', 'reload']);
  });

  it('after the reload a worker that still waits gets SKIP_WAITING again; the page reloads once', async () => {
    const w = fakeWorker();
    const container = fakeContainer();
    const store = memStore();
    store.setItem(UPDATE_ASKED_KEY, String(Date.now()));
    const reload = vi.fn();
    const p = resumeUpdate({ reg: fakeReg(w), container, reload, store });
    await vi.waitFor(() => expect(w.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' }));
    expect(store.m.has(UPDATE_ASKED_KEY)).toBe(false);
    container.change();
    await expect(p).resolves.toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // no flag, an old flag, or no waiting worker: nothing happens
    const quiet = vi.fn();
    expect(await resumeUpdate({ reg: fakeReg(fakeWorker()), container, reload: quiet, store })).toBe(false);
    store.setItem(UPDATE_ASKED_KEY, String(Date.now() - 120_000));
    expect(await resumeUpdate({ reg: fakeReg(fakeWorker()), container, reload: quiet, store })).toBe(false);
    store.setItem(UPDATE_ASKED_KEY, String(Date.now()));
    expect(await resumeUpdate({ reg: fakeReg(null), container, reload: quiet, store })).toBe(false);
    expect(quiet).not.toHaveBeenCalled();
  });
});
