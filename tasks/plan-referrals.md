# Plan: referral links with discounts (F5) with ticketmesh B15

Phase F5 of [SPEC.md](../SPEC.md), specified in [SPEC-referrals.md](../SPEC-referrals.md) (approved by the owner on 2026-12-14, all nine decisions as proposed). Four slices, each ending in a checkpoint on both stacks: (a) codes in the Studio, (b) the link, (c) the discount and free orders, (d) results per link. Only slice (a) is planned in detail; each later slice is planned at the checkpoint before it.

## Slice (a): codes in the Studio (F1, F2; C16)

A business creates referral codes for a published event, sees them listed with their links, copies or shares a link, and turns a code off. Nothing counts visits or discounts yet; the link opens nothing until slice (b).

### Decisions this slice needs (proposed 2026-12-14; all six confirmed by the owner on 2026-12-14)

1. **Codes are unique across the platform, not per event.** The spec says unique per event, but decision 1's link `/r/{code}` carries no event, so the code alone must name one. C16 answers `409 code_taken` for a code any event already uses, and C17's path becomes `POST /v1/referrals/{code}/visits`. This corrects the spec in both repos (C16, C17).
2. **`promotions` is a Go service on PostgreSQL, behind its own auth sidecar,** as ticketmesh's `inventory` is (ADR 0013 in ticketmesh). Codes are relational (a unique code, an event, a business, a discount, a cap, counts later), and Go reuses the gateway's, sidecar's and inventory's patterns and test harness. Alternative: Node on MongoDB, like `catalog`.
3. **Codes only on published events.** `promotions` learns each event's business from `catalog.event.published` on JetStream (its optional `businessId`, added in a2a), the feed `inventory` already consumes, so it never calls catalog on a write. A code for a draft or another business's event answers 404, as C11 does. This answers the spec's open question on drafts with "not in v1".
4. **A suggested code, editable.** The form suggests one from the label (upper case, accents removed, non-letters to `-`, cut to 14 characters) plus `-` and 3 random characters, for example `RADIO-K7Q`; the business may type its own (4–20 of `A–Z0–9-`).
5. **Its own Studio page:** `/studio/events/{id}/referrals`, linked from the event's Studio page, lists the codes (label, code, discount, cap, on or off) and holds the create form and each code's link in the share component (F4). The event's Studio page (62.7 of 65 KB) gains only the link to it. The new page's budget is 60 KB, as the other Studio pages.
6. **Money is typed in the event's currency and stored in cents;** a percentage is a whole number from 1 to 100. Both are checked by the form and again by `promotions`; the cap (decision 5 of the spec) is a whole number of tickets or empty.

### Tasks

- [x] **a1, contracts, mock and ADR.** ADR 0013 in ticketmesh (decision 2). C16's zod schemas, exported as `promotions.referral` and `promotions.referral-page` into TicketStudio's `contracts/http/`, with the mock's handlers and tests (a contract change updates the mock in the same task, so this moved here from a3); the spec's C16 and C17 corrected (decision 1). The files reach ticketmesh's `contracts/http/` with a2, beside the service that sends them, as C14's did: its e2e fails on a schema nothing sends. Size: S. Done 2026-12-14 (sandbox: server vitest 530 passed).
- [x] **a2, the `promotions` service (ticketmesh).** Split into three tasks on 2026-12-15, because `catalog.event.published` did not say which business owns an event. The owner chose on 2026-12-15 to add it to the event, not to have `promotions` call catalog.
  - [x] **a2a, the event carries its business.** `catalog.event.published` v1 and v2 gain an optional `businessId` (an optional field edits v1, per the contracts README); catalog sends it for an event a business owns; inventory, which rejects unknown fields, accepts it in the same commit. Size: S. Done 2026-12-15 (ticketmesh `bb89efc`; the owner's catalog and inventory integration tests and `make e2e` passed, CI green).
  - [x] **a2b, the service.** Go module laid out like `inventory`: config, PostgreSQL migrations (referrals; published events and their business), the JetStream consumer of `catalog.event.published`, create (409 `code_taken`), list, patch (409 `referral_used` on the discount). Unit tests in the sandbox, integration tests for the owner. Size: M. Done 2026-12-15 (ticketmesh `5bc3bd8`; the owner's `make test-promotions-it` passed). Pub/Sub on GCP is a follow-up in ticketmesh's `docs/plan.md`.
  - [x] **a2c, the service in the stack.** Dockerfile, Compose, sidecar, gateway route under `/v1/business/events/{id}/referrals`, CI job, `check-images.sh`, C16's schemas copied from TicketStudio's export with a contracts README row, and an e2e test through the gateway. Size: M. Done 2026-12-15 (ticketmesh `dcec22e`; the gateway learned a `*` route segment for this path, ADR 0013; the owner's `make e2e` passed in 52.1 s).
- [x] **a3, C16 in TicketStudio's BFF.** The gateway client's calls (list, create, patch) with typed results for 404, 409 `code_taken` and 409 `referral_used`, and their tests against the mock. Size: S. Done 2026-12-15: `referrals(token, eventId, {limit, cursor})`, `createReferral(token, eventId, input)`, `patchReferral(token, eventId, code, patch)`; a taken code and a used code's new discount come back as `conflict` with codes `code_taken` and `referral_used`, a draft or another business's event as `not_found` (sandbox: server vitest 535 passed, `npm run check` clean).
- [ ] **a4, the Studio's referrals page.** List, create (the suggestion, the discount kinds, the cap), turn off and on, each link in the share component; en/es, both themes, with and without JavaScript. e2e on both stacks, axe at 0, the page's JavaScript measured against 60 KB. Size: M.

### Checkpoint (a)

- [ ] Both CIs green; the contract files byte-identical.
- [ ] TicketStudio's e2e on both stacks and ticketmesh's `make e2e`; the referrals page's JS recorded; axe at 0.
- [ ] Docs improved in both repos (README en/es with `promotions` in the service tables and diagrams, architecture and C4, the spec's C16 marked built, ADR 0013).
- [ ] Architecture and process review, then slice (b) planned with its decisions proposed.

## Risks for slice (a)

| Risk                                                     | Mitigation                                                                                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A new service is the largest change since phase 12       | a2 follows `inventory`'s layout, Dockerfile and sidecar; the stack's `make up` and `check-images.sh` cover it from day one.                   |
| `promotions` misses an event published before it started | A durable JetStream consumer with `DeliverAll`, as `inventory/internal/consumer/nats.go` has, replays the stream from its start on first run. |
| Global codes collide more often as the platform grows    | The suggestion's 3 random characters (46,656 per label, from `A–Z0–9`); a collision answers 409 and the form suggests again.                  |
