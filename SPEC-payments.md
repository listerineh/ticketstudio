# Spec: real payments (F7) with ticketmesh B17

> Status: **approved by the owner on 2026-12-23**, all eleven decisions as proposed. Slices (a) and (b) are done (2026-12-23, against the local stand-in); the plan is in [tasks/plan-payments.md](tasks/plan-payments.md).

Phase F7 of [SPEC.md](SPEC.md#capability-map): the hosted payment step in checkout. It needs ticketmesh's phase 17, a real payment gateway behind a provider port.

## Objective

Before F7 a buyer paid by choosing one of three sample cards, and `payments` decided the outcome from the token (`tok_ok`, `tok_declined`, `tok_flaky`). No provider was involved, so the hard parts of taking money were missing: a buyer who leaves the site to pay, a bank that asks for a second step, a provider that reports by webhook, late, twice or never.

F7 makes the payment real in everything but the money: the buyer pays on the provider's own page, in its test mode, and ticketmesh learns the result from a signed webhook.

Success looks like this:

- [x] A buyer presses Pay, pays on the provider's page and comes back to an order that says "Paid", with and without JavaScript.
- [ ] A buyer whose bank asks for 3-D Secure completes it there and comes back to a paid order.
- [x] A buyer who leaves the provider's page finds the order waiting, with the time left and a way back to pay, until the hold runs out.
- [x] A payment that lands after the hold ran out is refunded, and the order says so.
- [x] A forged, altered or old webhook changes nothing; the same webhook 20 times at once has one effect.
- [x] A webhook that never arrives leaves no buyer charged without seats or a refund.
- [ ] A cancelled event refunds its orders through the provider.
- [x] No card number reaches TicketStudio or ticketmesh.
- [x] Everything runs locally and in CI with no account, no key and no network.

### User stories (v1)

| #   | As a  | I want to                        | Acceptance                                                                                                                |
| --- | ----- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| P1  | buyer | pay with my card                 | Checkout shows what I pay and "Pay"; the provider's page opens in my language with the event, the total and the currency. |
| P2  | buyer | confirm with my bank             | 3-D Secure happens on the provider's page; the order waits meanwhile.                                                     |
| P3  | buyer | try another card after a refusal | The provider's page says why and lets me try again; my seats stay held until the hold runs out.                           |
| P4  | buyer | come back to a payment I left    | The order says "Waiting for your payment", with the time left and "Continue to payment", also from My tickets.            |
| P5  | buyer | never pay for seats I do not get | A late payment is refunded in full and the order says why (`hold_lapsed`, already in C25).                                |
| P6  | admin | see payments that were refused   | Problems keeps its payments refused in the last 7 days, now with refusals from the provider's page.                       |
| P7  | owner | show the whole flow with no keys | A local payment page with the same steps (approve, refuse, 3-D Secure, leave), clearly marked as a sample.                |

## What the provider's documentation says

Read on 2026-12-23. These facts shape the design:

| Fact                                                                                                                            | What it means here                                                                                                             | Source                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Neither provider lists Ecuador: not Stripe's supported countries, nor Mercado Pago's Checkout Pro (AR, BR, CL, CO, MX, PE, UY). | F7 is test mode only. Charging real money from Ecuador needs another provider, which is why the port matters.                  | [Stripe](https://stripe.com/global), [Mercado Pago](https://www.mercadopago.com.br/developers/es/docs/checkout-pro/integrate-checkout-pro/web) |
| `stripe sandbox create` makes an anonymous sandbox with working keys and no account.                                            | The owner may not need to register. How long it lasts is not verified.                                                         | [Sandboxes](https://docs.stripe.com/sandboxes.md)                                                                                              |
| A Checkout Session lives from 30 minutes to 24 hours. A hold lives 10 minutes.                                                  | The provider's page outlives the hold, so ticketmesh must close the session itself when the order expires.                     | [Create a session](https://docs.stripe.com/api/checkout/sessions/create.md)                                                                    |
| Only an `open` session can be expired.                                                                                          | If closing fails, the buyer may have paid: read the session and refund.                                                        | [Expire a session](https://docs.stripe.com/api/checkout/sessions/expire.md)                                                                    |
| Webhooks can repeat and come in any order. A sandbox retries three times over a few hours.                                      | One effect per event id and per payment, and a check that asks the provider when no webhook came.                              | [Webhooks](https://docs.stripe.com/webhooks.md)                                                                                                |
| The signature covers the raw body and a timestamp; Stripe's libraries accept 5 minutes.                                         | The gateway and the sidecar must pass the body byte for byte.                                                                  | [Webhooks](https://docs.stripe.com/webhooks.md)                                                                                                |
| The buyer may never reach the return page.                                                                                      | The return page never marks an order as paid.                                                                                  | [Fulfillment](https://docs.stripe.com/checkout/fulfillment.md?ui=full-page)                                                                    |
| Stripe forgets an idempotency key after at least 24 hours, and refuses to refund a charge already refunded in full.             | A dead letter retried days later cannot refund twice; "already refunded" counts as done.                                       | [Idempotency](https://docs.stripe.com/api/idempotent_requests.md), [Refunds](https://docs.stripe.com/api/refunds/create.md)                    |
| A refund can stay `pending` and can fail later.                                                                                 | The order stays `refunding` until the provider says it succeeded.                                                              | [Refunds](https://docs.stripe.com/refunds.md)                                                                                                  |
| The smallest charge is 0.50 USD.                                                                                                | A discount can leave a total from 0.01 to 0.49, which cannot be charged (decision 7).                                          | [Currencies](https://docs.stripe.com/currencies.md)                                                                                            |
| Stripe's page blocks automated tests, and a sandbox takes 25 requests a second.                                                 | CI and load tests never touch it; they use a local stand-in.                                                                   | [Automated testing](https://docs.stripe.com/automated-testing.md), [Rate limits](https://docs.stripe.com/rate-limits.md)                       |
| Chrome applies the CSP's `form-action` to redirects after a form post; browsers differ.                                         | TicketStudio's `form-action 'self'` would block the way to the provider, so its origin joins the policy on the pages that pay. | [MDN](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/form-action)                                 |

## How a payment works

```
buyer       TicketStudio (BFF)        orders                 payments                 provider
  | Pay        |                        |                        |                        |
  |----------->| POST /v1/orders ------>| orders.order.placed -->| create session ------->|
  |            |                        |<- payment.action_required (url, expires) --------|
  |            |<- GET order: payment.url                        |                        |
  |<- 303 to the provider's page        |                        |                        |
  | pays there (3-D Secure if asked) -------------------------------------------------->  |
  |            |                        |                        |<-- signed webhook -----|
  |            |                        |<- payment.succeeded ---|                        |
  |<- 303 back to /orders/{id}, which follows the order live, as today                     |
```

- **Nothing new decides the order.** `payments.payment.succeeded` confirms the hold as today, and ADR 0007's saga keeps its states.
- **The hold runs out:** `orders` expires the order as today. `payments` starts to consume `orders.order.expired` and closes the session. If the buyer had already paid, it reports the payment, and the saga refunds it as `hold_lapsed`.
- **No webhook came:** a worker in `payments` asks the provider about sessions still open after a minute, every 30 seconds. On GCP a scheduled tick runs it, as with the other sweepers.
- **A refund** goes to the provider with the payment's id as its key. `payments.payment.refunded` goes out only when the provider says it succeeded. One the provider holds stays `refunding`, which Problems shows after 10 minutes. One that fails, even after it succeeded, is in Problems at once, until a person makes it again in the provider's dashboard (slice (c), decision 2).

## Backend contract it needs (ticketmesh B17)

New contracts continue after [SPEC-admin.md](SPEC-admin.md) (C20–C26). [The plan](tasks/plan-payments.md) for slice (a) refines two points, confirmed by the owner on 2026-12-23: paying on the provider's page is asked for by name (a `checkout` object) and `payment_required` stays for a request with neither, and the signed webhook comes in slice (a), since no order could be paid without it.

- **C27, an order paid on the provider's page:** `POST /v1/orders` without `paymentToken` and with a total above 0 answers the order in `awaiting_payment`, instead of today's 422 `payment_required`. `GET /v1/orders/{id}` gains an optional `payment: {url, expiresAt}` for its buyer while it waits. C6's list gains `payable: true`, never the link.
- **C28, the provider's webhook:** `POST /v1/payments/webhooks/stripe`, public, with its own rate limit and a body limit. 400 for a bad or old signature, 200 for an event already seen or one we do not use. It is not a TicketStudio contract: its fixtures live in ticketmesh.
- **Messages:**
  - `payments.payment.action_required` v1 (order, payment, url, expiry), read by `orders` alone, since the link lets anyone holding it pay.
  - `payments.payment.attempt_refused` v1 (order, reason), read by `reporting` for Problems. It never changes an order.
- **`payments` gets a public route,** so it gains a sidecar locally, as it has on GCP.

## Decisions (proposed 2026-12-23; all eleven approved by the owner on 2026-12-23)

1. **Stripe, in test mode only.** Its documentation, CLI and test cards cover every case above, and a sandbox may need no account. `payments` refuses to start with a live key and refuses a live event. Real money is out of F7.
2. **The hosted page, by redirect.** No provider script runs on our pages, which keeps the CSP, the JavaScript budgets and pages without JavaScript as they are. The embedded form would need all three to change.
3. **One adapter for the provider, and a local stand-in for its server.** A small `psp-sandbox` service in Compose answers the few Stripe calls we use, shows a payment page marked "Sample payment", and sends signed webhooks. The same adapter code then runs in CI, on a laptop with no keys and against Stripe; only the address and the keys change.
4. **The sample cards leave checkout.** Checkout shows the total and one Pay button. The `tok_` tokens stay in ticketmesh for its e2e and load tests, only where `PAYMENTS_ALLOW_TOKENS` is on (Compose and CI).
5. **The hold stays at 10 minutes,** and the time left shows before leaving and on the order. Going to the provider does not extend it: an extension would let anyone keep seats by opening payment pages.
6. **Cards only in v1.** Methods that settle days later would hold seats for days or sell them unpaid.
7. **A total from 0.01 to 0.49 USD is refused before leaving,** with 422 `amount_too_small`, and checkout says it cannot be charged. The Studio warns when a code would leave a price in that range. The alternative, making it free, would give away a ticket the business priced.
8. **Leaving the provider's page does not cancel the order.** The buyer returns to an order that offers "Continue to payment" until the hold runs out. A "cancel my order" button is not in v1.
9. **No SDK.** `payments` already has `httpx`; four calls and one HMAC check need no new dependency. The API version is pinned in the adapter.
10. **Keys stay with the owner:** in ticketmesh's untracked `.env` on the laptop and in Secret Manager on GCP. CI has none.
11. **Work in four slices,** each ending in a checkpoint on both stacks:
    - (a) the port, the session and the stand-in: C27, `psp-sandbox`, checkout leaves and comes back (P1, P7);
    - (b) the webhook for real: C28, signatures, repeats, the check for missing ones, late payments (P3, P4, P5);
    - (c) refunds through the provider and refusals in Problems (P6), with a cancelled event end to end;
    - (d) Stripe's sandbox: the owner's manual run with test cards, 3-D Secure included (P2), and what it teaches written down.

## Commands

The same as [SPEC.md](SPEC.md). For slice (d), on the owner's laptop only, `stripe listen --events … --forward-to` sends the sandbox's webhooks to the local gateway.

## Project structure (additions)

```
TicketStudio
  src/routes/checkout/[holdId]/     one Pay button; the action waits briefly for the link and redirects
  src/routes/orders/[id]/           "Waiting for your payment", the time left, "Continue to payment"
  src/lib/server/                   the provider's origin in form-action; only an allowed origin is followed
  src/mocks/                        C27 and a sample payment page on the mock's own port
  tests/payments.e2e.ts             P1–P5 and P7 on both stacks
ticketmesh
  payments/src/payments/providers/  the port, the Stripe adapter, the token adapter
  payments/src/payments/webhooks.py the signed endpoint
  psp-sandbox/                      the local stand-in; never deployed
  docs/adr/0016-…                   the provider, the redirect, the stand-in
```

## Code style

As in both repos. The port, in the style of `payments` today:

```python
class PaymentProvider(Protocol):
    async def open_session(self, *, payment: Payment, return_url: str) -> Session: ...

    async def read_session(self, ref: str) -> SessionState: ...

    async def close_session(self, ref: str) -> SessionState: ...  # PAID when the buyer got there first

    async def refund(self, *, payment: Payment) -> RefundState: ...
```

## Testing strategy

- **Contract:** the provider's webhook payloads as fixtures, recorded from the sandbox in slice (d) and compared with what `psp-sandbox` sends.
- **Unit:** the signature (altered body, wrong secret, old timestamp, two signatures), the port's states, the origin check before a redirect.
- **Integration (Postgres):** 20 concurrent deliveries → one payment and one message; a paid session found while closing → one refund; a webhook before its session is saved; a refund retried after its key was forgotten.
- **E2E on both stacks:** approve, refuse then approve, 3-D Secure, leave and return, the hold running out while paying, a cancelled event; without JavaScript; axe at 0 on our pages in both languages and themes.
- **Never automated:** Stripe's own page. Slice (d)'s manual run is recorded in verified-facts as manual.
- **Budgets:** no route's JavaScript budget rises. Pay → on the provider's page within 2 s at p95 against `psp-sandbox`; webhook → "Paid" on screen within 1.5 s at p95.

## Boundaries

- Always: money moves only on the provider's word (a signed webhook or a read of its API), never on a redirect; amounts come from the order, never the browser; both languages, both themes, without JavaScript.
- Ask first: a new dependency, a contract beyond C27 and C28, a budget change, a longer hold, a second provider.
- Never: a live key; a card number in a form, a log or a test of ours; a key in a commit, a prompt or CI; a payment link in a log, a notification or the reports.

## Risks

| Risk                                                | Mitigation                                                                                                                          |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| The buyer pays while the hold is running out        | The session is closed when the order expires; if they paid first, the existing refund path runs, and an integration test forces it. |
| The stand-in behaves unlike Stripe                  | It only covers calls we use, and slice (d) compares its payloads with recorded ones.                                                |
| The link arrives after the buyer pressed Pay        | The action waits up to 3 s, then sends the buyer to the order, which shows the link when it comes.                                  |
| The relays' 250 ms waits add up before the redirect | Slice (a) measures it. ticketmesh's follow-up (wake the relay on commit) is the fix if the 2 s budget is missed.                    |
| A payment link sends a buyer to a hostile site      | The BFF follows only the configured provider's origin, over HTTPS outside localhost.                                                |
| The webhook endpoint is flooded                     | Its own rate limit and body limit, and the signature is checked before the database.                                                |
| An anonymous sandbox disappears                     | Nothing depends on it: CI and local runs use the stand-in.                                                                          |

## Open questions

None. The owner approved the eleven decisions and test mode only on 2026-12-23. A provider that serves Ecuador would be a later adapter; none has been researched yet.
