# TODO: storefront v1 (F2) with ticketmesh B12

Plan: [plan-storefront.md](plan-storefront.md). Spec: [SPEC-storefront.md](../SPEC-storefront.md).

## Slice (a): see the show and its seats

- [x] a1. Contract for C1, C2, C7: schemas, client, mock, tests (TicketStudio)
- [x] a2. Layout v2 and event by slug in catalog, event published v2 (ticketmesh)
- [x] a3. Per-seat availability in inventory, v2 consumer (ticketmesh)
- [x] a4. Home page lists what is on sale (S1)
- [x] a5. Event page by slug, OG, cache, LCP in Geist (S2)
- [x] a6. Seat map, read-only, keyboard, 2,000-seat INP
- [x] a7. Event page polls availability
- [x] Checkpoint (a): mock and real e2e; budgets recorded; review; plan slice (b)
  - 2026-11-30: e2e 42/42 mock, 40/42 real (2 mock-only); event page LCP 0.8 s, JS 37.7 KB; 2,000-seat map 32 ms per key; availability p99 4.08 ms at 200/s. Approved by the owner.

## Slice (b): pick and hold seats

- [x] b1. Contract for holds and C6 my active holds: schema, client, stateful mock (TicketStudio)
- [x] b2. GET /v1/inventory/holds?status=held for the caller (ticketmesh)
- [x] b3. Venue plan like a cinema (stage + sections), open a section, pick seats (limit, ?seats=)
- [x] b4. Holding the selection: form action with idempotency key, login round trip, 409 recovery
- [x] b5. Hold bar with server-corrected countdown, release, resume after reload
- [x] Checkpoint (b): mock and real e2e (two buyers race), hold p95 and selection INP recorded; review; plan slice (c)

## Slice (c): pay and watch it settle

- [x] c1. Contract for orders from a hold: union input, stateful mock with token outcomes and a mock notifier (TicketStudio)
- [x] c2. C5 order from the buyer's own hold in the orders saga (ticketmesh)
- [x] c3. Checkout from the hold: Pay in the bar, /checkout/{holdId}, sample cards (RadioCards), ?/pay
- [x] c4. Order page with live status over the notifier, polling fallback, retry with another card
- [x] Checkpoint (c): mock and real e2e per card, decline then approve, reload mid-payment; Pay → paid p95; review; plan slice (d)

## Slice (d): standing zones and purchase limits

- [x] Owner decides the four open points in plan-storefront (limits in inventory, one pick across sections, 10 per hold, one ticket per account): accepted 2026-12-08, limits chosen per event
- [x] d1. Contract for standing holds and limits: zones in holds and orders, error codes, stateful mock (TicketStudio)
- [x] d2. Zone holds in inventory with an atomic counter, C4 (ticketmesh)
- [x] d3. Purchase limits stored and enforced in inventory (ticketmesh)
- [x] d4. Orders and the gateway carry zones and the new errors (ticketmesh)
- [x] d5. QuantityStepper, the pick across sections, zone lines in hold bar, checkout and order (TicketStudio); e2e 54/54 on the mock, ticketmesh run at Checkpoint (d)
- [x] Checkpoint (d): B12 concurrency tests, S3 standing e2e on mock and real, budgets, review
- [x] Plan slice (e) task by task; owner approved 2026-12-08 with the defaults (cancelled listed muted, 20 a page, reset the stack before a checkpoint run)
- [x] e1. Contract for my orders, client and mock (TicketStudio)
- [x] e2. The buyer's orders in ticketmesh, C6 (ticketmesh)
  - 2026-12-08: 155 orders tests on Postgres, Go e2e green; first page p95 7.29 ms at 100/s (k6).
- [x] e3. My tickets page (TicketStudio)
  - 2026-12-08: /orders 55.3 KB (budget 60); picker budget raised to 66 KB by the owner; e2e 11/11 mock (with budgets), 5/5 ticketmesh.
- [x] Checkpoint (e): S7 e2e on mock and real, budget, k6, review, plan slice (f)
  - 2026-12-08: e2e 11/11 mock, 5/5 ticketmesh; /orders 55.3 KB; list p95 7.29 ms; review clean; slice (f) planned, awaiting approval.
- [x] f1. Contract C3, mock public channel, followAvailability (TicketStudio)
  - 2026-12-08: 215 server tests; on the dev mock C2 seq 1 → delta seq 2 (2 seats) → C2 seq 3.
- [x] f2. inventory publishes availability deltas with a sequence (ticketmesh)
  - 2026-12-08: Postgres tests green with -race; 200 holds/s on one event p99 18.05 ms (3.59 before), 0 failed.
- [x] f3. notifier public channel per event (ticketmesh)
  - 2026-12-08: e2e green; 500 sockets, 0 gaps, delivery p99 23 ms; `make tf-check` passes.
- [x] f4. The map follows the room live (TicketStudio)
  - 2026-12-08: budgets 61/67 KB (owner); e2e mock 56/56 (104 ms), ticketmesh 107 ms; INP 32 ms.
- [x] Checkpoint (f): live S3 on mock and real, hold → other screen p95, budgets, review; docs improved in both repos
- [x] g1. C4 for ticketmesh: L1, L2, L3 orders and notifier, hold → paid (ticketmesh)
- [x] g2. C4 for TicketStudio: L2, L3 of the BFF, checkout and live map (TicketStudio)
- [x] g3. Export HTTP and WebSocket contracts from zod; mock tested against them (TicketStudio)
- [x] g4. ticketmesh validates its responses against contracts/http in tests and e2e (ticketmesh)
- [x] Checkpoint (g): C4 reviewed; same contracts pass on both sides; docs improved in both repos
  - 2026-12-09: C4 renders on GitHub (8 + 4 diagrams); 36 identical files pass on both sides; both CIs green.
- [ ] Follow-up: the real-stack e2e creates its own event per run instead of using up the seeded one

## Later slices

- [x] (e) My tickets and resume — ticketmesh C6 `GET /v1/orders`
- [x] (f) The map follows the room live — ticketmesh C3 seat changes on the notifier, replacing polling
- [x] Checkpoint F2 (2026-12-09): S1–S7 pass on the mock and on ticketmesh; budgets, axe 0, both languages; B12 checks pass. See docs/verified-facts.md.
- [ ] Later, F8 (with ticketmesh B19): give a ticket to another account (SPEC R10)
