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
- [x] b2. The business's events in catalog: `GET /v1/business/events`, gateway route, policy (ticketmesh)
- [x] b3. `/studio` lists my events: rows, empty, error, "Show more"; budget ≤ 60 KB (TicketStudio)
- [x] Checkpoint (b): mock and real e2e; C11's list identical; docs in both repos; plan slice (c)

## Slice (c): the block editor and the venue library (T3, T4)

- [x] c1. Contract C10, the mock and the gateway client (TicketStudio)
- [x] c2. Venues in catalog, scoped to the business: `/v1/business/venues`, version conflicts (ticketmesh)
- [x] c3. The editing rules in `src/lib/studio/layout.ts` (TicketStudio)
- [x] c4. The block editor with its live preview; INP ≤ 200 ms with 2,000 seats; ≤ 90 KB (TicketStudio)
- [x] c5. The venue library pages, `/studio/venues` and `/studio/venues/{id}` (TicketStudio)
- [x] Checkpoint (c)

## Slice (d): the wizard and drafts (T5, T6)

Decisions in the plan, confirmed by the owner on 2026-12-10.

- [x] d1. Contract C11's drafts (partial drafts, `PATCH` with version, publish preconditions, description) and the mock (TicketStudio)
- [x] d2. Drafts in catalog: partial drafts, `PATCH`, completeness on publish (ticketmesh)
- [x] d3a. The wizard's details, limit and review steps; layout and prices say they come next (TicketStudio)
- [x] d3b. The wizard's layout (copy from a venue or new) and prices steps (TicketStudio)
- [x] d4. Autosave and resuming a draft; e2e on the mock and on ticketmesh (TicketStudio)
- [x] Checkpoint (d)

## Slice (e): publish and share (T7)

Decisions in the plan, confirmed by the owner on 2026-12-10.

- [x] e1. Name, date and description stay editable after publishing; nothing else (ticketmesh)
- [x] e2. Publish from the review, with a checkbox that names what locks (TicketStudio)
- [x] e3. The event's Studio page: status, tickets left, link, copy, share, details form (TicketStudio); e2e on the mock and ticketmesh 2026-12-10
- [x] e4. The 3-minute walkthrough, timed, then a buyer buys a ticket of the new event (TicketStudio); e2e on the mock and ticketmesh 2026-12-10
- [x] Checkpoint (e), 2026-12-11: CI, contracts, e2e on both stacks, docs, review (see plan-studio)

## Later

- [x] Checkpoint F3, 2026-12-11: phase F3 done (see plan-studio)
