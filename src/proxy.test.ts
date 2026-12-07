import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';
import { config, proxy } from './proxy';

const at = (url: string) => proxy(new NextRequest(url, { headers: { host: new URL(url).host } }));

describe('the single sign-in address', () => {
  it('serves every app by its path prefix and the login page, without rewriting', () => {
    for (const path of [
      '/login',
      '/login/app',
      '/admin/billing/dues',
      '/platform/societies',
      '/resident/bills',
      '/gate',
      '/work',
    ]) {
      const res = at(`https://app.societyapp.in${path}`);
      expect(res.headers.get('x-middleware-rewrite'), path).toBeNull();
      expect(res.status, path).toBe(200);
    }
  });

  it('leaves the role hosts as they were', () => {
    expect(at('https://admin.societyapp.in/billing/dues').headers.get('x-middleware-rewrite')).toContain(
      '/admin/billing/dues',
    );
    expect(at('https://platform.societyapp.in/societies').headers.get('x-middleware-rewrite')).toContain(
      '/platform/societies',
    );
  });

  it('still refuses an unknown host', () => {
    expect(at('https://other.societyapp.in/admin').status).toBe(404);
  });
});

describe('proxy host routing', () => {
  it('serves the support hand-off page on the admin host without rewriting it (module 05 P-09)', () => {
    const res = at('https://admin.societyapp.in/support-handoff');
    expect(res.headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('serves the public status page on every host without rewriting it (module 07)', () => {
    for (const host of ['admin', 'platform', 'my', 'gate', 'work']) {
      const res = at(`https://${host}.societyapp.in/status`);
      expect(res.headers.get('x-middleware-rewrite')).toBeNull();
    }
  });

  it('serves the status host root as the status page', () => {
    const res = at('https://status.societyapp.in/');
    expect(res.headers.get('x-middleware-rewrite')).toContain('/status');
  });

  it('still rewrites admin screens into the admin group', () => {
    const res = at('https://admin.societyapp.in/settings/support-access');
    expect(res.headers.get('x-middleware-rewrite')).toContain('/admin/settings/support-access');
  });

  it('serves the files of public/ (import templates) on an audience host without rewriting them', () => {
    for (const path of [
      '/templates/opening-balances-template.csv',
      '/templates/units-template.csv',
      '/robots.txt',
    ]) {
      const res = at(`https://admin.societyapp.in${path}`);
      expect(res.headers.get('x-middleware-rewrite')).toBeNull();
      expect(res.status).toBe(200);
    }
  });

  it('keeps static files out of the proxy matcher', () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test('/templates/units-template.csv')).toBe(false);
    expect(re.test('/logo.png')).toBe(false);
    expect(re.test('/billing/runs')).toBe(true);
  });
});

describe('the pay-by-link page (module 12)', () => {
  it('opens on every host without rewriting it into an app group', () => {
    for (const host of ['app', 'admin', 'platform', 'my', 'gate', 'work']) {
      const res = at(`https://${host}.societyapp.in/pay/AB12CD34EF`);
      expect(res.headers.get('x-middleware-rewrite'), host).toBeNull();
      expect(res.status, host).toBe(200);
    }
  });

  it('is also reachable on the bare domain', () => {
    expect(at('https://societyapp.in/pay/AB12CD34EF').status).toBe(200);
  });
});

describe('the certificate verification page (module 23)', () => {
  it('opens on every host (the QR target is my.societyapp.in/verify/<code>) without rewriting', () => {
    for (const host of ['app', 'admin', 'my', 'gate', 'work']) {
      const res = at(`https://${host}.societyapp.in/verify/AB12CD34EF56GH78`);
      expect(res.headers.get('x-middleware-rewrite'), host).toBeNull();
      expect(res.status, host).toBe(200);
    }
    expect(at('https://societyapp.in/verify/AB12CD34EF56GH78').status).toBe(200);
  });

  it('still rewrites look-alike app paths and keeps the email verification page', () => {
    expect(at('https://my.societyapp.in/verify-email').headers.get('x-middleware-rewrite')).toBeNull();
    expect(at('https://my.societyapp.in/verifyx').headers.get('x-middleware-rewrite')).toContain(
      '/resident/verifyx',
    );
  });
});
