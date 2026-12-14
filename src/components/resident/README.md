# Module 25 · Resident app (frontend base)

Spec: `Markdown_for_AI/25_Resident_App.md` (sections 8, 11). BE contract: `src/modules/resident/README.md` on BE `tmp/25-be`.
Built on `tmp/25-base-fe` (base) plus parts a, b, c and d, integrated on `tmp/25-int-fe`. Section 3 records what each part
delivered and its deviations.

## 1. What the base provides

| Area                    | Files                                                                                                                                           | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route map (11.1)        | `src/app/(resident)/resident/**`                                                                                                                | Every route of 11.1 has a page. Old pages of modules 09–23 were moved (git mv) to the new paths, components unchanged.                                                                                                                                                                                                                                                                                                                  |
| Legacy redirects        | `src/lib/resident/routes.ts`, `src/proxy.ts`                                                                                                    | `legacyResidentPath()` maps every old path to the new one (308, query kept). Works on `/resident/<old>` and on the `my.` host (`/<old>`). The `my.` host now also rewrites `/` and `/pay*` (public `/pay/<code>` link stays public).                                                                                                                                                                                                    |
| Deep links (11.14)      | `src/lib/resident/deepLinks.ts`, `useDeepLinkRouter.ts`                                                                                         | `resolveDeepLink(link)` → `{ href, societyId, unitId, known }`: new spec paths, module 11–24 notification links, old resident paths; unknown → Home; never an outside URL. `useDeepLinkRouter()` switches society (`?s=`) and flat (`?u=`) with a toast, then navigates. `qrKind(code)` for `/q/[code]`. `notifications/format.ts › residentLink` now uses `resolveDeepLink`.                                                           |
| App-config (8.2)        | `src/lib/resident/appConfig.ts`, `features.ts`                                                                                                  | `useAppConfig()`, `loadAppConfig()`. On `404` the config is built on the client from `/auth/me` + entitlements (`derived: true`), mirror of BE `FEATURES`. `visibleTabs(config)`: tabs from features/permissions, never role names; CLOSED → none.                                                                                                                                                                                      |
| Preferences (8.3, 8.4)  | `src/lib/resident/preferences.ts`                                                                                                               | `usePreferences()`, `updatePreferences(patch)` (sends `version`, retries once on `409 STALE_VERSION`). Applies language, `html[data-text-size]`, `html[data-theme]`, `html[data-contrast]`.                                                                                                                                                                                                                                             |
| Flats (8.5, 8.6, 11.12) | `src/lib/resident/units.ts`                                                                                                                     | `useActiveUnit()`, `setActiveUnit(id)` (local at once, `PUT /me/active-unit` in the background), `switchSociety(id)` (drops caches first, then `POST /auth/switch-society`, reloads entitlements, app-config, flats). Screens subscribe with `onResidentScopeChange(fn)` (`unit` / `unit-gone`) and `onResidentScopeReset(fn)` (society switch, sign-out).                                                                              |
| BFF service             | `src/services/resident.service.ts`, `residentMappers.ts`, `src/types/resident.ts`                                                               | `appConfig`, `preferences`, `updatePreferences`, `units`, `setActiveUnit`, `home(q)`, `search(q)`, `requestDataExport` (Idempotency-Key), `dataExport`, `dataExportDownloadUrl`. Card statuses `OK / EMPTY / HIDDEN(reason) / ERROR(code)`.                                                                                                                                                                                             |
| Shell (11.3)            | `shell/ResidentShell.tsx` (+ `TabBar`, `Sidebar`, `ResidentHeader`, `SwitcherSheet`, `SosHoldButton`, `AccountActions`, `tabs.ts`, `icons.tsx`) | Phone: floating glass tab bar, 6 tabs. Desktop ≥ 1001 px: left sidebar. Content column ≤ 960 px. Header: society + flat chip (switcher sheet), Tenant / Limited access chip, search, bell (unread), red SOS (2 s hold → `/help/sos?hold=1`, tap → `/help/sos`). Compact on scroll. Per-flat tabs re-mount on flat switch. Closed society → closure page (only Profile › Privacy still opens). Module 30 slot: comment in `Sidebar.tsx`. |
| Standard states (11.13) | `states/States.tsx`, `states/Banners.tsx`, `states/errorKey.ts`                                                                                 | `Skeleton`, `Empty`, `PageError` (Retry, request id), `CardError`, `NeedsInternet`, `LastUpdated`, `OfflineBanner`, `SocietyBanner`, `ClosurePage`; `errorText(e)` maps API codes to `errors.*` messages. `useOnline()` in `lib/resident/online.ts`.                                                                                                                                                                                    |
| i18n (11.15)            | `src/lib/i18n/*`, `messages/*.json`                                                                                                             | See section 4.                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Menu entries            | `destinations.ts`                                                                                                                               | `RESIDENT_DESTINATIONS` + `visibleDestinations(me, tab?)` (replaces `ResidentNav`): every destination with tab, href, permission and plan key. Hubs (parts b, c) build their tiles from it.                                                                                                                                                                                                                                             |
| Test data               | `src/test/residentFixtures.ts`                                                                                                                  | `appConfigRaw()`, `preferencesRaw()`, `unitsRaw()`, `homeRaw(cards)`, `searchRaw()`, `dataExportRaw()`, `shellRoutes()` (spread into `mockApi`). `resetAll()` also resets the module 25 stores and the locale.                                                                                                                                                                                                                          |

## 2. Layout

```
src/app/(resident)/layout.tsx           AppGate → ResidentShell + EmergencyTakeover
src/app/(resident)/resident/            spec route map (my.<host>/<path> = /resident/<path>)
  page.tsx search inbox join emergency/[id] q/[code]
  pay/ visitors/ help/ community/ profile/
src/components/resident/                base: shell/ states/ destinations.ts; parts: home/ search/ pay/ visitors/ help/ community/ profile/
src/lib/resident/                       stores, routes, deep links, features
src/lib/i18n/  messages/                in-house i18n
```

Links inside older components (modules 09–23) still point at old paths; the proxy 308 keeps them working. Parts may update links
in files they touch to the new paths (`residentHref('/pay/invoices')`).

## 3. What each part delivered

**Base** – route map, legacy redirects, deep-link resolver, stores (app-config, preferences, flats), BFF service, shell, standard
states, i18n core (section 1).

**Part a: Home (11.5) and search** – `home/` (`HomeScreen`, `useHome`, `banners`, `model`, `slots`), `search/SearchScreen`; pages
`resident/page.tsx`, `resident/search/page.tsx`. Cards from `GET /me/home` with OK / EMPTY / HIDDEN / ERROR states and per-card
Retry, greeting, approval banner, emergency / SOS bars, inbox link, quick actions, tips (dismiss), desktop columns, simple mode.
Search over `GET /me/search` (debounce, groups, deep links). Keys `home.*`, `tips.*`, `search.*`.

**Part b: Pay hub and Visitors (11.6, 11.7)** – `pay/` (`PayHub` wraps the module 12 `PayScreen` for the active flat, checkout,
`receipts/[paymentId]`, `autopay/new`, `offline` bank transfer), `visitors/` (Visitors tab, approval card 6.4 with allow / deny /
leave at gate / call guard and expired / decided-by-another states, approval page, passes, new pass, pass detail, deliveries,
history); services `residentPay.service.ts`, `residentVisitors.service.ts`; fixtures `src/test/residentPartBFixtures.ts`. Keys
`pay.*`, `visitors.*`.

**Part c: Help, Community, Profile (11.8–11.11)** – `help/` (`HelpHub` wraps `HelpHome`, SOS hold / 5 s countdown / cancel, SOS
status, `requests/[id]`), `community/CommunityGrid` (module 26 tiles from `resident.community.view` + plan key, see `src/components/community/README.md`), `profile/` (hub with `AccountActions`, details,
member, vehicles, move / renovation / transfer requests, language, appearance, about, privacy with data export and deletion,
notification quick toggles); services `residentHelp.service.ts`, `residentProfile.service.ts`. Keys `help.*`, `community.*`,
`profile.*`.

**Part d: PWA, deep links, i18n, a11y** – details in section 8. Manifest `/resident.webmanifest`, service worker (shell cache,
`/offline.html`, allow-listed API cache, visitor Allow / Deny from the notification, push tap → deep link), offline outbox
(complaints, building issues, inbox read), push flow (`requestPushPrompt`, `<PushCard />`, soft-prompt sheet), install
(`<InstallCard />`, Profile › Install, `markFirstPayment()`), update toast, badge, `<PwaProvider />` in the shell, resident inbox,
parking sticker codes (`PKS/2026-27/000045`, also encoded or with dashes; `/q/[code]/[...rest]`), instant preview of language / text
size / theme, shell a11y (live regions, focus to `main` after navigation). Keys `pwa.*`, `install.*` and more `push.*`.

**Integration (`tmp/25-int-fe`)** – Home visitor Allow / Deny use `residentVisitorsService.approve|deny` (part a's own
`decideVisitor` removed); `/help/new?category=` preselects the complaint category (numeric id, or a code matched to the category
name; `BILLING` also matches the category that links an invoice) for the Pay hub's "Raise billing query" link. Part d hook-ups:
the `installApp` Home tip shows `<InstallCard compact />` once BR-25-19 allows it (`home/slots.tsx` `useInstallOffer`), otherwise
its Open link; `PushPromptSlot` shows `<PushCard />` only when push is BLOCKED (the soft ask is the shell sheet);
`requestPushPrompt('VISITOR_APPROVAL')` after an Allow (Home banner, Visitors approval card), `('PAYMENT')` and
`markFirstPayment()` when the pay status turns PAID, `('TICKET')` after a complaint or building issue is created; `<PushCard />` on
Profile › Notifications under the quick toggles; `useCachedAt` + `LastUpdated` on the Pay hub, Visitors Now and Passes. The
Appearance screen re-applies its look after an offline save (part d's `updatePreferences` reverts the preview on any error).
No `TodoPlaceholder` is left (the component was removed).

### Deviations

- Home (a): no socket client, so Home polls `cards=visitors,dues` every 30 s while visible and online (BR-25-17).
- Home (a): the Surveys quick link opens `/community/notices` (there is no surveys list route).
- Pay (b): `PayScreen` (module 12) gained optional props so the hub can wrap it; other callers are unchanged.
- Visitors (b): "Leave at gate" has no BE action; it is sent as `POST /me/visitors/:id/deny` with reason `LEAVE_AT_GATE: …`.
- SOS (c): the status screen reads `GET /me/sos/:id` (added to module 17 on BE `tmp/25-sos-be`); `404 SOS_NOT_FOUND` shows
  "no longer available". `POST /me/sos` sends one Idempotency-Key per press.
- Profile (c): the notification quick toggles edit module 16 category preferences (`PUT /me/notification-preferences`); the
  push permission / subscription flow is part d's and is not duplicated there.
- Part c also changed three files outside its placeholders: `residents/app/MyRequestsScreen.tsx`, `residents/app/HomeScreen.tsx`
  (links to the new paths) and `profile/privacy/page.tsx`.
- PWA (d): manifest at `/resident.webmanifest` (not `/manifest.webmanifest`); API reads are network first, cache on failure (not
  stale-while-revalidate); no Background Sync (the outbox is sent while the app is open); `pushsubscriptionchange` re-registers
  from the page; no web font download (Noto Sans Devanagari / Gujarati first in the stack when the device has them).

## 4. i18n (deviation from the spec's `next-intl`)

The spec names `next-intl`; we may not add npm dependencies (shared `node_modules`), so i18n is in-house:

- `messages/en-IN.json` (source), `hi-IN.json`, `mr-IN.json`, `gu-IN.json`: flat keys, ICU-like syntax: `{name}`,
  `{count, plural, =0 {…} one {# …} other {# …}}` (`Intl.PluralRules`), `{kind, select, A {…} other {…}}`. Numbers use Latin digits.
- `useT()` → `{ t, locale }`; `t(key, values)` outside React. Missing key → English → the key itself.
- Locale: preference `language` → `effectiveLanguage` → user locale → pre-login choice (`localStorage sa_lang`) → `en-IN`. The API
  client sends `Accept-Language` with the current locale. Non-English files load on demand.
- `src/lib/i18n/i18n.test.ts` fails when a key of `en-IN` is missing in another file (except `messages/untranslated.allow.json`),
  when a file has an extra key, or when arguments differ.
- **hi-IN, mr-IN and gu-IN were machine-written and need native review.**
- Namespaces: base owns `tab.*`, `shell.*`, `switcher.*`, `relation.*`, `banner.*`, `closure.*`, `offline.*`, `states.*`, `errors.*`,
  `push.*`, `help.sos.hold`, `help.call112`, `deepLink.*`, `community.area.*` (module 26 adds the other `community.*` keys). Parts add `home.*` (a),
  `pay.*` / `visitors.*` (b), `help.*` / `community.*` / `profile.*` (c), `pwa.*` (d) in all four files.

## 5. Rules

1. Screens live under `src/components/resident/<area>/` with their own tests.
2. Base files (shell, stores, states, routes, i18n core) change only with a note in this README.
3. Visibility comes from `useAppConfig().config.features` (or `visibleDestinations`), never role names.
4. Per-flat screens read `useActiveUnit().activeUnitId` and refetch on `onResidentScopeChange`.
5. Use the standard states of section 1, `errorText(e)` for API errors, `residentHref()` for links.
6. Tests use `mockApi` + `src/test/residentFixtures.ts`.

## 6. Shapes the parts must honour

- App-config `features` keys: BE README 2.2 (incl. `notices`, `meetings`, `groups`, `ruleBook`, `approvalRequests`, `sos`). Module 26
  keys (`communityFeed`, `events`, `marketplace`, `groups`) and `assistant` are always false; the module 26 tiles do not read them.
- `/me/home` cards: BE README 2.1; `snapshot.buildingIssuesOpen` (added field). `layout` card always returned.
- Search result `deepLink` values are spec paths (`/pay/invoices/:id`, `/community/documents?doc=:id`, …): open them with
  `resolveDeepLink(link).href`.

## 7. Open items

- Realtime room changes on flat / society switch (11.12) are not done: the FE has no socket client yet (part d).
- `X-Client-Version` header and the `reloadRequired` update flow: part d.
- Parking sticker QR codes are assumed to start with `PKS-` (`qrKind`); unknown codes show "Code not recognised".
- Water usage S14 check moved with the page to `pay/water`.

## 8. Part d: PWA, deep links, i18n, a11y

- **Manifest** `/resident.webmanifest` (`src/app/resident.webmanifest/route.ts`, `lib/resident/pwa/manifest.ts`): per host (`/` on `my.`,
  `/resident` elsewhere), `lang` from `?lang=` / `Accept-Language`. Deviation: path is `/resident.webmanifest`, not `/manifest.webmanifest`
  (a root manifest would also be linked from the admin app). Icons `public/icons/*` (generated, simple house mark).
- **Service worker** `public/sw.js` + pure rules `public/sw-rules.js` (tested in `pwa/swRules.test.ts`, `pwa/sw.test.ts`). Module 16 push
  kept; adds: shell cache + `/offline.html`, allow-listed API cache `api-v1:<userId>:<societyId>`, `CACHE_HIT` messages (`useCachedAt`),
  visitor Allow / Deny actions (tag `gate.visitor_approval_request`, CSRF via `cookieStore`), push tap → open tab gets `DEEP_LINK`, else
  `/resident?dl=<link>`. Deviation: API reads are **network first, cache on failure** (not stale-while-revalidate), so screens never show
  old data after a write. `pushsubscriptionchange` re-subscribes; the page registers the new endpoint (`PUSH_RESYNC`) because a worker
  cannot send the CSRF header reliably. Background Sync is not used: the outbox is sent while the app is open.
- **Outbox** `lib/resident/pwa/outbox.ts`: `sendOrQueue(input, key => call(key))`; only `/me/tickets`, `/me/building-issues`,
  `/notifications/:id/read|read-all`. Wired into `ReportComplaintScreen`, `BuildingIssueForm` (`onQueued`) and the inbox. Chips:
  `<OutboxChips />` (shown by the shell on the Help tab).
- **Push flow** `lib/resident/pwa/push.ts`: parts call `requestPushPrompt('VISITOR_APPROVAL' | 'PAYMENT' | 'TICKET')` after the first
  approval / payment / ticket (part b, c: please add the call). `<PushCard />` for Profile › Notifications. Snooze → `pushPromptSnoozedUntil`.
- **Install** `lib/resident/pwa/install.ts`, `<InstallCard compact />` for the Home tip `installApp` (part a), `markFirstPayment()` for the
  pay status screen (part b). `appinstalled` dismisses the tip.
- **Per-screen offline** `offlineModeFor(path)`, `useOfflineAction()` in `lib/resident/pwa/offline.ts`.
- **Shell** mounts `<PwaProvider />` (worker, update toast, push sheet, live regions `announce(text, 'assertive')`, `?dl=`, outbox flush,
  cache clearing on sign-out and society switch, badge = unread + `units[].pendingVisitors`, focus to `main` after navigation).
- **Deep links**: `/amenities/bookings/:id` → `/community/bookings/:id`; parking stickers are `PKS/2026-27/000045` (module 01 number
  series), accepted with slashes, encoded or dashes; `/q/[code]/[...rest]` handles an unencoded sticker number.
- **i18n**: language / text size / theme apply before the PATCH answers (reverted on error); `X-Client-Version` on `/me/app-config`.
  Fonts: no web font is downloaded (no new dependency, `next/font/google` needs the network at build); `globals.css` puts
  Noto Sans Devanagari / Gujarati first in the stack for `hi`, `mr`, `gu` when the device has them.

## 9. Browser test fixes (2026-12-11)

Fixes after the module 25 browser test (`~/.cache/societyapp-briefs/m25-browser.md`). Base files changed: `apiClient.ts`, `units.ts`,
`ResidentShell.tsx`, `ResidentHeader.tsx`, `States.tsx`, `globals.css`, `proxy.ts`, `routes.ts`.

- **Society auto-pick** `src/lib/societyAutoPick.ts`: the API client calls the `societyNotSelected` hook on `403 SOCIETY_NOT_SELECTED`
  (not for `/auth/*`); with exactly one usable membership, or a last-used society (`localStorage sa_last_society:<userId>`) still
  usable, it reads `/auth/me` fresh, switches and retries the request once. A refused switch is not tried again. Installed by `AppGate`;
  the resident shell also runs it (with the resident `switchSociety`) when the session has no society. Accept invitation
  (`InviteScreen`): switch, read `/auth/me` back, switch once more if the session still has another society, show the error otherwise.
- **Society switch** (`units.ts`): no `GET /me/units` while the switch runs (`isSwitchingSociety()`), so Home never asks for the old
  flat (`404 UNIT_NOT_FOUND`).
- **Dark theme**: `globals.css` dark tokens for `html[data-theme='dark']` and `html[data-theme='system']` under
  `prefers-color-scheme: dark`; the fixed white-glass / ink-tint / navy-text utilities are re-coloured by attribute selectors.
- **Public pass** `/p/[token]` (`(public)/p`, `PublicPassScreen`, `publicPass.service.ts` → `GET /public/passes/:token`, tolerant
  mapper); `/p` is in `PUBLIC_PATHS`.
- **Offline writes**: complaint / building issue queued offline stay on the screen with `<QueuedNotice />` ("Waiting to send");
  `offline.html` reloads on `online` so the app sends the outbox.
- **Links**: `/parking/...` maps only to resident screens (`''`, `waitlist`, `against`, `report`, `draws/<key>`); `residentLink()` returns
  null for an unknown link, so the inbox item stays open instead of a 404 page.
- **Smaller fixes**: AutoPay probe skipped when `app-config.features.autopay` is false; emergency poll only with an active society;
  language preview follows the UI language; Large / Extra large text tab labels and header; Statement link and page for owners only;
  no Surveys tile (no surveys list); `PlanLocked` shows "Not available in your society's plan" with no See plans in the resident app;
  Home `/me/home` sends `plan: false` (one 402 message); "Always allow" only while pending or right after allowing; Search Clear drops
  `?q=`; `<Main>` (`components/common/Main.tsx`) renders a `div` inside the shell's `main`; a failed Home card is a titled region;
  "Continue payment" on a pending order made in this tab (checkout kept in `sessionStorage`); `timeFormat()` (`lib/i18n/time.ts`)
  writes "am" / "pm" in every language with Latin digits; Hindi Visitors title matches the tab.
- Follow-up with the BE contract: `/p/[token]` reads exactly `GET /public/passes/:token` (QR from `qrToken`, `validText`,
  `guestCount`, recurring days and window; code / QR only when ACTIVE; 404 `PASS_NOT_FOUND` and 400 `VALIDATION_FAILED` show "not
  valid"). Bell items carry `app` (`ADMIN` / `GATE` / `WORK` / null): the resident inbox never reads a non-null one as a resident
  path; an `ADMIN` link opens `adminAppUrl` (Home committee card, `lib/resident/adminApp.ts`) + `adminLink()`, else the item stays.
  `/me/app-config` is always revalidated (`cache: 'no-cache'`); accepting an invitation drops the resident stores before leaving.
- Not changed: "Leave at gate" is still a deny with a note (module 17 gap).
