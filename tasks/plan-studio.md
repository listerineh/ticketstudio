# Implementation Plan: `studio` v1 (F3) with ticketmesh B11 and B12's venue library

Spec: [SPEC-studio.md](../SPEC-studio.md) (approved 2026-12-09). Task list: [todo-studio.md](todo-studio.md). F2's plan stays in [plan-storefront.md](plan-storefront.md).

## Overview

Five vertical slices (a–e), each landing in both repositories in the same order, as in F2: the contract as JSON Schema and zod with a stateful mock and tests in TicketStudio; the UI against the mock; the endpoint in ticketmesh with its own tests; the same e2e on the real stack. Slices (a) and (b) are planned task by task below; the later slices list their tasks and are detailed at the checkpoint before each, as F2 did.

## Architecture decisions

- **Contract first, then the mock, then the UI, then ticketmesh.** C8–C11 join `contracts/http/` (schemas and examples, identical in both repos), exported from the zod schemas in `src/lib/api/schemas.ts`, validated on both sides like C1–C7.
- **ADR 0010 in ticketmesh** records roles, businesses and refresh tokens before the code: roles `buyer`, `business`, `admin` in the access token; a `businesses` table and one member per business in v1; a `businessId` claim for members; refresh tokens stored hashed, rotated on every use, a reused one revoking its whole family.
- **Ownership moves from the user to the business.** catalog checks `createdBy` today; events (and venues) get a `businessId` from the caller's token, and a member acts only on its business's records. The seeded organizer becomes the sample business's member, so the seed and the F2 e2e keep working.
- **`organizer` retires.** Sidecar policies move to `role:business` (and `role:admin` where the admin acts); TicketStudio's guards already accept `business` and `admin`, and keep `organizer` only until slice (a) lands on both sides.
- **The BFF owns the refresh.** Both tokens live in httpOnly cookies; `hooks.server.ts` refreshes once per request when the access token has under 60 s left, so the browser never sees a token. Parallel requests can race one rotation, so the backend accepts the token it just replaced for a few seconds (a grace window, tested) instead of revoking the family.
- **The layout editor edits data.** Blocks are layout v2 (the schema the box office reads); editing rules are pure functions in `src/lib/studio/layout.ts`; the preview is the box office's `VenuePlan` and `SeatMap`, fed the edited object. No drag-only interaction: reorder with buttons and keys.
- **Drafts autosave through form actions**, one per wizard step, idempotent; plain forms without JavaScript.
- **Budgets** (owner, 2026-12-09): Studio JS ≤ 90 KB gzip for the wizard and the editor, ≤ 60 KB for the other Studio pages (an event's Studio page ≤ 65 KB, owner 2026-12-10), checked from the build manifest in `tests/bundle.e2e.ts`; Studio INP ≤ 200 ms, including the preview of 2,000 seats; the 3-minute walkthrough timed in e2e.

## Task list

### Slice (a): business accounts and sessions (T1)

- [x] **Task a1: contract for C8 and C9, the mock and the BFF's refresh (TicketStudio).**
  - Schemas: the token response with `refreshToken` and `refreshExpiresIn`; `POST /v1/auth/refresh`; `POST /v1/admin/businesses` (name, first member's email and password) → business and member ids; the `business` role and `businessId` claim.
  - Mock: business accounts, refresh with rotation and reuse detection, short access TTL configurable for tests.
  - `session.ts`: keeps both cookies; refreshes when under 60 s are left; a refused refresh ends the session as today (login with `next`).
  - Acceptance: the contract files export and pass on this side; unit tests for "refresh before expiry", "refresh refused → logged out", "two requests at once → one refresh".
  - Verify: `npx vitest run --project server`. Files: `src/lib/api/schemas.ts`, `src/lib/server/{gateway,session}.ts`, `src/hooks.server.ts`, `src/mocks/*`, `contracts/http/*`, specs. Size: M.
- [x] **Task a2: ADR 0010, roles and businesses in identity (ticketmesh).**
  - ADR 0010 (roles, businesses, one member in v1, refresh tokens, the grace window).
  - Migration: `businesses`, `business_members`; roles `business`, `admin`; the token carries `businessId` for members.
  - `POST /v1/admin/businesses` (role `admin`): creates the business and its first member account, 409 on a taken email; an admin seeded for local runs (Compose env, like the organizer today).
  - Acceptance: token claims per role (unit); create business, member logs in with `business` and `businessId` (integration); a buyer or a member gets 403 on the admin endpoint.
  - Verify: `make test` and `make test-identity-it` (owner). Files: `identity/internal/{store,token,authapi}/*`, migration, `docs/adr/0010-*.md`. Size: M.
- [x] **Task a3: refresh tokens in identity (ticketmesh).**
  - `POST /v1/auth/token` also returns a refresh token (stored hashed, family id, expiry); `POST /v1/auth/refresh` rotates it; a token already used outside the grace window revokes its family.
  - Acceptance: rotation, reuse detection, the grace window and expiry, each tested; 20 concurrent refreshes of one token → one new family member, none revoked within the window.
  - Verify: unit and integration tests with `-race` (owner runs the integration). Files: `identity/internal/{store,authapi,token}/*`, migration. Size: M.
- [x] **Task a4: policies and ownership by business (ticketmesh).**
  - Sidecar policies: `POST /v1/events` and publish move from `role:organizer` to `role:business`.
  - catalog stores `businessId` on events from the caller's claim and checks it on publish (403 for another business); the seed's organizer becomes the sample business's member.
  - Acceptance: e2e "admin creates a business → member logs in → creates and publishes an event; a buyer cannot; another business cannot publish it"; the existing ticketmesh e2e and TicketStudio's real-stack e2e still pass.
  - Verify: catalog tests, `make e2e` (owner). Files: `docker-compose.yml`, `catalog/src/{app,repo,domain}.ts`, the seed, `e2e/*`. Size: M.
- [x] **Task a5: the Studio door (TicketStudio).**
  - `npm run seed:business` creates a business through the admin endpoint (mock and real); the e2e fixtures get a business account per run.
  - `/studio` guard on `business` (and `admin`); the header shows "Studio" for business members; a buyer still gets the designed 403.
  - Acceptance: e2e (mock and real): a business member logs in and lands on `/studio`; with the access token's TTL shortened, the session outlives it without a new login; a buyer gets 403.
  - Verify: e2e, axe on `/studio`. Files: `scripts/seed-business.ts`, `tests/accounts.ts`, `src/lib/server/guards.ts`, `src/routes/studio/*`, `tests/studio.e2e.ts`. Size: S.

### Checkpoint (a)

- [x] T1 passes e2e against the mock in CI and against ticketmesh locally; ticketmesh B11's unit, integration and e2e pass; C8–C9 identical in both repos. (2026-12-09: mock 100/100 and lapse 3/3; ticketmesh 98 passed, 2 skipped; `diff -r contracts/http` empty; see verified-facts in both repos.)
- [x] Docs in both repos (README en/es, ADR 0010, architecture, contracts, verified-facts); then plan slice (b) in detail.

### Slice (b): my events (T2)

Decisions for this slice:

- **The route is the business's own, `GET /v1/business/events?limit&cursor`**, not `GET /v1/events?mine=true`: `GET /v1/events` is public, so the sidecar does not check a token there and catalog would not know the caller. A new gateway prefix `/v1/business` goes to catalog's sidecar, with the policy `GET /v1/business=role:business`.
- **Every status, newest first:** ordered by `createdAt` then `id`, both descending, with an opaque keyset cursor like C6; a member sees only events whose `businessId` is theirs (events from before businesses are not listed). Mongo index `{ businessId: 1, createdAt: -1, _id: -1 }`.
- **The page reuses C1's event item** (`catalog.event`), so the Studio reads the same shape as the box office; a new page schema, `catalog.business-event-page.v1`, says what the list is.
- **Tickets left come from C2**, which the BFF already reads: for the published events on the page (at most 20), in parallel, each under the gateway client's deadline; a draft shows "Not on sale yet", and an answer that fails shows "—" without failing the page. No backend change; a summary endpoint waits until a page of 20 is measured too slow.
- **Decided (owner, 2026-12-09): public reads stop showing drafts, in b2.** catalog's public reads show drafts today. `GET /v1/events` without `status` lists them, `?status=draft` lists only them, and `GET /v1/events/{id}` and `/slug/{slug}` return them. From slice (d), businesses keep unfinished events there. So public reads see published events only (a draft is 404 to them, the public list ignores `status=draft`), and drafts are read through the business route. TicketStudio's box office reads published events only, so it does not change.

- [x] **Task b1: contract for C11's list, the mock and the gateway client (TicketStudio).**
  - Schema: `BusinessEventPage` (`items`: C1 events, `nextCursor`), exported as `catalog.business-event-page.v1` with an example; `gateway.businessEvents(token, { limit, cursor })` returns a typed `Result`.
  - Mock: events carry the creating member's business (the sample events belong to the sample business); `GET /v1/business/events` answers the caller's business's events in every status, newest first, by an opaque cursor; 403 for a token without `business`, 400 for a tampered cursor.
  - Acceptance: the contract exports and the mock passes it; unit tests for "only my business's events, drafts included", "newest first across two pages", "another business sees none", "a buyer gets 403".
  - Verify: `npx vitest run --project server`, `npm run contracts:export` leaves no diff. Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, `contracts/http/*`, specs. Size: M.
- [x] **Task b2: the business's events in catalog (ticketmesh).**
  - `repo.listByBusiness(businessId, { limit, cursor })` in the Mongo and memory repos, newest first, keyset cursor; the index above; `GET /v1/business/events` needs `X-Business-Id` (403 without it).
  - Gateway route `/v1/business` → catalog, sidecar policy `GET /v1/business=role:business`, in Compose and Terraform; the contract copied from TicketStudio and tested in catalog.
  - Public reads stop showing drafts (above): `GET /v1/events` lists published events only, a draft by id or slug is 404; catalog tests and the e2e that read drafts updated.
  - Acceptance: e2e "two businesses each see only their events, a draft included, newest first, across two pages; a buyer gets 403"; the existing e2e and TicketStudio's real-stack e2e still pass.
  - Verify: catalog unit and integration tests (`make test-catalog-it`, owner), `make e2e` (owner), `make tf-check`. Files: `catalog/src/{app,repo,domain}.ts`, `catalog/test/*`, `docker-compose.yml`, `infra/terraform/prod/services.tf`, `e2e/*`, `contracts/*`. Size: M.
- [x] **Task b3: `/studio` lists my events (TicketStudio).**
  - Each row: date, name, venue, a status badge in text and shape (not colour alone), tickets left; a draft says "Not on sale yet". Newest first; "Show more" follows the cursor as a link, so it works without JavaScript.
  - States: empty (a lede and "Create an event", which leads to `/studio/events/new`; until slice (d) that page says the wizard is coming), error (the gateway did not answer: a designed message and "Try again", the header still usable), and the pending state of "Show more" with JavaScript.
  - Acceptance: e2e on the mock and on ticketmesh: a new business sees the empty state; after its event is created through the gateway, the list shows it as a draft, then published with its tickets left; another business does not see it; axe 0 in both languages and themes; `/studio` JS ≤ 60 KB gzip in `bundle.e2e.ts`.
  - Verify: `npm run check`, unit tests, `npm run test:e2e`, `E2E_GATEWAY=real npx playwright test` (owner). Files: `src/routes/studio/+page.{server.ts,svelte}`, `src/routes/studio/events/new/+page.svelte`, `messages/*.json`, `tests/studio.e2e.ts`, `tests/bundle.e2e.ts`. Size: M.

### Checkpoint (b)

- [x] T2 passes e2e against the mock and against ticketmesh; C11's list identical in both repos; budgets and axe recorded in verified-facts. (2026-12-10: mock 104 passed, 1 skipped, lapse 3/3; ticketmesh 101 passed, 4 skipped; `/studio` 55.0 KB; axe 0; `diff -rq contracts/http` empty.)
- [x] Docs in both repos (README en/es, architecture, contracts, verified-facts); then plan slice (c) in detail.

### Slice (c): the block editor and the venue library (T3, T4)

Decisions for this slice (confirmed by the owner on 2026-12-10):

- **The routes are the business's own, under `/v1/business/venues`**, as slice (b) did for events: the gateway prefix `/v1/business` already reaches catalog's sidecar, and its policy grows from `GET` to `GET`, `POST` and `PUT` (`role:business`). A venue of another business is **404**, not 403, so one business cannot learn that another's venue exists.
- **A venue holds its details and its saved layouts:** name, address, city, optional coordinates (lat, lng), and up to 10 layouts, each with a name and layout v2 blocks. **A saved layout has no prices:** prices belong to an event (T5's "a price per block"), so a venue's block is layout v2's block without `priceCents`, the same zod schema with that field omitted. The wizard (slice d) copies a layout into the event and asks for the prices, so editing the event never changes the venue (R9).
- **Writes replace the whole venue (`PUT`) with a `version`**, which the answer returns. A stale version is **409** (two tabs, two devices), so the Studio says "changed elsewhere" and reloads instead of overwriting. A venue is small (10 layouts of a few thousand seats at most), so one document and one write are simpler than sub-resources.
- **The editor edits data:** `src/lib/studio/layout.ts` holds every rule as a pure function (add, change, move and remove a block; rows × seats; aisles; removed seats; standing capacity; unique block names and ids; a total within catalog's 100,000), and the editor only calls it. The preview is the box office's `VenuePlan` and `SeatMap`, fed the edited object, rebuilt off the input's frame.
- **No numbering direction in v1.** T3 lists it, but layout v2 has no such field and the box office numbers seats left to right. Adding it changes C1 in both repos and the seat map, so it waits for a venue that needs it (an open question for the owner).
- **No new dependency.** Coordinates are typed or taken from the browser's location (SPEC decision 4).

- [x] **Task c1: contract C10, the mock and the gateway client (TicketStudio).**
  - Schemas: `VenueBlock` (a layout v2 block without `priceCents`), `VenueLayout` (id, name, blocks), `VenueInput` (name, address, city, coordinates?, layouts), `Venue` (adds id, version, createdAt, updatedAt) and `VenuePage` (items, nextCursor; newest change first). Exported to `contracts/http` as `catalog.venue` and `catalog.venue-page`, with examples.
  - Gateway client: `venues(token, {limit, cursor})`, `venue(token, id)`, `createVenue(token, input)`, `putVenue(token, id, input, version)`.
  - Mock: venues owned by a business; the sample business has one venue with one layout (the sample theatre's); another business's venue is 404; a stale version is 409; an invalid layout is 400 with the field.
  - Acceptance: contract files export, mock answers validate against them; unit tests for ownership, paging, the version conflict, and a layout over the seat limit.
  - Verify: `npx vitest run --project server`, `npm run contracts:export` with no other diff. Files: `src/lib/api/schemas.ts`, `src/contracts/http.ts`, `src/lib/server/gateway.ts`, `src/mocks/{venue-library,handlers}.ts`, specs. Size: M.
- [x] **Task c2: venues in catalog, scoped to the business (ticketmesh).** (2026-12-10, ticketmesh 3640ff1: `make test-catalog-it` 103/103, ten concurrent saves of one version → one wins; `make e2e` passes with `TestBusinessKeepsItsVenues` and `TestContractRoutes`.)
  - `venues` collection with `businessId`, `version`, `createdAt`, `updatedAt`; index `{ businessId: 1, updatedAt: -1, _id: -1 }`.
  - `GET /v1/business/venues?limit&cursor`, `POST /v1/business/venues`, `GET /v1/business/venues/{id}`, `PUT /v1/business/venues/{id}` (body with `version`; 409 when stale, 404 for another business's venue). Policy `GET /v1/business=role:business;POST /v1/business=role:business;PUT /v1/business=role:business` in Compose and Terraform. Contract files copied from TicketStudio.
  - Acceptance: unit and integration tests (ownership, paging, the conflict under concurrency: two `PUT`s of one version → one 200, one 409); e2e `TestBusinessKeepsItsVenues` (two businesses, create, edit, conflict, another business 404, a buyer 403).
  - Verify: catalog tests, `make test-catalog-it`, `make e2e` (owner). Files: `catalog/src/{domain,venues,app}.ts`, tests, `docker-compose.yml`, `infra/terraform/prod/services.tf`, `e2e/venues_test.go`, `contracts/http/*`. Size: M.
- [x] **Task c3: the editing rules (TicketStudio).** (2026-12-10: 24 unit tests, among them 2,000 random edits that each leave a layout C10 accepts; add functions also give a free name, "Platea 2"; issues are codes the page words in either language.)
  - `src/lib/studio/layout.ts`: `addSeated`, `addStanding`, `updateBlock`, `moveBlock(up|down)`, `removeBlock`, `setRows` (labels, seats per row), `toggleAisle`, `toggleRemoved`, `capacityOf`, and `validateLayout` returning field errors in plain words (as the API's 400 names them). Block ids come from names (`platea`, `platea-2`), stable once made.
  - Acceptance: unit tests for each rule and its limits (1–50 rows, 1–100 seats per row, aisles and removed seats within the row, capacity 1–100,000, unique names); the result always parses as layout v2 without prices.
  - Verify: `npx vitest run --project server`. Files: `src/lib/studio/layout.{ts,spec.ts}`. Size: S.
- [x] **Task c4: the block editor with its live preview (TicketStudio).** (2026-12-10: 6 component tests in Chromium, axe 0; typing in a 2,000-seat room: worst event 48 ms, key to frame 34 ms. The preview follows the form 80 ms later. Prices are optional in the seat map, and `VenuePlan` takes `onselect`. The 90 KB route budget moves to c5, where the route is.)
  - `src/lib/components/block-editor/`: the list of blocks (name, kind, size), the selected block's form, and the preview with `VenuePlan` and `SeatMap` only (not the hold or live code). Reorder with buttons and with Alt+↑/↓, announced in a live region; every action works with the keyboard.
  - Acceptance: component tests in Chromium (keyboard model, announcements, axe 0); INP ≤ 200 ms while typing in a 2,000-seat layout, measured in Chromium; the editor's route ≤ 90 KB JS gzip.
  - Verify: `npx vitest run --project client`, the INP measurement recorded in verified-facts. Files: `src/lib/components/block-editor/*`, stories. Size: M.
- [x] **Task c5: the venue library pages (TicketStudio).** (2026-12-10: list, new and edit pages with one shared form; the layouts post as hidden JSON the editor keeps current, so without JavaScript the details save and the layouts stay as saved (the page says so), not one plain form per block as first planned. Built JS: list 54.1 KB, editor 68.5 KB. Checked by hand on the mock: create, save, the second tab's 409 and its reload. The block editor's name field is now "Block name", so a venue page has one "Name".)
  - `/studio/venues` (the list, empty state, "Add a venue"), `/studio/venues/new` and `/studio/venues/{id}` (details, layouts, the editor). Saves through form actions; without JavaScript each block is a plain form (slower, complete). "Changed elsewhere" on a 409. A "Venues" link in the Studio.
  - Acceptance: e2e on the mock and on ticketmesh: create a venue with a seated and a standing block, reload, it is there; edit it in two tabs, the second save says it changed elsewhere; another business gets the designed 404; axe 0 in both languages and themes; budgets (≤ 60 KB the list, ≤ 90 KB the editor) in `bundle.e2e.ts`.
  - Verify: `npm run check`, unit tests, `npm run test:e2e`, `E2E_GATEWAY=real npx playwright test` (owner). Files: `src/routes/studio/venues/**`, `messages/*.json`, `tests/venues.e2e.ts`, `tests/bundle.e2e.ts`. Size: M.

### Checkpoint (c)

- [x] T3 and T4 pass e2e against the mock and against ticketmesh; C10 identical in both repos; INP with 2,000 seats, budgets and axe recorded in verified-facts. (2026-12-10: mock 112 passed, 1 skipped, lapse 3/3; ticketmesh 109 passed, 4 skipped; `make e2e` green once a map-order flake in the refresh test was fixed; event page 61.7 KB, picker 67.9 KB, venue list 54.1 KB, editor 68.4 KB; editor INP 32 ms; axe 0.)
- [x] Docs in both repos (README en/es, architecture, contracts, verified-facts); then plan slice (d) in detail.

### Slice (d): the wizard and drafts (T5, T6)

What catalog does today (read 2026-12-10): `POST /v1/events` already creates a **draft** owned by the caller's business, but it takes the whole event at once (slug, currency, a seat map with every price; `limits` optional), there is no `PATCH`, an event has no description, and `POST /v1/events/{id}/publish` does not ask for a purchase limit. `Limits` is `{ maxPerOrder: 1–50 }` or `{ onePerAccount: true }`.

Decisions for this slice (confirmed by the owner on 2026-12-10):

- **A draft may be partial.** The wizard saves at every step, so a draft holds only what is filled in: the details first, then a layout (copied from a venue or new), then prices, then the limit. catalog accepts a draft without `seatMap`, prices or `limits`, and **publish refuses** (422 `event_incomplete`, naming the missing fields) until all are there. A published event is unchanged.
- **`PATCH /v1/events/{id}` edits a draft**, a JSON merge patch of the top-level fields (`name`, `description`, `startsAt`, `venue`, `seatMap`, `limits`), with the `version` it was read at, as venues do: stale is 409 `version_conflict`; once published it is 409 `event_not_draft`. Only the business's own drafts (another business's is 404).
- **A description** (plain text, up to 2,000 characters) joins the event in C11 and C1's event, optional; the event page shows it from slice (e). This changes C1 in both repos (an optional field, so the box office keeps working).
- **The slug is the BFF's:** from the name plus a short random suffix (`noche-de-cumbia-4k2p`), fixed at creation; a taken slug (409) is retried with a new suffix. **The currency is USD** for v1 (Ecuador); the field stays, so another currency is a later choice.
- **The layout is a copy (R9):** picking a venue's layout copies its blocks into the draft's seat map, with a venue reference `{ venueId, layoutId }` kept for the record; editing the draft's layout never touches the venue. A new layout can be saved to the library from the wizard (a C10 `PUT`).
- **The purchase limit in the Studio is 1–10 per order or one per account** (SPEC T5), no default; catalog keeps its 1–50.

- [x] **Task d1: contract C11's drafts and the mock (TicketStudio).** Done 2026-12-10. The list's items are `EventDraft` (with `version`), so the Studio's list against ticketmesh needs d2 before the next real run.
  - Schemas: `EventDraftCreate` (name, startsAt, description?), `EventDraftPatch` (+ `version`), `EventDraft` (every field optional but the id, slug, status, version), the `event_incomplete` and `event_not_draft` errors; `description` optional in C1's event. Gateway client: `createDraft`, `getDraft`, `patchDraft`, `publish`. Mock: drafts per business, stale and published 409s, publish refused while incomplete. Contract files exported.
  - Acceptance: unit tests for ownership, the version conflict, patching after publish, publish preconditions naming each missing field. Verify: server tests, `contracts:export`. Size: M.
- [x] **Task d2: drafts in catalog (ticketmesh).** Done 2026-12-10 (ticketmesh `dae0cca`). Publishing now asks for a limit, so ticketmesh's e2e and k6 events carry `maxPerOrder: 10`.
  - `POST /v1/events` takes a partial draft; `GET /v1/business/events/{id}` reads one draft of mine; `PATCH /v1/events/{id}` with version; publish checks completeness; `description` stored and returned. Sidecar policy adds `PATCH /v1=role:business` where needed (Compose and Terraform). Contracts copied.
  - Acceptance: unit and integration tests (ten concurrent `PATCH`es of one version → one wins; patch after publish 409; publish incomplete 422); e2e `TestBusinessDraftsAnEvent`. Verify: catalog tests, `make test-catalog-it`, `make e2e` (owner). Size: M.
- [x] **Task d3: the wizard's steps (TicketStudio).** Split: **d3a done** (details, limit, review; 2026-12-10), **d3b done** (layout, prices; 2026-12-10).
  - `/studio/events/new` (details → creates the draft) and `/studio/events/{id}/edit/{details|layout|prices|limit|review}`, a step list that says what is done; each step is a form action that patches the draft; the layout step picks a venue's layout (copy) or opens the block editor; prices per block with `money` input; the limit as radio cards with the stepper; review lists what the buyer will see. Without JavaScript each step posts as a plain form.
  - Acceptance: component and server tests per step; INP and axe as in (c); budget ≤ 90 KB for the layout step. Size: L, split into d3a (details, limit, review) and d3b (layout, prices) if it grows.
- [x] **Task d4: autosave and resuming (TicketStudio).** Done 2026-12-10: autosave posts the step's own form action with `autosave=1` (no new endpoint); the copy of a venue layout is a choice and is never autosaved; `/studio/events/{id}` resumes.
  - With JavaScript, changes save after a pause (debounced, idempotent by version); "Saved" and "Changed elsewhere" states; a reload or another device opens the draft at its first unfinished step; drafts open from the Studio list.
  - Acceptance: e2e on the mock and on ticketmesh: create a draft, reload, continue on a second context, finish to review; two tabs conflict; another business 404; axe in both languages and themes. Size: M.
- [x] Checkpoint (d), done 2026-12-10: T5 and T6 pass e2e on both; C11 identical in both repos; budgets and axe recorded; docs in both repos; then plan slice (e) in detail.

### Slice (e): publish and share (T7)

What exists today (read 2026-12-10): catalog publishes with `POST /v1/events/{id}/publish` (422 `event_incomplete` while something is missing) and the outbox sends `catalog.event.published.v2`, from which inventory makes the seats and standing places; the BFF's gateway client already has `publishEvent`; the mock publishes, and its availability is drawn from the event's blocks. Once published, every `PATCH` is 409 `event_not_draft`, so name, date and description cannot change yet. `/studio/events/{id}` resumes a draft and sends a published event back to the list; the list links a published event to its public page.

Decisions for this slice (confirmed by the owner on 2026-12-10):

- **Publishing confirms with a checkbox, not a dialog.** The review step, once nothing is left to do, shows what locks (the layout and the prices, from which the seats are made; the limit) and what stays editable (name, date and time, description), a required "I understand" checkbox and a "Publish" button: one plain form, with or without JavaScript. A 422 names what is missing and links to that step.
- **After publishing, name, date and time, and description stay editable (SPEC decision 6); nothing else.** catalog accepts a `PATCH` of those three fields on a published event, at its `version` (stale 409 `version_conflict`), and still refuses any other field with 409 `event_not_draft`. No new contract file: C11's rules change in words, and ticketmesh's e2e covers it. A changed date does not notify buyers yet (that is F6, with B13); the form says so.
- **`/studio/events/{id}` becomes the event's Studio page once published:** its status, date and venue, tickets left (C2), the public link with "Copy link" and, where the browser has it, the system share sheet (Web Share API; otherwise only copy), and the details form (name, date, description). A draft still resumes at its first unfinished step. The Studio list links every event there; the public page is one tap further.
- **The 3-minute walkthrough is an e2e:** a business with no events creates a two-block event (one seated section, one standing zone), prices it, sets the limit and publishes, then a buyer buys a ticket of it on the box office; the test asserts the whole run takes ≤ 3 minutes, against the mock and against ticketmesh.
- **Budget:** the Studio event page is one of "the other Studio pages", ≤ 60 KB gzip. **Changed by the owner on 2026-12-10 to ≤ 65 KB**: as planned it measured 63.3 KB; without the toast 62.1, without autosave 61.3, without both 60.2 (the new-event page alone is 58.8).

- [x] **Task e1: details stay editable after publishing (ticketmesh).** Done 2026-12-10 (ticketmesh `c523d94`): catalog unit 103, integration 123 of 123 and `make e2e` pass (owner); the mock follows in e2.
  - catalog: `PATCH /v1/events/{id}` on a published event accepts only `name`, `startsAt`, `description` with `version`; any other field is 409 `event_not_draft`; public reads show the change at once. Contract text in C11 (both repos' docs), no schema change.
  - Acceptance: unit and integration tests (published: details patch ok and bumps the version; a `seatMap`, `venue` or `limits` patch 409; stale 409); e2e `TestBusinessEditsAPublishedEvent`. Verify: catalog tests, `make test-catalog-it`, `make e2e` (owner). Size: S.
- [x] **Task e2: publish from the review (TicketStudio).** Done 2026-12-10 (`436078c`, e2e fixes `22ee90a`, `4f489c3`): 391 server tests; the wizard's e2e 9 of 9 on the mock and the whole suite 120 passed, 4 skipped against ticketmesh (owner); budgets in verified-facts.
  - The review's publish form (checkbox, what locks, what stays), a `publish` action (422 names the missing step; stale and another business as elsewhere), then the event's Studio page; the wizard's steps send a published event to that page. Mock: details `PATCH` on published events as in e1.
  - Acceptance: server tests (publish ok, incomplete 422, checkbox missing, another business 404); e2e: publish, then the public page is on the home page and sells. Verify: server tests, e2e on the mock and ticketmesh (owner). Size: M.
  - Built: a design-system `Checkbox` (native, `required`, error tied by `aria-describedby`); the publish form posts `confirm` and the review's version (`novalidate`, so an unticked box is said by the server in the page's language); a draft changed since the review is "changed elsewhere"; catalog's `missing` parts map to the steps (venue and seatMap to Layout, prices, limits to Limit); a 409 `conflict` (published in another tab) goes to the event's page. `/studio/events/{id}` shows a published or cancelled event (name, status, public page link); e3 fills it in. The home page check runs on the mock only: against ticketmesh the home page lists the 24 soonest events, past ones included, so a run's event may not be there.
- [x] **Task e3: the event's Studio page (TicketStudio).** Done 2026-12-10: 393 server tests, 63.3 KB; e2e on the mock (126 passed, lapse 3 of 3) and on ticketmesh (123 passed, 4 mock-only skipped) (owner).
  - Status, date, venue, tickets left, public link, "Copy link" (a toast says it is copied), share sheet where available, the details form after publishing (saves itself as the wizard's steps do); the list links each event here. ≤ 65 KB (was 60; owner, 2026-12-10).
  - Acceptance: server tests (published page, details patch, stale 409, another business 404); e2e: copy puts the link on the clipboard, a details edit shows on the public page, axe in both languages and themes, no JavaScript. Verify: e2e on both (owner). Size: M.
  - Built: `/studio/events/{id}` loads a published or cancelled event (a draft still resumes), tickets left from C2 (unknown is said, not hidden), and the public link as an absolute URL in the page's language. Its `details` action patches name, startsAt and description at the version read and stays on the page (`{ saved, version }`, so the wizard's `Autosave` drives it); stale is 409 with what was typed, `event_not_draft` (cancelled meanwhile) reloads the page. Copy and Share appear only once the page runs and the browser has them; the `Toaster` is mounted on this page only, so no other page pays for it. The Studio list links every row here.
- [x] **Task e4: the 3-minute walkthrough (TicketStudio).** Done 2026-12-10 (`7376908`): published in 0.8 s on the mock and 1.0 s on ticketmesh (owner).
  - The e2e above, timed; a buyer then holds and pays for a seat of the new event; the time is recorded in verified-facts.
  - Acceptance: passes on the mock and on ticketmesh, ≤ 3 minutes each. Size: S.
  - Built: `tests/walkthrough.e2e.ts`. The clock runs from the login page to the published event's page; the business is new (against ticketmesh made through the admin endpoint, against the mock a fourth seeded business, `debut@sample.test`, so the empty `quiet` one stays empty); a section at $25 and a standing zone at $12, one per account. The buyer's part (register, pick, hold, pay, "Paid") is timed apart and logged; only the business's part has the 3-minute limit.
- [x] Checkpoint (e), 2026-12-11: both CIs green (TicketStudio `0af16d0`, ticketmesh `14c16d5`); the 50 shared contract files byte-identical; e2e on the mock 127 passed (1 skipped) and the lapse config 3 of 3, against ticketmesh 124 passed (4 mock-only skipped); ticketmesh's `make e2e` from e1 still stands (no code change since); budgets and the walkthrough in verified-facts; READMEs en/es updated in both repos. Review: the slice's design matches SPEC-studio and C11; two follow-ups in tasks/todo.md (the refresh guards live in one process's memory, which matters on Vercel; the walkthrough is a script's time, not a person's). The lapse flake's cause was found and fixed in this slice. Then Checkpoint F3.

### Checkpoint F3

**Closed 2026-12-11; phase F3 is done.** Both CIs green (TicketStudio `639d9b6`, ticketmesh `a79859a`), contracts byte-identical, e2e on both stacks, every budget met ([verified-facts](../docs/verified-facts.md)).

- [x] T1–T7 pass e2e against the mock in CI and against ticketmesh locally; budgets met and recorded (Studio JS, INP, the 3-minute walkthrough); axe 0; both languages.
- [x] C8–C11 contract tests pass on both sides; C4 views updated in both repos (businesses, venues, refresh).
- [x] Docs improved in both repos: README en/es, architecture, specs, plans, ADRs, contracts and verified-facts.
- [x] ticketmesh B11 and the venue library pass their unit, integration, e2e and k6 checks (a k6 run on the refresh and the business's event list).

**The plan for Checkpoint F3 (confirmed by the owner on 2026-12-11):**

- [x] **F3-1, refresh across instances (both repos; decision first).** Done 2026-12-11 (ticketmesh `606c1ab`, TicketStudio `d98d7e3`; `make test-identity-it` and `make e2e` pass, owner): ticketmesh auth's `SpendRefresh`, ADR 0011, the e2e case; the mock and `gateway.spec.ts` follow. The BFF's guards (one trade per token, a spent token's successor for 30 s) live in one process's memory, which on Vercel is one function instance. **Proposed:** move the rule to ticketmesh, where every instance asks: a spent refresh token used again while its successor has never been used answers that same successor pair, whatever the time since (up to the successor's own expiry); once the successor has been used, a reuse still revokes the family as today. The BFF keeps its in-process guards as a cheap first line. This changes C9's rules in words (no schema change), with unit and integration tests in auth and a case in ticketmesh's e2e; ADR 0011 in ticketmesh records it. Alternative: a shared store for the BFF (Redis or Vercel KV), which adds a service to run. Size: M.
- [x] **F3-2, k6 on the Studio's reads (ticketmesh).** Done 2026-12-11 (ticketmesh `fdf0187`; owner's `make load-studio`: refresh p95 18.6 ms, list p95 14.7 ms, 0 errors, no session lost): each business keeps 25 drafts, so each read is a full page with a cursor. `load/studio.js`, `make load-studio`: 50 businesses log in, then each refreshes its session and lists its events (`GET /v1/business/events`) for 60 s. **Proposed thresholds:** refresh p95 ≤ 150 ms, list p95 ≤ 200 ms, no errors, no family revoked. Owner runs it; numbers in ticketmesh's verified-facts. Size: S.
- [x] **F3-3, INP on the wizard (TicketStudio).** Done 2026-12-11 (`src/lib/studio/PricesStep.svelte.spec.ts`; owner's Chromium run: event timing worst 32 ms, key to frame worst 40 ms): 2,000 seats in 20 blocks, so 20 price fields; it also checks the pause saves once. The editor's 2,000-seat preview was measured in c4; the wizard's steps were not. A Chromium component test (Vitest browser) of the prices step on a 2,000-seat layout, typing a price, must stay ≤ 200 ms. Owner runs it. Size: S.
- [x] **F3-4, docs and C4 (both repos).** Done 2026-12-11 (TicketStudio `639d9b6`, ticketmesh `a79859a`; exports rendered again by the owner). C4 views checked against the code (businesses, venues, drafts, the refresh rule after F3-1), contracts READMEs, SPEC-studio's success measure with the walkthrough's numbers, ADR index; one `docs(...)` commit per repo.
- [x] **F3-5, the checkpoint's runs (owner).** Done 2026-12-11; numbers in verified-facts. Both CIs green; e2e on both stacks; `make e2e`, the k6 run, the INP test; contracts byte-identical.
- Open question for the owner: what an admin (no business) sees on `/studio` (today the designed error state after a 403). **Proposed:** keep it for F3 and give admins their own area in F6.

**Every checkpoint (owner, 2026-12-08):** besides its checks, improve the READMEs (en and es) and all the docs of both repos, not only the lines the slice touched; one `docs(...)` commit per repo.

## Risks and mitigations

| Risk                                                                             | Impact | Mitigation                                                                                                                        |
| -------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Refresh rotation races parallel requests and revokes a good session              | High   | One refresh per request in the BFF; the backend's grace window for the just-replaced token; a concurrency test on both sides      |
| Moving `organizer` to `business` breaks the seed, F2's e2e or the ticketmesh e2e | Medium | The seeded organizer becomes the sample business's member in the same task (a4); both e2e suites run before the checkpoint        |
| The editor's preview of 2,000 seats misses INP ≤ 200 ms while typing             | Medium | Rebuild the preview off the input's frame (debounced, keyed by block); measure in Chromium in c4 before building the wizard on it |
| The editor's route outgrows 90 KB because it pulls the picker's code             | Medium | Reuse only `VenuePlan` and `SeatMap` (not the hold and live code); measure in c4 with `$TMPDIR/measure.mjs`, as for the picker    |
| Autosave makes many writes and a slow backend makes typing lag                   | Low    | Debounced saves off the input path; idempotent `PATCH`; a "saved / saving / not saved" status on every step                       |

## Open questions

- None blocking slice (a). The spec's six decisions are recorded in [SPEC-studio.md](../SPEC-studio.md#decisions-owner-2026-12-09).
- What an admin, who has no business, sees on `/studio`: today the gateway answers 403 and the page shows its error state.
