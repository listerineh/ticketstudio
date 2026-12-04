# Implementation Plan: `storefront` v1 (F2) with ticketmesh B12

Spec: [SPEC-storefront.md](../SPEC-storefront.md). Phase 1's plan stays in [plan.md](plan.md); task list: [todo-storefront.md](todo-storefront.md).

## Overview

Five vertical slices (a–e). Each one lands in both repositories in the same order: the contract as Zod schemas, mock handlers and tests in TicketStudio; the UI against the mock; the endpoint in ticketmesh with its own tests; the same e2e on the real stack. Slice (a) is planned task by task below. Slices (b)–(e) are outlined, and each gets its task-level plan at the previous slice's checkpoint, when the code it builds on exists.

## Architecture decisions

- **Contract first, in TicketStudio.** Every new endpoint (C1–C7) is a schema in `src/lib/api/schemas.ts` and a stateful MSW handler before any UI uses it. ticketmesh then implements the same shapes, and the real-stack e2e proves they match (as in Checkpoint C, where real responses passed the schemas).
- **Layout v2 is a new event version, not an edit of v1.** inventory (Go) consumes `catalog.event.published.v1` with `seatMap.sections`. Blocks arrive as `catalog.event.published.v2` with `seatMap.blocks`, a new JSON schema in `contracts/events/`. catalog publishes v2 for new events; inventory accepts both; v1 stays valid for the seeded events. Seat ids keep inventory's `section-row-number` format, so removed seats and aisles never renumber.
- **Availability is a separate read.** The event page is cacheable (`s-maxage=60, stale-while-revalidate`); seat states come from C2 through a BFF endpoint (`/events/{slug}/availability`), polled every 5 s while the page is visible until slice (c) adds live updates.
- **The seat map is one Svelte component over plain SVG.** No library. One `<g>` per row, one element per seat, a roving tabindex for the keyboard. Its state model (available, held, sold, selected, unavailable for the limit) lives in a pure TypeScript module that is unit-tested apart from the rendering.
- **The event page's LCP element is set in Geist.** Anton appears only in the bands, so the first paint never waits for it (the phase 1 finding).

## Task list

### Slice (a): see the show and its seats

- [ ] **Task a1: contract for C1, C2 and C7 (TicketStudio).**
  - Schemas: layout v2 blocks (seated with `gaps` and `removed`, standing with `capacity`), `limits`, availability (`version`, `seats`, `zones`), and event by slug.
  - Gateway client: `getEventBySlug(slug)`, `availability(eventId)`.
  - Mock: a sample event with two seated blocks and one standing zone (labelled sample), a 2,000-seat stress event, availability that changes between calls.
  - Acceptance: every fixture parses; the client maps 404 and contract breaks as in phase 1; the v1 events still parse (the seeded ones).
  - Verify: `npx vitest run --project server`. Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, specs. Size: M.
- [ ] **Task a2: layout v2 and event by slug in catalog (ticketmesh).**
  - `EventCreate` accepts `seatMap.blocks` (v2) or `seatMap.sections` (v1); capacity counts standing zones; `limits` stored.
  - `GET /v1/events/slug/{slug}`; publish emits `catalog.event.published.v2` for v2 events.
  - Contract: `contracts/events/catalog.event.published.v2.schema.json` and its example; producer test.
  - Acceptance: v1 and v2 events both create, publish and read; a duplicate slug is still a 409; an unknown slug is a 404.
  - Verify: catalog's tests and contract tests (`make test`). Files: `catalog/src/{domain,app,repo,outbox}.ts`, `contracts/events/*`, tests. Size: M.
- [ ] **Task a3: per-seat availability in inventory (ticketmesh).**
  - inventory consumes v2 (seated blocks become seats with the same id format; removed seats are skipped; standing zones become zone rows with a counter, used by slice d).
  - `GET /v1/inventory/events/{id}/availability` → `{version, seats, zones}`; `version` changes on every hold, release, sale and expiry.
  - Acceptance: v1 and v2 events both materialise; the endpoint shows held and sold seats; a k6 read stays within phase 8's availability p99.
  - Verify: Go tests with `-race`, the contract consumer test, k6 smoke. Files: `inventory/internal/{events,seats,store,api}/*`, migration. Size: M.
- [ ] **Task a4: home page lists what is on sale (S1).**
  - `/` loads published events (server side), cards with name, date, venue, city and "from" price; "sample" label on sample data; empty and error states.
  - Acceptance: renders without JavaScript; prices in the event's currency and the visitor's language.
  - Verify: e2e (mock), axe. Files: `src/routes/+page.{server.ts,svelte}`, an `EventCard` component, messages. Size: S.
- [ ] **Task a5: the event page by slug (S2).**
  - `/events/{slug}`: server load, Open Graph and Twitter tags (title, date, venue; the default image until F4), cache headers, designed 404.
  - LCP element in Geist; blocks with prices; the map slot (filled by a6).
  - Acceptance: Lighthouse mobile LCP ≤ 1.2 s and CLS ≤ 0.05 on the preview build; JS ≤ 60 KB gzip on this route (manifest script in CI).
  - Verify: e2e (mock), the bundle check extended to this route, Lighthouse run recorded in verified-facts. Files: `src/routes/events/[slug]/*`, `tests/storefront.e2e.ts`, `tests/bundle.e2e.ts`. Size: M.
- [ ] **Task a6: the seat map, read-only.**
  - `SeatMap` renders seated blocks from layout v2 and availability; standing zones as a count; states by shape and pattern plus an accessible name per seat; a legend.
  - Keyboard: arrow keys across seats and rows, Home/End per row; focus visible; nothing selectable yet (slice b).
  - Acceptance: axe 0; every state distinguishable in greyscale; a 2,000-seat map renders and moves focus with INP ≤ 100 ms in Chromium.
  - Verify: component tests (Chromium), stories, a web-vitals measurement in a browser test. Files: `src/lib/components/seat-map/*`, a pure `seat-model.ts` with unit tests. Size: M.
- [ ] **Task a7: the event page polls availability.**
  - BFF endpoint `/events/{slug}/availability` (no cache), the page polls it every 5 s while visible and repaints only changed seats.
  - Acceptance: a seat held in another session shows as held within 5 s; polling stops when the tab is hidden.
  - Verify: e2e with two browser contexts (mock), unit test of the diff. Files: `src/routes/events/[slug]/availability/+server.ts`, the map's update path. Size: S.

### Checkpoint (a)

- [ ] S1 and S2 pass e2e against the mock in CI and against ticketmesh (`E2E_GATEWAY=real`) locally, with a v2 event created through the API.
- [ ] Budgets recorded in `docs/verified-facts.md`: event page LCP, JS, CLS; map INP with 2,000 seats; availability p99 from k6.
- [ ] Review with you; then the task-level plan for slice (b).

### Slice (b): pick and hold seats (S3 seated, S4, S5)

Planned at Checkpoint (a), 2026-11-30, on the code slice (a) built. Seated blocks only; standing zones join in slice (d).

Decisions for this slice:

- **The selection lives in the URL** (`/events/{slug}?seats=platea-B-4,platea-B-5`). It survives a reload and the round trip through log in (the guard's `next` keeps the query), and needs no storage.
- **A hold is a form action** (`?/hold`) with a hidden `Idempotency-Key` generated once per page render: a double tap or a retry after a timeout reuses it, so ticketmesh never makes two holds. It works without JavaScript; with it, the page updates in place.
- **The selection limit** is the event's `maxPerOrder`, capped at 10 (inventory's `maxSeatsPerHold`); `onePerAccount` means **one ticket per buyer account** (owner's decision, 2026-11-30: set when the event is created, either a maximum of tickets per buyer or just one). Without limits, 10.
- **The countdown** runs from the hold's `expiresAt` corrected by the server's clock (the BFF returns its `now`), so a phone with a wrong clock still shows the right time.

- [ ] **Task b1: contract for holds and C6 (TicketStudio).**
  - Schema and client for `GET /v1/inventory/holds?status=held` (C6, the caller's active holds).
  - A stateful mock: holds per buyer, a 409 `seats_unavailable` with `details.unavailable` when another buyer has a seat, idempotent replays, release, expiry; availability reflects mock holds.
  - Acceptance: every path above unit-tested through the client; the existing mock tests still pass.
  - Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, specs. Size: M.
- [ ] **Task b2: the caller's active holds in inventory (ticketmesh).**
  - `GET /v1/inventory/holds?status=held` → `{items: Hold[]}` for the caller (X-User-Id), newest first; a hold past `expiresAt` is not active. The sidecar's `GET /v1/inventory/holds=authenticated` already covers it.
  - Acceptance: another buyer's holds never appear; expired and released ones do not either.
  - Verify: Go unit tests (API) and an integration test (store), `make test-inventory-it`. Size: S.
- [ ] **Task b3: the venue plan and picking seats.**
  - The event page shows the room like a cinema (owner's decision, 2026-11-30): the stage, then each section laid out from it in the layout's order (first = nearest the stage), with name, price and seats or places left. Tapping a section opens it; the page keeps one section open at a time and the URL says which (`?section=platea`). Since b5 (owner's decision, 2026-11-30) an open section is its own route, `/events/{slug}/{section}`, below the same plan: the event page stays under its 60 KB budget and the picker (map, pick, hold, bar) has 65 KB. Old `?section=` links redirect there.
  - Inside a seated section, seats become selectable: `aria-selected`, click or Space toggles, only available seats; the limit stops more with a message; the selection mirrors `?seats=`.
  - A standing section shows its places left and a quantity stepper; holding standing places joins in slice (d) (C4), so until then the stepper is shown disabled with that said, not faked.
  - A pure selection model (toggle, limit, taken seats removed, URL round trip), unit-tested.
  - Acceptance: keyboard and pointer both work for the plan and the seats; axe 0; selecting on the 2,000-seat map stays under INP 100 ms; a seat that becomes held or sold by polling leaves the selection with a notice.
  - Files: a `VenuePlan` component, `src/lib/components/seat-map/*`, the event page. Size: M (L if the plan's drawing grows: then the plan and the selection split into two tasks).
- [ ] **Task b4: holding the selection (S4, S5).**
  - `?/hold` on the event page: anonymous visitors go to log in and come back with `?seats=` intact; the BFF places the hold with the form's key.
  - A 409 names the taken seats, marks them on the map, keeps the rest selected and offers one tap to hold what is left (S5).
  - Acceptance: works without JavaScript; a double submit makes one hold (same key); a 429 or 503 shows a retry message and keeps the selection.
  - Files: `src/routes/events/[slug]/+page.server.ts`, the page, messages, e2e. Size: M.
- [ ] **Task b5: the hold bar and resuming a hold (S4).** Starts by moving the picker to `/events/{slug}/{section}`: with b4 the event page reached 60.2 KB (budget 60).
  - The hold shows in a bar fixed to the bottom on phones (the poster's yellow action band): seats, total, the countdown, Release (`?/release`). At 60 s it says so; at 0 the hold lapses, the map refreshes and the selection returns.
  - Signed in, the event page loads the buyer's active hold for this event (C6), so a reload or a new tab finds it again.
  - Acceptance: countdown right with a skewed client clock; release frees the seats on the map; reload restores the bar.
  - Files: a `HoldBar` component (+ story, browser spec), the event page. Size: M.

### Checkpoint (b)

- [ ] S3 (seated), S4 and S5 pass e2e against the mock in CI and against ticketmesh locally, including two buyers racing for one seat on the real stack (one hold, one 409 recovered in one tap).
- [ ] Measured and recorded: tap → hold confirmed p95 ≤ 400 ms on the local stack; seat selection INP with 2,000 seats.
- [ ] Review; then the task-level plan for slice (c).

Decided at planning (owner, 2026-11-30): the limit is configured when the event is created: a maximum of tickets per buyer, or exactly one (`onePerAccount`, one ticket per account).

### Slice (c): pay and watch it settle (S6)

Checkout from the hold with the three labelled sample cards; the order page with live status over the notifier WebSocket (ticket from the BFF, CSP `connect-src` for the gateway); retry with another card while the hold lasts. ticketmesh: **C5 order from a hold** in the orders saga (someone else's hold → 404, expired → 409), and C3 availability changes on the notifier, replacing the polling.

### Slice (d): standing zones and purchase limits (S3 standing)

Quantity stepper per zone; mixed holds (seats and zones); limits shown and enforced. ticketmesh: C4 zone counters (`UPDATE … WHERE available >= n`), limits in orders (max per order; one per account by a unique index), with B12's concurrency tests (200 buyers on 50 places → 50; 20 orders from one account → 1).

### Slice (e): my tickets and resume (S4 resume, S7)

`/orders` list and detail; the current hold found again after a reload. ticketmesh: C6 `GET /v1/orders` for the buyer (cursor).

### Checkpoint F2

- [ ] S1–S7 pass e2e against the mock in CI and against ticketmesh locally; budgets met and recorded; axe 0; both languages.
- [ ] ticketmesh B12 (with C5 and C7) passes its concurrency, contract and k6 checks; its README and verified-facts updated.

## Risks and mitigations

| Risk                                                                     | Impact | Mitigation                                                                                                                                |
| ------------------------------------------------------------------------ | ------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Layout v2 breaks inventory's consumer of v1 events                       | High   | A new event type (v2) beside v1; inventory accepts both; contract tests for producer and consumer before the switch                       |
| C5 changes the orders saga, the most delicate code in ticketmesh         | High   | Its own slice (c) with tests for each failure (foreign hold, expired hold, replay with the same key) and the existing saga e2e kept green |
| A 2,000-seat SVG misses the INP budget on a mid-range phone              | Medium | Measured in a6 with CPU throttling; if it misses, render rows lazily or switch the dense blocks to a canvas layer, decided on numbers     |
| Polling availability every 5 s loads the backend during an on-sale spike | Medium | Small cacheable response with `version`; the BFF answers 304 when unchanged; replaced by notifier pushes in slice (c)                     |
| The event page's LCP still misses 1.2 s                                  | Medium | Geist for the LCP element, CSS inlined, fonts preloaded (phase 1); measure on the first build of a5 before adding the map                 |
| Two repositories drift                                                   | Medium | The schemas in TicketStudio are the contract; every slice ends with the real-stack e2e                                                    |

## Open questions

- None: the spec's three were answered (slices, C5, slug URLs).
