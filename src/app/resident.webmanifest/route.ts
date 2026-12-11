import { buildManifest, manifestLocale } from '@/lib/resident/pwa/manifest';

/**
 * `/resident.webmanifest` (spec 25 section 11.2): the resident app manifest for the requesting host. The path ends in a
 * file extension, so the proxy never rewrites it into an audience group.
 */
export function GET(req: Request) {
  const url = new URL(req.url);
  const host = (req.headers.get('host') ?? url.host).split(':')[0];
  const locale = manifestLocale(url.searchParams.get('lang'), req.headers.get('accept-language'));
  return new Response(JSON.stringify(buildManifest(host, locale)), {
    headers: {
      'Content-Type': 'application/manifest+json; charset=utf-8',
      'Cache-Control': 'public, max-age=3600',
      Vary: 'Host, Accept-Language',
    },
  });
}
