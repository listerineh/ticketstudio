# TODO: studio v1 (F3) with ticketmesh B11 and B12's venue library

Plan: [plan-studio.md](plan-studio.md). Spec: [SPEC-studio.md](../SPEC-studio.md).

## Slice (a): business accounts and sessions (T1)

- [x] a1. Contract for C8 and C9, the mock and the BFF's refresh (TicketStudio)
- [x] a2. ADR 0010, roles and businesses in identity, the admin endpoint (ticketmesh)
- [x] a3. Refresh tokens: rotation, reuse detection, grace window (ticketmesh)
- [x] a4. Policies and ownership by business; the seed's organizer joins the sample business (ticketmesh)
- [x] a5. The Studio door: `seed:business`, guard on `business`, session outlives the access token (TicketStudio)
- [x] Checkpoint (a): mock and real e2e; B11 tests; docs in both repos; plan slice (b)

## Slice (b): my events (T2)

- [x] b1. Contract for C11's list, the mock and the gateway client (TicketStudio)
- [ ] b2. The business's events in catalog: `GET /v1/business/events`, gateway route, policy (ticketmesh)
- [ ] b3. `/studio` lists my events: rows, empty, error, "Show more"; budget ≤ 60 KB (TicketStudio)
- [ ] Checkpoint (b)

## Later slices

- [ ] (c) The block editor and the venue library — C10, live preview, 2,000-seat INP (T3, T4)
- [ ] (d) The wizard and drafts — C11's drafts, autosave, resume (T5, T6)
- [ ] (e) Publish and share — locks, link, the 3-minute walkthrough (T7)
- [ ] Checkpoint F3
