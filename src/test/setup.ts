import '@testing-library/jest-dom/vitest';
import '@/lib/i18n/fullMessages';
import { afterEach, beforeEach, vi } from 'vitest';
import { cleanup } from '@testing-library/react';

/**
 * Tests must never reach a real server: an unmocked request used to hit whatever runs on localhost (another
 * project on :3000 answered 401 and signed the test session out). Until a test installs its own `fetch` (through
 * `mockApi` or `vi.stubGlobal`), every request fails fast. The guard is re-installed whenever a file restores the
 * real `fetch` with `vi.unstubAllGlobals()`.
 */
const realFetch = globalThis.fetch;
const blockedFetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return Promise.reject(new Error(`Unmocked request: ${init?.method ?? 'GET'} ${url}`));
};
const guardFetch = () => {
  if (globalThis.fetch === realFetch) vi.stubGlobal('fetch', blockedFetch);
};

guardFetch();
beforeEach(guardFetch);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

// jsdom has no layout engine; focus helpers and scrollIntoView are no-ops there.
Element.prototype.scrollIntoView = () => {};
