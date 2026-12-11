/** Web manifest of the resident app (spec 25 section 11.2), built per host and language. */
import { describe, expect, it } from 'vitest';
import { GET } from '@/app/resident.webmanifest/route';
import { buildManifest, manifestLocale } from './manifest';

describe('resident web manifest', () => {
  it('follows spec 11.2 on the resident host', () => {
    const m = buildManifest('my.societyapp.in');
    expect(m).toMatchObject({
      name: 'SocietyApp',
      short_name: 'SocietyApp',
      start_url: '/?source=pwa',
      scope: '/',
      display: 'standalone',
      orientation: 'portrait',
      theme_color: '#143041',
      background_color: '#F5EFE2',
      lang: 'en-IN',
    });
    expect(m.icons.map(i => `${i.sizes}${i.purpose ? ` ${i.purpose}` : ''}`)).toEqual([
      '192x192',
      '512x512',
      '512x512 maskable',
      'any',
    ]);
    expect(m.shortcuts.map(s => [s.name, s.url])).toEqual([
      ['Pay dues', '/pay?source=shortcut'],
      ['Invite guest', '/visitors/passes/new?source=shortcut'],
      ['Raise complaint', '/help/new?source=shortcut'],
    ]);
  });

  it('prefixes the paths with /resident on the single sign-in address and localhost', () => {
    const m = buildManifest('localhost');
    expect(m.start_url).toBe('/resident/?source=pwa');
    expect(m.shortcuts[0].url).toBe('/resident/pay?source=shortcut');
  });

  it('takes the language from ?lang=, then Accept-Language, else English', () => {
    expect(manifestLocale('mr-IN', 'hi-IN')).toBe('mr-IN');
    expect(manifestLocale(null, 'gu-IN,en;q=0.8')).toBe('gu-IN');
    expect(manifestLocale(null, 'hi;q=0.9')).toBe('hi-IN');
    expect(manifestLocale(null, 'ta-IN,fr')).toBe('en-IN');
    expect(manifestLocale('xx', null)).toBe('en-IN');
    expect(buildManifest('my.x.in', 'hi-IN').shortcuts[0].name).toBe('बकाया भरें');
  });

  it('is served as application/manifest+json for the requesting host', async () => {
    const res = GET(
      new Request('https://my.societyapp.in/resident.webmanifest', {
        headers: { host: 'my.societyapp.in', 'accept-language': 'gu-IN' },
      }),
    );
    expect(res.headers.get('content-type')).toContain('application/manifest+json');
    const body = await res.json();
    expect(body).toMatchObject({ start_url: '/?source=pwa', lang: 'gu-IN' });
  });
});
