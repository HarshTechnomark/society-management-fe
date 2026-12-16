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
      '/resident/pay/invoices',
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

describe('the guest pass link (module 25)', () => {
  it('opens /p/<token> without sign-in or rewriting on every host', () => {
    for (const host of ['my', 'app', 'admin', 'gate']) {
      const res = at(`https://${host}.societyapp.in/p/qrTok_123`);
      expect(res.headers.get('x-middleware-rewrite'), host).toBeNull();
      expect(res.headers.get('location'), host).toBeNull();
      expect(res.status, host).toBe(200);
    }
  });

  it('still rewrites look-alike resident paths', () => {
    expect(at('https://my.societyapp.in/profile').headers.get('x-middleware-rewrite')).toContain(
      '/resident/profile',
    );
  });
});

describe('the resident app route map (module 25)', () => {
  const location = (res: Response) => {
    const l = res.headers.get('location');
    return l ? new URL(l).pathname + new URL(l).search : null;
  };

  it('serves Home at / and the Pay tab at /pay on the resident host', () => {
    expect(at('https://my.societyapp.in/').headers.get('x-middleware-rewrite')).toMatch(/\/resident$/);
    expect(at('https://my.societyapp.in/pay').headers.get('x-middleware-rewrite')).toContain('/resident/pay');
    expect(at('https://my.societyapp.in/pay/status/77').headers.get('x-middleware-rewrite')).toContain(
      '/resident/pay/status/77',
    );
    expect(at('https://my.societyapp.in/visitors/approval/9').headers.get('x-middleware-rewrite')).toContain(
      '/resident/visitors/approval/9',
    );
  });

  it('keeps the public pay-by-link page and the landing page on the other hosts', () => {
    expect(at('https://my.societyapp.in/pay/AB12CD34EF').headers.get('x-middleware-rewrite')).toBeNull();
    expect(at('https://admin.societyapp.in/').headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('redirects the old resident addresses with 308 and keeps the query', () => {
    const old = at('https://app.societyapp.in/resident/bills/5123?from=mail');
    expect(old.status).toBe(308);
    expect(location(old)).toBe('/resident/pay/invoices/5123?from=mail');
    const checkIn = at('https://app.societyapp.in/resident/meetings/41/check-in?token=abc');
    expect(location(checkIn)).toBe('/resident/community/meetings/41/check-in?token=abc');
    const alert = at('http://localhost:3000/resident/emergency-alert?id=9');
    expect(location(alert)).toBe('/resident/emergency/9');
  });

  it('redirects old short addresses on the resident host to the short new address', () => {
    const res = at('https://my.societyapp.in/notices/12');
    expect(res.status).toBe(308);
    expect(location(res)).toBe('/community/notices/12');
    expect(location(at('https://my.societyapp.in/resident/daily-help/9'))).toBe('/resident/visitors/help/9');
  });

  it('does not redirect the new addresses', () => {
    for (const p of ['/resident/pay/invoices/5', '/resident/help/tickets/5', '/resident/community/notices/1'])
      expect(at(`https://app.societyapp.in${p}`).status, p).toBe(200);
  });
});

describe('the guard console host (module 27)', () => {
  it('serves the console at / on the gate host', () => {
    expect(at('https://gate.societyapp.in/').headers.get('x-middleware-rewrite')).toMatch(/\/gate$/);
  });

  it('keeps the gate pages and the public pages as they were', () => {
    expect(at('https://gate.societyapp.in/gate/vehicles').headers.get('x-middleware-rewrite')).toBeNull();
    expect(at('https://gate.societyapp.in/vehicles').headers.get('x-middleware-rewrite')).toContain(
      '/gate/vehicles',
    );
    expect(at('https://gate.societyapp.in/login').headers.get('x-middleware-rewrite')).toBeNull();
  });

  it('leaves / of the other role hosts alone', () => {
    expect(at('https://admin.societyapp.in/').headers.get('x-middleware-rewrite')).toBeNull();
  });
});
