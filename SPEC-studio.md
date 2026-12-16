# Spec: `studio` v1 (F3) with ticketmesh B11 and B12's venue library

Approved by the owner on 2026-12-09, with every recommended answer below. Module `studio` from the capability map in [SPEC.md](SPEC.md#capability-map); it builds on `design-system`, `platform` and the box office (F2).

## Objective

A business creates an event and puts it on sale on its own, in a few minutes: its details, a venue whose layout is built from blocks (or picked from its venue library), a price per block, the purchase limit, then publish. Today the only organizer is seeded and events are created through the API; F3 makes the second half of the product real.

Success looks like the SPEC's Studio budget: **a first-time business creates and publishes an event with two blocks in ≤ 3 minutes** (scripted walkthrough), and the event then sells on the box office exactly as the sample one does.

### User stories (v1)

| #   | As a business member, I want to…                               | Acceptance (tested e2e)                                                                                                                                                                                           |
| --- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| T1  | log in to my business's Studio and stay logged in while I work | A business account (created by an admin) logs in and lands on `/studio`; the session refreshes on its own (B11 refresh tokens) instead of ending after 15 minutes; a buyer gets the designed 403                  |
| T2  | see my business's events                                       | `/studio` lists drafts and published events, newest first, with date, venue, status and tickets left; an empty state that leads to "Create an event"; only my business's events, never another's                  |
| T3  | build a venue layout from blocks, with a live preview          | Seated sections (rows × seats, numbering direction, aisles, removed seats) and standing zones (capacity); add, edit, reorder, remove; the preview is the same plan and seat map the buyer will see (R1, R4)       |
| T4  | save the venue once and reuse it                               | A venue (name, address, city, coordinates) with its saved layouts goes to the business's library; a later event picks it, and the event keeps a **copy**: editing the event's layout never changes the venue (R9) |
| T5  | create an event step by step                                   | Details (name, date and time, description) → venue and layout (new or from the library) → a price per block → the purchase limit, always asked (one per account, or several up to N, 1–10; R2) → review           |
| T6  | come back to a draft                                           | Every step saves the draft; a reload or another device resumes where I left; a draft can be edited freely until it is published                                                                                   |
| T7  | publish, and share the link                                    | Publishing creates the inventory and opens sales; the event appears on the home page; the Studio shows its public link with copy and the system share sheet; after publishing, layout and prices are locked       |

Out of v1 (later phases, as SPEC.md orders them): referral links and discounts (F5), sales and occupancy reports (F6 with B16), unpublish and cancel (F6 with B13), the admin console itself (F6), business members beyond the first (see open questions), images for events.

## Backend contract it needs (ticketmesh B11 and B12)

New contracts continue the numbering of [SPEC-storefront.md](SPEC-storefront.md) (C1–C7), each as JSON Schema in `contracts/http/` first, mocked, then built:

- **C8, roles and business accounts (B11), ✅ built (ticketmesh phase 11, F3 slice a):** the token carries `buyer`, `business` or `admin` and, for business members, a `businessId`; an admin endpoint creates a business with its first member; sidecar policies move from `organizer` to `business` and `admin`. A business member acts only on its business's events and venues (403 otherwise).
- **C9, refresh tokens (B11, SPEC gap 5), ✅ built (ticketmesh phase 11, F3 slice a):** `POST /v1/auth/token` also returns a refresh token; `POST /v1/auth/refresh` rotates it; a refresh token spent again after a 5 s grace answers the same successor while that successor has never been used (a lost answer, ticketmesh ADR 0011, 2026-12-11), and revokes the family once it has. The BFF keeps both in httpOnly cookies and refreshes before expiry.
- **C10, venue library (B12), ✅ built (F3 slice c: contract and mock in c1, catalog in c2, the pages in c5):** `GET/POST /v1/business/venues` and `GET/PUT /v1/business/venues/{id}`, scoped to the business (another business's venue is 404). A venue has a name, address, city, optional coordinates and up to 10 saved layouts: layout v2 blocks without prices, which belong to an event. `PUT` replaces the whole venue and carries the version it was read at; a stale one is 409.
- **C11, drafts and my events (catalog). The list is ✅ built (F3 slice b) as `GET /v1/business/events` instead of `?mine=true` (see the plan); drafts and edits are contracted in slice (d), task d1:** `POST /v1/events` creates a **draft** owned by the business, from its details only (slug from the BFF, USD); `GET /v1/business/events/{id}` reads one (another business's is 404); `PATCH /v1/events/{id}` is a merge patch at the `version` it was read at (409 `version_conflict`); once published, only `name`, `startsAt` and `description` still change and any other field is 409 `event_not_draft` (slice e, task e1); `POST /v1/events/{id}/publish` is refused with 422 `event_incomplete` naming the missing venue, layout, prices or limit; `description` (≤ 2,000 characters) is optional in C1 and C11. Files: `catalog.event-draft`, `error.event-incomplete`; the list's items are now drafts too.

## Experience

- **Studio is for work, not for show** (SPEC design principles): the chicha poster world's tokens and components, quieter and denser; the task leads. Desktop first, usable at 360 px.
- **Event wizard** (`/studio/events/new`, then `/studio/events/{id}/edit/{step}`): one step per screen, a step list that shows what is done, autosave on every change (no "save" button to forget), the review step lists what the buyer will see.
- **Block editor** (`/studio/venues/{id}` and inside the wizard): a list of blocks on the left (name, kind, size, price), the form of the selected block, and the live preview on the right, drawn by the box office's own `VenuePlan` and `SeatMap`. Keyboard: the list reorders with buttons and keys (no drag-only interaction).
- **Purchase limit:** two radio choices, "one ticket per account" and "up to N per order" with a stepper (1–10); no default chosen, so the business decides (R2).
- **Publish:** a confirmation that names what locks; after it, the event page link with copy and share.

## Tech decisions

- **The layout is data, the editor edits data:** blocks validated by the same zod schema the contract exports (`layout v2`); the preview renders from that object, so what the business sees is what the buyer gets.
- **Autosave** through form actions with a debounce, each save idempotent; works without JavaScript as plain forms per step (slower, still complete).
- **No new runtime dependency.** The venue's coordinates are typed (or taken from the browser's location); a map pin picker comes with discovery (F4), see open questions.
- **Budgets** (SPEC Performance): Studio INP ≤ 200 ms on any interaction, including the preview of a 2,000-seat layout while editing; the 3-minute walkthrough timed in e2e. Studio JS: ≤ 90 KB gzip for the wizard and the block editor, ≤ 60 KB for the other Studio pages (owner, 2026-12-09), except an event's Studio page, ≤ 65 KB (owner, 2026-12-10: its autosaved details and copy/share measured 63.3 KB).

## Commands

As in SPEC.md; nothing new. e2e against ticketmesh: `E2E_GATEWAY=real npx playwright test` (each run creates its own event, and from F3 its own business).

## Project structure (additions)

```
src/routes/studio/
  +page.svelte                    my events (T2)
  events/new, events/[id]/edit/[step]   the wizard (T5, T6)
  events/[id]                     an event's page in the Studio: status, link, share (T7)
  venues, venues/[id]             the library and the block editor (T3, T4)
src/lib/studio/                   layout editing (pure functions, unit-tested), wizard steps
src/lib/components/block-editor/  the editor's list and forms; the preview reuses seat-map/
```

## Testing strategy

- **Unit:** layout editing rules (rows × seats, numbering, aisles, removed seats, capacity, unique block names, a price per block), the limit rule, wizard step completeness.
- **Component (Chromium):** the block editor's keyboard model and announcements, axe at 0, the preview's INP with 2,000 seats.
- **E2E (mock in CI, ticketmesh locally):** T1–T7, including a buyer refused at `/studio`, a business refused on another business's event, a reload mid-wizard, publish then buy a ticket of the new event on the box office, and the 3-minute walkthrough.
- **Contracts:** C8–C11 as JSON Schema, tested on both sides like C1–C7.

## Boundaries

- **Always:** contract first (schema + mock + test) before UI; both languages; measured numbers in `docs/verified-facts.md`; every checkpoint improves README en/es and all docs in both repos.
- **Ask first:** an API change beyond C8–C11; a new runtime dependency (a map library above all); a new or changed budget.
- **Never:** fake a backend feature in the UI; a Studio that can act on another business's data; a purchase limit chosen for the business by default.

## Success criteria

- T1–T7 pass e2e against the mock in CI and against ticketmesh (B11 and C10–C11) locally.
- A first-time business creates and publishes an event with two blocks in ≤ 3 minutes (scripted, timed), and a buyer then buys a ticket of it on the box office. **Met** (`tests/walkthrough.e2e.ts`, owner's runs 2026-12-10 and 2026-12-11): published in 0.7–0.8 s on the mock and 0.9–1.0 s against ticketmesh, a seat bought about a second later. These are a script's times: they show the flow has no extra steps and the app adds no waits, not how long a person takes ([verified-facts](docs/verified-facts.md)).
- Studio INP ≤ 200 ms, including the preview of 2,000 seats; Studio JS within its budget; axe 0 on every new page and component; every string in English and Spanish. **INP met** on 2,000 seats (Chromium): the block editor's worst event 48 ms (c4), the wizard's prices step 32 ms (F3-3).
- ticketmesh B11 passes its own tests: token claims per role, refresh rotation and reuse detection, a member acts only on its business's events (integration), and the e2e "admin creates a business → member logs in → creates an event; a buyer cannot".

## Order of work (proposed vertical slices)

1. **(a) Business accounts and sessions:** C8–C9 contract and mock; ticketmesh B11 (roles, businesses, the admin endpoint, refresh tokens, policies); TicketStudio's session refresh and the Studio guard on `business`. A seed script creates a business for local runs.
2. **(b) My events:** C11's list; `/studio` with its states (T2).
3. **(c) The block editor and the venue library:** C10; the editor with its live preview (T3, T4).
4. **(d) The wizard and drafts:** C11's drafts and edits; T5, T6.
5. **(e) Publish and share:** T7; the event sells on the box office; the 3-minute walkthrough.
6. **Checkpoint F3:** both repos, as every checkpoint.

## Decisions (owner, 2026-12-09)

1. **The first business account:** ticketmesh B11 ships the admin endpoint now, and `npm run seed:business` (like `seed:sample`) calls it for local runs; the admin's page comes with F6.
2. **Business members:** one per business in v1 (the one the admin creates); invitations later.
3. **Email verification:** a later slice, with a mail catcher in Compose; F3 does not depend on it.
4. **The venue's location:** typed address, city and coordinates (or the browser's location) in v1; the OpenStreetMap pin picker comes with discovery (F4), with its map library.
5. **Studio JS budget:** ≤ 90 KB gzip for the wizard and the block editor, ≤ 65 KB for an event's Studio page, ≤ 65 KB for an event's referral codes (owner, 2026-12-15, F5 a4: 62.8 KB on its first build, so 63; raised to 65 on 2026-12-16 for the desktop pass's Studio row, 63.6 KB), ≤ 60 KB for the other Studio pages.
6. **After publishing:** layout and prices are locked (inventory is created from them); name, date and description stay editable.

## Open questions

- None blocking F3.
