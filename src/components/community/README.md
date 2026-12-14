# Module 26 Community (FE)

Spec: `Society_Management_Build_Modules/Markdown_for_AI/26_Community.md` (sections 8 shapes, 10 notifications, 11
screens, 12 errors). BE contract: `src/modules/community/README.md` on BE `tmp/26-prep-be` (RESPONSE CONTRACT). Base
branch `tmp/26-base-fe`; parts branch from it (`tmp/26-<part>-fe`).

## Structure

```
src/types/community.ts                 every spec 8 shape (+ enums), money in paise, ISO times
src/services/community/
  api.ts                               request helpers: get / post / idem (Idempotency-Key) / put / patch / del, page + cursor lists
  mappers.ts                           raw → types (spec list forms of D1, 0/1, numbers as strings), settingsFromRows, pendingTotal
  errors.ts                            spec 12 codes → `community.err.*`; banEndsAt, isWriteBlocked, communityErrorText
  feed.service.ts                      postsService, commentsService, safetyService (reports, blocks), moderationService
  events.service.ts                    eventsService (list, CRUD, state routes, rsvp, attendees, photos)
  listings.service.ts                  listingsService
  groups.service.ts                    groupsService
  lostFound.service.ts                 lostFoundService
  admin.service.ts                     communityConfigService (8.2), communityAdminService (8.23), communitySettingsService (7.11)
src/components/community/
  keys.ts                              COMMUNITY_FEATURE (plan keys), COMMUNITY_PERMS, RESIDENT_AREAS, ADMIN_SECTIONS, routeId
  format.ts                            relativeTime, formatDateTime / formatDate (IST), rupees, CATEGORY_TONE, statusTone,
                                       societyToday, toLocalInput / fromLocalInput (`datetime-local` in society time)
  hooks.ts                             useCommunityConfig, loadCommunityConfig / resetCommunityConfig, useCommunityPolling (30 s),
                                       useCommunityAccess, canSeeResidentArea, communityReadable
  links.ts                             deep links (spec 10) for both apps: communityResidentPath, communityAdminLink
  shared/Chips.tsx                     AuthorChip (+ authorLine), StatusChip, CategoryChip, RelativeTime
  shared/Photos.tsx                    PhotoGrid (signed URLs), PhotoUploader (COMMUNITY_PHOTO, max N, progress, 5 MB, jpeg/png/webp)
  shared/SafetySheets.tsx              ReportSheet, BlockSheet (spec 11.2)
  resident/ResidentCommunityFrame.tsx  gate (resident.community.view + plan key; Starter → "not in plan"), heading, segments,
                                       write banner (NO_UNIT / ROLE_NOT_ALLOWED / ban until <date>)
  resident/AreaList.tsx                AreaList (loading / error / empty / rows, optional 30 s poll), ItemLoader
  resident/Placeholder.tsx             RowCard, BeingBuilt, CreateLink
  resident/<area>/*Screens.tsx         skeleton screens per area (owned by the parts below)
  admin/AdminCommunityFrame.tsx        gate per section (view key, then plan key, read mode), tabs, SummaryChips (30 s poll),
                                       AdminCommunityIndex (`/admin/community` → first section)
  admin/AdminScreens.tsx               re-exports the part d screens for the route pages
  admin/shared.tsx                     plain-English labels, useRunner (toast + spec 12 text), ListState, Pager, Table,
                                       useQueryId (`?open` / `?user`), ReasonDialog (5-300), UserHistoryDrawer, SanctionDialog
  admin/ModerationScreen.tsx           11.8 two-pane queue (Reports / Waiting for approval), item pane, author card, actions
  admin/PostsAdminScreen.tsx           11.9 posts table, filters, row actions, post drawer with comment moderation
  admin/EventsAdminScreen.tsx          11.10 list / calendar, proposals, cancel, drawer (Details, Attendees, Photos)
  admin/EventForm.tsx                  admin create / edit of official events (spec 8.14 fields), save and publish
  admin/ContentAdminScreens.tsx        11.11 marketplace, groups (+ members drawer), lost and found (held at desk)
  admin/RestrictionsScreen.tsx         11.12 sanctions table, Lift, Warn or ban (member search), `?user=` history
  admin/SettingsScreen.tsx             11.13 grouped `community.*` form (edit with community.posts.approve)
  admin/CommunityTodayCard.tsx         11.14 Today card (wired in `components/reports/today/TodayScreen.tsx`)
src/test/communityFixtures.ts          raw fixtures, setPlan, signIn, RESIDENT_KEYS, MODERATOR_KEYS
```

Routes. Resident (`my.` host, under `/resident`): `/community/feed`, `/community/feed/[postId]`, `/community/events`,
`/community/events/new`, `/community/events/[eventId]`, `/community/marketplace`, `/community/marketplace/new`,
`/community/marketplace/[listingId]`, `/community/groups`, `/community/groups/new`, `/community/groups/[groupId]`,
`/community/lost-found`, `/community/lost-found/new`, `/community/lost-found/[itemId]`, `/community/blocked`.
Admin: `/admin/community` (index), `/admin/community/{moderation,posts,events,marketplace,groups,lost-found,restrictions,settings}`;
item drawers read `?open=<id>` (events also `&tab=attendees|photos`), moderation `?tab=reports|pending`, restrictions
`?user=<id>`.

## Rules every part follows

- Draw buttons from `useCommunityConfig()` (`canWrite`, `canCreateEvents`, `canCreateGroups`, approval modes, limits);
  never guess from roles. Admin buttons by permission per action (BR-26-23) with `useCommunityAccess().can(key)`.
- Writes: services already send Idempotency-Key where spec 8.1 says. Show errors with `communityErrorText(e)`;
  `isWriteBlocked(e)` → reload the config and disable the composer instead of a toast. 402 / 423 go through the
  global hooks of `apiClient` too.
- Photos: `PhotoUploader` → `photoFileIds`; show with `PhotoGrid`. URLs are short-lived: reload the item after
  `expiresAt` rather than caching URLs.
- Lists open on screen poll every 30 s with `useCommunityPolling` (no socket client yet); poll calls use `activity: false`
  (`postsService.poll`, `communityAdminService.summaryQuiet`).
- Money is paise; show with `rupees()`. Dates and times in society time with `formatDateTime` / `formatDate`.
- All resident text through `t()` with `community.*` keys in all four `messages/*.json` (parity test). Phone 390x844
  and desktop 1440x900. Admin screens (part d) use plain English like the module 22-24 admin screens; the base frame
  keeps its `t()` keys. Admin is desktop 1440x900 first and usable at tablet width.
- Tests: mocked API (`mockApi`), fixtures from `src/test/communityFixtures.ts`; `resetAll()` also drops the cached config.

## Parts plan and file ownership

| Part | Scope (spec)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Owns                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| a    | Feed (11.1): post cards, composer (sheet / modal, photos, unit picker, category, notes), pinned first, category chips, search, "New posts" pill, post detail with comments (one reply level), reactions, overflow menu (Report, Block, Edit 24 h, Delete, Turn off comment alerts), comments-locked banner, held banner; report / block flows; Blocked neighbours; resident moderation feedback (held, hidden, removed states on own content, ban banner)                            | `resident/feed/*`, `resident/safety/*`, new `shared/Reactions.tsx`, `shared/Composer.tsx`              |
| b    | Events (11.3): list with filters (Upcoming, My events, Past), cards, detail with RSVP panel (guests stepper, heads × fee, waitlist position, cancel RSVP), collection card, organiser Manage (edit, attendees, cancel), create / edit / propose form (venue types, audience, capacity, fee for admins, cover), gallery with Add photos                                                                                                                                               | `resident/events/*`                                                                                    |
| c    | Marketplace (11.4), Groups (11.5), Lost and found (11.6): grids and filters, details, owner actions (mark sold, renew, delete), interest sheet (Premium), my listings; group detail tabs (members, feed, events), join / leave / pending, group admin menu, create; L&F tabs, report form, claim flow                                                                                                                                                                                | `resident/marketplace/*`, `resident/groups/*`, `resident/lostFound/*`                                  |
| d    | Admin (11.8-11.14): moderation two-pane queue (reports, waiting for approval, item preview, author card, actions, warn / ban), posts table with row actions, events calendar / list, drawer with attendees and photos, approve / reject proposals, marketplace / groups / L&F tables (groups members drawer, held-at-desk filter), restrictions table with Lift and the warn-or-ban form, settings form over `community.*`, Today card (`GET /community/admin/summary` → Moderation) | `admin/*` (split `AdminScreens.tsx` per section), Today card in `src/components/reports/` today screen |

Shared files (`types`, `services/community/*`, `keys.ts`, `format.ts`, `hooks.ts`, `links.ts`, `shared/*`, frames): a part
that needs a change adds to them (new fields, new helpers) and never renames; note it in the part report.

## Aligned to the BE contract (BE README sections 3-5, D1-D17)

- Lists (D1): `Page<T>` inside `data` (`items, page, limit, total`), cursor lists `{ items, nextCursor }`, blocks
  `{ items }`; no top-level `pagination`.
- Always-present fields: `Post.eventId`, `CommunityEvent.reviewNote` and `attendees` (`[{ displayName, unitLabel }]` or
  null; detail only), `Group.reviewNote`, `LostFoundItem.claimMessage` and `locationNodeId`, `GroupMember.notifyMuted`
  (own row, else null) and `version`. Role-dependent keys stay optional (`Post.statusReason / moderationNote /
openReportCount / authorUserId / notifyOnComments`, `Listing.statusReason`, `rsvpSummary`).
- D12 bodies: mark-sold, renew, group archive / restore, member approve / reject / remove and the lost-found claim
  routes (except `claim`) send `{ version }`; sanction lift sends `{ note }` only. Group leave returns `{ membership }`.
- D5 config: `writeBlockedReason` NO_PERMISSION / NO_UNIT / POSTING_RESTRICTED (canWrite false) or ROLE_NOT_ALLOWED
  (canWrite true, canStartPosts false); the frame banner shows for every non-null reason.
- D7: pending `targetType` includes LOST_FOUND. D13: lost-found list takes `heldAtDesk`.
- D9 names: the API sends "A resident" for a directory opt-out (shown localised by `authorLine`, flat label kept) and
  "Former resident" with `former: true` and no flat label; the caller's own content always shows their name.
- Ban error: `errors[0] = { field: 'endsAt', endsAt: ISO | null }` (`banEndsAt`).
- Deep links (BE README section 5): resident `/community/posts[/<id>]`, `/community/events/<id>`,
  `/community/listings/<id>`, `/community/groups/<id>`, `/community/lost-found/<id>`,
  `/community/comments/<id>?postId=<postId>`, `/community/blocked`; admin `/community/moderation[/reports|/pending|
/sanctions|/users/<id>]` and `/community/posts/<id>` (→ `/admin/community/posts?open=<id>`). Moderation links are
  unknown in the resident app (the inbox item stays open).
- `/community/posts?mine=1` opens the feed on "My posts" (`/community/feed?mine=1`), where the author sees held,
  hidden, removed and not-approved posts with the moderator's note: the link for "Not approved" / removal
  notifications. A post the caller cannot open (404) shows "This post is not available" with "See my posts".

## Remaining deviations

- Resident tiles (integration): from app-config `features` (`communityFeed`, `events`, `marketplace`, `groups`,
  `lostFound`; BE D22, read mode included) plus `resident.community.view` on `me`, like the module 25 tiles. The
  client-built fallback (`lib/resident/features.ts`) mirrors the BE rules. The screens keep their own gate
  (`canSeeResidentArea`: permission + plan key or read mode).
- The module 25 "not in this edition" screen is removed; `community.unavailable.*` keys deleted.
- Blocked neighbours lives at `/community/blocked` (spec: "Settings › Blocked neighbours"); the BE link uses the same path.

## Part a notes (feed)

- `resident/feed/FeedScreens.tsx` exports `PostFeed({ groupId?, group? })`: the feed list for a group tab (part c
  embeds it in group detail; `group = { id, name }` makes the composer post into the group, no "My posts" chip).
- `shared/Composer.tsx` `PostComposer({ open, onClose, onSaved, post?, group? })` (create or edit; mounted only while
  open). `shared/Reactions.tsx` `ReactionBar({ count, mine, react, unreact, disabled? })` for any reactable item.
- `resident/feed/PostCard.tsx` exports `OverflowMenu`, `ConfirmDelete`, `PostBody` (plain text, `https://` links only,
  6 lines then "more"); `feedUtils.ts` `feedErrorText` adds the `429` wait in minutes.
- Block user (spec 11.1 menu) on posts and comments uses `author.userId` (BE D18, every viewer; null for "Former
  resident"), falling back to the moderator-only `authorUserId`; `feedUtils.blockableUserId` hides Block on own items.
- "My posts" (scope MINE) shows the author's held, hidden and removed posts with a note; a held create shows the
  banner "Your post is waiting for approval". The feed links to `/community/blocked` at the bottom.

## Integration notes (tmp/26-int-fe)

- Parts merged: a (feed), b (events), c (marketplace, groups, lost and found), d (admin).
- Group detail "Posts" tab: `resident/groups/GroupFeedSlot.tsx` renders part a's `PostFeed({ groupId, group })`.
- Event form: `/community/events/new?groupId=<id>` (group detail "Create event") preselects audience GROUP and the
  group. Event form is a full page (`/community/events/[eventId]/edit`), not the spec's drawer.
- Event detail: the cancelled banner shows `cancelReason`; the billed note links to `/pay/invoices/<myRsvp.invoiceId>`
  when the BE sends it (else the invoices list). Both fields optional-safe.
- Admin settings (part d): `GET /society/settings?namespace=community` and `PATCH /society/settings`
  `{ changes: [{ key, value, version }], reason? }` (module 08; 20 `community.*` keys, view `community.posts.view`,
  edit `community.posts.approve`).
- Part b changed the module 25 home card (EVENT item → `/community/events/<id>`); part d changed
  `components/reports/format.ts` and `today/TodayScreen.tsx` (community Today card).
