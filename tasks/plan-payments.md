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

- [ ] CI of both repos green; contracts identical.
- [ ] TicketStudio's e2e on both stacks; `make e2e`; axe at 0; budgets recorded.
- [ ] Measured on the real stack: Pay → on the payment page (≤ 2 s at p95) and approve → "Paid" on screen (≤ 1.5 s at p95). If either misses, waking the relays on commit comes before slice (b).
- [ ] Docs improved in both repos: READMEs en/es, architecture and C4 (`psp-sandbox`, `payments`' route), contracts READMEs, verified-facts.
- [ ] Review, follow-ups, and slice (b) planned in detail with its decisions proposed.

## Slice (b), outline: webhooks that repeat, lie or never come (P3, P5; C28)

20 deliveries at once with one effect; the check that asks the provider about sessions with no webhook; closing the session when the order expires, and the race with a buyer who paid first; the webhook's own rate and body limits; the Studio's warning for codes that leave a price from 1 to 49 cents.

## Slice (c), outline: refunds and refusals (P6)

Refunds that stay pending or fail; one retried after its key was forgotten; a cancelled event end to end; `attempt_refused` in Problems.

## Slice (d), outline: Stripe's sandbox (P2)

The owner's manual run with test cards, 3-D Secure included; the recorded webhooks as fixtures compared with `psp-sandbox`'s; Terraform for the secrets and the route, planned but not applied.

## Risks

| Risk                                                  | Mitigation                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| A buyer pays in slice (a) after the hold ran out      | The saga already refunds a late payment (`hold_lapsed`), and a3 includes the refund.              |
| Another image makes CI's e2e job slower               | One static Go binary with its own cache scope; its build time is recorded at the checkpoint.      |
| The two sample pages drift apart                      | The same e2e runs against both.                                                                   |
| The suites get slower with one more page per purchase | Compared with today's times at the checkpoint; tests that only need a paid order may use a token. |
