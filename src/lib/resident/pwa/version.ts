/**
 * The resident app build version sent as `X-Client-Version` (spec 25 section 8.2: `reloadRequired` when it is lower
 * than `RESIDENT_APP_MIN_VERSION`). Format `YYYY.M.patch`; set `NEXT_PUBLIC_APP_VERSION` at build time.
 */
export const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || '2026.12.0';
