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
- [ ] Checkpoint (a): mock and real e2e; budgets recorded; review; plan slice (b)
  - 2026-11-30: e2e 42/42 mock, 40/42 real (2 mock-only); event page LCP 0.8 s, JS 37.7 KB; 2,000-seat map 32 ms per key; availability p99 4.08 ms at 200/s. Waiting: owner's review.

## Later slices (planned at each checkpoint)

- [ ] (b) Pick and hold seats, countdown, 409 recovery — ticketmesh C6 active hold
- [ ] (c) Checkout from the hold, live status — ticketmesh C5 order from a hold, C3 live availability
- [ ] (d) Standing zones and purchase limits — ticketmesh C4 zone counters, limits in orders
- [ ] (e) My tickets and resume — ticketmesh C6 `GET /v1/orders`
- [ ] Checkpoint F2
