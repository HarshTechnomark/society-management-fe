/**
 * Pure update rules (spec 27 BR-27-66), apart from the service worker handshake in `./update` so the banner on the
 * first screen does not carry it (BR-27-64).
 */
import type { EngineState } from '../engine.types';
import type { SessionPhase } from '../sessionState';
import { compareVersions, GATE_APP_VERSION } from '../version';

export const RUNNING_VERSION = GATE_APP_VERSION;

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const valid = (v: string | null | undefined): v is string => !!v && VERSION_RE.test(v);

export interface UpdateStatus {
  /** Running version below `minAppVersion`: blocking card (SOS stays usable). */
  required: boolean;
  /** A newer version exists (a waiting worker, or below `latestAppVersion`): the blue banner. */
  available: boolean;
  /** A downloaded worker is waiting to take over. */
  waiting: boolean;
}

/** Pure. `app` null = config not known yet (nothing required). Bad version strings are ignored. */
export function updateStatus(
  running: string,
  app: { minAppVersion: string; latestAppVersion: string } | null | undefined,
  waiting = false,
): UpdateStatus {
  const required = !!app && valid(app.minAppVersion) && compareVersions(running, app.minAppVersion) < 0;
  const behind = !!app && valid(app.latestAppVersion) && compareVersions(running, app.latestAppVersion) < 0;
  return { required, available: waiting || behind || required, waiting };
}

export interface SoftApplyInput {
  phase: SessionPhase;
  onHome: boolean;
  engine: Pick<EngineState, 'counts' | 'connectivity'>;
  /** A takeover (Approved, Denied, SOS Offline, ...) is on screen. */
  takeover: boolean;
  /** An SOS or another alert dialog is on screen. */
  alert: boolean;
}

/**
 * Pure (BR-27-66): apply a waiting version by itself only on Gate Home (UNLOCKED), online, with an empty outbox
 * (nothing pending, sending or held) and nothing on screen. Queued events would survive the reload anyway (IndexedDB);
 * the rule keeps a guard from losing a half-typed form or a takeover.
 */
export function canApplySoftUpdate(i: SoftApplyInput): boolean {
  return (
    i.phase === 'UNLOCKED' &&
    i.onHome &&
    i.engine.connectivity === 'ONLINE' &&
    i.engine.counts.queued === 0 &&
    !i.takeover &&
    !i.alert
  );
}
