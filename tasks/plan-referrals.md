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
- [x] **a4, the Studio's referrals page.** List, create (the suggestion, the discount kinds, the cap), turn off and on, each link in the share component; en/es, both themes, with and without JavaScript. e2e on both stacks, axe at 0, the page's JavaScript measured against 60 KB. Size: M. Built 2026-12-15: `/studio/events/{id}/referrals`, linked from the event's Studio page; the code suggested as the name is typed (with JavaScript) or made by the BFF from the name (without), a suggestion someone took meanwhile suggested again, a typed one never replaced; both discount fields shown without JavaScript, each saying which kind it is for; each code's `/r/{code}` link (a 404 until slice b) in the share component, with Turn off / Turn on. Budgets, owner's decision the same day: the page measured 62.8 KB (half its own 5.5 KB is its en/es text), so its budget is 63 KB; the new route's entry in the route table put the event page at 64.0 KB and the seat picker at 69.1 KB, so theirs are 64.5 and 69.5 KB. Sandbox: server vitest 567 passed, `npm run check` and lint clean, `tests/bundle.e2e.ts` 15 passed; tried on the mock in the browser (create with a suggestion and 15%, turn off, a taken code, Spanish, light theme). Owner's runs at `b8ecce9`: `tests/referrals.e2e.ts` 4 passed on the mock and 4 against ticketmesh, budgets 15 passed (verified-facts). Done 2026-12-15.

### Checkpoint (a)

- [ ] Both CIs green; the contract files byte-identical.
- [x] TicketStudio's e2e on both stacks and ticketmesh's `make e2e`; the referrals page's JS recorded; axe at 0. (2026-12-15: mock 163 passed, ticketmesh 157 passed, lapse 3 of 3 on both; verified-facts.)
- [x] Docs improved in both repos (README en/es with `promotions` in the service tables and diagrams, architecture and C4, the spec's C16 marked built, ADR 0013). (2026-12-15: ticketmesh's service table, diagram, ADR 0013 and CI in a2c; both READMEs' status and roadmap, TicketStudio's C4 BFF diagram source and the spec after the e2e. The C4 diagram's SVG and PNG are not re-rendered: that needs mermaid-cli, a follow-up.)
- [x] Architecture and process review, then slice (b) planned with its decisions proposed. (2026-12-15, below; the review's findings went to `tasks/todo.md`.)

## Risks for slice (a)

| Risk                                                     | Mitigation                                                                                                                                    |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| A new service is the largest change since phase 12       | a2 follows `inventory`'s layout, Dockerfile and sidecar; the stack's `make up` and `check-images.sh` cover it from day one.                   |
| `promotions` misses an event published before it started | A durable JetStream consumer with `DeliverAll`, as `inventory/internal/consumer/nats.go` has, replays the stream from its start on first run. |
| Global codes collide more often as the platform grows    | The suggestion's 3 random characters (46,656 per label, from `A–Z0–9`); a collision answers 409 and the form suggests again.                  |

## Slice (b): the link (F3; C17)

A buyer opens `/r/{code}` from a promoter's post and lands on the event's own page. The visit is counted once per visitor and day, and the code is remembered for that event for 7 days, ready for slice (c)'s discount. A code that is off still opens the event, with nothing remembered. Nothing is discounted yet.

### Decisions this slice needs (proposed 2026-12-15, waiting for the owner)

1. **C17 answers where to go.** `POST /v1/referrals/{code}/visits`, public, body `{visitorHash}`, answers `200 {code, label, active, eventId, eventSlug}` or `404` for an unknown code. A code is global (slice a's decision 1), so only `promotions` knows its event, and the BFF needs the slug for the event's address. `promotions` keeps each published event's slug from `catalog.event.published` (which already carries it) beside its business. Alternative: answer only `eventId` and have the BFF look the slug up, one more call on every link.
2. **The cookie is not signed** (this revises spec decision 2, confirmed on 2026-12-14). Signing was to stop a buyer writing a code they were never given into the cookie; but opening `/r/{GUESS}` does exactly that, so a signature adds a server secret and guards nothing. What guards a code is that it is hard to guess (3 random characters per label, decision 4 of slice a), the cap (spec decision 5), turning it off, and decision 6's limit on `/r`. The cookie `ts_ref` holds `{eventId: code}` pairs, httpOnly, `SameSite=Lax`, 7 days, the last link per event wins, at most 20 events (the oldest dropped). Alternative: keep the signature, with a new `REFERRAL_COOKIE_SECRET` in the BFF's environment and its rotation.
3. **The visitor is a random id, never the IP.** The BFF sets `ts_vid`, a random id in an httpOnly cookie for a year, and sends `SHA-256(ts_vid)` as `visitorHash`; `promotions` counts one visit per code, visitor and UTC day, and keeps only the hash. Alternative: no visitor id, so every open counts.
4. **Unfurlers and prefetches do not count.** A link pasted into WhatsApp or Slack is fetched by their crawlers: the BFF still answers the redirect (so the preview shows the event's own image and title, F4), but records no visit and sets no cookie for `HEAD` requests, for a known list of link-preview user agents, and for `Purpose: prefetch`. Alternative: count everything and accept inflated visits.
5. **What each case answers:** an active code → 302 to `/events/{slug}` (in the visitor's language, decision 7), visit counted, cookie set; a code that is off → 302 to the event, nothing counted or set (spec F2); an unknown code → the designed 404 in the visitor's language, with a link home; `promotions` down or slow (a 1 s deadline) → the designed 404 is wrong, so 302 to the home page and a log line, never a 500. Every answer is `private, no-store`.
6. **`/r` is rate-limited in the BFF,** per client address, 30 a minute (in memory, as `/studio/geocode`'s limit, so per instance on Vercel). The gateway's limit sees every BFF call as one client, because the BFF is not one of its trusted proxies (`gateway/internal/middleware/ratelimit.go`), so it cannot tell visitors apart; C17 gets its own gateway limit, high enough for the BFF. Alternative: the BFF forwards the visitor's address and the gateway trusts it, a wider change to the gateway's trust.
7. **The link carries no language.** `/r/{code}` (and `/es/r/{code}`, which Paraglide also serves) send the visitor to the event in the language the app would pick anyway: the URL's, then the language cookie, then English. This settles the question left open at slice (a)'s checkpoint. Alternative: `/es/r/{code}` links in the Studio when the business works in Spanish.

### Tasks

- [ ] **b1, C17's contract and the mock.** `promotions.visit` and `promotions.visit-result` as zod schemas exported to `contracts/http/`; the mock counts visits per code, visitor and day and answers as decision 5 needs, with its tests. Size: S.
- [ ] **b2, visits in `promotions` (ticketmesh).** A migration for the event's slug and for visits (code, visitor hash, day, unique); the consumer stores the slug; `POST /v1/referrals/{code}/visits` behind the gateway as a public route with its own limit; unit and integration tests; an e2e test through the gateway (a visit counted once a day, an unknown code 404). C17's schemas copied byte for byte. Size: M.
- [ ] **b3, `/r/{code}` in TicketStudio.** The route (a `+server.ts` GET and HEAD), the two cookies, the unfurler list, the BFF's limit, the designed 404; server tests for each case of decision 5 and for decision 4; e2e on both stacks (the redirect, the cookie, the visit counted once, a code that is off, an unknown code, no JavaScript needed anywhere). No page JavaScript changes, so no budget moves. Size: M.

### Checkpoint (b)

- [ ] Both CIs green; the contract files byte-identical.
- [ ] TicketStudio's e2e on both stacks and ticketmesh's `make e2e`; axe at 0 on the 404.
- [ ] Docs improved in both repos (C17 in the spec and contracts READMEs, `/r` in the C4 BFF diagram, the gateway's public route in ticketmesh's architecture).
- [ ] Architecture and process review, then slice (c) planned with its decisions proposed.

## Risks for slice (b)

| Risk                                                     | Mitigation                                                                                                                                                |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A link preview bot is not on the list and counts a visit | Visits are counted per visitor id, which a crawler never keeps, so each crawl counts at most once a day per code; the list grows from what the logs show. |
| A buyer with cookies off is never attributed             | Accepted: the link still opens the event, and the visit counts each time.                                                                                 |
| `promotions` is down when a link is opened               | Decision 5: a redirect to the home page and a log line, never a 500; the visit is lost, the buyer is not.                                                 |
