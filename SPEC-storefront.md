# Spec: `storefront` v1 (phase F2) — the box office

Module `storefront` from the capability map in [SPEC.md](SPEC.md). It depends on `platform` (session, gateway client, guards) and `design-system`. It is built together with ticketmesh phase **B12** (venues and mixed inventory), which it needs ([build order](SPEC.md#build-order-frontend-and-backend-together)).

## Objective

A buyer opens an event, picks seats or a standing quantity, holds them with a visible countdown, pays, and watches the order settle live, all faster than anywhere else ([PRODUCT.md](PRODUCT.md): speed is the product). Afterwards they find their tickets in "My tickets".

Out of scope here: discovery by city and distance, public lists with edge caching beyond the event page, and social sharing (F4); referral discounts (F5); real payments (F7).

### User stories (from SPEC.md, narrowed to v1)

| #   | As a buyer, I want to…                                | Acceptance (tested e2e)                                                                                                                                                                              |
| --- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | see what is on sale on the home page                  | Published events listed with name, date, venue, city and "from" price; sample data labelled; an empty state when none                                                                                |
| S2  | open an event from a shared link and see it instantly | `/events/{slug}` server-rendered with Open Graph tags, and the business's description when it has one (added 2026-12-10); LCP element does not wait for a web font; LCP ≤ 1.2 s on Lighthouse mobile |
| S3  | pick seats on a map, or a quantity in a standing zone | Seated sections as an SVG map, standing zones as a stepper; state never by colour alone; fully keyboard-operable; the event's purchase limit enforced in the UI and by the backend                   |
| S4  | hold my picks with a visible countdown                | A hold shows its seats, total and a countdown to `expiresAt`; release on demand; after a reload the current hold is found again                                                                      |
| S5  | recover from a taken seat in one step                 | A 409 names the seats that were taken, marks them on the map and keeps the rest of my selection; one tap holds the new choice                                                                        |
| S6  | pay and watch the order settle live                   | Checkout turns the hold into an order with a sample payment token; the status (awaiting payment → paid / cancelled / expired / refunding) updates live without a reload, and survives a reload       |
| S7  | find my tickets later                                 | "My tickets" lists my orders, newest first, with status, event, seats and total; each opens its detail                                                                                               |

Holding needs an account (ticketmesh identifies the buyer by its token). Browsing does not: the hold button sends an anonymous visitor to log in or register and brings them back to the same event with their selection kept.

## Backend contract it needs (ticketmesh B12)

Today's gateway has events, seat **counts** per section, holds, orders and notifications ([SPEC.md](SPEC.md#backend-contract-ticketmesh-today)). F2 needs these additions, each specified as a Zod schema here first, served by the MSW mock, then built in ticketmesh and verified on the real stack:

| #   | Need                      | Proposed contract                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Why                                                                                                          |
| --- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| C1  | Layout v2 (blocks)        | `seatMap.blocks[]`: `{kind: "seated", id, name, priceCents, rows[{label, seats, gaps?, removed?}]}` or `{kind: "standing", id, name, priceCents, capacity}`; plus `limits: {maxPerOrder} \| {onePerAccount: true}`                                                                                                                                                                                                                                                                                                                                              | R1 mixed venues, R2 limits. Planned in B12 ("layout schema v2")                                              |
| C2  | Per-seat availability     | `GET /v1/inventory/events/{id}/availability` → `{version, seats: {"A-1": "available" \| "held" \| "sold"}, zones: {"floor": {available}}}`, small and cacheable for 1–2 s                                                                                                                                                                                                                                                                                                                                                                                       | The map must show which seats are free; today only counts exist                                              |
| C3  | Live availability         | Seat and zone changes on the notifier's public channel per event, `/v1/notifications/events/{eventId}/ws` (anonymous): `ready`, then `{type: 'availability', availability: {eventId, seq, seats, zones}}` with only what changed and `seq` one after another per event; C2 answers the `seq` its state includes. A gap reads C2 again; without the channel the map polls C2 every 5 s while visible (schemas `AvailabilityDelta`, `EventChannelMessage`, f1)                                                                                                    | SPEC gap 3                                                                                                   |
| C4  | Standing holds and limits | `POST /v1/inventory/holds` takes `{eventId, seatIds?, zones?: [{zoneId, quantity}]}`, 1 to 10 tickets in all; the hold (and an order from it) returns `zones: [{zoneId, quantity, priceCents}]` and counts them in `totalCents`. Zone counters decrement atomically and never below 0: 409 `zone_unavailable` with `details.zones: [{zoneId, available}]`. The event's limit is checked at the hold: 422 `limit_exceeded` with `details.limit`, 409 `one_per_account` while the account holds or bought this event's ticket. Contract and mock: d1 (2026-12-08) | R1, R2; planned in B12                                                                                       |
| C5  | **Order from a hold**     | `POST /v1/orders` accepts `{holdId, paymentToken}`: orders confirms the buyer's own hold instead of holding again. Done in ticketmesh (2026-12-04): one open order per hold; a declined card keeps the hold for another try                                                                                                                                                                                                                                                                                                                                     | Without it, the countdown before paying cannot exist: the hold and the order would fight over the same seats |
| C6  | Buyer reads               | `GET /v1/orders` (mine, newest first, cursor) and `GET /v1/inventory/holds?status=held` (my active hold)                                                                                                                                                                                                                                                                                                                                                                                                                                                        | S4 resume, S7. SPEC gap 1                                                                                    |
| C7  | Event by slug             | `GET /v1/events/slug/{slug}` → the same event document as by id (slugs are already unique: catalog's `slug_unique` index)                                                                                                                                                                                                                                                                                                                                                                                                                                       | The public URL is `/events/{slug}` (owner's decision)                                                        |

C5 and C7 are new: B12's plan does not list them yet. C7 is a small read in catalog. It is a change to the orders saga, so it is proposed to ticketmesh as an addition to B12 with its own tests (an order from someone else's hold is a 404; from an expired hold, a 409).

## Experience

- **Event page** (`/events/{slug}`, readable when shared): the show leads (name, date, venue, city), then the blocks with prices, then the map. The LCP element is the event name set in Geist at display size, so it never waits for Anton; Anton stays in the bands ([SPEC.md decision](SPEC.md#how-the-speed-is-built-in)).
- **Venue plan, like a cinema** (owner's decision, 2026-11-30): first the room as a whole, the stage marked where it is and every section (localidad) laid out from it, each with its name, price and what is left; tapping a section opens it: a seated section shows its seat map to pick seats, a standing one a quantity to pick. Until the Studio's block editor (F3) gives each block an explicit place (front, sides, back, box), sections are laid out in the layout's order, the first one nearest the stage.
- **Seat map** (inside a seated section): one SVG, one element per seat, rows labelled, aisles as gaps. States by shape and fill pattern plus text: available (outline), selected (filled with a check), held by others (hatched), sold (crossed). Arrow keys move between seats, Space toggles, Enter holds; each seat is announced as "Row C, seat 5, 25 USD, available". Pinch and pan on touch for venues wider than the screen.
- **Hold bar:** fixed at the bottom on phones, the poster's yellow action band: seats, total, countdown ("9:41 left"), Pay and Release. At 60 s it says so; at 0 the hold lapses and the map refreshes.
- **Checkout** (`/checkout/{holdId}`): _(since F7, 2026-12-23, one Pay button that leaves for the provider's page replaces the sample cards: [SPEC-payments.md](SPEC-payments.md))_ the hold summary and a payment choice. With simulated payments the choice is three clearly labelled sample cards (approved, declined, unstable) mapping to `tok_ok`, `tok_declined`, `tok_flaky`; nothing pretends to be a real card form. **Since F7 a5 (2026-12-23) the cards are gone:** one Pay button leads to the provider's page ([SPEC-payments.md](SPEC-payments.md), C27).
- **Order page** (`/orders/{id}`): status as a band that changes live (WebSocket through a single-use ticket from the BFF), and the reason when it fails, with the next step ("try another card" while the hold lasts).
- **My tickets** (`/orders`): buyer-only area (guards add `/orders` and `/checkout`).

## Tech decisions

- **Server-rendered event page, edge-cacheable:** event data with `s-maxage=60, stale-while-revalidate`; availability is a separate small request so the cached page never shows stale seats.
- **Live updates:** the BFF trades the session for a WebSocket ticket (`POST /v1/notifications/ws-ticket`); the browser connects to the gateway's WebSocket directly with it (CSP `connect-src` adds the gateway's origin). Reconnect with backoff; polling fallback.
- **Idempotency:** each hold and order attempt carries an `Idempotency-Key` generated once per user intent and kept across retries, so a double tap or a retry after a timeout never creates two.
- **No new runtime dependencies** beyond what F1 has. The map is hand-written SVG.

## Commands

As in [SPEC.md](SPEC.md#commands), plus:

```
E2E against the mock:   npx playwright test
E2E against ticketmesh: E2E_GATEWAY=real npx playwright test     (ticketmesh: make up)
Lighthouse, event page: npx -y lighthouse@12.6.1 http://localhost:4173/events/<slug> --only-categories=performance,accessibility
```

## Project structure (additions)

```
src/routes/events/[slug]/        event page (+page.server.ts load, availability endpoint proxy)
src/routes/checkout/[holdId]/    checkout (form action → order)
src/routes/orders/               my tickets; [id]/ order status
src/lib/components/seat-map/     SeatMap, Seat, StandingZone, HoldBar (+ stories, browser specs)
src/lib/api/schemas.ts           C1–C6 schemas
src/mocks/                       handlers for C1–C6, with stateful holds and orders
tests/storefront.e2e.ts          S1–S7
```

## Testing strategy

- **Unit (Node):** schemas, price and limit rules (max per order, one per account, total), countdown formatting, idempotency-key lifecycle.
- **Component (Chromium):** the seat map's keyboard model, announcements and states, axe at 0, with a 2,000-seat layout for the INP budget.
- **E2E (mock, CI):** S1–S7, including the 409 recovery, each sample token's outcome, a reload mid-hold and mid-payment, and without JavaScript up to the hold (the map degrades to a list of seats with checkboxes).
- **E2E (real stack, local):** the same suite with `E2E_GATEWAY=real` once B12 lands.
- **Performance:** Lighthouse on the event page (LCP ≤ 1.2 s), the JS budgets (event page ≤ 68 KB gzip, a section's seat picker ≤ 73 KB; raised by the owner on 2026-12-16 for motion and UI craft, desktop pass M1) checked from the build manifest, seat tap INP ≤ 100 ms, tap → hold confirmed p95 ≤ 400 ms on the local stack.

## Boundaries

- **Always:** contract first (schema + mock + test) before UI; sample data labelled; both languages; measured numbers in `docs/verified-facts.md`.
- **Ask first:** any change to ticketmesh's API beyond C1–C6; a new runtime dependency; changing a budget.
- **Never:** fake a backend feature in the UI (a missing endpoint means the feature waits); a card form that looks real; seat state by colour alone.

## Success criteria

- S1–S7 pass e2e against the mock in CI and against ticketmesh (with B12) locally.
- Event page: LCP ≤ 1.2 s (Lighthouse mobile), JS ≤ 68 KB gzip, CLS ≤ 0.05; a section's seat picker (`/events/{slug}/{section}`): JS ≤ 73 KB gzip (both raised on 2026-12-16, desktop pass M1; before, 64.5 and 69.5) (owner's decisions: 2026-11-30, the picker is its own route so a shared event link loads none of it, at 65 KB; 2026-12-08, 66 KB, since every new route adds its entry to the route table each page loads; 2026-12-08 again, f4, 61 and 67 KB: the live map's channel code adds 1.37 KB to both; 2026-12-10, F3 c5, 62 and 68 KB: the Studio's venue editor shares the seat map, which splits the shared code into more chunks; 2026-12-10, F3 d3a, 63 and 69 KB: the wizard's limit step shares the quantity stepper, which moves out of the picker into its own chunk); seat tap INP ≤ 100 ms with 2,000 seats; hold p95 ≤ 400 ms. (2026-12-14, F4 d2: 64 KB for the event page, the Share button adds 1.4 KB, raised by the owner.; 2026-12-15, F5 a4, 64.5 and 69.5 KB: the Studio's referral codes page grows the route table by 0.1 KB)
- axe 0 on every new page and component; every string in English and Spanish.
- ticketmesh B12 (with C5 and C7) passes its own concurrency tests: 200 buyers on a 50-place zone → exactly 50 held; 20 concurrent orders from one account on a one-per-person event → 1.

## Order of work (owner's decisions, 2026-11-30)

Vertical slices, each landing in both repositories: contract (Zod schema + mock + tests) → TicketStudio UI against the mock → the ticketmesh endpoint → the same e2e on the real stack.

| Slice | TicketStudio                                                | ticketmesh (B12)                                                                              |
| ----- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| a     | Home list (S1), event page by slug (S2), seat map read-only | C1 layout v2, C2 availability, C7 event by slug                                               |
| b     | Seated selection and hold with countdown (S3, S4, S5)       | C6 my active hold; 409 details already exist                                                  |
| c     | Checkout from the hold, live order status (S6)              | **C5 order from a hold**                                                                      |
| d     | Standing zones and purchase limits (S3)                     | C4 zone counters, limits enforced by inventory at the hold (max N per order, one per account) |
| e     | My tickets and resume after reload (S4, S7)                 | C6 `GET /v1/orders`                                                                           |
| f     | The seat map follows the room live (S3)                     | C3 availability on the notifier                                                               |

Decided: C5 (order from a hold) is added to ticketmesh B12, so the buyer holds with a countdown and pays afterwards. The public event URL is `/events/{slug}` (C7). Decided 2026-12-04: a declined card keeps the hold (the buyer retries while the countdown lasts), and C3 moves to its own slice (f), after (e).

## Open questions

- None blocking: the three open questions were answered above.
