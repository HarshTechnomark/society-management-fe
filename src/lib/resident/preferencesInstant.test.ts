/**
 * Language applies at once (spec 25 sections 11.10, 11.15) and the API hears it: `Accept-Language` follows the UI
 * language, `X-Client-Version` goes with `app-config` (8.2). A refused save puts the old language back.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAll, sampleMe } from '@/test/helpers';
import { appConfigRaw, preferencesRaw } from '@/test/residentFixtures';
import { setMe } from '@/lib/auth';
import { getLocale } from '@/lib/i18n';
import { residentService } from '@/services/resident.service';
import { loadPreferences, updatePreferences } from './preferences';
import { CLIENT_VERSION } from './pwa/version';

type Handler = (
  url: string,
  init: RequestInit,
) => { status?: number; body: unknown } | Promise<{ status?: number; body: unknown }>;
function stub(handler: Handler) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, headers: init.headers as Record<string, string> });
      const r = await handler(url, init);
      return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
    }),
  );
  return calls;
}
const okBody = (data: unknown) => ({ body: { success: true, data } });

beforeEach(() => {
  resetAll();
  setMe(sampleMe({ activeSocietyId: 1 }));
});
afterEach(() => vi.unstubAllGlobals());

describe('language at once', () => {
  it('switches the UI language before the server answers and sends it as Accept-Language', async () => {
    let release!: () => void;
    const gate = new Promise<void>(r => (release = r));
    const calls = stub(async (url, init) => {
      if (init.method === 'PATCH') {
        await gate;
        return okBody(preferencesRaw({ language: 'hi-IN', effectiveLanguage: 'hi-IN', version: 2 }));
      }
      return okBody(preferencesRaw());
    });
    await loadPreferences(true);
    const saving = updatePreferences({ language: 'hi-IN' });
    await vi.waitFor(() => expect(getLocale()).toBe('hi-IN'));
    expect(document.documentElement.lang).toBe('hi-IN');
    release();
    await saving;
    await residentService.preferences();
    expect(calls.at(-1)?.headers['Accept-Language']).toBe('hi-IN');
  });

  it('puts the old language back when the save is refused', async () => {
    stub((_url, init) =>
      init.method === 'PATCH'
        ? { status: 422, body: { success: false, code: 'LOCALE_NOT_AVAILABLE', message: 'no' } }
        : okBody(preferencesRaw()),
    );
    await loadPreferences(true);
    await expect(updatePreferences({ language: 'mr-IN' })).rejects.toMatchObject({
      code: 'LOCALE_NOT_AVAILABLE',
    });
    await vi.waitFor(() => expect(getLocale()).toBe('en-IN'));
  });

  it('sends X-Client-Version with app-config only', async () => {
    const calls = stub(url =>
      url.includes('app-config') ? okBody(appConfigRaw()) : okBody(preferencesRaw()),
    );
    await residentService.appConfig({ fresh: true });
    await residentService.preferences();
    expect(calls[0].headers['X-Client-Version']).toBe(CLIENT_VERSION);
    expect(calls[1].headers['X-Client-Version']).toBeUndefined();
  });
});
