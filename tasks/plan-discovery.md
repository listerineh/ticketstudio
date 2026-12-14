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
- [x] **a4, measures (both).** Done 2026-12-14 (owner's runs, see verified-facts). The home page's CLS was 0.072 with applied throttling, over SPEC.md's 0.05 (Anton's swap moved the list); with Anton's fallbacks sized to its width (`02e5c85`) it is 0.0001. The rest: `make load-discovery` p95 3.5 ms by city, 4.3 ms for every city, 5.2 ms for the cities, at 200 reads a second, no errors; home JS 55.7 KB gzip; Lighthouse LCP 0.8 s with applied throttling (2.0 s simulated). The thresholds for every city's list and for C13 reuse the by-city 150 ms (the spec names only that one). Planned: `load/discovery.js` and `make load-discovery` (decision 8); the home page's JS budget test (≤ 60 KB gzip); a Lighthouse run of the home page by city (LCP ≤ 1.5 s, mobile profile), by the owner. Size: S.

### Checkpoint (a)

- [x] Both CIs green; the contract files byte-identical. Done 2026-12-14: TicketStudio `1b9ba49` and `160d63a`, ticketmesh `78356e5`, every job green; 52 contract files identical.
- [x] TicketStudio's e2e on the mock and against ticketmesh, ticketmesh's `make e2e`, the catalog integration tests and `make load-discovery`, all by the owner; budgets and axe recorded in verified-facts. Done 2026-12-14 (the D7 test's data assumption fixed in `6583492`); ticketmesh's e2e runs in its CI.
- [x] Docs improved in both repos (2026-12-14): README en/es, architecture and C4 (the discovery list in the BFF view, the cities route), SPEC-discovery's C12 and C13 marked built, the contracts README, plans and todos. Both C4 exports rendered again by the owner.
- [x] Architecture and process review, then slice (b) planned in detail with its decisions proposed (2026-12-14; the review found the home page's CLS over budget, fixed in a4, and a flaky race test, fixed in `0da8f4c`).

## Risks for slice (a)

| Risk                                                                        | Mitigation                                                                                                               |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| The backfill runs on every catalog start                                    | It matches only documents without a key, so after the first start it updates nothing; an integration test runs it twice. |
| The city counts need an aggregation on every C13 read                       | Measured in the k6 run; if it misses 150 ms, the edge cache of slice (d) or a short in-process cache comes first.        |
| A cookie-chosen city makes the home page uncacheable for returning visitors | Accepted in (a): those pages are small and server-rendered. Shared links carry `?city=`, which is cached.                |

## Slice (b): a pin on venues and events (D6; C15)

What a business gets: the venue form has a location. They can drop or move a pin on an OpenStreetMap map, use their device's location, or search an address. The pin is kept with the venue (C10 already stores `coordinates`; today the form only carries them through). An event created from a venue copies its pin, and a published event keeps it. Venues without a pin still sell and are listed by city. Slice (c) then lists events by distance from this pin.

### Decisions this slice needs (confirmed by the owner on 2026-12-14, all eight as proposed)

1. **Leaflet 1.9.4 with `@types/leaflet` 1.9 (dev), pinned, under the 14-day cooldown.** Decision 4 chose Leaflet; this is the exact version, the last stable 1.x. Leaflet 2 is still an alpha. Leaflet and its stylesheet load in their own chunk only when the location field opens, and the venue editor's first load stays under 90 KB (69.9 KB today). A test reads the manifest and fails if Leaflet is on the editor's first load. The chunk's size is recorded.
2. **Tiles from `tile.openstreetmap.org`, with the attribution shown.** The Studio's traffic is small, within OSM's tile usage policy. The CSP gains that host in `img-src`, in the Studio's pages only. The public pages keep today's policy. A tile provider with a key waits until there is real traffic.
3. **Coordinates without JavaScript, and by keyboard.** Two number fields, latitude and longitude, are always in the form. Without JavaScript they are the location; with it, the map moves the pin and fills them. On the map, arrow keys move the pin about 10 m (Shift: 100 m), and a live region announces the new position. "Use my location" asks the browser only when pressed. "Remove location" clears the pin.
4. **Stored to 5 decimals (about 1 m).** The BFF rounds before saving. A venue's or event's exact position is public data once published, and 1 m is more than the map needs.
5. **C15: `catalog.event` v1 gains an optional `venue.coordinates` `{lat, lng}`.** It has the venue library's shape and bounds. A draft takes it in `PATCH` (with the venue); copying a venue's layout copies its pin (`copyLayout` in the BFF). Once the event is published it is locked, like the venue and the layout. Catalog also stores it as GeoJSON (`location: {type: 'Point', coordinates: [lng, lat]}`), unexposed. That way, slice (c)'s `2dsphere` index needs no migration. `catalog.event-page` and the event read show it.
6. **C13's centre point: `catalog.city-list` v1 gains an optional `center {lat, lng}` per city.** It is the mean of the pins of the city's upcoming published events, or absent when none has a pin. Slice (c) uses it to offer the nearest cities in D7. It stays an optional field of v1.
7. **Address search (decision 5) is its own task, last in the slice.** A Studio-only BFF route, `GET /studio/geocode?q=`, calls Nominatim's search, limited to 5 results. It is rate-limited to one request a second per server instance and caches answers for a day. It sends a User-Agent naming TicketStudio and its repository, with no personal contact. Nominatim's policy asks for one request a second in all; on Vercel each instance keeps its own limit. That is accepted for a portfolio's traffic and written in the risks. If Nominatim answers an error, the field says the search is unavailable, and the pin still works.
8. **The venue list shows "No location"** on venues without a pin, linking to the form's location field (the spec's risk table).

### Tasks

- [x] **b1, contracts and mock (TicketStudio).** Done 2026-12-14: one `Coordinates` shape for the venue library and events; the seeded events stay unpinned until catalog accepts pins (b2), since catalog refuses unknown venue fields today. C15 in `catalog.event` and `catalog.event-page` v1 (optional `venue.coordinates`). C13's optional `center`. The mock follows both: it copies the pin with a layout, refuses it on a published event, and computes the centre. Gateway client types, contract tests, the export to ticketmesh. Size: S.
- [x] **b2, catalog (ticketmesh).** Done 2026-12-14 in the sandbox (unit and contract tests; the MongoDB cases and the gateway e2e run in ticketmesh's CI). The centre uses `$avg` in `$group`, rounded in catalog. `Venue` takes `coordinates`, stored also as GeoJSON `location`. `PATCH` on a draft sets or clears it; a published event refuses it with `event_not_draft`. C13's `center`. Unit and integration tests, and the gateway e2e (a draft with a pin, published, read back; a city's centre). `http-compat` stays green. Size: M.
- [ ] **b3, the pin picker (TicketStudio).** `src/lib/components/map-pin/`: Leaflet loaded on demand, the number fields, the keyboard moves with their announcement, "Use my location", "Remove location", en/es. Wired into `VenueForm` and `venue-form.ts` with rounding, plus the venue list's "No location". The CSP's Studio `img-src`. Component tests in Chromium (keyboard, announcement, axe in both themes) and the budget test of decision 1. Size: M. **Needs the owner's OK to install Leaflet first.**
- [ ] **b4, the event keeps the pin (both).** `copyLayout` copies the pin. The wizard's review shows "Location set" or "No location". The public event page reads it (no map there yet). e2e: a venue pinned in the Studio, without JavaScript, by typing coordinates and with the map, then an event created from it carries the pin, on the mock and against ticketmesh. Size: S.
- [ ] **b5, address search (TicketStudio).** The BFF route, its rate limit and cache, with unit tests on a fake Nominatim. The search field in the picker, keyboard-operable results, en/es. No e2e call to the real Nominatim: the e2e uses the mock's geocoder. Size: S.

### Checkpoint (b)

- [ ] Both CIs green; the contract files byte-identical.
- [ ] TicketStudio's e2e on both stacks; ticketmesh's `make e2e` and `make test-catalog-it`; the venue editor's first-load JS and Leaflet's chunk recorded; axe at 0 on the venue form with the map open, in both languages and themes.
- [ ] Docs improved in both repos (README en/es, architecture and C4: the BFF's geocode route and OSM as an external system; SPEC-discovery's C15 marked built; contracts README).
- [ ] Architecture and process review, then slice (c) planned in detail with its decisions proposed.

## Risks for slice (b)

| Risk                                                                       | Mitigation                                                                                                                   |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Leaflet writes inline styles and loads its own images                      | `style-src` already allows inline attributes; its marker images are bundled from the package, not fetched from a CDN.        |
| Nominatim's one-request-a-second limit is per instance on Vercel           | Accepted at a portfolio's traffic; the cache absorbs repeats. If it is refused (HTTP 429), the field says so; the pin works. |
| A map is hard to use by keyboard and screen reader                         | The number fields are always there and are the source of truth; the map is an aid. Keyboard moves are announced.             |
| A pin exposes where a venue is                                             | Venues are public places; the pin is rounded to about 1 m and shown only once an event there is published.                   |
| Leaflet's chunk grows the venue editor past its budget if imported eagerly | Dynamic import only, and the manifest test of decision 1 fails the build otherwise.                                          |
