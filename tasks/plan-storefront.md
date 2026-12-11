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

- [x] **Task a1: contract for C1, C2 and C7 (TicketStudio).**
  - Schemas: layout v2 blocks (seated with `gaps` and `removed`, standing with `capacity`), `limits`, availability (`version`, `seats`, `zones`), and event by slug.
  - Gateway client: `getEventBySlug(slug)`, `availability(eventId)`.
  - Mock: a sample event with two seated blocks and one standing zone (labelled sample), a 2,000-seat stress event, availability that changes between calls.
  - Acceptance: every fixture parses; the client maps 404 and contract breaks as in phase 1; the v1 events still parse (the seeded ones).
  - Verify: `npx vitest run --project server`. Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, specs. Size: M.
- [x] **Task a2: layout v2 and event by slug in catalog (ticketmesh).**
  - `EventCreate` accepts `seatMap.blocks` (v2) or `seatMap.sections` (v1); capacity counts standing zones; `limits` stored.
  - `GET /v1/events/slug/{slug}`; publish emits `catalog.event.published.v2` for v2 events.
  - Contract: `contracts/events/catalog.event.published.v2.schema.json` and its example; producer test.
  - Acceptance: v1 and v2 events both create, publish and read; a duplicate slug is still a 409; an unknown slug is a 404.
  - Verify: catalog's tests and contract tests (`make test`). Files: `catalog/src/{domain,app,repo,outbox}.ts`, `contracts/events/*`, tests. Size: M.
- [x] **Task a3: per-seat availability in inventory (ticketmesh).**
  - inventory consumes v2 (seated blocks become seats with the same id format; removed seats are skipped; standing zones become zone rows with a counter, used by slice d).
  - `GET /v1/inventory/events/{id}/availability` → `{version, seats, zones}`; `version` changes on every hold, release, sale and expiry.
  - Acceptance: v1 and v2 events both materialise; the endpoint shows held and sold seats; a k6 read stays within phase 8's availability p99.
  - Verify: Go tests with `-race`, the contract consumer test, k6 smoke. Files: `inventory/internal/{events,seats,store,api}/*`, migration. Size: M.
- [x] **Task a4: home page lists what is on sale (S1).**
  - `/` loads published events (server side), cards with name, date, venue, city and "from" price; "sample" label on sample data; empty and error states.
  - Acceptance: renders without JavaScript; prices in the event's currency and the visitor's language.
  - Verify: e2e (mock), axe. Files: `src/routes/+page.{server.ts,svelte}`, an `EventCard` component, messages. Size: S.
- [x] **Task a5: the event page by slug (S2).**
  - `/events/{slug}`: server load, Open Graph and Twitter tags (title, date, venue; the default image until F4), cache headers, designed 404.
  - LCP element in Geist; blocks with prices; the map slot (filled by a6).
  - Acceptance: Lighthouse mobile LCP ≤ 1.2 s and CLS ≤ 0.05 on the preview build; JS ≤ 60 KB gzip on this route (manifest script in CI).
  - Verify: e2e (mock), the bundle check extended to this route, Lighthouse run recorded in verified-facts. Files: `src/routes/events/[slug]/*`, `tests/storefront.e2e.ts`, `tests/bundle.e2e.ts`. Size: M.
- [x] **Task a6: the seat map, read-only.**
  - `SeatMap` renders seated blocks from layout v2 and availability; standing zones as a count; states by shape and pattern plus an accessible name per seat; a legend.
  - Keyboard: arrow keys across seats and rows, Home/End per row; focus visible; nothing selectable yet (slice b).
  - Acceptance: axe 0; every state distinguishable in greyscale; a 2,000-seat map renders and moves focus with INP ≤ 100 ms in Chromium.
  - Verify: component tests (Chromium), stories, a web-vitals measurement in a browser test. Files: `src/lib/components/seat-map/*`, a pure `seat-model.ts` with unit tests. Size: M.
- [x] **Task a7: the event page polls availability.**
  - BFF endpoint `/events/{slug}/availability` (no cache), the page polls it every 5 s while visible and repaints only changed seats.
  - Acceptance: a seat held in another session shows as held within 5 s; polling stops when the tab is hidden.
  - Verify: e2e with two browser contexts (mock), unit test of the diff. Files: `src/routes/events/[slug]/availability/+server.ts`, the map's update path. Size: S.

### Checkpoint (a)

Slice (a) and Checkpoint (a) closed on 2026-11-30 (`tasks/todo-storefront.md`, numbers in `docs/verified-facts.md`).

- [x] S1 and S2 pass e2e against the mock in CI and against ticketmesh (`E2E_GATEWAY=real`) locally, with a v2 event created through the API.
- [x] Budgets recorded in `docs/verified-facts.md`: event page LCP, JS, CLS; map INP with 2,000 seats; availability p99 from k6.
- [x] Review with you; then the task-level plan for slice (b).

### Slice (b): pick and hold seats (S3 seated, S4, S5)

Planned at Checkpoint (a), 2026-11-30, on the code slice (a) built. Seated blocks only; standing zones join in slice (d).

Decisions for this slice:

- **The selection lives in the URL** (`/events/{slug}?seats=platea-B-4,platea-B-5`). It survives a reload and the round trip through log in (the guard's `next` keeps the query), and needs no storage.
- **A hold is a form action** (`?/hold`) with a hidden `Idempotency-Key` generated once per page render: a double tap or a retry after a timeout reuses it, so ticketmesh never makes two holds. It works without JavaScript; with it, the page updates in place.
- **The selection limit** is the event's `maxPerOrder`, capped at 10 (inventory's `maxSeatsPerHold`); `onePerAccount` means **one ticket per buyer account** (owner's decision, 2026-11-30: set when the event is created, either a maximum of tickets per buyer or just one). Without limits, 10.
- **The countdown** runs from the hold's `expiresAt` corrected by the server's clock (the BFF returns its `now`), so a phone with a wrong clock still shows the right time.

- [x] **Task b1: contract for holds and C6 (TicketStudio).**
  - Schema and client for `GET /v1/inventory/holds?status=held` (C6, the caller's active holds).
  - A stateful mock: holds per buyer, a 409 `seats_unavailable` with `details.unavailable` when another buyer has a seat, idempotent replays, release, expiry; availability reflects mock holds.
  - Acceptance: every path above unit-tested through the client; the existing mock tests still pass.
  - Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, specs. Size: M.
- [x] **Task b2: the caller's active holds in inventory (ticketmesh).**
  - `GET /v1/inventory/holds?status=held` → `{items: Hold[]}` for the caller (X-User-Id), newest first; a hold past `expiresAt` is not active. The sidecar's `GET /v1/inventory/holds=authenticated` already covers it.
  - Acceptance: another buyer's holds never appear; expired and released ones do not either.
  - Verify: Go unit tests (API) and an integration test (store), `make test-inventory-it`. Size: S.
- [x] **Task b3: the venue plan and picking seats.**
  - The event page shows the room like a cinema (owner's decision, 2026-11-30): the stage, then each section laid out from it in the layout's order (first = nearest the stage), with name, price and seats or places left. Tapping a section opens it; the page keeps one section open at a time and the URL says which (`?section=platea`). Since b5 (owner's decision, 2026-11-30) an open section is its own route, `/events/{slug}/{section}`, below the same plan: the event page stays under its 60 KB budget and the picker (map, pick, hold, bar) has 65 KB. Old `?section=` links redirect there.
  - Inside a seated section, seats become selectable: `aria-selected`, click or Space toggles, only available seats; the limit stops more with a message; the selection mirrors `?seats=`.
  - A standing section shows its places left and a quantity stepper; holding standing places joins in slice (d) (C4), so until then the stepper is shown disabled with that said, not faked.
  - A pure selection model (toggle, limit, taken seats removed, URL round trip), unit-tested.
  - Acceptance: keyboard and pointer both work for the plan and the seats; axe 0; selecting on the 2,000-seat map stays under INP 100 ms; a seat that becomes held or sold by polling leaves the selection with a notice.
  - Files: a `VenuePlan` component, `src/lib/components/seat-map/*`, the event page. Size: M (L if the plan's drawing grows: then the plan and the selection split into two tasks).
- [x] **Task b4: holding the selection (S4, S5).**
  - `?/hold` on the event page: anonymous visitors go to log in and come back with `?seats=` intact; the BFF places the hold with the form's key.
  - A 409 names the taken seats, marks them on the map, keeps the rest selected and offers one tap to hold what is left (S5).
  - Acceptance: works without JavaScript; a double submit makes one hold (same key); a 429 or 503 shows a retry message and keeps the selection.
  - Files: `src/routes/events/[slug]/+page.server.ts`, the page, messages, e2e. Size: M.
- [x] **Task b5: the hold bar and resuming a hold (S4).** Starts by moving the picker to `/events/{slug}/{section}`: with b4 the event page reached 60.2 KB (budget 60).
  - The hold shows in a bar fixed to the bottom on phones (the poster's yellow action band): seats, total, the countdown, Release (`?/release`). At 60 s it says so; at 0 the hold lapses, the map refreshes and the selection returns.
  - Signed in, the event page loads the buyer's active hold for this event (C6), so a reload or a new tab finds it again.
  - Acceptance: countdown right with a skewed client clock; release frees the seats on the map; reload restores the bar.
  - Files: a `HoldBar` component (+ story, browser spec), the event page. Size: M.

### Checkpoint (b)

Slice (b) and Checkpoint (b) closed on 2026-12-04 (`tasks/todo-storefront.md`, numbers in `docs/verified-facts.md`).

- [x] S3 (seated), S4 and S5 pass e2e against the mock in CI and against ticketmesh locally, including two buyers racing for one seat on the real stack (one hold, one 409 recovered in one tap).
- [x] Measured and recorded: tap → hold confirmed p95 ≤ 400 ms on the local stack; seat selection INP with 2,000 seats.
- [x] Review; then the task-level plan for slice (c).

Decided at planning (owner, 2026-11-30): the limit is configured when the event is created: a maximum of tickets per buyer, or exactly one (`onePerAccount`, one ticket per account).

### Slice (c): pay and watch it settle (S6)

Planned at Checkpoint (b), 2026-12-04, on the code slice (b) built and on ticketmesh as it is: `POST /v1/orders` takes only `{eventId, seatIds, paymentToken?}` (`extra="forbid"`) and always places a new hold; a failed payment cancels the order **and releases its hold** (`saga._failed`); the notifier pushes only order outcomes (paid, cancelled, expired, refunded) to the buyer's sockets, behind a single-use ticket.

Decisions for this slice (the two marked _owner_ decided by the owner, 2026-12-04):

- **Checkout is a page, `/checkout/{holdId}`**, reached from the hold bar's Pay. It shows the hold (seats, total, the same countdown) and three clearly labelled sample cards (approved `tok_ok`, declined `tok_declined`, unstable `tok_flaky`) as one radio group built from a design-system primitive, not a bare `<input type="radio">`. Paying is a form action (`?/pay`), so it works without JavaScript.
- **The order's Idempotency-Key** is derived like the hold's: buyer, hold, token, page nonce and attempt. A double tap places one order.
- **The order page, `/orders/{id}`**, renders the status from the server (a reload mid-payment shows where it is) and then follows it live: the BFF trades the session for a notifier ticket (`POST /orders/ws-ticket`, `no-store`), the browser opens the gateway's WebSocket with it, and if the socket cannot open or drops, it reads the order every 3 s until it settles. CSP `connect-src` adds the gateway's `wss:` origin.
- _Owner:_ **a declined card keeps the hold**. For an order placed from a hold, a failed payment cancels the order but leaves the hold to the buyer, who can try another card while the countdown lasts; the hold is released only by Release or by lapsing. Today the saga releases it, which would make "retry with another card" impossible.
- _Owner:_ **C3 (availability pushed over the notifier) moves out of (c)** into its own slice, (f), after (e). It needs public, anonymous channels per event on a notifier built for one buyer's private sockets, and inventory publishing every seat change; polling already holds (p99 4 ms at 200 reads/s, Checkpoint a). Slice (c) stays checkout only.

- [x] **Task c1: contract for orders from a hold (TicketStudio).**
  - `OrderInput` becomes a union: `{holdId, paymentToken}` (C5) or today's `{eventId, seatIds, paymentToken?}`; the client and its specs.
  - A stateful mock: an order from the mock's own holds (someone else's → 404, lapsed → 409 `hold_expired`, a second open order on the same hold → 409), replays by key, and each sample token's outcome after a short delay (approved → paid; declined → cancelled with the hold kept; unstable → fails once, then paid). The mock's notifier: a ticket endpoint and a WebSocket that sends the same `notification` messages, served beside the preview server in e2e.
  - Acceptance: every path unit-tested through the client; the existing order and notification specs still pass.
  - Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, `playwright.config.ts`, specs. Size: M.
- [x] **Task c2: C5, an order from the buyer's own hold (ticketmesh orders).**
  - `POST /v1/orders` accepts `{holdId, paymentToken}` (exactly one of the two shapes). Orders reads the hold over gRPC (`GetHold` with the buyer): not the caller's or unknown → 404; lapsed or not held → 409 `hold_expired`; an order still awaiting payment on it → 409 `order_in_progress`. The order takes the hold's seats, total and expiry; no new hold.
  - A failed payment on an order from a hold cancels the order and keeps the hold (owner's decision); orders placed the old way keep today's release.
  - Acceptance: tests for a foreign hold (404), a lapsed hold (409), a replay with the same key (one order), a declined card then an approved one on the same hold (paid), and the existing saga e2e green.
  - Verify: `uv run pytest` in orders (unit and saga integration), the contract tests, ticketmesh `make e2e`. Size: M.
- [x] **Task c3: checkout from the hold (S6).**
  - The hold bar gets Pay (a link to `/checkout/{holdId}`); the checkout page loads the hold (C6) and its event; guards add `/checkout`. A hold that lapsed or is not the buyer's shows that and leads back to the event.
  - `?/pay` places the order from the hold and goes to `/orders/{id}`; 404, 409 and 503 answers stay on the page with a message and the card still chosen.
  - A `RadioCards` primitive in the design system (story, browser spec, axe 0) for the three sample cards.
  - Acceptance: works without JavaScript; a double submit makes one order; the countdown matches the hold bar's.
  - Files: `src/routes/checkout/[holdId]/*`, `src/lib/components/radio-cards/*`, the hold bar, the guard, messages, e2e. Size: M.
  - Built 2026-12-04: `RadioCards` wraps native radios (not Bits UI's radio group, which needs JavaScript to post), with a round marker, the poster's one curve, so it never reads as a checkbox. Until c4, Pay lands on `/orders/{id}`, which is still the designed 404.
- [x] **Task c4: the order page, live (S6).**
  - `/orders/{id}` loads the order (`GET /v1/orders/{id}`); while it awaits payment, the page asks the BFF for a ticket, listens on the WebSocket and repaints the status when it settles (paid, cancelled, expired, refunding), said in an `aria-live` region; polling every 3 s if the socket fails.
  - Declined with the hold still active: "try another card" back to checkout. Paid: the seats and total, and the way to the event.
  - Acceptance: each sample card's outcome shows without a reload; a reload mid-payment shows the current status and keeps following it; the ticket never reaches the page's HTML or logs; CSP allows only the gateway's socket.
  - Files: `src/routes/orders/[id]/*`, a BFF endpoint for the ticket, `src/hooks.server.ts` (CSP), messages, e2e. Size: M.
  - Built 2026-12-04: `followOrder` (`src/lib/orders/follow.ts`) owns the socket and the polling fallback and takes the socket as a parameter, so it is tested without a browser. The ticket comes from `POST /orders/ws-ticket` (session required, `no-store`) only once the page is in the browser; `hooks.server.ts` adds only the notifier's origin to `connect-src`. "Try another card" shows only when the order was cancelled and its hold is still held.

### Checkpoint (c)

- [x] S6 passes e2e against the mock and against ticketmesh: each sample card's outcome, a declined card then an approved one on the same hold, a reload mid-payment, a lapsed hold at checkout.
- [x] Measured and recorded: Pay → "paid" on screen, p95 on the local stack; the checkout and order pages' JavaScript (budgets set in c3 and c4, from the measured size of the first build).
- [x] Review; then the task-level plan for slice (d).
  - 2026-12-04: e2e and measurements in `docs/verified-facts.md`; the lapsed hold is covered on the mock only (6-second holds). Review done: one fix (a released hold read as lapsed). Left: the plan for slice (d).

### Slice (d): standing zones and purchase limits (S3 standing)

Planned at Checkpoint (c), 2026-12-04, on the code as it is:

- **ticketmesh inventory** already stores each standing zone with `capacity` and `available` (migration 0003) and returns it in availability (C2), but a hold takes only `seat_ids` (1 to 10, `holds.seat_ids text[]`). It validates `limits` in `event.published.v2` and then drops them: nothing stores or enforces a limit.
- **ticketmesh orders** knows nothing about limits or zones: an order carries `seat_ids`, and an order from a hold (C5) copies the hold's seats from `GetHold`.
- **TicketStudio** shows a standing zone's places left on the section page, with a disabled stepper and "arrives soon". `selectionLimit` already turns `limits` into a number (1 for one per account, else `min(maxPerOrder, 10)`), and the hold action refuses a pick above it. The BFF allows one active hold per buyer and event (Checkpoint b).

Decisions for this slice (the four marked _owner_ accepted by the owner, 2026-12-08, as recommended):

- _Owner:_ **limits are enforced by inventory, at the hold**, not by orders as SPEC says. The hold is where the buyer picks, every order comes from a hold (C5, and the older `{eventId, seatIds}` path places one too), and inventory already receives the limits and keeps every held and confirmed hold. Orders would need a new consumer for catalog events to know them. One per account becomes a partial unique index on holds (event, buyer) where the event is one per account and the hold is held or confirmed, so 20 concurrent tries from one account give exactly 1.
- _Owner:_ **one pick per event, across sections, held at once.** The pick lives in the URL (`?seats=…&zones=pista:2`) as the buyer moves between sections, and one tap holds all of it, seats and places, as one hold. The alternative (one section per hold) clashes with one active hold per event.
- _Owner:_ **a hold still holds at most 10 tickets** (seats plus places). A `maxPerOrder` above 10 acts as 10, as `selectionLimit` already does, and the page says "up to 10". Raising the cap to 50 touches every check of 10 in both repos.
- _Owner:_ **one per account means one ticket per account and event**: a hold of exactly 1, and no second hold while one is held or confirmed. A released, lapsed or refunded one frees the account again.
- _Owner, 2026-12-08, functional requirement (SPEC R2):_ **every event chooses its limit when it is created**: one per account, or several up to a maximum N (1 to 10). The Studio's form (F3) always asks; until then the seeded and sample events each carry one, and a v2 event published without `limits` is treated as "several, up to 10".
- The stepper is a design-system primitive (`QuantityStepper`: minus, the number, plus; arrow keys; says the limit and the places left), never a bare `<input type="number">`. Without JavaScript the section page keeps working: the stepper is a form with the quantity in the URL.

- [x] **Task d1: contract for standing holds and limits (TicketStudio).**
  - Hold input `{eventId, seatIds?, zones?: [{zoneId, quantity}]}`, at least one of the two, 1 to 10 tickets in all. The hold (and an order from it) gains `zones: [{zoneId, quantity, priceCents}]`, and the total counts them.
  - Errors: 409 `zone_unavailable` with the zones short of places; 422 `limit_exceeded` with the limit; 409 `one_per_account`.
  - The stateful mock decrements a zone's places atomically, gives them back on release and lapse, and enforces both limits; the mock's sample event gets a limit.
  - SPEC: C4 and the limits row say where limits are enforced (inventory) and the new error codes.
  - Acceptance: unit tests for the schemas and the mock (a zone never goes below 0; a second hold on a one-per-account event is refused); removing the limit check from the mock fails a test.
  - Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/holds.ts`, `src/mocks/orders.ts`, specs, `SPEC-storefront.md`. Size: M.
  - Built 2026-12-08: `Hold.zones` and `Order.zones` default to none, so the BFF keeps working against ticketmesh until d2 and d4. The mock's Pista no longer drifts on every read: its count is a real counter now (the seats still drift, for a7's polling).
- [x] **Task d2: zone holds in inventory (ticketmesh, C4).**
  - A hold takes zones beside seats: one transaction, `UPDATE zones SET available = available - n WHERE event_id = $1 AND zone_id = $2 AND available >= n` per zone, the seats as today; release, lapse and confirm give places back or keep them sold. HTTP and gRPC `GetHold` return the zones.
  - Acceptance: 200 concurrent buyers on a 50-place zone → exactly 50 held, `available` 0, never negative (integration test with Postgres); a mixed hold (2 seats and 3 places) releases both.
  - Files: `inventory/internal/store/*` (migration 0004 for `hold_zones`), `inventory/internal/api/*`, `inventory/internal/grpcapi/*`, `contracts/proto`. Size: M.
  - Built 2026-12-08: 200 buyers on 50 places → 50 held, 150 `zone_unavailable`, 0 left (`-race`, Postgres 17.6). A zone short of places takes nothing and says how many are left; a lapsed hold is never sold (confirm expires it and returns its places); places come back once. Known lag: a lapsed hold's places count as taken until the 15 s sweep, so a zone can read fuller than it is, never emptier. A hold now takes at most 10 seats too (migration 0004).
- [x] **Task d3: purchase limits in inventory (ticketmesh).**
  - Inventory stores the event's limit from `event.published.v2` (one per account, or up to N; none means up to 10) and checks it on every hold: at most `maxPerOrder` tickets (capped at 10), or for one per account a hold of 1 and the partial unique index.
  - Acceptance: 20 concurrent holds from one account on a one-per-account event → exactly 1 (integration test); a hold above `maxPerOrder` is 422 `limit_exceeded`; after a release the account may hold again.
  - Files: `inventory/internal/store/*` (migration 0005), `inventory/internal/events/*`, `inventory/internal/consumer/*`, `inventory/internal/api/*`. Size: M.
  - Built 2026-12-08: 20 holds at once from one account on a one-per-account event → 1 held, 19 `one_per_account` (`-race`, Postgres 17.6). The limit is stored per event (`max_per_order` 1–50 or `one_per_account`, none = the hold's cap of 10) and checked before anything is taken; 422 `limit_exceeded` carries `details.limit` as the mock does. A lapsed hold not yet swept is expired on the spot so it does not block the account. gRPC `HoldSeats` answers both as `FAILED_PRECONDITION`.
- [x] **Task d4: orders and the gateway carry zones (ticketmesh).**
  - An order from a hold copies its zones (`orders.zones jsonb`, Alembic migration), returns them in `GET /v1/orders/{id}` and in its events; the gateway maps the new error codes. Go e2e: a mixed hold paid, a zone sold out, a one-per-account second hold refused.
  - Files: `orders/src/orders/*`, `orders/migrations/*`, `gateway/*`, `e2e/*`. Size: M.
  - Built 2026-12-08: an order copies its hold's zones (Alembic 0005; `seat_ids` may be empty) and returns them; a mixed hold paid through the real stack totals seats and places, and the zone stays sold. The gateway needed no change: it passes inventory's 409/422 through. Owner chose to edit the `orders.order.*` v1 events (optional `zones`, `seatIds` may be empty) rather than add v2; the notifier accepts it. E2E: mixed hold paid, a zone sold out, one per account (10 at once → 1).
- [x] **Task d5: the stepper and the pick across sections (TicketStudio).**
  - `QuantityStepper` in the design system (stories, browser spec with axe). The standing section's page uses it: places left, the event's limit said in words ("Up to 4 per order", "One per account"), plus disabled at the limit or at the places left.
  - The pick travels between sections in the URL; the hold action sends seats and zones; the hold bar, checkout and order page list zone lines ("Pista × 2").
  - Acceptance: e2e on the mock and ticketmesh: 2 places held and paid; a mixed pick held at once; the limit refuses one more in the page and in a hand-made POST; without JavaScript, places are held. The picker stays within 65 KB of JavaScript (63.7 KB today: measure first).
  - Files: `src/lib/components/quantity-stepper/*`, the section page and its server, `selection.ts`, the hold bar, checkout and order pages, messages, e2e. Size: L, split in two if the picker's budget needs work first.
  - Built 2026-12-08: checked by hand on the mock (pick across sections, limit across seats and places, a mixed hold paid). Without JavaScript, minus and plus are submit buttons in a GET form (cheaper than links: one template). The picker's limit notices reuse the plan's line. Picker 65.0 KB (19 B to spare), event page 59.3 KB. E2E on the mock 54 of 54 and the stepper's spec 5 of 5; the ticketmesh run is part of Checkpoint (d).

### Checkpoint (d)

- [x] B12's concurrency tests pass in ticketmesh: 200 buyers on a 50-place zone → 50; 20 holds from one account on a one-per-account event → 1.
- [x] S3 standing passes e2e against the mock and ticketmesh, limits included; JavaScript budgets hold.
- [x] Review (2026-12-08): see verified-facts. Found: the real-stack e2e uses up the seeded event (paid seats stay sold), so after enough runs Platea had one free seat and the d5 tests failed; `make down && make up && npm run seed:sample` resets it. Follow-up: the e2e should create its own event per run, as ticketmesh's Go e2e does.
- [x] The task-level plan for slice (e) (approved by the owner on 2026-12-08).

### Slice (e): my tickets and resume (S4 resume, S7)

`/orders` list and detail; the current hold found again after a reload. ticketmesh: C6 `GET /v1/orders` for the buyer (cursor).

Planned 2026-12-08, after Checkpoint (d). Resume after a reload already works (b5: the event layout reads the buyer's active hold, C6 holds); what is left is S7, "My tickets", and a way back to an active hold from it.

- [x] **Task e1: the contract for my orders, and the mock (TicketStudio).**
  - C6 `GET /v1/orders?limit&cursor`: the caller's orders, newest first; `{ items: Order[], nextCursor: string | null }`, `limit` 1–50 (default 20), the cursor opaque. Zod schema, the gateway client's `myOrders`, the stateful mock's handler (its orders by buyer, keyset on created time and id).
  - Acceptance: unit tests for the schema, the client and the mock: newest first, a page and the next, a bad cursor is a 400, another buyer's orders never show.
  - Files: `src/lib/api/schemas.ts`, `src/lib/server/gateway.ts`, `src/mocks/*`, specs. Size: S.
  - Built 2026-12-08: the mock's cursor is base64url of `[createdAt, orderId]`; ticketmesh may make its own, the client never reads it. Errors: 400 `invalid_cursor` and 400 `validation_failed` (limit). 5 tests, a mutation caught.
- [x] **Task e2: the buyer's orders in ticketmesh (B12, C6).** Done 2026-12-08 (ticketmesh `d29ad8b`..): first page p95 7.29 ms, p99 23.8 ms at 100 reads/s.
  - orders: `GET /v1/orders` for the buyer of the token, keyset pagination on `(created_at, order_id)` with an opaque cursor, an index on `(buyer_id, created_at desc, order_id)` (Alembic 0006); the gateway already proxies `/v1/orders`. The response matches e1's schema.
  - Acceptance: pytest (unit and against Postgres): newest first; pages never repeat or skip an order when orders arrive between pages; another buyer's orders never show; a tampered cursor is a 400. Go e2e through the gateway. k6: p95 of a first page within the read budget, recorded in verified-facts.
  - Files: `orders/src/orders/*`, `orders/migrations/*`, `e2e/*`, `load/*`. Size: M.
- [x] **Task e3: My tickets (TicketStudio).** Done 2026-12-08: `/orders` 55.3 KB; the picker's budget is 66 KB now (owner's decision, the route table grows with each route).
  - `/orders`, buyer-only (the guard already covers it): newest first, each order with its status (Paid, Awaiting payment, Cancelled), the event and date, seats and places ("Platea A-2, Pista × 2"), the total, linking to `/orders/{id}`; "Show more" is a link with the next cursor, so it works without JavaScript. An active hold, if any, heads the list with its time left and Pay. Designed empty, loading and error states. "My tickets" in the header for a signed-in buyer.
  - Acceptance: e2e on the mock and ticketmesh: an order paid shows first with its lines; a declined one shows as cancelled; a second page; the empty state; without JavaScript; another buyer sees none of it. A JavaScript budget for `/orders`, set from its first build (like checkout's, at most 60 KB).
  - Files: `src/routes/orders/+page.*`, the header, messages, e2e, `bundle.e2e.ts`. Size: M.

### Checkpoint (e)

- [x] S7 passes e2e against the mock and ticketmesh; `/orders` within its budget; k6 number for the list recorded.
  - 2026-12-08: e2e 11/11 mock (with budgets), 5/5 ticketmesh; `/orders` 55.3 KB (budget 60); `GET /v1/orders` first page p95 7.29 ms at 100/s. The picker's budget went to 66 KB (owner's decision, e3).
- [x] Review; then the task-level plan for slice (f).
  - Review, 2026-12-08: nothing blocking. Noted: `/orders` reads each distinct event from catalog per page (up to 20 parallel reads, each with its layout); a slim event read or a cache comes with B14 if it shows in the numbers.

Owner approved the plan on 2026-12-08 with these defaults: (1) cancelled orders are listed, muted, not hidden; (2) 20 orders a page; (3) the real-stack e2e keeps using the seeded event for now, with `make down && make up && npm run seed:sample` before a checkpoint run; giving each run its own event is a separate task.

### Slice (f): the map follows the room live (C3)

Moved out of (c) by the owner, 2026-12-04. inventory publishes seat and zone changes; the notifier serves public, anonymous channels per event; the map listens instead of polling every 5 s, and polls again if the socket drops.

**What is there today:** availability (C2) is read every 5 s while the map is visible; its `version` is a checksum of the state, not a sequence. Lapsed holds come back when inventory's sweeper runs (every 15 s). The notifier pushes one buyer's order news on a ticketed, private socket (`/v1/notifications/ws`), fanned out from core NATS to every replica.

**Proposed defaults (to approve):**

1. **Deltas with a sequence.** inventory bumps a per-event `seq` in the same transaction as each hold, release, confirm and sweep, and publishes `{eventId, seq, seats: {id: state}, zones: {id: available}}` after commit. The map applies a delta whose `seq` is the next one; a gap (a lost message, a reconnect) reads C2 again. A "something changed, read it again" ping is simpler, but during an on-sale every viewer would read C2 on every change.
2. **Lapsed holds show within 15 s,** when the sweeper frees them (as today with polling); no faster sweep in this slice.
3. **Polling only as the fallback:** while the socket is open the map does not poll; if it drops, polling at 5 s resumes until it reconnects.
4. **Public channel limits:** anonymous, read-only, per event; at most 4 sockets per IP per event and a cap per instance, so a page left open in many tabs or a script cannot exhaust a replica.

- [x] **Task f1: the contract C3 and the mock (TicketStudio).** Done 2026-12-08: 215 server tests (15 new); not used by a page until f4.
  - `AvailabilityDelta` in `schemas.ts`; the mock notifier serves `/v1/notifications/events/{id}/ws` and pushes a delta on every mock hold, release, payment and lapse; `followAvailability` in the browser: apply consecutive deltas, read C2 on a gap, poll when closed.
  - Acceptance: unit tests (fake socket): deltas applied in order; a gap reads C2 once; a closed socket polls every 5 s and stops on reconnect; a malformed message is ignored and logged.
  - Files: `src/lib/api/schemas.ts`, `src/mocks/notifier.ts`, `src/lib/components/seat-map/follow-availability.ts` (+ spec). Size: M.
- [x] **Task f2: inventory publishes availability changes (ticketmesh).** Done 2026-12-08: Postgres tests pass with `-race` (seq 1..20 for 20 concurrent holds); `make load` at 200 holds/s on one event p95 2.88 ms, p99 18.05 ms (3.59 ms before the counter), 0 failed. As built: the counter is bumped as each transaction's last statement, so its lock lasts only to the commit; the change goes on core NATS after commit (no outbox, by design); on Pub/Sub nothing is published yet, which moves to f3 with the topic in Terraform. Publishes from concurrent commits can arrive out of order, so `followAvailability` waits 500 ms for missing changes before reading C2.
  - Migration 0006: `events.availability_seq`; each hold, release, confirm and sweep bumps it and records the changed seats and zones in the same transaction; after commit, `inventory.availability.changed` v1 on NATS (Pub/Sub on GCP); a schema in `contracts/events` with producer contract tests. C2 answers `seq` too, so a page knows where it starts.
  - Acceptance: Go tests on Postgres: 20 concurrent holds give 20 consecutive `seq` values and 20 deltas; a sweep publishes the seats it freed; a failed publish never fails the hold (the map resyncs on the gap).
  - Files: `inventory/internal/store/*`, `inventory/internal/events/*`, `contracts/events/*`. Size: M.
- [x] **Task f3: the notifier's public channel per event (ticketmesh).** Done 2026-12-08 (vitest: hub fan-out by event and caps; gateway sets `X-Client-Ip`; inventory's Pub/Sub publisher; Terraform topic, IAM and subscription); e2e through the gateway passes (hold → socket 2.7 ms); `make load-live`: 500 sockets, 150,000/150,000 changes, 0 gaps, delivery p99 23 ms. `make tf-check` passes (not applied to GCP).
  - `GET /v1/notifications/events/{eventId}/ws`, anonymous (sidecar policy `public`), subscribed to the deltas and fanned out per event on each replica; on GCP, inventory publishes to an `inventory` Pub/Sub topic (Terraform: topic, publisher IAM, the notifier's push subscription); per-IP and per-instance caps answered 429 before the upgrade; heartbeat as the private socket.
  - Acceptance: vitest on the hub (fan-out by event, caps); Go e2e through the gateway: a hold by one buyer reaches an anonymous socket on that event, not on another; k6 with 500 sockets on one event: delta to socket p95 recorded.
  - Files: `notifier/src/*`, `docker-compose.yml`, `e2e/*`, `load/*`. Size: M.
- [x] **Task f4: the map follows the room (TicketStudio).** Done 2026-12-08: `LiveAvailability.start` follows the channel; a C2 read older than the changes shown is ignored; on the mock a rival's hold showed on another map 9 ms after the click, with no further reads. Build: event page 60.77 KB, picker 66.47 KB. E2E: mock 56/56 (104 ms), ticketmesh 107 ms; INP 32 ms on 2,000 seats.
  - The picker opens the event's channel while visible and uses `followAvailability`; the event page's map too; no poll while the socket is open.
  - Acceptance: e2e on the mock and ticketmesh: two buyers on one section, one holds, the other's seat shows held in under a second (no 5 s wait); with the socket refused, polling still updates it; INP on 2,000 seats unchanged; picker ≤ 67 KB, event page ≤ 61 KB (raised from 66 and 60 by the owner, 2026-12-08: the channel code adds 1.37 KB).
  - Files: `src/routes/events/[slug]/*`, the seat map, CSP `connect-src`, e2e. Size: M.

### Checkpoint (f)

- [x] S3 live on the mock and ticketmesh; hold on one screen → seat held on another, p95 recorded; budgets. Mock p95 5 ms, ticketmesh p95 18 ms over 20 holds; 60.8 / 66.5 KB; INP 32 ms.
- [x] Review; then Checkpoint F2 (after slice g).
- [x] Docs improved in both repos: README en/es, architecture, specs, plans, contracts and verified-facts read current and clear.

### Slice (g): architecture in C4, and contract tests between TicketStudio and ticketmesh

Asked by the owner, 2026-12-08, after (f). Today the zod schemas in `src/lib/api/schemas.ts` are the HTTP contract, checked only by the real-stack e2e; ticketmesh's `contracts/` covers its own events (JSON Schema) and gRPC (`buf breaking`), not the HTTP and WebSocket API TicketStudio calls. And neither repo has C4 diagrams: ticketmesh's `docs/architecture.md` has flowcharts, TicketStudio only the README's.

**Defaults, approved by the owner 2026-12-08:**

1. **C4 in Mermaid** (`C4Context`, `C4Container`, `C4Component`, `C4Dynamic`) inside the markdown, so GitHub renders them and no tool is added. Mermaid's C4 is marked experimental; if a view renders badly, that view becomes a flowchart in C4's notation (person, system, container, labelled arrows with protocol).
2. **Each repo draws its own side and links to the other.** ticketmesh: L1 system context (buyer, organizer, admin, TicketStudio, ticketmesh, the payment provider), L2 containers (gateway, sidecars, the services, Postgres, Mongo, NATS / Pub/Sub, Redis if any), L3 for orders (the saga) and the notifier, and one dynamic view: hold → order → payment → paid on the socket. TicketStudio: L2 (browser, SvelteKit BFF, edge cache, the mocked gateway) and L3 of the BFF (routes, gateway client, session, notifier URL), plus dynamic views for checkout and the live map (C3).
3. **HTTP and WebSocket contracts as JSON Schema in ticketmesh's `contracts/http/`**, one file per response and message (C1–C7, C3's channel messages, the error body), each with an example, exported from TicketStudio's zod schemas with zod 4's own `z.toJSONSchema` (no new dependency) by `npm run contracts:export`. Consumer-driven: TicketStudio says what it reads; ticketmesh proves it sends it.
4. **Both sides test against the same files:** TicketStudio checks the export matches the committed files (drift fails CI) and that every mock response validates; ticketmesh validates each service's responses in its integration tests (ajv in Node, `jsonschema` in Python, `santhosh-tekuri/jsonschema` in Go, all already in the repo) and the Go e2e through the gateway. Versions follow ticketmesh's event rules: a new optional field edits v1; anything else is v2, served beside v1 until TicketStudio moves.

- [x] **Task g1: C4 for ticketmesh (ticketmesh).** Done 2026-12-09: L1 in Mermaid C4; L2 split in two flowcharts in C4 notation (calls and data, events: one view was unreadable), L3 orders and notifier, the dynamic view as a sequence; all six rendered without errors on Mermaid 11 in the browser. GitHub not yet checked.
  - `docs/architecture.md`: L1, L2, L3 (orders, notifier) and the dynamic hold → paid view, replacing the overview flowchart; the GCP target as an L2 deployment note. README en/es link to it.
  - Acceptance: every container in `docker-compose.yml` and every Cloud Run service in Terraform appears once; every arrow names its protocol (HTTP, gRPC, NATS subject, WebSocket); the diagrams render on GitHub.
  - Files: `docs/architecture.md`, `README.md`, `README.es.md`. Size: S.
- [x] **Task g2: C4 for TicketStudio (TicketStudio).** Done 2026-12-09: L2 with the edge-cache table, L3 of the BFF, checkout and the live map as sequences; all four rendered on Mermaid 11 and exported to `docs/c4/` (SVG, PNG, .mmd), as ticketmesh's are. GitHub not yet checked.
  - `docs/architecture.md` (new): L2 and L3 of the BFF, dynamic views for checkout and the live map; links to ticketmesh's L1/L2 instead of copying them. README en/es "How it fits" links to it.
  - Acceptance: each route group and server module named in `src/` appears; the edge-cache boundary (what is cached, what never is) is drawn; renders on GitHub.
  - Files: `docs/architecture.md`, `README.md`, `README.es.md`. Size: S.
- [x] **Task g3: export the contracts and test the mock against them (TicketStudio).** Done 2026-12-09: 18 contracts (C1–C7, both sockets' messages, the error body and its three details) in `src/contracts/http.ts`; `npm run contracts:export` loads it through Vite and writes 18 schemas and 18 examples; validation uses zod's own `z.fromJSONSchema`, no new dependency. Mutation-checked: a zod constraint changed without exporting fails the drift test; the mock's ws-ticket without `expiresInMs` fails the mock test.
  - `scripts/contracts-export.ts` writes one JSON Schema per contract with its example to a folder (ticketmesh's `contracts/http/` on the owner's machine); a unit test fails when the export differs from the committed copy in `contracts/http/` here; every mock handler's response and channel message validates against its schema.
  - Acceptance: changing a field in a zod schema without exporting fails a test; a mock answer missing a field fails a test.
  - Files: `scripts/contracts-export.ts`, `contracts/http/*`, `src/mocks/*.spec.ts`, `package.json` (script only). Size: M.
- [x] **Task g4: ticketmesh proves it sends them (ticketmesh).** Done 2026-12-09: the same 36 files in ticketmesh's `contracts/http/`; contract tests in catalog, inventory, orders and the notifier (each mutation-checked); the e2e validates every answer and socket message through the gateway and fails a whole run that misses a contract (its first run against the stack is part of Checkpoint (g)); `contracts/tools/http-compat.mjs` in CI. Found on the way: ws-ticket answers 201, not 200 (fixed in the export).
  - `contracts/http/` with the files from g3 and a table in `contracts/README.md` (endpoint, schema, provider, consumer); catalog, inventory, orders and the notifier validate their responses in integration tests; the Go e2e validates every response it reads through the gateway; CI fails on an edit to a v1 file that is not backward-compatible.
  - Acceptance: removing a field a schema requires from any provider's response fails that service's tests and the e2e.
  - Files: `contracts/http/*`, `contracts/README.md`, each service's tests, `e2e/*`. Size: M (split per service if it grows).

### Checkpoint (g)

- [x] C4 views in both repos render on GitHub (2026-12-09: 8 in ticketmesh, 4 here); the owner reviews them there.
- [x] The same contract files pass on both sides; a broken field fails on each.
- [x] Docs improved in both repos: README en/es, architecture, specs, plans, contracts and verified-facts read current and clear.

### Checkpoint F2

- [x] S1–S7 pass e2e against the mock in CI and against ticketmesh locally; budgets met and recorded; axe 0; both languages. (2026-12-09: 94 passed on ticketmesh; LCP 0.8 s; axe 0 on every page, both languages and themes.)
- [x] HTTP and WebSocket contract tests pass on both sides; C4 views current in both repos (slice g).
- [x] Docs improved in both repos: README en/es, architecture, specs, plans, contracts and verified-facts read current and clear.
- [x] ticketmesh B12 (with C5 and C7) passes its concurrency, contract and k6 checks; its README and verified-facts updated.

**Every checkpoint (owner, 2026-12-08):** besides its checks, improve the READMEs (en and es) and all the docs of both repos, not only the lines the slice touched; one `docs(...)` commit per repo.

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
