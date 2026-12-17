/**
 * THE ENGINE CONTRACT (module 27 FE). Interfaces only: part b (27.3) implements `GateEngine` in
 * `src/lib/gate/engine/*`; screens (parts a and c, later 27.5-27.8) code against this file through `useGateEngine()`.
 * Until part b lands, `createFakeEngine()` (`fakeEngine.ts`) implements it in memory.
 *
 * Rules the implementation must keep (spec 27 5.3, 5.4, 5.6, 5.9, 6.1 to 6.3):
 * - `recordEvent` is OUTBOX FIRST (BR-27-21): the item is in a completed IndexedDB transaction before any network call
 *   and before it resolves. `clientEventId` and `deviceRecordedAt` (corrected time) are made once and never change.
 * - Direct send (BR-27-24): when ONLINE and nothing older is PENDING, SENDING or HELD, the item is sent to its online
 *   route at once and the screen gets the full response; otherwise it waits for the batch / lane B replay.
 * - SOS types are priority (always sent at once). A walk-in with `admitMode = REQUEST_APPROVAL` is NEVER queued: use
 *   `sendDirect` (BR-27-25).
 */
import type {
  BootstrapBlacklistItem,
  BootstrapPass,
  BootstrapUnit,
  ConsoleConfig,
  GateEventType,
  GateVisitorSettings,
  GuardTile,
  OutboxItemType,
  OutboxPayload,
  PassAdmitResult,
  WalkInResult,
  EntryDto,
} from '@/types/gate';
import type { ClockTrust } from './clock';
import type { BlockReason, Connectivity } from './connectivity';
import type { GateStore, Lane, OutboxStatus } from './db';

export type { OutboxStatus, Lane };

// ------------------------------------------------------------------ recording

export interface RecordOptions {
  /** Server id of the record the event acts on (`:id` of the route). */
  targetId?: number;
  /** `clientEventId` of an earlier, not yet applied create (BR-27-23). Exactly one of `targetId` / this for actions. */
  targetClientEventId?: string;
  /** A photo from `addPhoto`: uploaded first, then `photoFileId` is written into the payload (BR-27-54). */
  photoLocalId?: string;
  /**
   * More photos from `addPhoto` (27.6, `INCIDENT_CREATE` only, up to 4 next to `photoLocalId`): owned by the item,
   * uploaded before it is sent and added to `fileIds`.
   */
  morePhotoLocalIds?: string[];
  /** Relief attribution (BR-27-7, BR-27-37): the local actor when it differs from the session user. */
  recordedByUserId?: number;
  /** false: queue only, never a direct send (default true). */
  direct?: boolean;
  /** Use a `clientEventId` the screen already made (e.g. shown on a receipt). Default: a new UUID v4. */
  clientEventId?: string;
  /**
   * Keep the time of the physical event (BR-27-22, 5.9): "Edit and resubmit" (BR-27-31) records a NEW event with a
   * new `clientEventId` but the refused item's `deviceRecordedAt`, so the visitor's entry keeps the time it happened
   * and the 72-hour limit (BR-27-30) still counts from it. Default: corrected now.
   */
  deviceRecordedAt?: string;
}

/** What `recordEvent` resolves with. `status` is the outbox state right after the call. */
export interface RecordResult<T extends OutboxItemType = OutboxItemType> {
  clientEventId: string;
  seq: number;
  deviceRecordedAt: string;
  /**
   * APPLIED / CONFLICT: sent directly, `response` holds the route's data. PENDING / HELD: saved, will sync ("Saved on
   * this tablet. Will send when online."). REJECTED: the direct send failed for good; `error` says why.
   */
  status: OutboxStatus;
  response?: DirectResponse<T>;
  error?: EngineError;
  /** The photo was refused for good (no upload route, wrong type, too large): the entry goes on without it. */
  photoDropped?: boolean;
}

/** Data of the online route for the types screens read back; `unknown` for the rest. */
export type DirectResponse<T extends OutboxItemType> = T extends 'VISITOR_ENTRY_CREATE'
  ? WalkInResult
  : T extends 'PASS_ADMIT'
    ? PassAdmitResult
    : T extends
          'VISITOR_ENTRY_DECISION' | 'VISITOR_ENTRY_CHECK_IN' | 'VISITOR_ENTRY_EXIT' | 'VISITOR_ENTRY_CANCEL'
      ? EntryDto
      : unknown;

/** A failure in the guard's language: screens show `t(messageKey)`, never server text (BR-27-62). */
export interface EngineError {
  /** Server code (`PASS_EXPIRED`) or client code (`LOCAL_STORAGE_FULL`, `TARGET_REJECTED`, `OFFLINE`). */
  code: string;
  status: number;
  /** Field names of a 400 for inline errors. */
  fields?: string[];
  requestId?: string;
}

/** `LocalStorageFullError` and `GateOfflineError` live in `errors.ts`. */

// ------------------------------------------------------------------ state

export type CacheState = 'EMPTY' | 'FRESH' | 'EXPIRED' | 'WIPED' | 'LOCKED';
export type AgeLevel = 'OK' | 'AMBER' | 'RED';

export interface OutboxCounts {
  pending: number;
  sending: number;
  held: number;
  conflict: number;
  rejected: number;
  expired: number;
  /** pending + sending + held (heartbeat `pendingQueueSize`). */
  queued: number;
  /** rejected + expired (failure queue badge, red dot). */
  failed: number;
}

/** Everything the strip, banners and Sync Status read. Immutable; a new object on every change. */
export interface EngineState {
  /** False until the database is open and the first counts are known. */
  ready: boolean;
  counts: OutboxCounts;
  /** ISO `deviceRecordedAt` of the oldest PENDING / HELD item. */
  oldestQueuedAt: string | null;
  oldestAgeMs: number | null;
  /** BR-27-30: AMBER at 48 hours, RED at 66 hours. */
  ageLevel: AgeLevel;
  connectivity: Connectivity;
  blocked: BlockReason | null;
  clock: { trust: ClockTrust; offsetMs: number; measuredAt: number | null };
  cache: { state: CacheState; lastBootstrapAt: number | null; vehiclesAt: number | null };
  syncing: boolean;
  lastSyncAt: number | null;
  /** BR-27-32 quotas in percent (0-100+) and the low-disk warning. */
  storage: { outboxPct: number; mediaPct: number; lowDisk: boolean };
}

// ------------------------------------------------------------------ cache readers

/** A cached pass with the local counters of BR-27-47. */
export interface CachedPass extends BootstrapPass {
  entriesUsedLocal: number;
  lastUsedDateLocal: string | null;
}
/** Inside Now: server rows (`entryId`) plus local offline entries (`clientEventId`). */
export interface InsideNowItem {
  entryId: number | null;
  clientEventId: string | null;
  visitorName: string;
  unitLabel: string | null;
  checkedInAt: string | null;
}
/** Device facts kept in `meta` (stored at pairing and refreshed by bootstrap). */
export interface DeviceFacts {
  deviceId: number;
  societyId: number;
  societyName: string;
  timezone: string;
  gateId: number | null;
  gateName: string | null;
  passPublicKey: string;
  offlineSalt: string | null;
}

/**
 * Decrypted reference data. Readers return what is cached even when the cache is EXPIRED; screens must check
 * `state.cache.state` and lock pass checks, blacklist, Inside Now and lookups when it is not FRESH (BR-27-14).
 */
/** A pass the host cancelled (`revoked` dataset). */
export interface RevokedPass {
  passId: number;
  codeHashOffline?: string | null;
}

export interface GateCacheReader {
  units(): Promise<BootstrapUnit[]>;
  gates(): Promise<{ id: number; name: string }[]>;
  passes(): Promise<CachedPass[]>;
  revokedPassIds(): Promise<number[]>;
  /** Cancelled passes with their code hash (same salt), so an offline check says "cancelled". Optional. */
  revokedPasses?(): Promise<RevokedPass[]>;
  blacklist(): Promise<BootstrapBlacklistItem[]>;
  insideNow(): Promise<InsideNowItem[]>;
  /** Guard tiles last seen from `GET /gate/shift/guards` (shown while loading, BR-27-3). */
  guards(): Promise<GuardTile[]>;
  config(): Promise<ConsoleConfig | null>;
  settings(): Promise<GateVisitorSettings | null>;
  device(): Promise<DeviceFacts | null>;
  /** BR-27-47: after an offline admit, `entriesUsedLocal + 1` and `lastUsedDateLocal = date`. */
  markPassUsed(passId: number, localDate: string): Promise<void>;
}

// ------------------------------------------------------------------ outbox view (27.7 Sync Status / Failure Queue)

/** An outbox item for display: plain fields plus the decrypted payload. */
export interface OutboxView {
  seq: number;
  clientEventId: string;
  type: OutboxItemType;
  lane: Lane;
  status: OutboxStatus;
  attempts: number;
  deviceRecordedAt: string;
  recordedByUserId: number | null;
  resultCode: string | null;
  resultEntityId: number | null;
  timeSuspect: boolean;
  /** The action's server target, or the `clientEventId` of an earlier create it acts on (BR-27-23). Added by part b. */
  targetId?: number | null;
  targetClientEventId?: string | null;
  payload: Record<string, unknown>;
  requestId?: string;
  /** Field names of a 400, the discard reason and the edit-resubmit link (BR-27-31). Added by part b. */
  errorDetail?: {
    requestId?: string;
    fields?: string[];
    discardReason?: string;
    linkedClientEventId?: string;
  };
}
export type DiscardReason = 'DUPLICATE' | 'MISTAKE' | 'VISITOR_LEFT' | 'OTHER';

// ------------------------------------------------------------------ events

/** Engine events for the session layer and takeovers. */
export interface EngineEvents {
  /** BR-27-19 done: stores wiped, unsent events quarantined. Show Device Revoked. */
  revoked: { quarantined: number };
  /** BR-27-20: reference data locked, sync stopped. Show Pairing (same society keeps everything). */
  notPaired: { since: number };
  /** Server session gone after a failed refresh (BR-27-5, BR-27-10). Show Shift Login; the outbox stays. */
  sessionLost: { userId: number | null };
  /** An item reached a final state (APPLIED, CONFLICT, REJECTED, SUPERSEDED, EXPIRED). */
  itemSettled: { clientEventId: string; type: OutboxItemType; status: OutboxStatus; code: string | null };
  /** A bootstrap finished (screens re-read the cache). */
  cacheUpdated: { generatedAt: number };
}
export type EngineEventName = keyof EngineEvents;

// ------------------------------------------------------------------ the engine

/** Who is signed in, given by the session layer. */
export interface EngineSession {
  deviceId: number;
  societyId: number;
  /** The GATE session user; null when signed out (the engine keeps the outbox and does not send). */
  userId: number | null;
  /** BR-27-7 local actor (relief guard) when it differs from the session user. */
  localActorUserId?: number | null;
}

export interface GateEngine {
  /** Opens the database, restores clock and counters. Idempotent. */
  init(): Promise<void>;
  /** Starts or updates sync for this session (triggers, heartbeat, bootstrap). `userId: null` pauses sending. */
  setSession(session: EngineSession | null): void;
  /** Stops timers and listeners (unmount, revoke). */
  stop(): void;

  /**
   * After `POST /gate/devices/pair` (BR-27-2, BR-27-20): stores the device facts in `meta`, creates `sa_gate_key` when
   * missing (BR-27-13), asks for persistent storage. Pairing to ANOTHER society first wipes everything (the screen has
   * already confirmed with the unsent count, `state.counts.queued`); `wiped` tells which happened. Same society:
   * unlocks the data kept since `DEVICE_NOT_PAIRED` and continues the outbox.
   */
  savePairing(facts: DeviceFacts): Promise<{ wiped: boolean }>;
  /** The local database (same instance the engine uses). Part a keeps the `guards` store (PIN verifiers) here. */
  db(): Promise<GateStore>;
  /** The non-extractable `sa_gate_key`, or null before pairing / after a wipe. */
  dataKey(): Promise<CryptoKey | null>;

  /** OUTBOX FIRST (BR-27-21). Throws `LocalStorageFullError` only when nothing could be stored (never for SOS). */
  recordEvent<T extends OutboxItemType>(
    type: T,
    payload: OutboxPayload<T>,
    opts?: RecordOptions,
  ): Promise<RecordResult<T>>;
  /**
   * Online only, never queued (walk-in REQUEST_APPROVAL, BR-27-25): sends to the online route with
   * `Idempotency-Key = clientEventId`; `photoLocalId` is uploaded first and sent as `photoFileId` (BR-27-54).
   * Throws `GateOfflineError` when the server cannot be reached and `ApiError`
   * for a server refusal. The caller then offers Phone Approved / Guard Decision through `recordEvent`.
   */
  sendDirect<T extends GateEventType>(
    type: T,
    payload: OutboxPayload<T>,
    opts?: Pick<RecordOptions, 'targetId' | 'clientEventId' | 'photoLocalId'>,
  ): Promise<DirectResponse<T>>;

  getState(): EngineState;
  /** For `useSyncExternalStore`: called after every state change. */
  subscribe(listener: () => void): () => void;
  on<E extends EngineEventName>(event: E, handler: (data: EngineEvents[E]) => void): () => void;

  getCache(): GateCacheReader;
  /** Bootstrap now (full when `full`), e.g. after login or a realtime `gate.pass.changed`. */
  refreshCache(opts?: { full?: boolean }): Promise<void>;

  /** Media-first (BR-27-54): resizes, strips EXIF, encrypts, stores; returns the media row id. */
  addPhoto(
    blob: Blob,
    opts?: { purpose?: 'VISITOR_PHOTO' | 'SECURITY_EVIDENCE' | 'TICKET_PHOTO' },
  ): Promise<string>;
  /** The decrypted photo for a preview, or null when gone. */
  getPhoto(photoLocalId: string): Promise<Blob | null>;
  removePhoto(photoLocalId: string): Promise<void>;

  /** Sync now: ignores the backoff delay once (BR-27-28). Resolves when this run ends. */
  syncNow(): Promise<void>;

  /** For 27.7 screens. */
  listOutbox(filter?: { status?: OutboxStatus[] }): Promise<OutboxView[]>;
  /**
   * REJECTED / EXPIRED / CONFLICT → DISCARDED with a reason chip. Edit and resubmit (BR-27-31): record the new event
   * first, then `discard(old, reason, { linkedClientEventId: new })`.
   */
  discard(
    clientEventId: string,
    reason: DiscardReason,
    opts?: { linkedClientEventId?: string },
  ): Promise<void>;
  /** Moves a REJECTED item back to PENDING (only for PERMISSION_DENIED / FEATURE_NOT_IN_PLAN, BR-27-31). */
  retry(clientEventId: string): Promise<void>;
}
