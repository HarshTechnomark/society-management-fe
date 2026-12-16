import { NextResponse, type NextRequest } from 'next/server';
import { RESIDENT_PREFIX, isResidentPayPath, legacyResidentPath } from '@/lib/resident/routes';

/**
 * Maps the host to the route group (module 01, section 11.1). `admin.societyapp.in/today` is served by
 * `app/(admin)/admin/today`. On localhost (no audience host) every group is reachable by its path prefix,
 * for example http://localhost:3000/admin. Unknown hosts get 404.
 */
const AUDIENCES: Record<string, string> = {
  platform: '/platform',
  admin: '/admin',
  my: '/resident',
  gate: '/gate',
  work: '/work',
};
const PREFIXES = Object.values(AUDIENCES);
/** The single sign-in address (app.societyapp.in): every app by its path prefix, no rewriting. */
const UNIFIED_LABELS = new Set(['app']);
/** Public pages (module 02) are shared by every host and are never rewritten into an audience group. */
const PUBLIC_PATHS = [
  '/login',
  '/forgot',
  '/reset',
  '/setup',
  '/signup',
  '/invite',
  '/verify-email',
  '/support',
  '/support-handoff',
  '/status',
  // the pay-by-link page (module 12, 11.4) opens without sign-in on every host
  '/pay',
  // the certificate verification page (module 23, 11.3): the QR target, no sign-in
  '/verify',
  // the guest's gate pass link (module 17 / 25 share): my.societyapp.in/p/<token>, no sign-in
  '/p',
  '/_next',
  // files of `public/` (CSV templates of the imports, modules 08 and 11)
  '/templates',
];
/** A path whose last segment has a file extension (`/robots.txt`, `/templates/x.csv`) is a file of `public/`. */
const STATIC_FILE = /\/[^/]+\.[A-Za-z0-9]{1,8}$/;

/**
 * Module 25 moved the resident screens of modules 09-23 under the six tabs (spec 11.1). An old address (bookmarks,
 * notifications, QR codes, e-mails) answers 308 with the new one; the query string is kept.
 * `inGroup` is the path inside the resident group (`/bills/5`); `hostPrefix` is what the address bar shows before it.
 */
function legacyRedirect(url: URL, inGroup: string, hostPrefix: string): NextResponse | null {
  const next = legacyResidentPath(inGroup, url.search);
  if (!next) return null;
  const target = new URL(url.toString());
  const [path, query = ''] = next.split('?');
  target.pathname = `${hostPrefix}${path}`;
  target.search = query ? `?${query}` : '';
  return NextResponse.redirect(target, 308);
}

export function proxy(req: NextRequest) {
  const host = (req.headers.get('host') ?? '').split(':')[0];
  const sub = host.split('.')[0];
  const url = req.nextUrl.clone();

  // Old resident addresses with the group prefix (single sign-in address, localhost, links inside the app).
  if (url.pathname.startsWith(RESIDENT_PREFIX + '/')) {
    const moved = legacyRedirect(url, url.pathname.slice(RESIDENT_PREFIX.length), RESIDENT_PREFIX);
    if (moved) return moved;
  }

  // Local development and preview deployments: no rewriting.
  if (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app'))
    return NextResponse.next();

  if (UNIFIED_LABELS.has(sub)) return NextResponse.next();

  // status.societyapp.in serves only the public status page (module 07, 11.4).
  if (sub === 'status' && host !== (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'societyapp.in')) {
    if (url.pathname === '/') {
      url.pathname = '/status';
      return NextResponse.rewrite(url);
    }
    return url.pathname === '/status' ? NextResponse.next() : new NextResponse(null, { status: 404 });
  }

  const prefix = AUDIENCES[sub];
  if (!prefix) {
    // The bare platform domain serves only the public group.
    if (host === (process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? 'societyapp.in')) {
      return PREFIXES.some(p => url.pathname.startsWith(p))
        ? new NextResponse(null, { status: 404 })
        : NextResponse.next();
    }
    return new NextResponse(null, { status: 404 });
  }
  if (url.pathname.startsWith(prefix)) return NextResponse.next();
  if (prefix === RESIDENT_PREFIX) {
    // my.societyapp.in: `/` is the Home tab and `/pay/...` the Pay tab (spec 11.1); `/pay/<code>` stays the public
    // pay-by-link page. Old addresses without the prefix (`/bills/5`) redirect to their new address on this host.
    const moved = legacyRedirect(url, url.pathname, '');
    if (moved) return moved;
    if (url.pathname === '/' || isResidentPayPath(url.pathname)) {
      url.pathname = url.pathname === '/' ? prefix : `${prefix}${url.pathname}`;
      return NextResponse.rewrite(url);
    }
  }
  // gate.societyapp.in: `/` is the guard console (module 27, BR-27-1 `start_url: /`), not the sign-in redirect.
  if (prefix === '/gate' && url.pathname === '/') {
    url.pathname = prefix;
    return NextResponse.rewrite(url);
  }
  // Files of `public/` are served as they are on every host; app routes never end in a file extension.
  if (STATIC_FILE.test(url.pathname)) return NextResponse.next();
  // Public pages (login and so on) are shared by every host and are not rewritten.
  if (url.pathname === '/' || PUBLIC_PATHS.some(p => url.pathname === p || url.pathname.startsWith(p + '/')))
    return NextResponse.next();
  url.pathname = `${prefix}${url.pathname}`;
  return NextResponse.rewrite(url);
}

// Static files (`public/`, any path ending in a file extension) never reach the proxy.
export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api|templates/|.*\\.[A-Za-z0-9]{1,8}$).*)'],
};
