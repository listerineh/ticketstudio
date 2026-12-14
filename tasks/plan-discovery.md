# Plan: discovery and sharing (F4) with ticketmesh B14

From [SPEC-discovery.md](../SPEC-discovery.md), approved by the owner on 2026-12-11. Four slices, each ending in a checkpoint: **(a) lists by city**, (b) a pin on venues and events, (c) near me, (d) sharing. Slices (b) to (d) are planned in detail at the checkpoint before each.

## Slice (a): lists by city (D1, D2, D7; C12, C13)

What a buyer gets: the home page lists the upcoming events of one city, soonest first, and never one that started hours ago. There is a city picker with the count of events per city, and the choice is kept. This closes the past-events follow-up in `tasks/todo.md`.

### Decisions this slice needs (confirmed by the owner on 2026-12-11)

1. **C13's path is `GET /v1/events/cities`, not `GET /v1/cities`.** The gateway routes by prefix (`GATEWAY_ROUTES`) and the catalog sidecar's policy already makes `GET /v1/events` public. A new `/v1/cities` would need a gateway route, a sidecar policy, a Compose change and a Terraform change. Under `/v1/events` it needs none. Fastify matches the static `/v1/events/cities` before `/v1/events/:id`, as it already does for `/v1/events/slug/:slug`. This changes the spec's C13 path, nothing else.
2. **The city key is stored, not computed per read.** catalog writes `venue.cityKey` on every create and patch: NFD, accents removed, lower case, spaces collapsed, trimmed. An index `{status, venue.cityKey, startsAt, _id}` serves C12. Events stored before this get their key from an idempotent backfill when catalog starts (`updateMany` on documents without one), so no manual migration step is needed.
3. **The display name of a city** is the spelling of its soonest upcoming event. "quito" and "Quito" stay one city, shown as the business wrote it.
4. **The 3-hour window is catalog's:** `from` defaults to now minus 3 hours on C12 and C13. A buyer may still open an event that started an hour ago. The general `GET /v1/events` without `city` gets the same `from`, so the home page's "all cities" list also drops past events.
5. **The city's sources, in order:** `?city=` in the URL, then the `ts_city` cookie (1 year, `SameSite=Lax`, httpOnly: only the BFF reads it), then Vercel's `x-vercel-ip-city` header if it matches a city with events, then all cities. Choosing a city on the page sets the cookie by a form post. The page is cached at the edge per `city` only when that city came from the URL. A page whose city came from the cookie or the IP header is `private, no-store`, so one buyer's city never reaches another.
6. **Pages of 24 with a "More events" link** (`?city=…&cursor=…`), a plain link that also works without JavaScript, instead of infinite scroll.
7. **D7's "nearest cities" waits for pins (slice b).** In (a), an empty city offers the cities with the most events, and all cities.
8. **A k6 run in (a) too:** `make load-discovery` with C12 and C13 at 200 reads/s for 60 s (p95 ≤ 150 ms, no errors, the confirmed budget). C14 is added to it in (c).

### Tasks

- [x] **a1, the contracts and the mock (TicketStudio).** Done 2026-12-11: C12 keeps `catalog.event-page` v1 and C13 is `catalog.city-list` v1 (no cursor, so not a "page"); `cityKey` is in `src/lib/discovery/city-key.ts`; the mock's past event belongs to a business of its own, so the Studio's lists are unchanged. Planned: zod schemas for C12's query and C13's answer, the export to `contracts/http/` with examples, the gateway client's `listEvents({city, from})` and `cities()`, and the mock: city keys, the window, the counts, and sample events in two cities with one past. Server tests on both. Size: M.
- [x] **a2, catalog (ticketmesh).** Built 2026-12-11; the integration tests and the e2e wait for the owner's run. The key is a top-level `cityKey` field of the stored event rather than `venue.cityKey`, so the venue the API shows stays as it was; it is never shown. Planned: `venue.cityKey` on create and patch, the backfill, the index, `city` and `from` on `GET /v1/events`, `GET /v1/events/cities`. Unit tests (the key, the window); integration tests (two spellings are one city, past events left out, a cursor within one city, counts); the HTTP contract test; the e2e through the gateway. The contract files are copied byte for byte from a1. Size: M.
- [x] **a3, the home page by city (TicketStudio).** Built 2026-12-13; the e2e passes on the mock and on ticketmesh (owner, see verified-facts). The picker is a design-system component (`CityPicker`): a form of buttons posting to `POST /city`, which sets the cookie and lands on `?city=…`. It works without JavaScript on the home page itself, so there is no separate `/cities` page. An empty city shows its own picker with the 3 cities with the most events and every city. The home page's JS measures 55.7 KB gzip in the sandbox build (budget 60). Planned: `src/lib/discovery/` (the key, the sources in order, the cookie), the home load with city and cursor, the city picker (a design-system component, also a plain form at `/cities` without JavaScript), the empty state, the cache rule of decision 5, both languages. Server tests on the sources and the cache headers; e2e D1, D2 and D7 on the mock, with and without JavaScript, axe 0 in both themes. Size: M.
- [ ] **a4, measures (both).** Measured 2026-12-14 (owner's runs, see verified-facts); **open: the home page's CLS is 0.072 with applied throttling, over SPEC.md's 0.05** (Anton's swap moves the list; fallbacks sized to Anton's width since 2026-12-14, waiting for the owner's Lighthouse run); the rest passes: `make load-discovery` p95 3.5 ms by city, 4.3 ms for every city, 5.2 ms for the cities, at 200 reads a second, no errors; home JS 55.7 KB gzip; Lighthouse LCP 0.8 s with applied throttling (2.0 s simulated). The thresholds for every city's list and for C13 reuse the by-city 150 ms (the spec names only that one). Planned: `load/discovery.js` and `make load-discovery` (decision 8); the home page's JS budget test (≤ 60 KB gzip); a Lighthouse run of the home page by city (LCP ≤ 1.5 s, mobile profile), by the owner. Size: S.

### Checkpoint (a)

- [ ] Both CIs green; the contract files byte-identical.
- [ ] TicketStudio's e2e on the mock and against ticketmesh, ticketmesh's `make e2e`, the catalog integration tests and `make load-discovery`, all by the owner; budgets and axe recorded in verified-facts.
- [ ] Docs improved in both repos: README en/es, architecture and C4 (the discovery list in the BFF view, the cities route), SPEC-discovery's C12 and C13 marked built, the contracts README, plans and todos.
- [ ] Architecture and process review, then slice (b) planned in detail with its decisions proposed.

## Risks for slice (a)

| Risk                                                                        | Mitigation                                                                                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| The backfill runs on every catalog start                                    | It matches only documents without a key, so after the first start it updates nothing; an integration test runs it twice. |
| The city counts need an aggregation on every C13 read                       | Measured in the k6 run; if it misses 150 ms, the edge cache of slice (d) or a short in-process cache comes first.        |
| A cookie-chosen city makes the home page uncacheable for returning visitors | Accepted in (a): those pages are small and server-rendered. Shared links carry `?city=`, which is cached.                |
