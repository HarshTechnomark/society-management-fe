/**
 * The console's fetch wrapper (spec 27 BR-27-5, 27-28, 27-29, 27-34, 27-43). Same envelope and `ApiError` as the
 * shared `apiClient` (credentials `include`, so the HttpOnly `sa_gate_device` cookie travels; CSRF header on writes),
 * plus what the console needs:
 * - measures the round trip and reads the `Date` header (or a body `serverTime`) to feed the clock (`clock.ts`);
 * - feeds the connectivity tracker (`connectivity.ts`): any response below 500 is a success, a network error, a
 *   20-second timeout or a 5xx a failure;
 * - one silent `/auth/refresh` on `401 UNAUTHENTICATED`; it NEVER redirects to `/login`: it raises a signal
 *   (`sessionLost`, `notPaired`, `revoked`, `societyClosed`, ...) that the session layer turns into a console screen;
 * - `classifyError` maps a failure to the BR-27-29 class used by the engine, and `retryDelayMs` is BR-27-28.
 */
import { ApiError, readCookie, type ApiFieldError, type Pagination } from '@/lib/apiClient';
import { getLocale } from '@/lib/i18n/locale';
import { dateHeaderMs, gateClock, sampleOf, serverTimeMs, type ClockService } from './clock';
import { gateConnectivity, type BlockReason, type ConnectivityService } from './connectivity';
import { GATE_APP_VERSION } from './version';

export { ApiError };

const BASE = process.env.NEXT_PUBLIC_API_URL ?? '/api/v1';
export const REQUEST_TIMEOUT_MS = 20_000;
const WRITE = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

// ------------------------------------------------------------------ signals

/** Things the server told us that change the console screen. The session layer (part a) and the engine (part b) listen. */
export type GateSignal =
  | 'sessionLost' // 401 UNAUTHENTICATED after a failed refresh, or SESSION_EXPIRED / SESSION_REVOKED
  | 'reauthRequired' // 401 REAUTH_REQUIRED (PIN dialog, BR-27-5)
  | 'notPaired' // 401 DEVICE_NOT_PAIRED (BR-27-20)
  | 'revoked' // 401 DEVICE_REVOKED (BR-27-19)
  | 'societyClosed' // 423 SOCIETY_CLOSED (treated like revoke, BR-27-19)
  | 'societySuspended'; // 423 SOCIETY_SUSPENDED (hold, BR-27-29)

type SignalListener = (signal: GateSignal, error: ApiError) => void;
const signalListeners = new Set<SignalListener>();
export const gateSignals = {
  on(fn: SignalListener): () => void {
    signalListeners.add(fn);
    return () => signalListeners.delete(fn);
  },
  emit(signal: GateSignal, error: ApiError) {
    signalListeners.forEach(l => l(signal, error));
  },
};

/** The signal a failed response raises, or null. Pure. */
export function signalFor(status: number, code: string): GateSignal | null {
  if (status === 401) {
    if (code === 'DEVICE_NOT_PAIRED') return 'notPaired';
    if (code === 'DEVICE_REVOKED') return 'revoked';
    if (code === 'REAUTH_REQUIRED') return 'reauthRequired';
    if (code === 'UNAUTHENTICATED' || code === 'SESSION_EXPIRED' || code === 'SESSION_REVOKED')
      return 'sessionLost';
  }
  if (status === 423) return code === 'SOCIETY_CLOSED' ? 'societyClosed' : 'societySuspended';
  return null;
}

// ------------------------------------------------------------------ error classes (BR-27-28, BR-27-29)

/**
 * RETRY: backoff (BR-27-28). RETRY_SOON: `409 REQUEST_IN_PROGRESS` / `BATCH_IN_PROGRESS`, again after 1 second.
 * PAUSE: engine BLOCKED, data kept. HOLD: item HELD and retried every 5 minutes. TERMINAL: the item is REJECTED.
 */
export type ErrorClass = 'RETRY' | 'RETRY_SOON' | 'PAUSE' | 'HOLD' | 'TERMINAL';
export interface Classified {
  cls: ErrorClass;
  pause?: BlockReason;
  /** Fixed wait for RETRY_SOON (1 s) and HOLD (5 min); RETRY uses `retryDelayMs`. */
  waitMs?: number;
}
/** Where the failing call went: the batch route itself, a lane B or direct route, or a read. */
export type CallKind = 'batch' | 'item' | 'read';

const RETRYABLE = new Set([0, 408, 429, 500, 502, 503, 504]);
export const HOLD_MS = 5 * 60_000;

/** BR-27-29 as a pure function. `status` 0 is a network error or timeout. */
export function classifyError(status: number, code: string, kind: CallKind = 'item'): Classified {
  if (status === 401) {
    if (code === 'DEVICE_NOT_PAIRED') return { cls: 'PAUSE', pause: 'NOT_PAIRED' };
    if (code === 'DEVICE_REVOKED') return { cls: 'PAUSE', pause: 'REVOKED' };
    return { cls: 'PAUSE', pause: 'SESSION' };
  }
  if (status === 423) {
    if (code === 'SOCIETY_CLOSED') return { cls: 'PAUSE', pause: 'SOCIETY_CLOSED' };
    return { cls: 'HOLD', waitMs: HOLD_MS };
  }
  if (status === 402 && kind === 'batch') return { cls: 'PAUSE', pause: 'PLAN' };
  if (status === 409 && (code === 'REQUEST_IN_PROGRESS' || code === 'BATCH_IN_PROGRESS'))
    return { cls: 'RETRY_SOON', waitMs: 1_000 };
  if (RETRYABLE.has(status) || status >= 500) return { cls: 'RETRY' };
  return { cls: 'TERMINAL' };
}

/** BR-27-28: 2, 4, 8 … 256 seconds, then 300 forever, ±20 % jitter; a larger `Retry-After` wins. `attempt` starts at 1. */
export function retryDelayMs(
  attempt: number,
  retryAfterSeconds?: number,
  random: () => number = Math.random,
) {
  const n = Math.max(1, Math.floor(attempt));
  const base = n <= 8 ? 2 ** n * 1000 : 300_000;
  const jittered = Math.round(base * (0.8 + 0.4 * random()));
  const after = retryAfterSeconds && retryAfterSeconds > 0 ? retryAfterSeconds * 1000 : 0;
  return Math.max(jittered, after);
}

// ------------------------------------------------------------------ fetch

export interface GateFetchOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | readonly (string | number)[] | undefined>;
  /** `Idempotency-Key` value (the outbox `clientEventId`, BR-27-24). */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Default 20 s (BR-27-28). */
  timeoutMs?: number;
  /** false: no refresh and no signals (probes, the refresh call itself). */
  recover?: boolean;
  /** Reads a millisecond `serverTime` from the data for a precise clock sample (heartbeat, console config). */
  serverTimeOf?: (data: unknown) => unknown;
  /** Background polls: `X-User-Activity: 0` so the session idle timer is not bumped. */
  activity?: boolean;
}

export interface GateResponse<T> {
  data: T;
  pagination?: Pagination;
  status: number;
  rttMs: number;
}

interface Envelope {
  success?: boolean;
  data?: unknown;
  message?: string;
  pagination?: Pagination;
  code?: string;
  errors?: ApiFieldError[];
  requestId?: string;
}

/** Dependencies, replaced in tests. */
export interface GateApiDeps {
  fetch: typeof fetch;
  clock: ClockService;
  connectivity: ConnectivityService;
  wallNow: () => number;
}
const deps: GateApiDeps = {
  fetch: (...a) => globalThis.fetch(...a),
  clock: gateClock,
  connectivity: gateConnectivity,
  wallNow: () => Date.now(),
};
export function configureGateApi(next: Partial<GateApiDeps>) {
  Object.assign(deps, next);
}

export function gateUrl(path: string, query?: GateFetchOptions['query']): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v === undefined) continue;
    params.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  const qs = params.toString();
  return `${BASE}${path}${qs ? '?' + qs : ''}`;
}

async function sendOnce<T>(path: string, opts: GateFetchOptions): Promise<GateResponse<T>> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = {
    'Accept-Language': getLocale(),
    'X-App-Version': GATE_APP_VERSION,
  };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (WRITE.has(method)) {
    const csrf = readCookie('sa_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (opts.activity === false) headers['X-User-Activity'] = '0';

  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, opts.timeoutMs ?? REQUEST_TIMEOUT_MS);
  const outer = opts.signal;
  const onOuterAbort = () => ctl.abort();
  outer?.addEventListener('abort', onOuterAbort);

  const start = deps.wallNow();
  let res: Response;
  try {
    res = await deps.fetch(gateUrl(path, opts.query), {
      method,
      credentials: 'include',
      cache: 'no-store',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: ctl.signal,
    });
  } catch (e) {
    clearTimeout(timer);
    outer?.removeEventListener('abort', onOuterAbort);
    if (outer?.aborted && !timedOut) throw e;
    deps.connectivity.failure();
    if (timedOut) throw new ApiError(0, 'TIMEOUT', 'The server did not answer in time.');
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server.');
  }
  clearTimeout(timer);
  outer?.removeEventListener('abort', onOuterAbort);
  const end = deps.wallNow();
  const rttMs = end - start;

  const json = (await res.json().catch(() => null)) as Envelope | null;
  if (res.status >= 500) deps.connectivity.failure();
  else {
    deps.connectivity.success(rttMs);
    const fromBody = opts.serverTimeOf ? serverTimeMs(opts.serverTimeOf(json?.data)) : null;
    const server = fromBody ?? dateHeaderMs(res.headers?.get?.('Date'));
    if (server !== null) deps.clock.record(sampleOf(start, end, server));
  }

  if (!res.ok || (json && json.success === false)) {
    const retryAfter = Number(res.headers?.get?.('Retry-After'));
    throw new ApiError(
      res.status,
      json?.code ?? (res.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN_ERROR'),
      json?.message ?? 'Something went wrong',
      json?.errors,
      json?.requestId,
      Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
    );
  }
  return { data: json?.data as T, pagination: json?.pagination, status: res.status, rttMs };
}

let refreshing: Promise<boolean> | null = null;
/** One `/auth/refresh` at a time (BR-27-5). */
function refreshOnce(): Promise<boolean> {
  refreshing ??= sendOnce('/auth/refresh', { method: 'POST', body: {}, recover: false })
    .then(() => true)
    .catch(e => e instanceof ApiError && e.code === 'REFRESH_SUPERSEDED')
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Calls a gate route; returns the data with transport facts, or throws `ApiError` (after raising its signal). */
export async function gateFetch<T>(path: string, opts: GateFetchOptions = {}): Promise<GateResponse<T>> {
  try {
    return await sendOnce<T>(path, opts);
  } catch (e) {
    if (!(e instanceof ApiError) || opts.recover === false) throw e;
    if (e.status === 401 && e.code === 'UNAUTHENTICATED' && path !== '/auth/refresh') {
      if (await refreshOnce()) {
        try {
          return await sendOnce<T>(path, opts);
        } catch (again) {
          if (again instanceof ApiError) raise(again);
          throw again;
        }
      }
    }
    raise(e);
    throw e;
  }
}

function raise(e: ApiError) {
  const s = signalFor(e.status, e.code);
  if (!s) return;
  if (s === 'notPaired') deps.connectivity.block('NOT_PAIRED');
  else if (s === 'revoked') deps.connectivity.block('REVOKED');
  else if (s === 'societyClosed') deps.connectivity.block('SOCIETY_CLOSED');
  else if (s === 'sessionLost') deps.connectivity.block('SESSION');
  gateSignals.emit(s, e);
}

/** Just the data. */
export const gateApi = async <T>(path: string, opts?: GateFetchOptions): Promise<T> =>
  (await gateFetch<T>(path, opts)).data;

/** Data and pagination of a list route. */
export async function gateApiList<T>(
  path: string,
  opts?: GateFetchOptions,
): Promise<{ data: T[]; pagination?: Pagination }> {
  const r = await gateFetch<T[]>(path, opts);
  return { data: r.data ?? [], pagination: r.pagination };
}

/** True for a failure that never reached the server (queue it, BR-27-62). */
export const isNetworkError = (e: unknown): boolean => e instanceof ApiError && e.status === 0;
