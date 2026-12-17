/**
 * App updates (spec 27 BR-27-66, US-27-14, edge case "new version while a form is open").
 *
 * - The service worker downloads a new version in the background and WAITS while a console tab is open
 *   (`public/sw.js` install step). `watchServiceWorkerUpdates` sees the waiting worker and sets `gateUpdate`.
 * - The console applies it (reload) only when the guard is on Gate Home, online, with an empty outbox and nothing on
 *   screen (no takeover, no SOS / alert dialog) (`canApplySoftUpdate`), or when the guard taps Update now in Settings.
 * - `GET /gate/console/config` `app.minAppVersion` above the running version: a blocking Update card, SOS usable
 *   (`updateStatus().required`). Below `app.latestAppVersion`: the blue "Update available" banner.
 * The running version is one constant: `GATE_APP_VERSION` (`version.ts`).
 */
import { gateUpdate } from '../device';

export {
  canApplySoftUpdate,
  RUNNING_VERSION,
  updateStatus,
  type SoftApplyInput,
  type UpdateStatus,
} from './updateStatus';

// ------------------------------------------------------------------ service worker handshake

interface WorkerLike {
  state: string;
  postMessage(m: unknown): void;
  addEventListener(t: 'statechange', fn: () => void): void;
}
export interface RegistrationLike {
  waiting: WorkerLike | null;
  installing: WorkerLike | null;
  update?(): Promise<unknown>;
  addEventListener(t: 'updatefound', fn: () => void): void;
  removeEventListener?(t: 'updatefound', fn: () => void): void;
}
export interface SwContainerLike {
  controller: unknown;
  addEventListener(t: 'controllerchange', fn: () => void): void;
  removeEventListener(t: 'controllerchange', fn: () => void): void;
}

/**
 * Marks `gateUpdate` when a NEW worker waits (a worker installed while this page already has a controller; the
 * very first install is not an update). Returns the cleanup.
 */
export function watchServiceWorkerUpdates(
  reg: RegistrationLike,
  container: SwContainerLike,
  mark: (v: boolean) => void = v => gateUpdate.set(v),
): () => void {
  const check = () => {
    if (reg.waiting && container.controller) mark(true);
  };
  const onFound = () => {
    const w = reg.installing;
    if (!w) return;
    w.addEventListener('statechange', () => {
      if (w.state === 'installed') check();
    });
  };
  check();
  reg.addEventListener('updatefound', onFound);
  return () => reg.removeEventListener?.('updatefound', onFound);
}

let registration: RegistrationLike | null = null;
/** The console's registration (set by the shell after `registerGateServiceWorker`). */
export const gateRegistration = {
  get: () => registration,
  set(r: RegistrationLike | null) {
    registration = r;
  },
};

export interface ApplyDeps {
  reg: RegistrationLike | null;
  container: SwContainerLike | null;
  reload: () => void;
  /**
   * Waits for the engine's work in flight (a batch on the wire, a direct send) before the new worker takes over, so
   * the reload does not cut a send in half. Nothing is lost either way: the outbox is in IndexedDB, and an item left
   * SENDING goes back to PENDING when the engine opens again (the server answers DUPLICATE if it had arrived).
   */
  settle?: () => Promise<unknown>;
  /** How long to wait for the new worker before reloading anyway. */
  timeoutMs?: number;
  /** Where the "Update now was tapped" flag is kept (default sessionStorage). */
  store?: FlagStore | null;
}

/** sessionStorage flag: Update now was tapped; the next page load finishes the hand-over if the worker still waits. */
export const UPDATE_ASKED_KEY = 'sa-gate-update-asked';
const ASKED_FOR_MS = 60_000;
type FlagStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
const sessionStore = (): FlagStore | null => {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
};

/**
 * Posts SKIP_WAITING and resolves when the new worker controls the page (`controllerchange`), the worker reports
 * `activated` (or `redundant`), or after `timeoutMs`.
 */
function handOver(worker: WorkerLike, container: SwContainerLike, timeoutMs: number): Promise<void> {
  return new Promise<void>(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      container.removeEventListener('controllerchange', finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    container.addEventListener('controllerchange', finish);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated' || worker.state === 'redundant') finish();
    });
    worker.postMessage({ type: 'SKIP_WAITING' });
  });
}

/**
 * Applies the update. The waiting worker gets `SKIP_WAITING` first (re-read after a `reg.update()` when none waited),
 * then the engine settles, then the page reloads once the new worker controls the page (or after `timeoutMs`).
 * Posting first gives the worker the settle time to activate too: with sends failing the settle takes its full 3 s,
 * and the old order (settle, then post, then a 4 s timeout) reloaded while the worker still waited (browser test
 * B4). A flag in sessionStorage lets the next page post SKIP_WAITING again if it still waits (`resumeUpdate`).
 * Without a waiting worker a plain reload still fetches the newest pages from the network. Resolves when the reload
 * was asked for.
 */
export async function applyUpdate(deps: ApplyDeps): Promise<void> {
  const { reg, container, reload, timeoutMs = 4000, settle, store = sessionStore() } = deps;
  if (reg && !reg.waiting && reg.update) {
    try {
      await reg.update();
    } catch {
      /* offline or the server refused: reload below */
    }
  }
  const waiting = reg?.waiting ?? null;
  let taken: Promise<void> = Promise.resolve();
  if (waiting && container) {
    try {
      store?.setItem(UPDATE_ASKED_KEY, String(Date.now()));
    } catch {
      /* private mode: no second try after the reload */
    }
    taken = handOver(waiting, container, timeoutMs);
  }
  await settle?.().catch(() => undefined);
  await taken;
  reload();
}

/**
 * After a reload asked by Update now (within a minute): when the new worker is STILL waiting, post SKIP_WAITING again
 * and reload once it takes control. The flag is removed first, so this reloads at most once.
 */
export async function resumeUpdate(deps: Omit<ApplyDeps, 'settle'>): Promise<boolean> {
  const { reg, container, reload, timeoutMs = 10_000, store = sessionStore() } = deps;
  let asked: string | null = null;
  try {
    asked = store?.getItem(UPDATE_ASKED_KEY) ?? null;
    store?.removeItem(UPDATE_ASKED_KEY);
  } catch {
    return false;
  }
  const at = Number(asked);
  if (!asked || !(Date.now() - at < ASKED_FOR_MS)) return false;
  const waiting = reg?.waiting;
  if (!waiting || !container) return false;
  let changed = false;
  const onChange = () => {
    changed = true;
  };
  container.addEventListener('controllerchange', onChange);
  await handOver(waiting, container, timeoutMs);
  container.removeEventListener('controllerchange', onChange);
  if (!changed && waiting.state !== 'activated') return false;
  reload();
  return true;
}

/**
 * Resolves once the engine has no sync or background work in flight (`busy()` false), or after `maxMs`. An engine
 * without `busy` (the test fake) is settled at once.
 */
export async function settleEngine(
  engine: object | null | undefined,
  maxMs = 3000,
  stepMs = 100,
): Promise<void> {
  const busy = (engine as { busy?: () => boolean } | null | undefined)?.busy;
  const end = Date.now() + maxMs;
  while (busy?.call(engine) && Date.now() < end) await new Promise(r => setTimeout(r, stepMs));
}

/** The browser wiring of `applyUpdate`; pass the console's engine so a send in flight finishes first. */
export function applyGateUpdate(engine?: object | null): Promise<void> {
  const container =
    typeof navigator !== 'undefined' && navigator.serviceWorker
      ? (navigator.serviceWorker as unknown as SwContainerLike)
      : null;
  return applyUpdate({
    reg: gateRegistration.get(),
    container,
    reload: () => window.location.reload(),
    settle: () => settleEngine(engine),
  });
}
