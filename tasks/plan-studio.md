# Implementation Plan: `studio` v1 (F3) with ticketmesh B11 and B12's venue library

Spec: [SPEC-studio.md](../SPEC-studio.md) (approved 2026-12-09). Task list: [todo-studio.md](todo-studio.md). F2's plan stays in [plan-storefront.md](plan-storefront.md).

## Overview

Five vertical slices (a–e), each landing in both repositories in the same order, as in F2: the contract as JSON Schema and zod with a stateful mock and tests in TicketStudio; the UI against the mock; the endpoint in ticketmesh with its own tests; the same e2e on the real stack. Slice (a) is planned task by task below; the later slices list their tasks and are detailed at the checkpoint before each, as F2 did.

## Architecture decisions

- **Contract first, then the mock, then the UI, then ticketmesh.** C8–C11 join `contracts/http/` (schemas and examples, identical in both repos), exported from the zod schemas in `src/lib/api/schemas.ts`, validated on both sides like C1–C7.
- **ADR 0010 in ticketmesh** records roles, businesses and refresh tokens before the code: roles `buyer`, `business`, `admin` in the access token; a `businesses` table and one member per business in v1; a `businessId` claim for members; refresh tokens stored hashed, rotated on every use, a reused one revoking its whole family.
- **Ownership moves from the user to the business.** catalog checks `createdBy` today; events (and venues) get a `businessId` from the caller's token, and a member acts only on its business's records. The seeded organizer becomes the sample business's member, so the seed and the F2 e2e keep working.
- **`organizer` retires.** Sidecar policies move to `role:business` (and `role:admin` where the admin acts); TicketStudio's guards already accept `business` and `admin`, and keep `organizer` only until slice (a) lands on both sides.
- **The BFF owns the refresh.** Both tokens live in httpOnly cookies; `hooks.server.ts` refreshes once per request when the access token has under 60 s left, so the browser never sees a token. Parallel requests can race one rotation, so the backend accepts the token it just replaced for a few seconds (a grace window, tested) instead of revoking the family.
- **The layout editor edits data.** Blocks are layout v2 (the schema the box office reads); editing rules are pure functions in `src/lib/studio/layout.ts`; the preview is the box office's `VenuePlan` and `SeatMap`, fed the edited object. No drag-only interaction: reorder with buttons and keys.
- **Drafts autosave through form actions**, one per wizard step, idempotent; plain forms without JavaScript.
- **Budgets** (owner, 2026-12-09): Studio JS ≤ 90 KB gzip for the wizard and the editor, ≤ 60 KB for the other Studio pages, checked from the build manifest in `tests/bundle.e2e.ts`; Studio INP ≤ 200 ms, including the preview of 2,000 seats; the 3-minute walkthrough timed in e2e.

## Task list

### Slice (a): business accounts and sessions (T1)

- [x] **Task a1: contract for C8 and C9, the mock and the BFF's refresh (TicketStudio).**
  - Schemas: the token response with `refreshToken` and `refreshExpiresIn`; `POST /v1/auth/refresh`; `POST /v1/admin/businesses` (name, first member's email and password) → business and member ids; the `business` role and `businessId` claim.
  - Mock: business accounts, refresh with rotation and reuse detection, short access TTL configurable for tests.
  - `session.ts`: keeps both cookies; refreshes when under 60 s are left; a refused refresh ends the session as today (login with `next`).
  - Acceptance: the contract files export and pass on this side; unit tests for "refresh before expiry", "refresh refused → logged out", "two requests at once → one refresh".
  - Verify: `npx vitest run --project server`. Files: `src/lib/api/schemas.ts`, `src/lib/server/{gateway,session}.ts`, `src/hooks.server.ts`, `src/mocks/*`, `contracts/http/*`, specs. Size: M.
- [x] **Task a2: ADR 0010, roles and businesses in identity (ticketmesh).**
  - ADR 0010 (roles, businesses, one member in v1, refresh tokens, the grace window).
  - Migration: `businesses`, `business_members`; roles `business`, `admin`; the token carries `businessId` for members.
  - `POST /v1/admin/businesses` (role `admin`): creates the business and its first member account, 409 on a taken email; an admin seeded for local runs (Compose env, like the organizer today).
  - Acceptance: token claims per role (unit); create business, member logs in with `business` and `businessId` (integration); a buyer or a member gets 403 on the admin endpoint.
  - Verify: `make test` and `make test-identity-it` (owner). Files: `identity/internal/{store,token,authapi}/*`, migration, `docs/adr/0010-*.md`. Size: M.
- [x] **Task a3: refresh tokens in identity (ticketmesh).**
  - `POST /v1/auth/token` also returns a refresh token (stored hashed, family id, expiry); `POST /v1/auth/refresh` rotates it; a token already used outside the grace window revokes its family.
  - Acceptance: rotation, reuse detection, the grace window and expiry, each tested; 20 concurrent refreshes of one token → one new family member, none revoked within the window.
  - Verify: unit and integration tests with `-race` (owner runs the integration). Files: `identity/internal/{store,authapi,token}/*`, migration. Size: M.
- [x] **Task a4: policies and ownership by business (ticketmesh).**
  - Sidecar policies: `POST /v1/events` and publish move from `role:organizer` to `role:business`.
  - catalog stores `businessId` on events from the caller's claim and checks it on publish (403 for another business); the seed's organizer becomes the sample business's member.
  - Acceptance: e2e "admin creates a business → member logs in → creates and publishes an event; a buyer cannot; another business cannot publish it"; the existing ticketmesh e2e and TicketStudio's real-stack e2e still pass.
  - Verify: catalog tests, `make e2e` (owner). Files: `docker-compose.yml`, `catalog/src/{app,repo,domain}.ts`, the seed, `e2e/*`. Size: M.
- [ ] **Task a5: the Studio door (TicketStudio).**
  - `npm run seed:business` creates a business through the admin endpoint (mock and real); the e2e fixtures get a business account per run.
  - `/studio` guard on `business` (and `admin`); the header shows "Studio" for business members; a buyer still gets the designed 403.
  - Acceptance: e2e (mock and real): a business member logs in and lands on `/studio`; with the access token's TTL shortened, the session outlives it without a new login; a buyer gets 403.
  - Verify: e2e, axe on `/studio`. Files: `scripts/seed-business.ts`, `tests/accounts.ts`, `src/lib/server/guards.ts`, `src/routes/studio/*`, `tests/studio.e2e.ts`. Size: S.

### Checkpoint (a)

- [ ] T1 passes e2e against the mock in CI and against ticketmesh locally; ticketmesh B11's unit, integration and e2e pass; C8–C9 identical in both repos.
- [ ] Docs in both repos (README en/es, ADR 0010, architecture, contracts, verified-facts); then plan slice (b) in detail.

### Slice (b): my events (T2)

- [ ] b1. Contract C11's list (my business's events in every status) and the mock.
- [ ] b2. catalog: the business's events, every status, newest first, paginated (ticketmesh).
- [ ] b3. `/studio`: the list with date, venue, status and tickets left; empty, loading and error states; budget ≤ 60 KB.
- [ ] Checkpoint (b).

### Slice (c): the block editor and the venue library (T3, T4)

- [ ] c1. Contract C10 (venues and saved layouts) and the mock.
- [ ] c2. catalog: venues and their layouts, scoped to the business (ticketmesh).
- [ ] c3. `src/lib/studio/layout.ts`: editing rules as pure functions, unit-tested.
- [ ] c4. The block editor with its live preview (the box office's `VenuePlan` and `SeatMap`), keyboard reorder, INP ≤ 200 ms with 2,000 seats.
- [ ] c5. The venue library pages (`/studio/venues`, `/studio/venues/{id}`); budget ≤ 90 KB on the editor.
- [ ] Checkpoint (c).

### Slice (d): the wizard and drafts (T5, T6)

- [ ] d1. Contract C11's drafts (create, `PATCH` a draft, publish preconditions) and the mock.
- [ ] d2. catalog: drafts owned by the business, edits until published (409 after), publish refused while the limit or a price is missing (ticketmesh).
- [ ] d3. The wizard: details → venue and layout (new or a copy from the library) → prices per block → the purchase limit (no default) → review; autosave; plain forms without JavaScript.
- [ ] d4. Resume a draft after a reload or on another device; e2e.
- [ ] Checkpoint (d).

### Slice (e): publish and share (T7)

- [ ] e1. Publish from the Studio: the confirmation names what locks; after it, layout and prices are read-only and name, date and description stay editable (catalog and inventory as decided).
- [ ] e2. The event's Studio page: status, public link, copy and the system share sheet.
- [ ] e3. The walkthrough e2e: a first-time business creates and publishes a two-block event in ≤ 3 minutes, then a buyer buys a ticket of it on the box office (mock and real).
- [ ] Checkpoint (e).

### Checkpoint F3

- [ ] T1–T7 pass e2e against the mock in CI and against ticketmesh locally; budgets met and recorded (Studio JS, INP, the 3-minute walkthrough); axe 0; both languages.
- [ ] C8–C11 contract tests pass on both sides; C4 views updated in both repos (businesses, venues, refresh).
- [ ] Docs improved in both repos: README en/es, architecture, specs, plans, ADRs, contracts and verified-facts.
- [ ] ticketmesh B11 and the venue library pass their unit, integration, e2e and k6 checks (a k6 run on the refresh and the business's event list).

**Every checkpoint (owner, 2026-12-08):** besides its checks, improve the READMEs (en and es) and all the docs of both repos, not only the lines the slice touched; one `docs(...)` commit per repo.

## Risks and mitigations

| Risk                                                                             | Impact | Mitigation                                                                                                                        |
| -------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------- |
| Refresh rotation races parallel requests and revokes a good session              | High   | One refresh per request in the BFF; the backend's grace window for the just-replaced token; a concurrency test on both sides      |
| Moving `organizer` to `business` breaks the seed, F2's e2e or the ticketmesh e2e | Medium | The seeded organizer becomes the sample business's member in the same task (a4); both e2e suites run before the checkpoint        |
| The editor's preview of 2,000 seats misses INP ≤ 200 ms while typing             | Medium | Rebuild the preview off the input's frame (debounced, keyed by block); measure in Chromium in c4 before building the wizard on it |
| The editor's route outgrows 90 KB because it pulls the picker's code             | Medium | Reuse only `VenuePlan` and `SeatMap` (not the hold and live code); measure in c4 with `$TMPDIR/measure.mjs`, as for the picker    |
| Autosave makes many writes and a slow backend makes typing lag                   | Low    | Debounced saves off the input path; idempotent `PATCH`; a "saved / saving / not saved" status on every step                       |

## Open questions

- None blocking slice (a). The spec's six decisions are recorded in [SPEC-studio.md](../SPEC-studio.md#decisions-owner-2026-12-09).
