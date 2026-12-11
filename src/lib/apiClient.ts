/**
 * The single fetch wrapper (module 01, section 11.4). Module 02 owns: CSRF header, one silent refresh on
 * 401 UNAUTHENTICATED, redirect to sign in, step-up on 401 REAUTH_REQUIRED and the 423 banner hook.
 * Module 12 adds idempotency keys, module 04 the 402 prompt.
 */
import { getLocale } from '@/lib/i18n/locale';
import { CLIENT_VERSION } from '@/lib/resident/pwa/version';

/** One `errors[]` entry. Extra keys carry detail, for example `availableIn` or `limit` on a 402. */
export interface ApiFieldError {
  field: string;
  message: string;
  [detail: string]: unknown;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly errors?: ApiFieldError[],
    public readonly requestId?: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The first `errors[]` entry for a field, with its extra keys. */
  entry(field: string): ApiFieldError | undefined {
    return this.errors?.find(e => e.field === field);
  }

  /** Reads a numeric or text detail the API puts in `errors[]`, for example `attemptsLeft`. */
  meta(field: string): string | undefined {
    return this.errors?.find(e => e.field === field)?.message;
  }
  metaNumber(field: string): number | undefined {
    const v = this.meta(field);
    return v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : undefined;
  }
}

const BASE = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';
const WRITE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export interface Options {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  signal?: AbortSignal;
  /** Set false for background polling so the session idle timer is not bumped (`X-User-Activity: 0`). */
  activity?: boolean;
  /** Set false to skip refresh, redirect and step-up handling (probes such as "am I signed in?"). */
  recover?: boolean;
  /** Set false when the caller handles a 402 itself and the global upgrade prompt must stay quiet. */
  plan?: boolean;
  /** Sends an `Idempotency-Key` (one new key per call, kept across the silent refresh and step-up retries). */
  idempotent?: boolean;
  /** Set by `request()` from `idempotent`. */
  idempotencyKey?: string;
  /** Return the body as a Blob (CSV and file downloads) instead of reading the JSON envelope. */
  raw?: boolean;
  /** Bypass the browser HTTP cache (forced reloads of responses the API marks `max-age`). */
  fresh?: boolean;
}

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface Hooks {
  /** Navigates to the sign-in page. Replaced in tests. */
  redirect: (url: string) => void;
  /** Asks the user to confirm it is them; resolves true when the step-up succeeded. */
  stepUp: (() => Promise<boolean>) | null;
  /** Called on 423 (`SOCIETY_SUSPENDED` or `SOCIETY_CLOSED`, module 05). */
  suspended: ((message: string, code: string) => void) | null;
  /** Called when the session is gone, so in-memory session state is dropped. */
  sessionLost: (() => void) | null;
  /** Called on 402 (feature not in plan, usage limit exceeded); module 04 shows the upgrade prompt. */
  paymentRequired: ((error: ApiError) => void) | null;
  /** Called on `403 SOCIETY_NOT_SELECTED`; resolves true when a society was selected and the request may be retried. */
  societyNotSelected: (() => Promise<boolean>) | null;
}

const hooks: Hooks = {
  redirect: url => window.location.assign(url),
  stepUp: null,
  suspended: null,
  sessionLost: null,
  paymentRequired: null,
  societyNotSelected: null,
};

export function configureApiClient(next: Partial<Hooks>) {
  Object.assign(hooks, next);
}

export function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split('; ')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}

function buildUrl(path: string, query?: Options['query']) {
  const qs = query
    ? new URLSearchParams(
        Object.entries(query)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => [k, String(v)]),
      ).toString()
    : '';
  return `${BASE}${path}${qs ? '?' + qs : ''}`;
}

interface Envelope {
  success: boolean;
  data?: unknown;
  message?: string;
  pagination?: Pagination;
  code?: string;
  errors?: ApiFieldError[];
  requestId?: string;
}

async function send(path: string, opts: Options): Promise<Envelope | null> {
  const method = opts.method ?? 'GET';
  // Server texts (errors, notifications) come in the UI language (spec 25 section 11.15).
  const headers: Record<string, string> = { 'Accept-Language': getLocale() };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (WRITE_METHODS.has(method)) {
    const csrf = readCookie('sa_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (opts.activity === false) headers['X-User-Activity'] = '0';
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  // module 25 (spec 8.2): `app-config.client.reloadRequired` compares this build with `RESIDENT_APP_MIN_VERSION`
  if (path === '/me/app-config') headers['X-Client-Version'] = CLIENT_VERSION;
  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.query), {
      method,
      credentials: 'include',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: opts.signal,
      ...(opts.fresh ? { cache: 'no-cache' as const } : {}),
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.');
  }
  if (res.status === 204) return { success: true, data: undefined };
  if (opts.raw && res.ok) return { success: true, data: await res.blob() };
  const json = (await res.json().catch(() => null)) as Envelope | null;
  if (!res.ok || !json?.success) {
    const header = Number(res.headers?.get?.('Retry-After'));
    throw new ApiError(
      res.status,
      json?.code ?? 'INTERNAL_ERROR',
      json?.message ?? 'Something went wrong',
      json?.errors,
      json?.requestId,
      Number.isFinite(header) && header > 0 ? header : undefined,
    );
  }
  return json;
}

/** Sign-in and other account pages: never a place to come back to after sign-in. */
const AUTH_PAGE = /^\/(login|signup|forgot|reset|setup|verify|verify-email|support-handoff)(\/|\?|#|$)/;
export const isAuthPage = (path: string) => AUTH_PAGE.test(path);

/**
 * The `next` worth keeping: a same-site path that is not an account page. A wrapped sign-in address
 * (`/login?next=%2Ftoday`, two redirects racing, module 25 re-check H) gives back the page it was wrapping.
 */
export function cleanNext(next: string | null | undefined): string | null {
  let n = next ?? null;
  for (let i = 0; n && i < 3 && isAuthPage(n); i++) {
    try {
      n = new URL(n, 'http://x').searchParams.get('next');
    } catch {
      n = null;
    }
  }
  if (!n || !n.startsWith('/') || n.startsWith('//') || n.startsWith('/\\') || isAuthPage(n)) return null;
  return n;
}

export function loginUrl(reason?: string, next?: string) {
  const q = new URLSearchParams();
  if (reason) q.set('r', reason);
  const kept = cleanNext(next);
  if (kept) q.set('next', kept);
  const s = q.toString();
  return `/login${s ? '?' + s : ''}`;
}

const SIGNED_IN_KEY = 'sa_signed_in';

/**
 * Whether this browser has had a session (a flag, no personal data). It lets the sign-in page tell "your session expired" apart
 * from a first visit through a deep link: both reach the API without a valid session.
 */
export function markSignedIn(on: boolean) {
  try {
    if (on) localStorage.setItem(SIGNED_IN_KEY, '1');
    else localStorage.removeItem(SIGNED_IN_KEY);
  } catch {
    /* storage may be blocked */
  }
}
export function wasSignedIn(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_KEY) === '1';
  } catch {
    return false;
  }
}

/** The sign-in page after finding no session: "expired" only when there was one, a plain sign-in page otherwise. */
export function noSessionUrl(next?: string) {
  return loginUrl(wasSignedIn() ? 'expired' : undefined, next);
}

function currentPath() {
  return typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
}

let refreshing: Promise<boolean> | null = null;
/** Counts completed refreshes, so a request that failed before one finished knows it only has to retry. */
let refreshEpoch = 0;

/** One refresh at a time; every request that hit a 401 meanwhile waits for the same result. */
function refreshSession(): Promise<boolean> {
  refreshing ??= (async () => {
    try {
      await send('/auth/refresh', { method: 'POST', body: {} });
      refreshEpoch++;
      return true;
    } catch (e) {
      // Another tab refreshed a moment ago: the new cookies are already in place.
      if (e instanceof ApiError && e.code === 'REFRESH_SUPERSEDED') {
        refreshEpoch++;
        return true;
      }
      return false;
    }
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

let signingOut = false;
/**
 * Set while (and after) the person signs out: a 401 of a poll still in flight must not send them to "your session
 * expired" before the sign-out's own redirect (module 25 re-check, bug F). The page is left right after, which resets it.
 */
export function markSigningOut(on = true) {
  signingOut = on;
}
export const isSigningOut = () => signingOut;

let redirectingToLogin = false;
/** Set when the app gate already sends the person to sign-in: a later 401 must not redirect a second time. */
export function markRedirectingToLogin(on = true) {
  redirectingToLogin = on;
}

function goToLogin(reason: string | null): never {
  if (signingOut) throw new ApiError(401, 'UNAUTHENTICATED', 'Signed out.');
  hooks.sessionLost?.();
  // already on (or on the way to) the sign-in page: a second redirect would wrap its address into `next`
  if (redirectingToLogin || (typeof window !== 'undefined' && isAuthPage(window.location.pathname)))
    throw new ApiError(
      401,
      reason === 'idle' ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED',
      'Please sign in again.',
    );
  hooks.redirect(reason ? loginUrl(reason, currentPath()) : noSessionUrl(currentPath()));
  throw new ApiError(401, reason === 'idle' ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED', 'Please sign in again.');
}

const NO_REFRESH = ['/auth/refresh', '/auth/logout'];

const newKey = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `k-${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function request(path: string, options: Options): Promise<Envelope | null> {
  const opts =
    options.idempotent && !options.idempotencyKey ? { ...options, idempotencyKey: newKey() } : options;
  if (opts.recover === false) return send(path, opts);
  let refreshed = false;
  let steppedUp = false;
  let picked = false;
  let epoch = refreshEpoch;
  for (;;) {
    try {
      return await send(path, opts);
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status === 401 && signingOut) throw e;
      if (e.status === 401 && e.code === 'UNAUTHENTICATED' && !refreshed && !NO_REFRESH.includes(path)) {
        refreshed = true;
        if (refreshEpoch !== epoch || (await refreshSession())) {
          epoch = refreshEpoch;
          continue;
        }
        // no valid session and none to refresh: expired if this browser had one, a first visit otherwise
        goToLogin(null);
      }
      if (e.status === 401 && (e.code === 'SESSION_EXPIRED' || e.code === 'SESSION_REVOKED')) {
        goToLogin(e.code === 'SESSION_EXPIRED' && e.meta('reason') === 'IDLE' ? 'idle' : 'expired');
      }
      if (e.status === 401 && e.code === 'REAUTH_REQUIRED' && !steppedUp && hooks.stepUp) {
        steppedUp = true;
        if (await hooks.stepUp()) continue;
      }
      if (
        e.status === 403 &&
        e.code === 'SOCIETY_NOT_SELECTED' &&
        !picked &&
        hooks.societyNotSelected &&
        !path.startsWith('/auth/')
      ) {
        picked = true;
        if (await hooks.societyNotSelected()) continue;
      }
      if (e.status === 423) hooks.suspended?.(e.message, e.code);
      if (e.status === 402 && opts.plan !== false) hooks.paymentRequired?.(e);
      throw e;
    }
  }
}

/** Returns `data` of the envelope or throws `ApiError`. */
export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const json = await request(path, opts);
  return json?.data as T;
}

/** For file downloads (CSV exports): the body as a Blob, with the same refresh and error handling. */
export async function apiBlob(path: string, opts: Options = {}): Promise<Blob> {
  const json = await request(path, { ...opts, raw: true });
  return json?.data as Blob;
}

/** For list endpoints that return `pagination` next to `data`. */
export async function apiList<T>(
  path: string,
  opts: Options = {},
): Promise<{ data: T[]; pagination: Pagination }> {
  const json = await request(path, opts);
  return { data: (json?.data ?? []) as T[], pagination: json?.pagination as Pagination };
}

/** The whole JSON envelope, for list endpoints with extra top-level fields (`unreadCount`, `byFloor`). */
export async function apiEnvelope(path: string, opts: Options = {}): Promise<Record<string, unknown>> {
  const json = await request(path, opts);
  return (json ?? {}) as Record<string, unknown>;
}
