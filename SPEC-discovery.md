# Spec: discovery and sharing (F4) with ticketmesh B14

**Approved by the owner on 2026-12-11**, with decisions 4, 5, 7 and 9 answered one by one and the rest as proposed. Phase F4 of [SPEC.md](SPEC.md#capability-map). It extends two modules from the capability map, `storefront` (the lists and the event page) and `studio` (a venue's pin). It builds on F2 and F3.

## Objective

A buyer finds something to do tonight without knowing the event's name. They see what is on sale in their city, soonest first, and they can sort it by distance once they share their location (R5). Every event has a public page that previews well when it is shared, opens fast from the link, and can be shared again from the page (R8).

Today the home page lists the 24 soonest published events from every city, past ones included (a follow-up in `tasks/todo.md`). There is no city filter and no distance. Events carry a venue name and city but no coordinates, unless their venue came from the library. Only the Studio's event page has a share button. Every page uses the same brand image for its social preview.

Success looks like this:

- A buyer opening the home page in Quito sees Quito's upcoming events first, within the SPEC's discovery-list budget (**LCP ≤ 1.5 s**).
- "Near me" sorts them by distance in one tap.
- A shared event link opens within the public page's budget (**LCP ≤ 1.2 s**).

### User stories (v1)

| #   | As a…    | I want to…                                                                  | Acceptance (tested e2e)                                                                                                                                                                                                                                                                                  |
| --- | -------- | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | buyer    | see what is on sale in my city                                              | The home page lists upcoming published events (none that started more than 3 hours ago) of one city, soonest first, paged with a cursor. The city is the one I picked last, or one suggested from an approximate location, or none (all cities).                                                         |
| D2  | buyer    | change the city                                                             | A city picker lists the cities that have events on sale, with how many events each has. My choice is kept in a cookie and in the URL (`/?city=quito`), so a list can be shared. It works without JavaScript.                                                                                             |
| D3  | buyer    | sort by distance from where I am                                            | "Near me" asks the browser for my location only when I tap it. The list is then sorted by distance and each card says how far it is ("3.2 km"). Refused or unavailable, the list stays by date and says why. My exact position is never stored or sent on (built in slice c, 2026-12-14).                |
| D4  | buyer    | share an event from its page (built in slice d, 2026-12-14)                 | The public event page has a Share button: the system share sheet where there is one, copy the link elsewhere, with a confirmation that is announced.                                                                                                                                                     |
| D5  | anyone   | open a shared link and see the event at once (built in slice d, 2026-12-14) | The link previews with the event's name, date, venue and city, and its image (see decision 7). The page is served from the edge cache and meets LCP ≤ 1.2 s on Lighthouse's mobile profile.                                                                                                              |
| D6  | business | put my venue on the map                                                     | The venue form has a location: a pin I drop or move on a map (OpenStreetMap), "use my location", or an address search (built in slice b, 2026-12-14). A venue without a pin still sells and is listed by city, but not by distance. An event copies its venue's pin when it is created from the library. |
| D7  | buyer    | understand an empty list                                                    | No events in my city: a designed empty state names the city and offers the nearest cities that have events, or all cities.                                                                                                                                                                               |

Out of v1: search by name or performer, categories and tags, a map view of the list, per-event images uploaded by the business (they need storage, a phase of their own), and referral links on shares (F5).

## Backend contract it needs (ticketmesh B14)

New contracts continue the numbering of [SPEC-studio.md](SPEC-studio.md) (C8–C11). Each goes into `contracts/http/` as JSON Schema first, then into the mock, then gets built.

- **C12, events by city:** `GET /v1/events?status=published&city={cityKey}&from={iso}` returns upcoming events of one city, soonest first, with the same page and cursor as today's list. `from` defaults to now minus 3 hours. `city` is a normalized key: lower case, accents and extra spaces removed, so "Quito" and "quito " are the same city. The answer is `catalog.event-page` v1, unchanged; its description now says how the list filters (schema and mock: a1, 2026-12-11; **built** in catalog in a2 and in use by the home page since a3, 2026-12-13).
- **C13, cities with events:** `GET /v1/events/cities` (under the public `/v1/events` prefix; the path confirmed with slice (a)'s plan, 2026-12-11) returns each city that has upcoming published events: its key, its display name, the event count, most events first. This is what D2's picker and D7's "nearest cities" read. The contract file is `catalog.city-list` v1 (schema and mock: a1, 2026-12-11; **built** in a2 and read by the home page's picker since a3). The centre point comes with pins in slice (b), as an optional field of v1: `center`, the mean of the city's event pins, absent when none has one (schema and mock: b1, 2026-12-14).
- **C14, events near a point (built in slice c, 2026-12-14):** `GET /v1/events/near?lat=&lng=&radiusKm=` returns upcoming published events within the radius (default 25 km, at most 100), nearest first, each with its distance in metres. It uses a `2dsphere` index on the event's pin. Events without a pin are not in it. The answer is paged by offset over at most 100 results, since a distance order has no stable cursor. Its shape was settled in slice (c)'s decision 1: `catalog.event-near-page` v1 (`{items, nextOffset}`, each item the C12 card plus `distanceMetres`), pages of 20 by `offset` over the 100 nearest; schema, client and mock built 2026-12-14 (task c1).
- **C15, a pin on the event:** `catalog.event` v1 gains an optional `venue.coordinates` (`{lat, lng}`, the same shape as the venue library's). An optional field keeps v1 compatible (contracts README). It is copied from the library venue when the event is created from it, and can be set on a draft. It is locked once published, like the layout. Schema and mock: b1, 2026-12-14, in every catalog document that carries an event's venue (the event, its pages, the draft and the business pages); catalog takes, stores and sends it since b2 (2026-12-14), with a GeoJSON copy for slice (c)'s index. The wizard copies it from the library venue with its layout since b4 (2026-12-14). **Built (slice b, 2026-12-14),** e2e on both stacks.
- **Cache headers on public reads (B14):** C12, C13, C14 and the public event read answer with `Cache-Control: public, max-age=0, s-maxage=60, stale-while-revalidate=300` and an `ETag`. The gateway passes them through. The BFF's pages already cache at the edge; with this, the gateway's answers can be cached by the BFF's fetch too.

## Decisions (confirmed by the owner on 2026-12-11)

1. **Where the city comes from:** first the city in the URL; then the cookie of the last choice; then the city from Vercel's IP geolocation headers (`x-vercel-ip-city`), if it has events; otherwise all cities. No third-party geolocation service and no permission prompt for this. Locally and on the mock there is no IP city, so the e2e sets the cookie.
2. **Near me sends a rounded point:** the browser's position is rounded to 2 decimals (about 1 km) before it leaves the page, and goes in the query (`/?near=-0.18,-78.48`). It is not stored in a cookie or a log. Rounding also makes the answers cacheable per cell, so nearby buyers share one cached list.
3. **The distance index lives in catalog, on MongoDB `2dsphere`,** as ticketmesh's plan for phase 14 says. Google's guide for Firestore with MongoDB compatibility shows `$near` on a `2dsphere` index. Its feature tables disagree on `$maxDistance`, so the first GCP apply must check it. The fallback is a bounding box on `lat`/`lng` with the distance computed in catalog (see Risks).
4. **Confirmed by the owner on 2026-12-11: Leaflet 1.9, loaded on demand.** The venue pin picker needs a map library. This is a new runtime dependency, so it is the owner's call, and the reason SPEC-studio left the pin to F4. The options:
   - **Recommended: Leaflet 1.9** with OpenStreetMap tiles, loaded only when the location field opens. It is about 40 KB gzip in its own chunk, so the venue editor's budget (90 KB, at 69.9 KB today) holds on first load.
   - MapLibre GL: heavier (about 200 KB) and needs a vector tile source.
   - No map: typed coordinates and "use my location" only, which is what exists today.
5. **Confirmed by the owner on 2026-12-11.** **Address search through the BFF on OpenStreetMap's Nominatim, rate-limited to 1 request a second and only in the Studio,** as its usage policy asks. Without it, the pin and "use my location" still work. This is optional, and the owner may drop it from v1.
6. **The home page becomes the discovery list.** `/` keeps its URL and its edge cache. Anonymous pages are cached per `city` and per rounded `near`. With a session, they stay `private, no-store` as today. The JS budget is the public event page's (≤ 60 KB gzip), since the home page shares the shell.
7. **Confirmed by the owner on 2026-12-11: a rendered image per event (`satori` + `resvg`, server only; versions checked against the cooldown before install).** **Social previews:** in v1, each event gets its own `og:title`, `og:description` (date, venue, city, the price from) and `og:image`. The image is one rendered by the BFF from the event's name, date and city on the brand's poster style, as a PNG cached at the edge for a day. That needs an image renderer, which is a new dependency (`satori` + `resvg`, about 2 MB on the server, none in the browser). The no-dependency alternative is the brand image that every page uses today, with the event's text in the title and description.
8. **Sharing from the event page** reuses the Studio's share and copy code, moved to a shared component in the design system. No tracking parameters (that comes with referrals, F5).
9. **Budgets, confirmed by the owner on 2026-12-11:** discovery list LCP ≤ 1.5 s and public event page LCP ≤ 1.2 s (SPEC, now measured with Lighthouse CI); home JS ≤ 60 KB gzip (64 KB since 2026-12-16, desktop pass M1). ticketmesh's k6 for C12–C14 at 200 reads/s with a warm cache: p95 ≤ 150 ms by city, ≤ 200 ms near a point, no errors.

## Commands

As in SPEC.md. New: `make load-discovery` in ticketmesh, the k6 run for C12–C14 (decision 9). Lighthouse CI runs on the home and the event page, as in F2.

## Project structure (additions)

```
src/routes/+page.svelte            the discovery list: city, near me, cursor (D1–D3, D7)
src/routes/city/                   POST: the city picker's form, which works without JavaScript (D2)
src/routes/events/[slug]/og.png    the event's preview image, if decision 7 is accepted (D5)
src/lib/discovery/                 city key, cookie, rounding, the "near" query (pure, unit-tested)
src/lib/components/share/          share and copy, from the Studio's event page (D4)
src/lib/components/map-pin/        the pin picker, loaded on demand (D6, decision 4; built in b3)
```

## Testing strategy

- **Unit:** the city key (accents, case, spaces), where the city comes from (decision 1), rounding to a cell, distance formatting in both languages.
- **Component (Chromium):** the city picker and Share with axe at 0; the pin picker by keyboard (arrows move the pin, Enter drops it), with the move announced.
- **E2E (mock in CI, ticketmesh locally):** D1–D7. They include a list per city, past events left out, a cursor's second page, near me with a granted and a refused location (Playwright sets the geolocation), the share button, a shared link's preview tags, a venue pinned in the Studio then found near that point, and no JavaScript for D1, D2 and D7.
- **ticketmesh:** catalog integration tests of distance order against venues with known coordinates; the city key and the 3-hour window; the e2e of C12–C15 through the gateway, cache headers included; and the k6 run.
- **Contracts:** C12–C15 as JSON Schema, tested on both sides like C1–C11.

## Boundaries

- **Always:** contract first (schema, then mock, then a test) before the UI; both languages and both themes; measured numbers in `docs/verified-facts.md`; at every checkpoint, improve README en/es and all the docs in both repos.
- **Ask first:** each new dependency (Leaflet, the image renderer); an API change beyond C12–C15; any budget.
- **Never:** store or log a buyer's exact position; ask for the location before the buyer taps "Near me"; list a draft or another business's unpublished event; fake distance in the UI when the backend has none.

## Success criteria

- D1–D7 pass e2e against the mock in CI and against ticketmesh locally, with axe at 0, both languages and both themes.
- The discovery list's LCP is ≤ 1.5 s and the shared event page's LCP is ≤ 1.2 s (Lighthouse CI, mobile profile); the home page's JS is ≤ 64 KB gzip (60 until 2026-12-16, desktop pass M1).
- ticketmesh B14 passes its own tests (distance order, city key, cache headers) and its k6 thresholds.
- The fix for the past-events follow-up: the home page never lists an event that started more than 3 hours ago.

## Order of work (vertical slices)

1. **(a) Lists by city:** C12 and C13, the city key and the 3-hour window in catalog; the home page by city with the picker, cookie and URL; the empty state (D1, D2, D7). This closes the past-events follow-up.
2. **(b) A pin on venues and events:** C15; the pin picker in the venue form, if decision 4 is accepted; the event copies the pin (D6).
3. **(c) Near me:** C14 with the `2dsphere` index; rounding, the permission flow and distances on the cards (D3).
4. **(d) Sharing:** the event's preview tags and image (decision 7), the Share button on the public page, edge cache headers end to end, and Lighthouse on both pages (D4, D5).

Each slice ends in a checkpoint, as in F2 and F3.

## Risks

| Risk                                                         | Mitigation                                                                                                                         |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| `$near` with `$maxDistance` may differ on Firestore          | Checked at the first GCP apply. The fallback is a lat/lng bounding box with the distance computed in catalog, behind the same C14. |
| Venues saved before F4 have no pin                           | They stay listed by city. The Studio's venue list shows "No location" with a link to add one.                                      |
| Vercel's IP city is wrong or missing (VPNs, mobile carriers) | It is only a suggestion. The picker is one tap away and the choice is remembered.                                                  |
| Cities typed differently ("Quito" vs "quito, EC")            | The city key normalizes case, accents and spaces. A later phase may need a city list.                                              |
| A new dependency breaks a budget                             | Load on demand and measure from the build manifest before it lands.                                                                |

## Open questions for the owner

1. ~~Decision 4~~: answered 2026-12-11, Leaflet on demand.
2. ~~Decision 5~~: answered 2026-12-11, Nominatim through the BFF, rate-limited.
3. ~~Decision 7~~: answered 2026-12-11, a rendered image per event.
4. ~~Decision 9~~: answered 2026-12-11, the budgets as proposed.
5. ~~Still open from F3~~: answered 2026-12-11, an admin with no business keeps the designed 403 on `/studio` until F6.
