import { describe, expect, it } from 'vitest';
import { canLoadPages, navigationMode } from './navigation';

const up = { onLine: true, consecutiveFailures: 0 };

describe('leaving a screen offline', () => {
  it('moves online, or offline when the service worker serves the shell; stays otherwise', () => {
    expect(canLoadPages({ onLine: true })).toBe(true);
    expect(canLoadPages({ onLine: false, serviceWorker: { controller: {} } })).toBe(true);
    expect(canLoadPages({ onLine: false, serviceWorker: { controller: null } })).toBe(false);
    expect(canLoadPages({ onLine: false })).toBe(false);
    expect(canLoadPages(undefined)).toBe(true);
  });
});

describe('how to move', () => {
  it('online: client; offline with the worker: full page load (no RSC fetch); offline without: stay', () => {
    expect(navigationMode({ onLine: true })).toBe('client');
    expect(navigationMode({ onLine: false, serviceWorker: { controller: {} } })).toBe('full');
    expect(navigationMode({ onLine: false, serviceWorker: { controller: null } })).toBe('stay');
    expect(navigationMode(undefined)).toBe('client');
  });

  it("the console's own probes count: 3 failures in a row is offline even when the browser says online", () => {
    const sw = { onLine: true, serviceWorker: { controller: {} } };
    expect(navigationMode(sw, up)).toBe('client');
    expect(navigationMode(sw, { onLine: true, consecutiveFailures: 2 })).toBe('client');
    expect(navigationMode(sw, { onLine: true, consecutiveFailures: 3 })).toBe('full');
    expect(navigationMode({ onLine: true }, { onLine: false, consecutiveFailures: 0 })).toBe('stay');
  });
});
