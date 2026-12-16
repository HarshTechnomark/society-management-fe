import { describe, expect, it } from 'vitest';
import { canLoadPages, navigationMode } from './navigation';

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
});
