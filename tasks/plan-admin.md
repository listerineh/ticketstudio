# Plan: the admin console (F6) with ticketmesh B13 and B16

Phase F6 of [SPEC.md](../SPEC.md), specified in [SPEC-admin.md](../SPEC-admin.md) (approved by the owner on 2026-12-21, all ten decisions as proposed; reports stay in F6). Four slices, each ending in a checkpoint on both stacks: (a) the console and businesses, (b) events and unpublish, (c) cancel with refunds, (d) reports. Slices (b)–(d) are planned in detail when the one before them closes.

## Slice (a): the console and businesses (A1, A2; C20)

An admin logs in and lands in a console with the Studio's shell: a sidebar with Businesses (and, greyed out until their slices, nothing else), the language, the theme and the account. Businesses lists every business, newest first, and a form creates one (C8, which exists). No event control yet.

### Decisions this slice needs (proposed 2026-12-21; all six confirmed by the owner on 2026-12-21)

1. **C20 lives in ticketmesh's `identity` service,** next to C8, which already owns the `businesses` table: `GET /v1/admin/businesses?cursor=` answers `{items: [{id, name, member: {id, email}, createdAt}], nextCursor}`, newest first, 20 a page, a cursor over `(createdAt, id)` as C11's is. Admin only (403 otherwise).
2. **No "events on sale" count on a business's row in this slice,** a change from the spec's A2. The count lives in `catalog`, the businesses in `identity`; joining them per row means a call per business or a copy of one service's data in the other. A business's row opens to its events in slice (b), when C21 (in `catalog`, filtered by business) exists; the count can come with reports in slice (d), where `reporting` already holds both.
3. **The shell is the Studio's, shared, not copied:** the Studio's sidebar, bar and footer move into one layout component that takes its sections as a list, and `/studio` and `/admin` each pass theirs. An account with both roles sees a "Studio" or "Admin" link in the sidebar's account block.
4. **An admin lands on `/admin` after logging in;** a business member still lands on `/studio`. A buyer who opens `/admin` gets the designed 403, as for the Studio (the guard exists).
5. **The create form asks for the business's name, the member's email and a first password** (C8's body, unchanged), shows the created business with its member's email and says the password is to be given to the member out of band. No email is sent (SPEC-admin decision 5).
6. **Budget: `/admin` and `/admin/businesses` ≤ 64 KB of JavaScript (gzip) each,** as the Studio's lists; INP ≤ 200 ms.

### Tasks

- [x] **a1, C20's contract and the mock (TicketStudio).** `admin.business-page` as a zod schema exported to `contracts/http/` with its example; the mock lists the businesses C8 created and the seeded one, newest first, paged; its tests. Verify: `npx vitest run --project server`, the contract export check.
  - Built 2026-12-21: `BusinessSummary` (C8's business plus `createdAt`) and `BusinessPage` in `src/lib/api/schemas.ts`, exported as `admin.business-page.v1` with an example whose cursor names the sample business. The mock keeps each business's first member and when it was made (the four seeded ones on 1–4 December at noon UTC) and answers `GET /v1/admin/businesses` newest first, ties by id, with C11's cursor shape over `(createdAt, id)`; 401 without a token, 403 for anyone but an admin, 400 for a bad limit or cursor. Tests: `src/mocks/businesses.spec.ts` (the order, paging without a loss or a repeat, the cursor, the roles) and the contract check in `contracts.spec.ts`; server tests 657 passed (652 before). Not yet: ticketmesh (a2) and anything a user sees (a3, a4).
- [x] **a2, C20 in `identity` (ticketmesh).** The query and handler, the route opened to admins in the gateway, the contract copied byte for byte; unit tests for the cursor, an integration test against Postgres, an e2e case (an admin lists, a business member and a buyer get 403). Verify: `make test`, the owner's `make e2e`.
  - Built 2026-12-21 at ticketmesh `2b6e059` (docs `99e5849`): `ListBusinesses` in identity's store (each business with its first member by a lateral join, `(created_at, id)` keyset paging, migration 0005 an index for it), `GET /v1/admin/businesses` in authapi with promotions' cursor shape, and the gateway's existing `/v1/admin` route. The owner's runs: `make test-identity-it` passed on Postgres 17.6 and `make e2e` passed in 55.5 s with C20's subtest and contract check (ticketmesh's verified-facts).
- [x] **a3, the shared shell and `/admin` (TicketStudio).** The Studio's shell as one component taking its sections; `/admin` with Businesses; the post-login landing by role; en/es. Verify: the Studio's layout spec unchanged at 1440 and 390, the guard's unit tests, a desktop spec for `/admin`.
  - Built 2026-12-21 at `baed720`: `AreaShell` (`src/lib/components/shell/`) is the Studio's former sidebar, bar row and account block, given its sections and the other area's link; `/studio` and `/admin` each pass theirs. `/admin`'s layout guards like the Studio's (the designed 403) and its home is Businesses, a heading until a4. `homeFor` in `session.ts` sends an admin to `/admin`, a member to `/studio`, the rest home; the header names the area and links Admin for admins, the slim footer covers both areas. The 26th route made every `resolve(x as Path)` fail to type-check (the union of pathnames grew past what TypeScript relates to `resolve()`'s per-route tuples), so runtime paths are cast to `Href` in `src/lib/href.ts` instead, in 23 files, with no runtime change. Sandbox: svelte-check 0 errors, eslint and prettier clean, server vitest **658 passed**; JavaScript gzip `/admin` **53.5 KB** (64), `/studio` 59.7, venues 57.9, an event's Studio page 65.8 (68), referral codes 66.4 (68, from 65.6), home 59.1. In the browser at 1440 and 375, against the mock: an admin lands on `/admin` with Businesses marked in the sidebar or the row, Admin beside the logo, no console errors, no sideways scroll; the Studio's shell looks as before, with Admin linked in its account block. New tests: `homeFor` (server), `tests/admin.e2e.ts` (landing, Spanish, the 403 for a buyer and a member, log in and back), the console in `desktop.layout.ts`, its budget in `bundle.e2e.ts`. Not yet run: the e2e.
- [ ] **a4, the businesses page (TicketStudio).** The list (a `.table` from 1024 px, cards below, as the Studio's lists), paging, and the create form with C8's errors on their fields; with and without JavaScript; empty and error states. Verify: `tests/admin.e2e.ts` (an admin creates a business, finds it on the list, its member logs in to the Studio), axe in both themes and languages, the budget.

### Checkpoint (a)

- [ ] Both CIs green; the contract files byte-identical.
- [ ] TicketStudio's e2e on both stacks and ticketmesh's `make e2e`; `/admin`'s JavaScript recorded; axe at 0.
- [ ] Docs improved in both repos (READMEs en/es with the console, F6 in progress; architecture and C4 with `/admin` in the BFF; SPEC-admin's C20 marked built; ticketmesh's phase 13 started in its plan).
- [ ] Architecture and process review, then slice (b) planned with its decisions proposed.

## Risks for slice (a)

| Risk                                                                   | Mitigation                                                                                                    |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Moving the Studio's shell into a shared component breaks the Studio    | The desktop pass's layout spec pins the Studio at 1440 and 390; a3 changes nothing a user sees in the Studio. |
| The create form handles a password                                     | The result names the business and the member's email only; TicketStudio never stores or shows it again.       |
| An admin account is also a business member and lands on the wrong home | Decision 4 by role, admin first; the sidebar links both homes.                                                |
