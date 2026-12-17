# Module 27 · Guard console (frontend contract, folder `components/gate` + `lib/gate`)

Spec: `Society_Management_Build_Modules/Markdown_for_AI/27_Guard_Console.md` (sections 5, 6, 7.3, 8, 11, 13.2). This README is
the contract between the **base** (branch `tmp/27-base-fe`) and the three parts built on it in parallel:

| Part | Sub-module                    | Branch / worktree        | Builds                                                                                                                                                                                                                                                                                                                |
| ---- | ----------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a    | 27.2 device setup and sign-in | `tmp/27-a-fe` / `fe27-a` | Pairing, Shift Login (language, guard tiles, PIN keypad, first-time OTP + PIN setup, takeover), local PIN verifier, idle Lock + local unlock, Kiosk Help, wake lock, Device Revoked / Not Paired UI, simple End shift                                                                                                 |
| b    | 27.3 offline engine           | `tmp/27-b-fe` / `fe27-b` | the real `GateEngine` (spec 5.3, 5.4, 5.6, 5.9): encrypted `sa_gate`, outbox, direct / batch / lane B, retry, error classes, dependants, age limits, quotas, triggers, Web Lock, Background Sync, bootstrap and cache states, vehicle cache, revoke quarantine, clock jump, media queue, heartbeat, conflict handlers |
| c    | 27.4 Gate Home and visitors   | `tmp/27-c-fe` / `fe27-c` | Gate Home, New Visitor, Approval Waiting, Scan Pass, Blacklist Hit, Inside Now, Approved / Denied / Timed out takeovers                                                                                                                                                                                               |

## What the base provides (do not rebuild it)

| Area            | File                                                            | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Types           | `src/types/gate.ts`                                             | module 17 shapes the console uses (pair, heartbeat, guards, login, PIN, shift end, bootstrap, summary, `EntryDto`, walk-in, entry actions, pass verify / admit, `QrPayload`), the 16 `GateEventType`s with `GateEventPayloads`, lane B types, `OutboxItemType`, `OutboxPayload<T>`, `OUTBOX_ROUTES` (online route + Idempotency-Key per type), `PRIORITY_TYPES`, batch envelope / results / history, `ConsoleConfig`, `CONSOLE_DEFAULTS`                                                                                                                                                                                                                                                          |
| Services        | `src/services/gate/*` (`index.ts`)                              | `gateDevicesService` (pair, heartbeat), `gateShiftService` (guards, login, setPin, end, acknowledgeHandover), `gateConsoleService` (bootstrap, summary, config), `gateVisitorsService`, `gatePassesService`, `gateSyncService` (batch, batches). All go through `lib/gate/api.ts`.                                                                                                                                                                                                                                                                                                                                                                                                                |
| Fetch           | `src/lib/gate/api.ts`                                           | `gateFetch` / `gateApi` / `gateApiList`: credentials `include` (device cookie), CSRF, `X-App-Version`, `Idempotency-Key`, `cache: no-store`, 20 s timeout (`TIMEOUT`, status 0), one `/auth/refresh` on `401 UNAUTHENTICATED`, never redirects. Measures RTT; `Date` header or `serverTimeOf` → clock; < 500 = success, network / timeout / 5xx = failure → connectivity. `gateSignals` (`sessionLost`, `reauthRequired`, `notPaired`, `revoked`, `societyClosed`, `societySuspended`), `signalFor`, `classifyError(status, code, 'batch' \| 'item' \| 'read')` → `RETRY \| RETRY_SOON \| PAUSE \| HOLD \| TERMINAL` (BR-27-29), `retryDelayMs(attempt, retryAfter)` (BR-27-28), `isNetworkError` |
| Clock           | `src/lib/gate/clock.ts`                                         | pure `sampleOf`, `dateHeaderMs` (+500 ms), `serverTimeMs`, `addSample` (5), `bestSample` (smallest RTT), `correctedMs`, `isJump` (> 60 s), `clockTrust` (`GOOD \| DRIFT \| STALE \| JUMP`), `clockBanner`; `ClockService` (`record`, `restore`, `checkJump` every 30 s, `now()`, `nowIso()`, `snapshot()`), singleton `gateClock`                                                                                                                                                                                                                                                                                                                                                                 |
| Connectivity    | `src/lib/gate/connectivity.ts`                                  | pure `connectivityOf` (`ONLINE \| DEGRADED \| OFFLINE \| BLOCKED`), reducers `onSuccess`, `onFailure`, `onOnlineHint`, `onBlocked`, `onUnblocked`, `syncDot`; `ConnectivityService` (`success`, `failure`, `hint`, `block`, `unblock`, `tick`), singleton `gateConnectivity`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Crypto          | `src/lib/gate/crypto.ts`                                        | `generateDataKey` (AES-256-GCM, non-extractable), `sealRecord` / `openRecord` (JSON, AAD `store:key`), `encryptBytes` / `decryptBytes` (media), `pbkdf2`, `pinVerifier`, `checkPin` (100,000 iterations, 32 bytes, 16-byte salt), `sha256Hex`, `offlineHash(salt, value)`, `verifyEd25519`, `verifyPassQr(token, passPublicKey)` → `QrPayload \| false \| null` (null = no Ed25519, check online), `ed25519Supported`, `uuid`, `fromBase64`, `toHex`, `equalBytes`                                                                                                                                                                                                                                |
| Storage         | `src/lib/gate/db.ts`                                            | `GateStore` interface, `openGateDb()` (IndexedDB `sa_gate` v1, `MIGRATIONS`, `migrationSteps`), `memoryGateStore()` (tests / fallback), record types per store, `getMeta` / `setMeta`, `REF_DATASETS`, `REF_CHUNK_SIZE` (500), `refId`, `REFERENCE_STORES`, `GateStoreError`                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Engine contract | `src/lib/gate/engine.types.ts`, `errors.ts`                     | `GateEngine` and every type around it (below); `LocalStorageFullError`, `GateOfflineError`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| State helpers   | `src/lib/gate/state.ts`                                         | `countsOf`, `emptyCounts`, `ageLevel` (48 h / 66 h), `hoursLeft`, `cacheStateOf` (BR-27-14 / 27-20), `initialEngineState`, constants                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Fake engine     | `src/lib/gate/fakeEngine.ts`                                    | `createFakeEngine({ online, respond, cache, state, now })` → `GateEngine & { fake }` (`items`, `photos`, `session`, `setOnline`, `setState`, `setCache`, `setRespond`, `emit`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Engine choice   | `src/lib/gate/engineFactory.ts`                                 | `createEngine()`: today the INTERIM online-only engine (fake engine + real online routes through `routeOf(type, targetId)`); part b swaps the body                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Session         | `src/lib/gate/sessionState.ts`                                  | spec 6.4 reducer `sessionReducer`, `SessionEvent`s, `routeFor(phase)`, `actingGuard`, `createSessionStore`, `bootSession` (BR-27-2 probe)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| React           | `src/lib/gate/GateProvider.tsx`                                 | `GateProvider` and hooks (below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Takeovers       | `src/lib/gate/takeover.ts`                                      | `Takeover`, `TakeoverKind`, `TAKEOVER_LOOK`, `createTakeoverStore`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Banners         | `src/lib/gate/banners.ts`                                       | `bannersFor(input)` in the spec 11.1 order                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Device          | `src/lib/gate/device.ts`                                        | `useBattery`, `gateUpdate` / `useUpdateAvailable`, `useCorrectedNow`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Theme           | `src/lib/gate/theme.ts`, `src/app/(gate)/gate.css`              | `GateTheme` (`HIGH_CONTRAST` default, `AUTO`, `DAY`, `NIGHT`), `TextSize`, `resolveTheme`, `localMinutes`, `rootFontPercent`, `TILE_COLUMNS`, `gatePrefs`, `useGatePrefs`; CSS variables `--g-*` and classes `g-btn`, `g-btn-primary`, `g-tile`, `g-grid` (`--g-cols`), `g-chip`, `g-tone-{ok,amber,red,blue,muted}`, `g-dot`                                                                                                                                                                                                                                                                                                                                                                     |
| Version         | `src/lib/gate/version.ts`                                       | `GATE_APP_VERSION` (`NEXT_PUBLIC_GATE_APP_VERSION`, default `1.0.0`), `compareVersions`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Shell           | `src/components/gate/shell/*`                                   | `GateShell` (provider + frame), `StatusStrip`, `BannerStack`, `TakeoverLayer`, `BootSplash`, `PlaceholderScreen`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Auth slots      | `src/components/gate/auth/index.tsx`                            | placeholders `PairingScreen`, `ShiftLoginScreen`, `LockScreen`, `DeviceRevokedScreen`, `SessionEffects` (part a replaces them)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Layout          | `src/app/(gate)/layout.tsx`                                     | `<GateShell>` instead of `AppGate app="GATE"`, `manifest: /gate.webmanifest`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| PWA             | `public/gate.webmanifest`, `public/sw.js`, `public/sw-rules.js` | fullscreen manifest; gate shell precache, offline navigation → cached shell, no API cache for the console, Background Sync `sa-gate-sync` → `postMessage({ type: 'GATE_SYNC', tag })` to the open tabs                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Proxy           | `src/proxy.ts`                                                  | `gate.` host: `/` is the console (`/gate`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| i18n            | `messages/*.json`                                               | `gate.*` keys (strip, sync, net, clock, battery, banners, takeovers, placeholders, queue / error texts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## The engine interface (`src/lib/gate/engine.types.ts`)

```ts
interface GateEngine {
  init(): Promise<void>;                                  // opens sa_gate, restores clock and counters; idempotent
  setSession(s: EngineSession | null): void;              // { deviceId, societyId, userId | null, localActorUserId? }
  stop(): void;
  savePairing(facts: DeviceFacts): Promise<{ wiped }>;    // after POST /gate/devices/pair (BR-27-2, BR-27-20)
  db(): Promise<GateStore>;                               // same database the engine uses
  dataKey(): Promise<CryptoKey | null>;                   // sa_gate_key (non-extractable)

  recordEvent<T extends OutboxItemType>(type: T, payload: OutboxPayload<T>, opts?: RecordOptions)
    : Promise<RecordResult<T>>;                           // OUTBOX FIRST → { clientEventId, seq, deviceRecordedAt, status, response?, error? }
  sendDirect<T extends GateEventType>(type, payload, opts?): Promise<DirectResponse<T>>; // never queued

  getState(): EngineState; subscribe(fn): () => void;     // useSyncExternalStore
  on(event, handler): () => void;                         // revoked | notPaired | sessionLost | itemSettled | cacheUpdated

  getCache(): GateCacheReader;                            // units, gates, passes, revokedPassIds, blacklist, insideNow,
                                                          // guards, config, settings, device, markPassUsed
  refreshCache(opts?: { full?: boolean }): Promise<void>;

  addPhoto(blob, { purpose? }): Promise<string>;          // photoLocalId (media-first, BR-27-54)
  getPhoto(id): Promise<Blob | null>; removePhoto(id): Promise<void>;

  syncNow(): Promise<void>;                               // ignores backoff once
  listOutbox(filter?): Promise<OutboxView[]>; discard(id, reason): Promise<void>; retry(id): Promise<void>;
}
```

Semantics every implementation keeps:

- **`recordEvent`** writes the item (status PENDING, `seq` from `meta.seqCounter` in the same transaction) BEFORE any network call
  (BR-27-21). `clientEventId` (UUID v4, or `opts.clientEventId`) and `deviceRecordedAt` (corrected time) are made once and copied into
  the payload for lane A types (lane B: only when the payload has those keys). `opts.targetId` fills `:id` of the route;
  `opts.targetClientEventId` points at an earlier create (BR-27-23); `opts.photoLocalId` makes the engine upload first and write
  `photoFileId` into the payload (BR-27-54); `opts.recordedByUserId` is relief attribution (BR-27-37). Result `status`:
  `APPLIED` / `CONFLICT` (sent directly, `response` = route data: `WalkInResult` for `VISITOR_ENTRY_CREATE`, `PassAdmitResult` for
  `PASS_ADMIT`, `EntryDto` for entry actions), `PENDING` / `HELD` (show `t('gate.queue.saved')`), `REJECTED` (`error.code`, translate
  it; never show server text). Throws `LocalStorageFullError` only when nothing was stored (never for SOS).
- **Direct send** (BR-27-24): only when ONLINE and no older item is PENDING / SENDING / HELD; SOS types (`PRIORITY_TYPES`) always go
  first. `opts.direct: false` forces the queue.
- **`sendDirect`** is for a walk-in with `admitMode: 'REQUEST_APPROVAL'` (BR-27-25): online only, `Idempotency-Key` =
  `clientEventId`; throws `GateOfflineError` when the server cannot be reached (then offer Phone Approved / Guard Decision through
  `recordEvent`), `ApiError` for a refusal.
- **`EngineState`**: `ready`, `counts` (`pending`, `sending`, `held`, `conflict`, `rejected`, `expired`, `queued`, `failed`),
  `oldestQueuedAt`, `oldestAgeMs`, `ageLevel` (`OK \| AMBER \| RED`), `connectivity`, `blocked`, `clock { trust, offsetMs,
measuredAt }`, `cache { state: EMPTY \| FRESH \| EXPIRED \| WIPED \| LOCKED, lastBootstrapAt, vehiclesAt }`, `syncing`,
  `lastSyncAt`, `storage { outboxPct, mediaPct, lowDisk }`. A new object on every change.
- **Cache readers** return what is stored even when EXPIRED; screens lock pass checks, blacklist, Inside Now and lookups unless
  `state.cache.state === 'FRESH'` (BR-27-14). `markPassUsed(passId, localDate)` after an offline admit (BR-27-47).
- **`discard(id, reason, { linkedClientEventId? })`** (part b): the third argument is the edit-and-resubmit link (BR-27-31).
  `OutboxView` also carries `targetId`, `targetClientEventId` and `errorDetail { requestId, fields, discardReason,
linkedClientEventId }`; `sendDirect` accepts `photoLocalId` (uploaded first, sent as `photoFileId`).
- **Events**: `revoked` (stores wiped, quarantine done), `notPaired`, `sessionLost`, `itemSettled { clientEventId, type, status,
code }`, `cacheUpdated`. The provider turns the first three into session events.

## Hooks (`src/lib/gate/GateProvider.tsx`)

| Hook               | Returns                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------ |
| `useGateEngine()`  | the `GateEngine` (stable)                                                                              |
| `useEngineState()` | `EngineState`, re-renders on change                                                                    |
| `useGateSession()` | `{ phase, device, guard, localActor, acting, preselectUserId, notPairedSince, offlineBoot, dispatch }` |
| `useGate()`        | `{ engine, state, session, sessionStore }`                                                             |
| `useTakeover()`    | `{ current, show(takeover), clear() }`                                                                 |

Session events (dispatch them, do not add phases): `PAIRED { device }`, `NOT_PAIRED { at }`, `REVOKED`, `PAIR_AGAIN`,
`SIGNED_IN { guard }`, `LOCAL_ACTOR { actor }`, `LOCK`, `UNLOCK`, `SESSION_LOST`, `SIGNED_OUT { preselectUserId? }`,
`OFFLINE_BOOT { offline }`. Router: `BOOT` → splash, `UNPAIRED` → `PairingScreen`, `REVOKED` → `DeviceRevokedScreen`,
`LOGGED_OUT` → `ShiftLoginScreen`, `LOCKED` → `LockScreen` over the still-mounted page, `UNLOCKED` → the route's page.
The provider also: runs `bootSession` (guards probe, `/auth/me`, `engine.getCache().device()`), maps `gateSignals` and engine
events to the session, calls `engine.setSession` on every change, loads `/auth/me` once a guard is signed in (permission
hooks), and points the shared `apiClient` redirect at `SESSION_LOST` (old gate pages never leave for `/login`).

Takeover: `show({ kind: 'APPROVED' })` uses the standard card (`TAKEOVER_LOOK`: tone, icon, default title, Approved closes after
3 s); `titleKey`, `textKey`, `values`, `autoCloseMs`, `assertive`, `onClose`, or `render: close => <YourScreen/>` for own content.

## Local storage: `sa_gate` v1 stores and record shapes (`db.ts`)

Encrypted parts are `Sealed = { iv: Uint8Array(12), ct: ArrayBuffer }` made with `sealRecord(key, store, recordKey, value)`
(AAD `store:recordKey`); encrypt BEFORE `db.write()` (an IndexedDB transaction commits when you await anything else).

| Store        | Key                    | Indexes                                           | Record (plain fields + `sealed`)                                                                                                                                                                                                                                                                                                                            |
| ------------ | ---------------------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `meta`       | `key`                  |                                                   | `{ key, value }`, keys of `MetaValues` (`deviceId`, `societyId`, `societyName`, `timezone`, `gateId`, `gateName`, `passPublicKey`, `offlineSalt`, `lastBootstrapAt`, `vehiclesSince`, `vehiclesFullAt`, `clockOffsetMs`, `clockMeasuredAt`, `seqCounter`, `language`, `theme`, `textSize`, `settingsVersion`, `schemaVersion`, `lastConfig`, `notPairedAt`) |
| `keys`       | `id`                   |                                                   | `{ id: 'sa_gate_key' \| 'quarantine_wrap', key: CryptoKey, createdAt, expiresAt? }`                                                                                                                                                                                                                                                                         |
| `ref`        | `id` = `dataset:chunk` | `dataset`                                         | `{ id, dataset, chunk, count, updatedAt, sealed }` (sealed = JSON array of ≤ 500 records; datasets `REF_DATASETS`)                                                                                                                                                                                                                                          |
| `outbox`     | `seq`                  | unique `clientEventId`, `status`, `nextAttemptAt` | `OutboxRecord` (`seq`, `clientEventId`, `lane`, `type`, `status`, `priority`, `attempts`, `nextAttemptAt`, `deviceRecordedAt`, `recordedByUserId`, `targetClientEventId`, `targetId`, `batchId`, `resultEntityId`, `resultCode`, `timeSuspect`, `photoLocalId`, `createdAt`, `updatedAt`) + sealed `OutboxSecret { payload, route, errorDetail? }`          |
| `batches`    | `clientBatchId`        | `status`                                          | `{ clientBatchId, eventSeqs, status: SENT \| CONFIRMED, attempts, sentAt, confirmedAt? }`                                                                                                                                                                                                                                                                   |
| `media`      | `id` (UUID)            | `ownerClientEventId`, `status`                    | `{ id, ownerClientEventId, purpose, mime, sizeBytes, status: QUEUED \| UPLOADING \| UPLOADED \| LINKED \| DROPPED, fileId, attempts, createdAt, sealed (bytes) }`                                                                                                                                                                                           |
| `drafts`     | `screen`               |                                                   | `{ screen, updatedAt, sealed }`                                                                                                                                                                                                                                                                                                                             |
| `guards`     | `userId`               |                                                   | `{ userId, name, hasPin, validUntil, failedCount, lockedUntil, sealed? }` (sealed = `{ salt, verifier, iterations, createdAt }`)                                                                                                                                                                                                                            |
| `logbook`    | `id`                   | `at`                                              | `{ id, at, kind, sealed }`                                                                                                                                                                                                                                                                                                                                  |
| `quarantine` | `seq`                  |                                                   | `{ seq, type, clientEventId, quarantinedAt, sealed }`                                                                                                                                                                                                                                                                                                       |

Decrypted `ref` record shapes use the API field names (spec 7.3 table): `units` = `BootstrapUnit`, `passes` = `CachedPass`
(bootstrap pass + `entriesUsedLocal`, `lastUsedDateLocal`), `revoked` = `{ passId }`, `blacklist` = `BootstrapBlacklistItem`,
`insideNow` = `InsideNowItem`, `gates`, `settings` = `GateVisitorSettings`.

## Where each part works (no conflicts)

| Part     | Owns (create and edit freely)                                                                                                                                                                                                                                                                                                                                                                               | May touch in shared files (additive only)                                                                                                                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| a (27.2) | `src/components/gate/auth/*` (replace the placeholders in `auth/index.tsx`: `PairingScreen`, `ShiftLoginScreen`, `LockScreen`, `DeviceRevokedScreen`, `SessionEffects`; keep the export names), `src/lib/gate/session/*` (pairing flow, login, OTP + PIN setup, PIN verifier on `engine.db()` / `engine.dataKey()` in the `guards` store, idle lock timer, wake lock, kiosk / fullscreen checks, end shift) | `messages/*.json` (`gate.auth.*`, `gate.pair.*`, `gate.login.*`, `gate.lockScreen.*`, `gate.kiosk.*`, `gate.endShift.*`)                                                                                                                               |
| b (27.3) | `src/lib/gate/engine/*` (the real `GateEngine`, its tests)                                                                                                                                                                                                                                                                                                                                                  | `src/lib/gate/engineFactory.ts` (body of `createEngine()` only), `messages/*.json` (`gate.engine.*`, `gate.code.*` for code → text), `src/services/gate/*.service.ts` (add calls, e.g. vehicles cache, files upload; never change existing signatures) |
| c (27.4) | `src/components/gate/home/*`, `src/components/gate/visitors/*`, `src/components/gate/pass/*`, new routes under `src/app/(gate)/gate/*` for its screens (`visitors/new`, `visitors/[id]`, `pass`, `inside`), and `src/app/(gate)/gate/page.tsx` (Gate Home)                                                                                                                                                  | `messages/*.json` (`gate.home.*`, `gate.visitor.*`, `gate.pass.*`, `gate.inside.*`, `gate.blacklist.*`)                                                                                                                                                |

Rules for every part:

- Do not edit base files except the rows above. If the contract misses something, add it in your own folder and report it; the
  merge step folds it into the base. Never rename a base export.
- Screens get data and write through `useGateEngine()`; never call `fetch` directly; use `src/services/gate/*` for reads that are
  not in the engine (summary, entry detail polling, pass verify).
- Strings: `t('gate.<your namespace>.*')` in all 4 `messages/*.json` (en full; hi, mr, gu machine-written). Western digits.
  To keep the JSON merges clean, insert your block at your own anchor in every file: part a right after `"gate.lock.text"`,
  part b right after `"gate.queue.saved"`, part c at the end (after `"gate.error.requestId"`).
- Layout: `g-btn` (48 px), `g-btn-primary` (72 / 56 px), `g-tile` (160 × 140), `g-grid` with `--g-cols`; colours only through
  `var(--g-*)` and `g-tone-*`; status = icon + word, never colour alone. Test at 1024 × 768 and 390 × 844.
- Tests: screen tests render inside `<GateShell engine={createFakeEngine(...)} session={store} boot={false}>` (see
  `shell/GateShell.test.tsx`) or `<GateProvider …>` directly.
- Before b lands, `createEngine()` is the interim online-only engine: c's screens work online against the real API; offline items stay
  PENDING in memory. Write c's tests against the fake engine, not the interim one.

### Known gaps the base leaves to the parts

- Part a: `SessionEffects` (exported from `auth/index.tsx`, mounted by the shell in every phase) is where the idle-lock timer, wake
  lock and fullscreen checks live. The strip stays visible above the Lock screen; `LockScreen` itself must show the SOS tile
  (BR-27-8). The heartbeat belongs to the engine (part b).
- Part b: `GATE_SYNC` messages from the service worker (`navigator.serviceWorker` `message` event) must start a sync run; register
  the `sa-gate-sync` tag after every outbox insert. Feed `gateClock` / `gateConnectivity` state into `EngineState` (the interim
  engine shows how), run `gateClock.checkJump()` every 30 s and `gateConnectivity.tick()` while visible. Setting
  `gateUpdate.set(true)` for a waiting worker is 27.8.
- Part c: tiles of 27.5-27.8 link to the existing pages (`/gate/vehicles`, `/gate/amenities`, `/gate/emergency`, `/gate/staff`,
  `/gate/issues`, `/gate/parking/*`) or show "Coming soon"; hide a tile when `config.features` or the permission says no.

## Part b: the real engine (`src/lib/gate/engine/*`, 27.3)

`createEngine()` returns `createGateEngine()` (`engine/engine.ts`). Files: `core.ts` (outbox rows, seq, mutex), `sync.ts` (the
loop), `refCache.ts` (bootstrap, vehicles, staff cards, readers), `media.ts` (photo queue), `pure.ts` (rules without I/O),
`env.ts` (window, service worker, Web Locks, storage), `net.ts` (server calls), `engine.testkit.ts` (fake server + harness).

- Sync order per run: expire (72 h) → stored SENT batches (same `clientBatchId`) → priority lane (SOS) → queue by `seq`: lane A
  batches (≤ `limits.batchEvents`, ≤ 256 KB, media uploaded first), lane B one by one with `Idempotency-Key = clientEventId`.
  A `400` splits the batch into single events. Backoff 2 … 256 s, 300 s, ±20 %, `Retry-After`; `409 REQUEST_IN_PROGRESS`
  1 s, `BATCH_IN_PROGRESS` 5 s; `423 SOCIETY_SUSPENDED` HELD 5 min; pause class → HELD + BLOCKED (released on sign-in,
  re-pair, plan back). Single flight per tab plus `navigator.locks` `sa-gate-sync` (`ifAvailable`).
- Triggers: insert (and `sa-gate-sync` Background Sync registration), `online`, visible, backoff timer, `syncNow`, heartbeat
  after failures, SW `GATE_SYNC`, connectivity back to ONLINE. Timers: jump 30 s, tick 10 s, housekeeping 60 s, heartbeat 60 s,
  bootstrap 300 s, config 600 s (and with every bootstrap), vehicles 900 s, storage estimate 600 s.
- 5.9 handlers: decision race → fetch the entry → SUPERSEDED (`RESIDENT_ALREADY_APPROVED`, queues the check-in with the original
  time) or REJECTED `ENTERED_AFTER_DENIED`; `EXIT_DUPLICATE` → CONFLICT; `OFFLINE_EVENT_TOO_OLD` → EXPIRED. `incidentOffer(view)`
  gives the one-tap `INCIDENT_CREATE` body; `codeMessageKey(code)` the `gate.code.*` text.
- Extra (not in the contract, on `RealGateEngine`): `realtime(name, data?)` for spec 8.10 events (no socket client yet),
  `refreshVehicles()`, `quarantineCount()`, `busy()`; `getCache()` adds `vehicles()`, `staffCards()`, `rememberStaffCard()`,
  `markStaffStale()`, `saveGuardTiles()`.
- `recordedByUserId` defaults to `session.localActorUserId` when it differs from the session user. The engine never writes the
  `guards` store (part a); it is cleared on revoke and when the cache becomes WIPED.
- Not done: quarantine recovery (`recoveredFromQuarantine` with PIN confirm), `ALREADY_INSIDE` → SUPERSEDED (needs the open
  visit time), a real socket client.

## Integration fixes after the 27.1-27.4 browser test

- **Photo upload** (`engine/net.ts` `upload`): module 01 flow `POST /files/upload-url` first; on 404 / 405 the engine falls back
  (for the tab's life) to the backend's development upload `POST /dev/files?societyId=&ownerUserId=&name=&purpose=` with the raw
  JPEG bytes; the owner is the session guard (`Core.uploader()`). Other modules keep `lib/devFileUploader.ts` unchanged.
- **Upload failures**: network, 5xx, 408, 429 keep the item and its photo queued (no time limit). A refusal (other 4xx) sends a
  lane A item through the batch without the photo (`RecordResult.photoDropped`); `sendDirect` throws `GatePhotoUploadError`
  (`PHOTO_UPLOAD_FAILED`, "The photo could not be sent…") or `GateOfflineError`. A photo is never deleted before its item is
  APPLIED; a REJECTED item keeps it for Edit and resubmit; ownerless photos are removed after 1 hour (`DRAFT_MEDIA_MS`).
- **Service worker**: `GateShell` registers `/sw.js` (scope `/`, `lib/gate/swRegister.ts`) and posts `GATE_WARM` with the files
  the tab loaded; the worker caches same-origin chunks and console pages (`gateWarmList`) and serves the cached page, else `/`
  then `/gate` (`gateShellUrls`) for an offline console navigation. `useGateNavigate()` does not move when offline without a
  controlling worker.
- **Across reloads** (`session/persist.ts`, meta `lockedFor`, `language`, `guardLanguages`, `reliefUserId`): the Lock screen
  and its 15-minute lockout, the language per guard, and the relief guard preselect survive a reload.
- **Cache**: the `revoked` dataset keeps `{ passId, codeHashOffline }` (`GateCacheReader.revokedPasses?()`), so an offline check
  of a cancelled pass says "cancelled".

## 27.5 Daily work (`src/components/gate/daily/*`, branch `tmp/27-5-fe`)

Backend contract: gate-console README section 9. Reads and online-only calls are in `src/services/gate/daily.service.ts`
(`gateDailyService`); queued writes go through the engine (`recordEvent`).

- **Frame** (`DailyScreen`): "← Home" (`HomeButton`), title, hidden text when the plan feature or the permission is off.
  `useCachedList(name, fetch)` keeps a sealed copy of each list in `drafts` (`__daily:<name>`; wiped with the other
  reference data) for offline reading: notices, moves, renovations, amenityToday, deliveries, keysOut, issueCategories,
  buildingNodes, couriers, guestSlots.
- **Delivery** (`/gate/deliveries`): `DELIVERY_RECEIVE` / `DELIVERY_COLLECT` (4-digit code, checked at replay offline,
  BR-27-53) / `DELIVERY_RETURN`, `targetClientEventId` for parcels received offline.
- **Staff and help** (`/gate/staff`): search online, QR / passcode lookup, cached cards offline; IN / OUT as lane B
  `STAFF_ENTRY`. Engine: a replayed IN answered `ALREADY_INSIDE` becomes SUPERSEDED `STAFF_ALREADY_INSIDE` when the open
  visit began at or before it (text `gate.code.STAFF_ALREADY_INSIDE`).
- **Vehicle lookup** (`/gate/vehicles`): the engine's vehicle cache (`engineCache.ts`), outdated after 24 h, locked when the
  cache is not FRESH.
- **Building issue** (`/gate/issues`): category, location (this gate = `device.gateId`, a tower, or the 12-character
  sticker code), urgency, photo (`fileIds`); lane B `BUILDING_ISSUE`. A tower sends its BUILDING **location node** id
  (`GET /locations`, readable with `gate.building_issues.create`, map cached as `buildingNodes`); a tower whose node is
  not known is not offered (building ids are not node ids).
- **Moves and renovations** (`/gate/moves`), **Amenity check-in** (`/gate/amenities`), **Guest parking**
  (`/gate/parking/guests`): start / complete, check-in and guest check-in are online only. Their Idempotency-Key comes from
  `useActionKey()` (`actionKey.ts`): made when the guard confirms, reused on every retry of the same route + body, new only
  when the body changes or after success (the BE frees the key of a failed request). A 423 is shown, never queued.
  Guest check-out is lane B `GUEST_PARKING_CHECK_OUT`; guest parking at walk-in / pass admit travels in the entry payload.
- **Keys and cards** (`/gate/keys`, tile needs `gate.visitors.view`): `KEY_ISSUE` / `KEY_RETURN`; the Give a key tab and
  the Key back button need `gate.visitors.edit`. Card lookup online only.
- **Notices** (`/gate/notices`): last 20, pinned first, sealed copy offline.

## 27.5 + 27.6 integration (`tmp/27-56-int-fe`)

- **Navigation offline** (`lib/gate/navigation.ts`, `shell/GateLink.tsx`): every Home tile, "← Home" (`HomeButton`), the
  roll-call banner link, the Vehicle → report link and the staff gate links are `GateLink`: `next/link` while online; when
  offline the click is taken over (`offlineLinkClick`): full page load through the service worker, or stay without one.
  Programmatic moves use `useGateNavigate()`. "Offline" = `navigator.onLine === false`, or the connectivity service's
  probes failing 3 times in a row (wifi without internet). Patrol, Incident and Roll-call now have "← Home" too.
- **Service worker** (`sw-rules.js` `GATE_ROUTES`, `gateAssetsIn`, `gateCacheKeys`): `GATE_WARM` also caches every
  console screen and the `/_next/static/...` files its HTML names; an offline navigation matches the cached page with
  `ignoreSearch` (`/gate/emergency?broadcast=2` opens the roll-call page), then the shell.
- **Emergency banner offline**: the last `GET /gate/emergency-broadcasts/active` answer is sealed in `drafts`
  (`__daily:broadcasts`); with a guard signed in but no server session (offline reload) the banner shows it until the
  server answers otherwise.
- **Edit and resubmit** (`lib/gate/resubmit.ts`, `useResubmit()`): a send for the same slot after a REJECTED one
  discards the old item (MISTAKE, linked to the new one), BR-27-31.

## 27.6 Safety (`src/components/gate/safety/*`, branch `tmp/27-6-fe`)

Backend contract: gate-console README section 10. Reads and online-only writes are in `src/services/gate/safety.service.ts`
(`gateSafetyService`); everything else goes through the engine.

- **Safety layer** (`SafetyLayer`, mounted by `BannerStack` in the first slot, `enabled` = the guard's server session as the old
  module 16 banner had it): `EmergencyBanner` + `SosWatcher`. Polling (`usePoll`: only ONLINE / DEGRADED and visible, one call at a
  time): SOS 10 s (5 s while an SOS is on screen), broadcasts 15 s, roll-call 10 s, patrol rounds 300 s.
- **SOS** (`SosWatcher`, `SosCard`, `sosState.ts`): a RAISED alert (not acknowledged, raised or closed here) is a red full-screen
  `alertdialog` at `z-[70]` (over the takeover layer and the Lock screen); on the Lock screen only "Unlock to respond". Alarm
  (`alarm.ts`): generated Web Audio siren (the shift-login `gateAudioContext()` or a new one), loops, Silence, re-sounds every 30 s
  while RAISED, vibrates `[600, 300, 600]`, "Sound is blocked. Tap here."; flash honours reduced motion. `safetyEnv.alarm` is
  replaced in tests. Acknowledge = `SlideToConfirm` (slide, hold 1.5 s, keys, TalkBack click) → `SOS_ACK` (`targetId`); responder
  status online only for `acknowledgedByUserId`; resolve → `SOS_RESOLVE`. `EmergencyProfile` is memory only (gone on close, resolve,
  lock). `sosBus`: the 27.4 tile marks its own online SOS (no alarm) and asks for a refetch; the SOS Offline screen can close a
  queued SOS (`SosOfflineClose`, `targetClientEventId`).
- **Roll-call** (`/gate/emergency?broadcast=<id>`, `RollCallScreen`): flats by tower and floor, masked contacts, Safe / Need help (5+
  characters) as lane B `EMERGENCY_RESPONSE` (new outbox type, `targetId` = broadcast; refused while OFFLINE).
- **Patrol** (`/gate/patrol`): rounds sealed in `drafts` `safety.patrol` with token → checkpoint id learned from applied scans;
  `CheckpointScan` (QR `BarcodeDetector`, `NDEFReader`, typed code; `markGateActivity()` every 5 s); `PATROL_SCAN` with the first
  evidence photo as `photoLocalId`.
- **Incident** (`/gate/incident`): `INCIDENT_CREATE`, photos 2-5 as `RecordOptions.morePhotoLocalIds` (engine: uploaded before the
  item, added to `fileIds`). `IncidentOfferButton({ view })` (for the 27.7 Failure Queue) puts `incidentOffer(view)` in
  `incidentDraft` and opens the form prefilled.
- Engine additions: `isDoneConflict` includes `SOS_ALREADY_ACKNOWLEDGED` (a replayed ack is CONFLICT = done, text
  `gate.code.SOS_ALREADY_ACKNOWLEDGED`). Texts: `gate.safety.*`.

## 27.7 Shift records and sync screens (`src/components/gate/records/*`, `src/lib/gate/records/*`, branch `tmp/27-7-fe`)

Backend contract: gate-console README section 11. Texts: `gate.records.*` (4 languages); admin texts are English.

- **Logbook** (`/gate/logbook`, `LogbookScreen`): `GET /gate/visitors/entries` with all 8 statuses, 20 a page, `from` /
  `to` of the chosen society day, `q`; merged (`mergeLogbook`, `lib/gate/records/logbook.ts`) with this tablet's events
  (outbox + 7-day copies in the `logbook` store: `clientEventId` → sealed `LocalLogEntry`, `entry:<id>` → sealed server
  row). A local visitor event the server already lists (APPLIED / CONFLICT / SUPERSEDED on a listed entry) is dropped.
  Offline: local part + stored pages with "may be outdated". `useLogbookKeeper()` (mounted by `StatusStrip`) copies
  outbox items into the store on start and 5 s after items settle.
- **Shift Handover** (`/gate/handover`): `EndShiftForm` (exported from `auth/EndShiftButton.tsx`, also inside the
  End shift dialog) adds "hand over to" (`GET /gate/shift/guards`, cached tiles offline; empty = any guard) and the
  volume check (BR-27-58); Shift Login then preselects the chosen guard. `shiftSignIn` hands every login answer to
  `handoverInbox.capture` (`lib/gate/records/handoverInbox.ts`): `pendingHandover` is kept in memory and sealed in
  `drafts` `__records:handover` until acknowledged, refused (409 / 404 / 403: hidden) or 12 hours old.
  `HandoverInboxCard` (Gate Home and this screen) shows it to that guard only. `ReliefHandoverCard`: the relief guard
  of an offline shift change reads the stored `SHIFT_END` note and checklist.
- **Sync Status** (`/gate/sync`): counts per state, oldest age, last sync, connectivity, clock trust and offset, data
  ages (reference, vehicles, history), conflict list, `GET /gate/sync/batches` (sealed copy `__records:batches`),
  Sync now. The strip sync chip is a link (UNLOCKED only): Failure Queue when `counts.failed > 0`, else Sync Status.
- **Failure Queue** (`/gate/sync/failed`): REJECTED + EXPIRED, then CONFLICT. Actions per `failureActions`
  (`lib/gate/records/failures.ts`): Retry (PERMISSION_DENIED / FEATURE_NOT_IN_PLAN after "ask your supervisor"),
  Edit and resend (create types with a fixable code; see "27.7 + 27.8 integration" below for the prefilled screens),
  Discard with a reason chip, `IncidentOfferButton`, paper register (print / share as text,
  masked mobiles) for EXPIRED.
- **Admin** (`components/security/SyncHealthTab.tsx`, `ConsoleSettingsTab.tsx`, `services/securitySync.service.ts`):
  Security tabs `sync` and `console` (area guards). `?tab=sync&batchId=<id>` opens the drawer.

## 27.8 Device behaviour, languages and quality (`src/components/gate/device/*`, `src/lib/gate/behaviour/*`, branch `tmp/27-8-fe`)

Backend contract: gate-console README section 11.5 (`GET /gate/console/config` `settings`, `app`). Texts: `gate.device.*` (4 languages).

- **Settings** (`/gate/settings`, More tile): language (saved per guard on this tablet by `session/persist.ts`), theme (High
  contrast default, Auto 06:30-18:30 society time, Day, Night), text size (Normal / Large / Extra large, 4 → 2 → 1 columns),
  test sound (generated tone; "Sound is blocked" when the audio context stays suspended; the volume cannot be read), voice
  prompts (`speechSynthesis`, off by default, only when the language has a voice), animations state, permissions
  (`KioskChecklist` with "Fix"), this tablet (name, society, gate, `GATE_APP_VERSION`, last sync, storage estimate, outbox /
  media quota, persisted storage), About (running / newest version, Update now, Check for updates). Theme, text size and
  voice are kept for the tablet (`gatePrefs`, `localStorage` `sa_gate_prefs`, new field `voice`).
- **Emergency Contacts** (`/gate/emergency-contacts`, More tile): 112, 100, 101, 108 and `settings.emergencyContacts` from
  the engine's cached config, `tel:` buttons, offline note. The SOS Offline screen keeps its own list (27.4).
- **Updates** (`behaviour/update.ts`, `device/DeviceEffects.tsx`, mounted by `GateShell`): `public/sw.js` install no
  longer calls `skipWaiting()` while a console tab is open (same as a resident tab); the page sees the waiting worker
  (`watchServiceWorkerUpdates` → `gateUpdate`) and `applyUpdate` posts `SKIP_WAITING`, then reloads on
  `controllerchange` (4 s fallback). Applied by itself only on Gate Home, UNLOCKED, ONLINE, `counts.queued === 0`, no
  takeover and no `alertdialog` (`canApplySoftUpdate`); Update now in Settings at any time. `updateStatus`: running <
  `minAppVersion` → blocking Update Required card (SOS tile inside, z-60, under the SOS alert) and the waiting version
  is applied as soon as no takeover is open; running < `latestAppVersion` or a waiting worker → blue banner, and the
  browser is asked to look for the new worker (`registration.update()`). The one version constant stays
  `GATE_APP_VERSION` (`NEXT_PUBLIC_GATE_APP_VERSION`, default `1.0.0`).
- **Power and storage** (`behaviour/power.ts`): `batteryLevel` (LOW < 20 %, CRITICAL < 10 %, not while charging; banners
  were already in `bannersFor`), `motionState` (system reduce motion or CRITICAL battery → `data-gate-motion="off"` on the
  shell root, CSS already there), `storageWarning` → new banner `storage` (red "Storage full" at 100 % of the outbox or
  media quota, amber at 80 %, amber below 50 MB free). Wake lock (`session/wakeLock.ts`, re-requested on
  visibility), fullscreen / kiosk (`SessionEffects`), `navigator.storage.persist()` (pairing and engine start) and the
  10-minute estimate (engine) were already built.
- **Sound** (`behaviour/sound.ts`): tones `approved`, `denied`, `alert` (generated, nothing to precache); the takeover
  layer plays them for Approved, Denied, Timed out and Blacklist and speaks the title when voice prompts are on.
- **Accessibility** (`device/a11y.test.tsx`): every button, link and field of Gate Home, Settings, Emergency Contacts,
  Sync Status and Failure Queue has an accessible name; the strip status and banners are live regions; theme contrast
  from `gate.css` (AA 4.5:1 Day / Night, AAA 7:1 High contrast). New `--g-bad-solid` (white text on SOS red reached only
  2.3:1 in Night) used by the SOS quick button and the pairing "start over" button.
- **Not verified here**: the BR-27-64 budgets (first screen ≤ 250 KB gzip, route chunks ≤ 80 KB, QR ≤ 120 KB, cold start,
  INP, IndexedDB timings, heap) need a `next build` and the reference device; QR decoding is already a lazy chunk in all
  three scanners. TalkBack, focus order at 200 % text and real 48 px sizes need a device pass (T27-42, T27-43). Self-hosted
  Noto fonts (BR-27-55) and Workbox's versioned precache manifest (BR-27-66) are not built.

## 27.7 + 27.8 integration (`tmp/27-78-int-fe`)

- **Edit and resubmit** (BR-27-31): the Failure Queue opens the original screen prefilled where it has one
  (`RESEND_SCREENS` / `resendHref` in `lib/gate/records/failures.ts`: New visitor `/gate/visitors/new`, Parcels
  `/gate/deliveries` (Receive tab), Building issue `/gate/issues`, each `?resend=<clientEventId>`, a `GateLink`, so it
  works offline through `ignoreSearch`). The screen reads the REJECTED item with `useResendSource(type)`
  (`components/gate/records/useResendSource.tsx`; the query is read in a small Suspense child so the page stays
  prerendered), shows `ResendNote`, and saves through `useResubmit().record(type, body, { ...resendOptions(source) })`.
  A flat, category or tower that is gone stays empty for the guard to choose; the photo is taken again. Other create
  types keep the inline form (flat and text fields), also through `useResubmit`. Either way the old item is DISCARDED
  (MISTAKE, `linkedClientEventId` = the new item), also when the corrected event is refused again.
- **Original time kept** (BR-27-22 "never changed", 5.9 "a new id and the original `deviceRecordedAt`"): new
  `RecordOptions.deviceRecordedAt`; a resend is a new event with a new `clientEventId` and the refused item's time, so
  the entry keeps the time it happened and the 72-hour limit (BR-27-30) still counts from it. `editedPayload` keeps the
  `clientEventId` / `deviceRecordedAt` keys (blank, filled by the engine) where the route body had them.
- **Updates keep the outbox** (BR-27-66): `applyUpdate({ settle })` waits (at most 3 s, `settleEngine`) for the engine's
  send in flight before `SKIP_WAITING`; the outbox is in IndexedDB (migrations never drop it), and an item left SENDING
  goes back to PENDING when the engine opens again (`behaviour/update.engine.test.ts`: queued and cut sends survive
  the reload and are applied once).
- **Service worker**: `GATE_ROUTES` now also has `/gate/logbook`, `/gate/handover`, `/gate/sync`, `/gate/sync/failed`,
  `/gate/settings` and `/gate/emergency-contacts`. Install waits while a console tab is open (27.8) next to the B4
  pre-cache.
- **SOS red**: `.g-sos-takeover` uses `--g-bad-solid` (Day / Night #b3261e 6.5:1, High contrast #8a0f0a 10:1).
- **Console texts only** (BR-27-64 first screen): the console uses `public/gate-i18n/<locale>.json` (every `gate.*`
  key plus the other keys a module reachable from `src/app/(gate)` names; 1127 of 2601 keys), made by
  `node scripts/gate-messages.mjs`. English is bundled; Hindi, Marathi and Gujarati are fetched from that stable address
  when chosen. The service worker lists them (`sw-rules.js` `GATE_TEXTS`): precached at install on the gate host and
  on every console start (`GATE_WARM`), network first with the cached copy offline, so a language change at shift
  change works without internet. `GateShell` imports `lib/i18n/gateMessages`; `AppGate` and `FullMessages` (every other
  route group) import `lib/i18n/fullMessages`; the full set wins when both are loaded. After adding a key used by
  console code, run the script: `lib/i18n/gateBundle.test.ts` fails while the files are out of date or a console module
  names a key outside the bundle.
- **Lazy console code** (`shell/lazy.ts`): Pairing, Device Revoked, `DeviceEffects` (updates), the sound helpers and the
  logbook copies load when first used and are fetched once the console is idle (`prefetchGateChunks`), so the worker
  has them cached before the tablet goes offline. Gate Home imports `auth/EndShiftButton` (not the `auth` barrel) and
  `records/HandoverInboxCard` (not the whole Handover screen); drafts are in `records/drafts.ts`, the pure update rules
  in `behaviour/updateStatus.ts`, the interim engine in `interimEngine.ts` (tests only), the staff "inside now" mapper
  in `services/staffInsideMapper.ts`. Shared: the step-up dialog (`common/StepUpProvider`) and the "not in your plan"
  dialog (`subscription/PaymentRequiredModal`) are lazy chunks loaded when they open.
- **Budget** (`next build`, gzip, module scripts; the 38.6 KB `noModule` polyfill is not loaded by Chrome): Gate Home
  227.0 KB; with a chosen language's texts 246.3 (Hindi), 246.2 (Marathi), 246.0 (Gujarati); limit 250. Largest
  route chunk 25.0 KB (limit 80).
