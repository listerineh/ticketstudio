# Spec: the admin console (F6) with ticketmesh B13 and B16

> Status: **approved by the owner on 2026-12-21, all ten decisions as proposed.** Reports (slice d) stay in F6.

Phase F6 of [SPEC.md](SPEC.md#capability-map), module `admin` (it depends on `platform`), for requirements R3 (admins create business accounts) and R7 (unpublish to draft; cancel with a reason, refunds and notified buyers), and the admin's third user story (revenue, reports, problems). It also gives the business the sales view the `studio` module was promised in F3 ("see sales, occupancy and referral results per event"), because the same ticketmesh service answers both.

## Objective

Today a platform operator can do one thing, and only through a script: create a business and its first member (C8, `npm run seed:business`). There is no screen for an admin, and no way to stop a sale once an event is published: a wrong event, a venue that closes, a regulator's order. Nobody sees revenue or problems (a failed payment, a refund that never finished) without reading the databases.

F6 builds an admin console at `/admin` in the Studio's app shell (the sidebar of the desktop pass), and, with ticketmesh phases 13 and 16, the backend it needs.

Success looks like this:

- [x] An admin creates a business from the console and finds it in the list of businesses, with its events.
- [x] An admin unpublishes an event with a reason: new holds are refused at once, open holds are released, and the event leaves the public lists.
- [x] An admin cancels an event with a reason: every paid order is refunded once, each buyer is told live and in their notifications, and My tickets and the order page say "Event cancelled" and "Refunded".
- [x] Every admin action is in an audit log the console shows: who, when, what, why. (Businesses created before 2026-12-22 have no row: `auth` keeps them since slice (d).)
- [x] An admin sees platform revenue by day and by business, and the problems: failed payments, refunds not finished, messages that could not be delivered.
- [x] A business sees, per event, tickets sold, revenue and occupancy per block, within seconds of a sale (p95 768 ms on the local stack, 2026-12-23).

### User stories (v1)

| #   | As a     | I want to                      | Acceptance                                                                                                                                                                        |
| --- | -------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | admin    | create a business              | A form (business name, first member's email, a password the member changes later) calls C8; a taken email says so on the field.                                                   |
| A2  | admin    | find a business and its events | A list of businesses, newest first; a business opens to its events, with their status, which the status filter narrows to those on sale.                                          |
| A3  | admin    | find any event                 | A list of every event on the platform, filtered by status and searched by name, each row opening the event's admin page.                                                          |
| A4  | admin    | unpublish an event             | On the event's admin page, "Unpublish" asks for a reason and confirms; the event is a draft again, and the page says who did it and why.                                          |
| A5  | admin    | cancel an event                | "Cancel event" asks for a reason and makes the admin type the event's name; the page then shows the refunds: how many paid orders, how many refunded, how many still in progress. |
| A6  | buyer    | know my event was cancelled    | A live notification and an inbox row; the order and My tickets say "Cancelled, refunded" with the amount; the event page says it was cancelled.                                   |
| A7  | admin    | see what admins did            | An audit log, newest first, filtered by event or business.                                                                                                                        |
| A8  | admin    | see revenue                    | Revenue by day for a chosen range and by business, as a table with a bar per row, and a CSV of the same.                                                                          |
| A9  | admin    | see problems                   | Failed payments, refunds not finished after 10 minutes, and dead letters, each with what it belongs to.                                                                           |
| A10 | business | see how an event is selling    | A Sales page linked from the event's Studio page (its own page since 2026-12-22): tickets sold and revenue, and per block sold of capacity; numbers from ticketmesh.              |

## Backend contract it needs (ticketmesh B13 and B16)

New contracts continue after [SPEC-referrals.md](SPEC-referrals.md) (C16–C19). Each goes into `contracts/http/` as JSON Schema first, then into the mock and its tests, then gets built in both repos. What exists is reused: the event's `cancelled` status (C3) and the order's `refunding` and `refunded` statuses (C5) are already in the contracts.

- **C20, businesses** (built in slice (a), 2026-12-21; slice (b) proposes `ids=`): `GET /v1/admin/businesses` (cursor, newest first, `limit` 1–100, 20 by default): `admin.business-page`, each business with its id, name, first member (`{id, email}`) and `createdAt`. Admin only. (No count of events on sale: slice (a)'s decision 2 moved it to reports, and the owner left it out of F6 on 2026-12-23.)
- **C21, every event** (built in slice (b), 2026-12-21): `GET /v1/admin/events?status=&business=&q=` (cursor, by date, latest first): the C11 row plus `businessId`; the business's name comes from C20's `ids=` (slice (b), decision 2). `GET /v1/admin/events/{id}` reads one (added in b1, owner 2026-12-21). Admin only.
- **C22, unpublish** (built in slice (b), 2026-12-21; ticketmesh ADR 0014): `POST /v1/admin/events/{id}/unpublish` with `{reason}` (1–500 characters) → the event, now `draft`; 409 `event_not_published` otherwise. Inventory refuses new holds for it (404 `not_found`, as for any event without inventory) and releases its open holds; paid orders stay valid.
- **C23, cancel** (contract and mock built in c1, 2026-12-22; ticketmesh's cancel in c2 and its refunds in c4, the same day): `POST /v1/admin/events/{id}/cancel` with `{reason}` (1–500 characters, buyers read it) → the event, now `cancelled`, with `cancellation: {at, reason}`; idempotent (a second call answers the same event, keeps the first reason and refunds nothing twice); 409 `event_not_cancellable` for a draft that was never published. `GET /v1/admin/events/{id}/refunds` → `{orders, refunded, inProgress}`, answered by orders, so the page can follow the refunds ([plan-admin](tasks/plan-admin.md), slice (c), decision 5). Admin only.
- **C24, audit log** (built in slice (b), 2026-12-21; v2 adds `event.cancelled`, in the mock since c1 and in ticketmesh since c2, 2026-12-22): `GET /v1/admin/audit?event=&business=` (cursor, newest first): `{at, actor: {id, email}, action, target, reason}`. Append-only; written in the same transaction as the action. Each service keeps the rows of its own actions (contract and mock built in slice (d) task d1, 2026-12-22; ticketmesh in d4): `GET /v1/admin/audit/businesses` from auth (a business created, without a reason) and `GET /v1/admin/audit/retries` from reporting.
- **C25, the buyer's side** (contract and mock built in c1, 2026-12-22; ticketmesh in c3 and c4, the same day): the order and the notifier's `refunded` message carry an optional `refund: {cause: event_cancelled | hold_lapsed, message}`, the message being the admin's reason. The public read of a cancelled event answers 200 with `cancellation`. TicketStudio's side was built in c6 (2026-12-22): the order page says it live with the amount and the reason, My tickets marks the order, and the event's public page says it was cancelled and why.
- **C26, reports (B16, service `reporting`; contract and mock built in slice (d) task d1, 2026-12-22, ticketmesh in d2 to d4):**
  - `GET /v1/admin/reports/revenue?from=&to=&by=day|business`: paid, refunded and the difference, per currency, in days of `America/Guayaquil`, at most 366. A refund counts only when its sale does.
  - `GET /v1/admin/reports/problems` (cursor): the failed payments of the last 7 days by day and reason, and what an admin can act on: refunds not finished after 10 minutes, and dead letters.
  - `POST /v1/admin/reports/problems/{id}/retry` with a reason: sends a dead letter again, once, and answers its audit row.
  - `GET /v1/business/events/{id}/sales`: per block (its id; the BFF joins the names, which no message carries) sold, capacity and revenue at its price; in total, minus the discounts; and what was refunded.
  - Every report says from when it counts (`countedSince`). The BFF writes the CSV (amended by the owner on 2026-12-22; before, each read answered `Accept: text/csv`), as it knows the businesses' names.

## Decisions (proposed 2026-12-21; all ten confirmed by the owner on 2026-12-21)

1. **Admin only, for both controls.** A business cannot unpublish or cancel a published event in v1; it asks the platform. (R7 gives the controls to the admin; a business's own cancel can come later on the same saga.)
2. **Unpublish keeps the existing rule for drafts:** the event is a draft again, so the public reads answer the designed 404, as for any draft, and it leaves every list. Buyers with paid orders keep them; their order page names the event from the order, not from the public read. Republishing is the business's ordinary Publish.
3. **Cancel refunds every paid order in full, what the buyer paid,** discounts included; an order of 0 (a 100% code) becomes `refunded` with no call to payments. Holds and pending orders are released. A cancelled event cannot be published again.
4. **Cancelling asks twice:** a reason and the event's name typed in, because it cannot be undone. Unpublishing asks for a reason and a confirm.
5. **Buyers are told through the notifier only** (live and inbox), as for a paid order. There is no email service in ticketmesh, and adding one is not part of F6.
6. **The admin console is the Studio's app shell** at `/admin`: the same sidebar, bar and footer, its own sections (Businesses, Events, Audit, Reports, Problems). An account with both roles sees a link between the two.
7. **Reports without a chart library:** tables with a CSS bar per row, as the Studio's events list does; CSV for anything more. A chart library would be a new dependency and a budget question.
8. **Budgets:** admin pages ≤ 64 KB of JavaScript (gzip), like the Studio's, and `/admin` itself ≤ 65 KB (owner, 2026-12-21, F6 b5: the event page's Unpublish dialog brought it to 64.1); the event's Studio page with Sales stays within its 68 KB; INP ≤ 200 ms (SPEC's existing row "Studio, Admin"). A sale reaches the reports within 5 s at p95 on the local stack.
9. **Admins are made by ticketmesh's seed, not in the console.** No screen creates or removes an admin in v1.
10. **Order of work in four slices,** each ending in a checkpoint on both stacks:
    - (a) the console and businesses: the shell, C20, the create form (A1, A2);
    - (b) events and unpublish: C21, C22, C24 with the audit log (A3, A4, A7);
    - (c) cancel: C23, C25, the refund saga, the buyer's side (A5, A6);
    - (d) reports: the `reporting` service, C26, the admin's revenue and problems and the business's Sales (A8, A9, A10).

    Slices (a)–(c) need ticketmesh phase 13; (d) needs phase 16, which is a new service. If the owner prefers, (d) can become its own phase after F6.

## Commands

The same as [SPEC.md](SPEC.md); no new ones.

## Project structure (additions)

```
src/routes/admin/                          the console: +layout (the shell), businesses, events, audit, reports, problems
src/routes/admin/events/[id]/              an event's admin page: unpublish, cancel, refunds
src/routes/admin/reports/                  revenue by day or business, and its CSV (A8)
src/routes/admin/problems/                 what went wrong, and sending a message again (A9)
src/routes/studio/events/[id]/sales/       the business's Sales (A10)
src/lib/server/gateway.ts                  C20–C26
src/contracts/http.ts                      their zod schemas, exported to contracts/http/
src/mocks/                                 C20–C26 in the mock: unpublish, cancel with refunds, the audit log, reports
messages/en.json, messages/es.json         the console in both languages
tests/admin.e2e.ts                         A1–A9 on both stacks; tests/desktop.layout.ts gains the console
```

## Testing strategy

- Server unit tests: the guard (only admins reach `/admin`, a business gets the designed 403), each form's validation (the reason's length, the typed name), what each contract error says.
- The mock follows ticketmesh's rules for unpublish and cancel (holds refused and released, one refund per paid order, a free order refunded without payments), with its own tests against the contract examples.
- e2e on both stacks: an admin creates a business that then logs in; unpublishing stops a buyer's hold; cancelling refunds a paid order and the buyer sees it live and on the order; the audit log lists both; revenue and a business's Sales show a sale; without JavaScript every form works; axe at 0 in both themes and languages; the desktop spec at 1440.
- ticketmesh: the integration test phase 13 names (N paid orders → N refunds, once each, with redelivery), its e2e (an unpublished event refuses holds; a cancelled one refunds and notifies), and phase 16's (the projections equal a recount after a replay).

## Boundaries

- Always: every admin action carries a reason and lands in the audit log; refunds and numbers come from ticketmesh, never computed in the browser; both languages, both themes, axe at 0.
- Ask first: a new dependency (a chart library), a contract beyond C20–C26, a budget change, a business-side cancel.
- Never: show a buyer's email or name to a business in reports; let a cancel run without its reason and typed name; delete an audit row.

## Risks

| Risk                                                        | Mitigation                                                                                                                       |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| A redelivered message refunds an order twice                | Refunds are idempotent by order id in `payments` (as payments are today), and phase 13's integration test redelivers on purpose. |
| A refund fails and the buyer is never paid back             | The refund stays `refunding`, shows in Problems after 10 minutes (A9), and the saga retries it.                                  |
| An admin cancels the wrong event                            | Decision 4's typed name, the reason, and the audit log.                                                                          |
| `reporting` can rebuild only what NATS still holds (7 days) | ticketmesh's follow-up from phase 15 (catalog republishes on demand) is needed before phase 16; its plan decides it first.       |
| Slice (d) is a new service and could stall the phase        | Decision 10: (d) can become its own phase without blocking (a)–(c).                                                              |

## Open questions for the owner

1. (Answered 2026-12-21: decisions 1–10 as proposed.)
2. (Answered 2026-12-21: reports stay in F6, as decision 10 proposed.)
3. (Answered 2026-12-21 with slice (b)'s decision 10: every console page works at 390 px with cards instead of tables, and is tested there; no phone-only design.)
