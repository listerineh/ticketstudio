# Plan: real payments (F7) with ticketmesh B17

Phase F7 of [SPEC.md](../SPEC.md), specified in [SPEC-payments.md](../SPEC-payments.md) (approved by the owner on 2026-12-23, all eleven decisions as proposed). Four slices, each ending in a checkpoint on both stacks: (a) leave to pay and come back, (b) webhooks that repeat, lie or never come, (c) refunds and refusals, (d) Stripe's sandbox. Slices (b)–(d) are planned in detail when the one before them closes.

## Slice (a): leave to pay and come back (P1, P4, P7; C27)

A buyer presses Pay, lands on the sample payment page, approves, and comes back to an order that turns "Paid". Leaving that page keeps the order waiting, with the time left and "Continue to payment". It all runs with no key and no network.

### What reading the code changed

| Found                                                                                                                                         | So                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Without the webhook no order in this slice could turn "Paid".                                                                                 | The webhook endpoint and its signature check move from slice (b) to this one. There is never an unsigned version. (b) keeps repeats, lost webhooks and lapses. |
| An order without a token is refused today (`payment_required`; `invalid_token` on the older seats body), and ticketmesh's e2e relies on both. | The new way to pay is asked for by name, with a `checkout` object, and both refusals stay (decision 1).                                                        |
| TicketStudio runs on 5173 in development and on 4173 in e2e.                                                                                  | The return address cannot be one fixed setting (decision 2).                                                                                                   |
| A buyer who leaves and opens checkout again gets `order_in_progress`, with no way to their waiting order.                                     | That error names the order, and checkout sends the buyer there (decision 3).                                                                                   |
| A payment row exists only once it has an outcome.                                                                                             | It gains a `pending` status, written before the provider is called, so a webhook always finds its payment (decision 5).                                        |
| SvelteKit 3.2 hands a redirect to another site to the browser (read in its client code).                                                      | The same action serves with and without JavaScript; a5's e2e proves it.                                                                                        |

### Decisions this slice needs (proposed 2026-12-23; all eleven confirmed by the owner on 2026-12-23)

1. **C27's request:** `POST /v1/orders` from a hold takes `checkout: {returnUrl, locale}` instead of `paymentToken`; both together is a 400. With `checkout`, a total above 0 answers 201 in `awaiting_payment`, and a total from 1 to 49 cents answers 422 `amount_too_small`. A free order ignores it. With neither, today's `payment_required` stays.
2. **The return address comes from the BFF and is checked by `payments`' own list.** `returnUrl` holds `{orderId}` where the id goes, for example `http://localhost:4173/es/orders/{orderId}`. `orders` checks its shape, `payments` its origin against `PAYMENTS_RETURN_ORIGINS`; an origin outside the list is never sent to the provider, and the message goes to the dead letters. It is a wrong setting, not something a buyer can cause.
3. **C27's answer:** `GET /v1/orders/{id}` gains `payment: {url, expiresAt}`, only for its buyer and only in `awaiting_payment`; `expiresAt` is the hold's. The orders list gains `payable`. The 409 `order_in_progress` gains `details.orderId`, since the hold's buyer is also the order's.
4. **Messages:** `orders.order.placed` v1 gains the optional `checkout` and `eventName`. `payments.payment.action_required` v1 is new, for `orders` alone. No other field changes, so older messages still parse.
5. **`payments` writes the payment as `pending` first,** then opens the session with the payment's id as the idempotency key, then stores its reference and emits `action_required`. A crash at any step ends in the same session when the message comes again.
6. **The webhook, as in C28:** signature over the raw body, 5 minutes, checked before the database; then the inbox by event id and one move from `pending`. An event for an unknown payment answers 500, so the provider sends it again.
7. **`psp-sandbox` is a small Go service with the standard library only:** four Stripe calls (create, read, expire, refund), the payment page (Approve, Refuse, Ask my bank, Leave) in English and Spanish, and signed webhooks with retries. It keeps its state in memory, listens on `localhost:8090`, and is the tenth image CI builds and scans. It never gets Terraform.
8. **The mock gets a sample payment page too,** on its own port (`MOCK_PAYMENTS_PORT`, 4179 by default), as its notifier socket has. Both pages use the same words, so one e2e drives both stacks.
9. **`form-action` gains the provider's origin on the checkout route only,** from a new setting, `PAYMENTS_ORIGIN`. The BFF follows a payment link only to that origin; any other link sends the buyer to the order with an error logged.
10. **The action waits up to 3 s for the link,** asking every 100 ms, then goes to the order, which asks every 3 s until the link is there.
11. **Terraform waits for slice (d),** when a key exists to put in Secret Manager. Nothing is deployed today; until then the docs say the hosted payment is local only.

### Tasks

- [x] **a1, C27's contract and the mock (TicketStudio).** The request, the answer and the error's `details` as zod schemas exported to `contracts/http/`; the mock opens a session, serves its payment page and settles the order.
  - Accept: the mock refuses both ways of paying at once and a total under 50 cents; `payment` is there only while the order waits; `order_in_progress` names the order.
  - Verify: `npx vitest run --project server`, the contract export check.
  - Built 2026-12-23: `HostedCheckout`, `OrderPayment`, `OrderListItem` and `OrderInProgress` in `src/lib/api/schemas.ts`; three contracts changed and `error.order-in-progress` is new. `src/mocks/payments.ts` serves the page on `MOCK_PAYMENTS_PORT` (4179; Playwright's two servers use 4180 and 4181), started and closed with the app like the notifier's socket. A waiting order expires with its hold, and one approved just before that is refunded as `hold_lapsed`. **Added to C27:** a finished payment comes back with `?payment=done`, so a5's order page can say "confirming" instead of asking for the payment again; it is a hint, never a proof. Nothing in the app sends `checkout` until a5.
- [x] **a2, `psp-sandbox` (ticketmesh), with ADR 0016.** Built 2026-12-23; the owner's `make up` passed at `3007e3e` with every container healthy. The four calls, the page in both languages, the signed webhook with retries; Compose, CI's build cache and image scan.
  - Accept: the same idempotency key gives the same session; a used or expired session cannot be paid; a webhook refused with a 500 is sent again.
  - Verify: `go test -race ./...` in the sandbox; the owner's `make up` and a look at the page.
- [x] **a3, `payments` behind the port (ticketmesh).** Built 2026-12-23; the owner's `make test-payments-it` passed, 120 tests. The Stripe adapter over `httpx`, the token adapter behind `PAYMENTS_ALLOW_TOKENS`, `pending` (migration 0002), `action_required`, the webhook, a refund through the session's payment.
  - Accept: a live key stops the service at start; an altered body, a wrong secret and an old timestamp are 400 and touch no table; a message delivered twice opens one session.
  - Verify: unit and contract tests in the sandbox; the owner's `make test-payments-it`.
- [x] **a4, `orders` with C27 (ticketmesh).** Built 2026-12-23; the owner's `make test-orders-it` (252 tests) and `make e2e` passed, the new case included. The request, the link stored on the order (migration 0010), `action_required` consumed, `payable`, the error's order id; `payments`' sidecar and the gateway's `/v1/payments` route.
  - Accept: a link that comes after the order ended is ignored; another buyer never sees it; it is in no log.
  - Verify: unit and contract tests in the sandbox; the owner's `make test-orders-it`, then `make e2e` with a new case: place, open the page, approve, paid; and refuse, approve, paid.
- [x] **a5, checkout and the order (TicketStudio).** Built 2026-12-23, its e2e is a6. One Pay button and what happens next; the wait and the redirect; the order's "Waiting for your payment", its time left and "Continue to payment"; "Payment pending" in My tickets; en/es. The sample cards leave.
  - Accept: works without JavaScript; the seats and price survive leaving and coming back; a link to another origin is never followed.
  - Verify: `npm run check`, unit tests; checkout ≤ 64 KB and the order page ≤ 64 KB (61.8 and 58.8 before; **60.7 and 59.9** after).
- [x] **a6, the suites pay on the page (TicketStudio).** Built 2026-12-23; the owner's full runs passed on both stacks (`docs/verified-facts.md`). The live order page is tested by paying in another tab, so its document stays; the times are now Pay → payment page (p95 ≤ 2 s) and approve → "Paid" (p95 ≤ 1.5 s), with notification → painted still ≤ 300 ms. An order left unpaid until its hold runs out is in the lapse suite. One `payOnPage` helper replaces the card radios in the eight test files that use them; `tests/payments.e2e.ts` covers approve, refuse then approve, leave and continue, and no JavaScript; axe on checkout and the waiting order in both themes and languages.
  - Verify: the owner's `npm run test:e2e`, then `E2E_GATEWAY=real npm run test:e2e`.

Order: a1, then a2 → a3 → a4, then a5 → a6. Each leaves both stacks working: until a5 lands, TicketStudio keeps paying with the sample cards. a5 and a6 are pushed together: between them the e2e still look for the cards.

### Checkpoint (a)

- [x] CI of both repos green; contracts identical.
- [x] TicketStudio's e2e on both stacks; `make e2e`; axe at 0; budgets recorded.
- [x] Measured on the real stack: Pay → on the payment page, p95 863 ms (≤ 2 s) and approve → "Paid" on screen, p95 876 ms (≤ 1.5 s). If either misses, waking the relays on commit comes before slice (b).
- [x] Docs improved in both repos: READMEs en/es, architecture and C4 (`psp-sandbox`, `payments`' route), contracts READMEs, verified-facts.
- [x] Review, follow-ups, and slice (b) planned in detail with its decisions proposed. The review found the hosted payment missing from Terraform in four places (now in ticketmesh's follow-ups, for slice (d)) and drawings that still paid with a sample card.

## Slice (b): webhooks that repeat, lie or never come (P3, P5; C28)

A buyer is never charged without seats or a refund, whatever the webhook does: 20 copies have one effect, a forged one has none, and one that never comes is found by asking the provider. A payment page stops taking money when its order ends.

### What reading the code changed

| Found                                                                                                              | So                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Twenty webhooks at once already make one payment, and a bad signature is refused, in `payments`' own tests (a3).   | (b) proves both through the gateway and the sidecar, on the real stack, instead of building them.                                                                        |
| The body limit exists: 1 MiB at the gateway and 256 KB in `payments`, before the signature.                        | Only the rate limit is missing.                                                                                                                                          |
| The gateway counts a webhook as a write, per IP (10 a second by default), and a provider calls from few addresses. | A busy sale would get 429s and wait for the provider's next try. Webhooks get their own budget, as referral visits have (decision 1).                                    |
| An abandoned payment stays `pending` for ever, and its page takes money for 31 minutes after the hold.             | It gains an end, `expired`, once the provider says the session is closed (decision 2).                                                                                   |
| `orders.order.expired` can reach `payments` before the order's own message, or while its session is being opened.  | With no payment yet it is only recorded: the late order message already opens nothing after the hold. With no session yet the buyer never got a link, so it just closes. |
| The three free Cloud Scheduler jobs are taken; `payments`' runs every 5 minutes.                                   | On GCP the check runs with that tick, inside the 10-minute hold. Every 30 seconds would need a new job and keep an instance awake (decision 4).                          |
| Compose holds seats for 10 minutes, too long for a test to wait.                                                   | The late payment is tested by giving the seats back and then paying, which takes the same path in the saga (decision 6).                                                 |
| The referral codes page ships 67.8 KB of a 68 KB budget.                                                           | The Studio's warning is written by the server and adds no JavaScript to speak of; the budget does not move (decision 7).                                                 |

### Decisions this slice needs (proposed 2026-12-23; all eight confirmed by the owner on 2026-12-23)

1. **The webhook has its own rate limit at the gateway,** per IP: 50 a second with a burst of 100, as the visits have (200 and 400 in Compose). A 429 loses nothing: the provider tries again, and the check finds the payment.
2. **A payment can end as `expired`** (migration 0003), set only when the provider says the session closed unpaid, or when no session was ever opened. Widened by the owner on 2026-12-23, before b2: also when the provider does not know the session, with an error in the log. It sends no message: the order has already expired. If a paid webhook still arrives for it, the money wins: it becomes `succeeded` and the saga refunds it.
3. **`payments` closes the session when the order expires.** It starts to read `orders.order.expired` v1, as it is today. If the provider answers that the buyer paid first, `payments` settles the payment as a webhook would, and the saga refunds it as `hold_lapsed`. If the provider is down, the message is retried and then dead-lettered, and the check below still ends the payment.
4. **The check for lost webhooks:** `payments` asks about sessions still pending after 60 s, every 30 s, the least recently asked first, at most 10 requests a second and 20 s a pass (Stripe's sandbox takes 25 a second). On GCP it runs with the 5-minute tick: $0, and a lost webhook is found while the hold still lasts, unless the buyer paid near its end; then it is refunded. In Compose it is 20 s and 5 s, so a test can wait for it.
5. **The check never hides a broken webhook:** every settled payment is logged and counted by who found it (`webhook`, `check` or `close`), and the e2e fails if a normal payment was not settled by its webhook.
6. **`psp-sandbox` learns to lose a webhook:** its page accepts a fourth action, `approve_silently`, that no button shows, so only a test can send it.
7. **The Studio's warning, on a code's row:** when the code leaves one ticket of any price of the event between 1 and 49 cents, the row says which price and that a card cannot be charged so little. It warns and does not block: two tickets together may pass the minimum.
8. **No HTTP or message contract changes.**

### Tasks

- [x] **b1, a session ends with its order (ticketmesh, `payments`).** `read_session` and `close_session` in the port and Stripe's adapter; `expired` and migration 0003; `orders.order.expired` consumed; paid first → settled once. Verify: unit tests against the adapter and `psp-sandbox`; on Postgres, a close racing a webhook 20 times → one `succeeded` and one message, or one `expired` and none; the owner's `make test-payments-it`.
- [x] **b2, the check for lost webhooks (ticketmesh).** The worker, its limits, the GCP tick, `settled by`; `approve_silently` in `psp-sandbox`. Verify: unit tests with a fixed clock; two replicas never ask about the same session at once; the owner's `make test-payments-it`.
- [x] **b3, the webhook from outside (ticketmesh, `gateway` and e2e).** The webhook's budget; e2e through the gateway: 20 copies at once → one payment and one notification; forged, altered and old ones → 400 and nothing changes; a lost one → paid within 30 s; seats given back and then paid → refunded as `hold_lapsed`. Verify: the owner's `make e2e`.
- [x] **b4, what the buyer and the business see (TicketStudio).** The Studio's warning, en/es; e2e on both stacks for a payment that lands without its seats (the order says it is refunded and why) and for the warning, axe at 0. Verify: the owner's `npm run test:e2e`, then `E2E_GATEWAY=real npm run test:e2e`. Both passed on 2026-12-23 (240 and 234 tests). Building it found two things: the order said "Refunded" but not why, so it now does; and the mock ended an order as soon as its seats were given back, where ticketmesh waits for the hold's expiry, so the mock now waits too.

Order: b1 → b2 → b3; b4 can go at any point after b1. Docs with each task: ADR 0016, architecture, README en/es, `docs/plan.md`, verified-facts.

### Checkpoint (b)

- [x] CI of both repos green (ticketmesh `ad2332c`, TicketStudio `61c8309`); contracts identical.
- [x] `make e2e`; TicketStudio's e2e on both stacks; axe at 0; budgets recorded.
- [x] Measured on the real stack: a lost webhook → "Paid" in 24.5 s; Pay → payment page p95 843 ms and approve → "Paid" p95 874 ms over 30 pays, within (a)'s targets. The test rounded the second one up; it now reads the page's own clock.
- [x] Docs improved in both repos; review and follow-ups; slice (c) planned in detail with its decisions proposed. The review found that a refund still waiting at the provider is reported as done, and that a cancelled event keeps its payment pages open; both are in slice (c).

## Slice (c): refunds that wait or fail, and refusals (P5, P6)

"Refunded" means the provider gave the money back. A refund it holds, refuses or takes back is seen by an admin, a cancelled event stops taking money at once, and a refused card reaches Problems.

### What reading the code and Stripe's documentation changed

| Found                                                                                                                                                 | So                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payments` treats a refund that is `pending` as done and publishes `payments.payment.refunded`.                                                       | The order would say "Refunded" while the provider still holds the money, against the spec. It waits for `succeeded` (decision 1).                                                       |
| A refund can answer `succeeded` and turn `failed` later (Stripe's test card 4000 0000 0000 5126); the money returns to our balance, not to the buyer. | Nobody would know today. An admin must (decision 2).                                                                                                                                    |
| A repeated idempotency key answers with the first result for a day, so sending a failed refund again gets the same failure.                           | Retrying on its own cannot fix it: a person refunds it at the provider, and its webhook closes the problem (decision 2).                                                                |
| `charge_already_refunded` counts as done, but that earlier refund may itself be waiting.                                                              | The refund's own status is read instead of assumed.                                                                                                                                     |
| Refund webhooks and `payment_intent.payment_failed` name the provider's payment, not ours.                                                            | A refund is found by the provider's payment: one made from its dashboard has an id we never saw. For a refusal, ours travels in `payment_intent_data[metadata]` when the session opens. |
| `reporting` keeps one refused payment per payment id, and a buyer may be refused three times on one page.                                             | Refusals are counted by message, each one once.                                                                                                                                         |
| Problems says an unfinished refund "keeps being tried on its own", which is not true of a refused one.                                                | The sentence changes; the contract does not (decision 6).                                                                                                                               |
| A cancelled event's waiting orders keep their payment pages open until the hold runs out.                                                             | `orders` ends them at once (decision 4). That also gives the e2e that is missing today, a page closed by its order, without waiting 10 minutes.                                         |

### Decisions this slice needs (proposed 2026-12-23; all six confirmed by the owner on 2026-12-23)

1. **An order says "Refunded" only when the provider says `succeeded`.** A `pending` refund leaves the payment `refunding` (migration 0005, with the refund's id). `refund.updated` and `refund.failed` move it, and the check for lost webhooks asks about it too: after 60 s, then once an hour, as a refund can take days.
2. **A refund that fails, before or after it succeeded, is an admin's to fix, and is not retried by us.** `payments` publishes a new message, `payments.payment.refund_failed` v1 (order, payment, amount), read by `reporting` alone, and Problems lists it as an unfinished refund. The owner refunds it from the provider's dashboard; the webhook then settles it and it leaves the list. The buyer's order does not change: it already says the money is on its way.
3. **Refused cards are counted, nothing more:** `payments.payment.attempt_refused` v1 (approved in the spec) carries the order, the payment and `declined`. The provider's detailed code stays out: some codes, such as a stolen card, are not to be told. Problems counts attempts, not buyers.
4. **A cancelled event ends its waiting orders at once,** as `expired`, which closes their payment pages. Whoever paid just before is refunded, as today.
5. **`psp-sandbox` learns three things:** Refuse sends its webhook; a refund can wait and then succeed, or succeed and then fail, chosen on its page by two actions no button shows (as `approve_silently`); and a refund can be read.
6. **No HTTP contract changes.** Two message contracts are new (decisions 2 and 3). `refund_failed` is the one the spec had not foreseen.

### Tasks

- [x] **c1, the stand-in learns refunds and refusals (ticketmesh, `psp-sandbox`), built 2026-12-23.** Decision 5. Verify: `go test -race`; each new webhook signed and sent again until taken. Size: S.
- [x] **c2, refunded means refunded (ticketmesh, `payments`), done 2026-12-23.** Decision 1: `refunding`, migration 0005, the two webhooks, the check. Verify: unit tests; on Postgres, 20 copies of a refund's webhook → one message, a webhook that beats our own write, a refund retried after its key was forgotten → one refund; the owner's `make test-payments-it`. Size: M.
- [x] **c3, a failed refund and a refused card reach Problems (ticketmesh, `payments` and `reporting`), built 2026-12-23, the owner's runs passed the same day.** Decisions 2 and 3, both messages with schema, example and README. `reporting` also reads `payments.payment.refunded`, to know that a failed refund was made again, and `orders` lets both messages pass. Verify: messages in any order, twice, and after a rebuild leave the same rows; the owner's `make test-payments-it` and `make test-reporting-it`. Size: M.
- [x] **c4, a cancelled event stops taking money (ticketmesh, `orders` and e2e), built 2026-12-23, the owner's runs passed the same day.** Decision 4, and the slice's e2e: cancel with a page open → the page is closed; a refund that waits → `refunding`, then `refunded`; one that fails → in Problems; refuse → counted. Verify: the owner's `make test-orders-it` and `make e2e`. Size: M.
- [x] **c5, what admins and buyers see (TicketStudio), built 2026-12-23, the owner's runs passed the same day.** An expired order of a cancelled event already read "Event cancelled", "You were not charged" and why, since F6 c6, so its new text is only for the other cases, such as an unpublished event. Problems' sentence, en/es; the description of `admin.problem-page` says a failed refund is listed at once (words only, no field; the owner's yes, 2026-12-23), exported to both repos; an expired order's text, en/es, also fits a cancelled event, whose seats do not go back on sale (the owner's yes, 2026-12-23); the mock counts refusals, holds a refund and closes a cancelled event's pages; e2e on both stacks, axe at 0. Problems ships 63.9 KB of a 64 KB budget, so the sentence is replaced and not added (63.9 still); its count of refusals is now headed "Attempts". Verify: the owner's `npm run test:e2e`, then `E2E_GATEWAY=real npm run test:e2e`. Size: M.

Order: c1 → c2 → c3 → c4; c5 after c4. Docs with each task: ADR 0016, architecture ("How a payment on the provider's page ends"), READMEs en/es, verified-facts.

### Checkpoint (c)

- [x] CI of both repos green; contracts identical (ticketmesh `f3f7109`, TicketStudio `3d9da97`).
- [x] `make e2e`; TicketStudio's e2e on both stacks; axe at 0; budgets recorded.
- [x] Measured on the real stack: 100 paid orders refunded through `psp-sandbox` (budget 30 s, as with tokens), and cancel → an open payment page closed. 1.13 s and 158 ms.
- [x] Docs improved in both repos; review and follow-ups; slice (d) planned in detail with its decisions proposed. The review found no fault in what was built, and three things to settle before Stripe is real: a sandbox per environment, refunds sent one at a time, and partial refunds.

### Not verified yet

- That Stripe's hosted page sends `payment_intent.payment_failed` for each refused card: its documentation says when the event occurs, not that this page causes it. Slice (d)'s manual run shows it.

## Slice (d): Stripe's sandbox (P2)

The code that has only talked to `psp-sandbox` pays, authenticates and refunds against Stripe in test mode. What Stripe really sends becomes the fixtures that keep the stand-in honest, and GCP gets the wiring it lacks, planned and not applied.

### What reading the code and Stripe's documentation changed (2026-12-23)

| Found                                                                                                           | So                                                                                                                  |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `stripe sandbox create` gives a sandbox with working keys and no account.                                       | The owner can start with no sign-up (decision 1). How long such a sandbox lasts was not found in the documentation. |
| Every endpoint of a sandbox gets all of its events, and an event about a payment we do not have is a 500.       | One sandbox per environment (decision 1).                                                                           |
| `stripe listen --forward-to` now ends with an error unless `--events` or `--all-snapshot` says what to forward. | The command names our five events and no others (decision 3).                                                       |
| A sandbox sends a refused webhook again three times over a few hours, not for three days as in live mode.       | On a laptop the check finds a lost payment long before Stripe tries again.                                          |
| Compose has `psp-sandbox`'s address and keys written in, and every e2e needs them.                              | Stripe goes in a second Compose file, so no test can reach it by accident (decision 2).                             |
| `payments` handles one message at a time, sessions and refunds alike, and a sandbox takes 25 requests a second. | Both are measured before anything is changed (decision 6).                                                          |
| On GCP `payments` has no provider key and does not take tokens.                                                 | Nobody could pay there today: the wiring comes before phase 10's first apply (decision 7).                          |

### Decisions this slice needs (proposed 2026-12-23, waiting for the owner)

1. **A Stripe sandbox for the laptop alone,** created by the owner with the CLI, with or without an account. If GCP is ever applied, it gets its own. The keys go in ticketmesh's untracked `.env`, typed by the owner; nobody pastes them in a chat, a commit or CI.
2. **`docker-compose.stripe.yml` and `make up-stripe`:** `payments` with Stripe's address, the two keys from the environment, no test tokens, and the check's normal times (60 s and 30 s). It does not start if a key is missing. `make up` and `make e2e` keep `psp-sandbox`. TicketStudio only needs `PAYMENTS_ORIGIN=https://checkout.stripe.com`.
3. **We listen to five events:** `checkout.session.completed`, `payment_intent.payment_failed`, `refund.created`, `refund.updated` and `refund.failed`.
4. **The owner's manual run has ten cases,** each with what must be seen in TicketStudio, recorded in verified-facts as manual: paid; 3-D Secure accepted; 3-D Secure failed, then paid; refused, then paid; no funds; left, then continued; the hold ends with the page open; `stripe listen` stopped while paying (the check finds it); a refund that waits; one that fails and is made again in the dashboard. Only Stripe's published test cards, typed on Stripe's page.
5. **Recorded events become fixtures, cleaned first.** A script keeps the event's envelope and the fields `payments` reads, and drops everything else (name, email, address, links); the owner reads them before the commit. One test feeds them to the webhook; another checks that `psp-sandbox` sends the same fields with the same types.
6. **Measure, then decide:** ten checkouts at once (target: the last link within the 3 s checkout waits) and twenty refunds of a cancelled event. If the links miss it, `payments` handles up to five messages at once. That would be its own task, asked first.
7. **Terraform, planned and never applied:** the gateway's `/v1/payments` route; the sidecar's rule for the webhook alone; `payments.payment.action_required` for `orders` and `orders.order.expired` for `payments`; two secrets with no value, which cost nothing. `stripe_enabled` (off by default) makes `payments` read them, after the owner adds their values with `gcloud`. Turned on, about $0.12 a month more, $0.24 in all.
8. **No HTTP or message contract changes, and no new dependency.** If Stripe behaves unlike the stand-in, the adapter and `psp-sandbox` change together, and the finding goes in ADR 0016.

### Tasks

- [ ] **d1, Stripe on the laptop (ticketmesh).** The second Compose file, `make up-stripe`, and a runbook (`docs/stripe.md`): create the sandbox, where the keys go, `stripe listen`, the ten cases, refunding in full from the dashboard.
  - Accept: a missing or live key stops it with a clear message; `make e2e` never uses it.
  - Verify: `docker compose config` with made-up keys; the owner's `make up-stripe`, one payment and its webhook. Size: S.
- [ ] **d2, the owner's manual run,** with the measurements of decision 6. Results in both repos' verified-facts; what differs from the stand-in becomes a fix here or a follow-up.
  - Accept: the ten cases seen, or the failed ones written down; whether Stripe's page sends a webhook for each refused card is known. Size: M, most of it the owner's.
- [ ] **d3, the fixtures (ticketmesh).** The cleaning script, the recorded events, and the two tests of decision 5.
  - Accept: no name, email, link or key in a fixture; removing a field from `psp-sandbox`'s webhook turns a test red.
  - Verify: `payments` and `psp-sandbox` tests in the sandbox. Size: M.
- [ ] **d4, the wiring for GCP (ticketmesh).** Decision 7, with tests on the mock provider: off, there is no key and no secret to pay for; on, both are read; the sidecar opens the webhook's path and nothing else.
  - Verify: the owner's `make tf-check`. Size: M.

Order: d1 → d2 → d3; d4 can go at any point.

### Checkpoint (d), which closes F7 and phase 17

- [ ] CI of both repos green; contracts identical.
- [ ] `make e2e` and TicketStudio's e2e on both stacks, unchanged by Stripe; axe at 0; budgets recorded.
- [ ] The ten manual cases and the measurements recorded; nothing left under "Not verified yet".
- [ ] Docs improved in both repos; review and follow-ups; what comes after F7 proposed.

## Risks

| Risk                                                  | Mitigation                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| A buyer pays in slice (a) after the hold ran out      | The saga already refunds a late payment (`hold_lapsed`), and a3 includes the refund.              |
| Another image makes CI's e2e job slower               | One static Go binary with its own cache scope; its build time is recorded at the checkpoint.      |
| The two sample pages drift apart                      | The same e2e runs against both.                                                                   |
| The suites get slower with one more page per purchase | Compared with today's times at the checkpoint; tests that only need a paid order may use a token. |
