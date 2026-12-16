# Spec: referral links with discounts (F5) with ticketmesh B15

**Approved by the owner on 2026-12-14, all nine decisions as proposed.** Phase F5 of [SPEC.md](SPEC.md#capability-map), for requirement R6. It extends two modules from the capability map: `studio` (codes and their results) and `storefront` (the link, the discount at checkout, free orders). It builds on F2 (holds, checkout, the order page), F3 (the Studio's event page) and F4 (the share component, the public event page and its edge cache). The backend side is ticketmesh's phase 15, a new `promotions` service plus a change in `orders`.

## Objective

A business hands each promoter or channel its own link to an event. Some links carry a discount: a fixed amount or a percentage, with no cap, so 100% makes a free ticket. The business then sees which links bring visits and sales.

Today an event has one public address, shared from the Studio or the event page (F4) with no tracking. Every order is paid by card through `payments`, and its total is the blocks' prices times the quantities.

Success looks like this (all four met at checkpoint (d), 2026-12-16, on both stacks; see [verified facts](docs/verified-facts.md)):

- [x] A business creates a code for an event in the Studio, copies its link and sees, per link, its visits, paid orders, tickets and the discount given (slices a and d; `referral-results.e2e.ts`).
- [x] A buyer who opens a link and buys within the attribution window sees the discount at checkout and on the order, computed by ticketmesh and frozen on the order (slice c; `referral-checkout.e2e.ts`).
- [x] A 100% code ends in a paid order of 0 with its tickets in My tickets, and no payment record (slice c; ticketmesh's `orders` integration tests check that no payment is asked for).
- [x] The public event page stays cached at the edge: a referral link never makes it per-visitor (slice b; the link answers 302 and the event page keeps its public `Cache-Control`).

### User stories (v1)

| #   | As a     | I want to                                  | So that / acceptance                                                                                                                                                                                           |
| --- | -------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | business | create a referral code for an event        | The event's Studio page has a Referrals section: a label (the promoter or channel), a code (suggested, editable), and a discount: none, a fixed amount or a percentage. The link is shown with Copy and Share. |
| F2  | business | stop a code                                | A code can be turned off. Its link then opens the event with no discount, and its results stay.                                                                                                                |
| F3  | buyer    | open a referral link and land on the event | `/r/{code}` counts the visit, remembers the code for this event, and sends me to the event's own address.                                                                                                      |
| F4  | buyer    | see my discount before I pay               | Checkout shows the price, the discount line with the code's label, and the total. The order page shows the same.                                                                                               |
| F5  | buyer    | get a free ticket with a 100% code         | When the total is 0, checkout offers "Get tickets" with no card, and the order is paid at once.                                                                                                                |
| F6  | business | see results per link                       | Per code: visits, paid orders, tickets and discount given, with a total row. Numbers come from ticketmesh, not counted in the browser.                                                                         |

## Backend contract it needs (ticketmesh B15)

New contracts continue the numbering after [SPEC-discovery.md](SPEC-discovery.md) (C12–C15). Each goes into `contracts/http/` as JSON Schema first, then into the mock, then gets built.

- **C16, a business's referral codes:** `GET/POST /v1/business/events/{id}/referrals` and `PATCH /v1/business/events/{id}/referrals/{code}` (label, active). A code is unique across the platform (409 `code_taken`; corrected by slice a's decision 1, since `/r/{code}` carries no event), 4–20 characters of `A–Z0–9-`, stored upper case. Schemas: `promotions.referral` and `promotions.referral-page` (schema and mock 2026-12-14, a1; **built** in ticketmesh's `promotions` behind the gateway and in the Studio, 2026-12-15, slice a). The discount is `{kind: "fixed", amountCents}` or `{kind: "percent", percent}` (1–100), or absent; it cannot change once an order used the code (decision 4, 409 `referral_used`); the label, the cap and on or off always can.
- **C17, a visit:** `POST /v1/referrals/{code}/visits`, public and rate-limited, with `{visitorHash}` (a SHA-256 of the BFF's visitor id, never an IP), answers whether the code is active, its label, its event's id and slug, and whether the visit counted: once per code, visitor and UTC day, never for a code that is off; an unknown code is 404 (slice b's decisions 1, 3 and 5). Schemas: `promotions.visit` and `promotions.visit-result` (schema and mock 2026-12-15, b1; service 2026-12-15, ticketmesh b2; `/r/{code}` 2026-12-15, b3). Link previews and prefetches send one fixed hash, so together they add at most one visit per code and day (decided by the owner on 2026-12-15: C17 answers where a code leads only by recording a visit).
- **C18, an order with a code:** the order request (C5, `orders.order-from-hold`) gains optional `referralCode` and `expectedTotalCents`, and `paymentToken` becomes optional for a total of 0 (otherwise 422 `payment_required`). The order (C6) gains optional `subtotalCents`, `discountCents` and `referral: {code, label}`; `totalCents` stays the amount to pay. `POST /v1/orders/quote` with `{holdId, referralCode?}` answers the same price without reserving anything (`orders.quote`), and an order whose `expectedTotalCents` differs is refused with 409 `price_changed` and the new quote (`error.price-changed`). A code that is unknown, off or another event's is ignored, never an error, so a stale cookie never blocks a sale (slice c's decisions 1–7 in [tasks/plan-referrals.md](tasks/plan-referrals.md)).
- **C19, results per code:** `GET /v1/business/events/{id}/referrals/results` (`promotions.referral-results`): every code of the event, on and off, the newest first, with its visits, paid orders, tickets and `discountCents`, and a total row; not paged, since an event holds at most 100 codes (the 101st create is 409 `too_many_codes`, on C16). Counted from `orders.order.paid` events, each order once, so a payment shows a few seconds later (slice d's decisions 1–6 in [tasks/plan-referrals.md](tasks/plan-referrals.md)).

## Decisions (proposed 2026-12-14; all nine confirmed by the owner on 2026-12-14)

1. **The link is `/r/{code}` on TicketStudio, scoped to one event,** for example `https://ticketstudio.app/r/ANA-RADIO`. The BFF looks the code up, records the visit (C17), stores the code in an httpOnly cookie for that event and answers 302 to the event's own address. The event page itself never sees `?ref=`, so it stays one cached page for everyone (F4's decision 6) and its canonical address does not change. Alternative: `?ref=CODE` on the event page, simpler but each code then becomes its own cache entry and the visit cannot be counted from a cached page.
2. **Attribution: the last link opened wins, for 7 days, per event.** The cookie holds `{eventId: code}` pairs. (It was to be signed, so a buyer could not write a code they were never given into it; the owner dropped the signature on 2026-12-15, slice b's decision 2, since opening `/r/{code}` does the same.) A visit counts once per visitor and day (a hash of the cookie id, never the IP). Alternative: first link wins, or 30 days.
3. **Fixed discounts are per ticket, percentages on the whole order.** A fixed 5.00 off on three tickets of 20.00 gives 45.00; 50% gives 30.00. Every line floors at 0, so a fixed discount larger than a price makes that ticket free, never a credit. ticketmesh's plan says "blocks × quantity − discount" without saying which; this decision settles it in both repos.
4. **A code's discount is frozen once used.** Its label and on/off can change; its discount cannot after the first order, so the results never mix two prices. To change a discount, the business creates another code.
5. **Optional cap per code, in tickets.** Because 100% makes free tickets, a leaked code could empty an event. A code can carry a maximum number of discounted tickets; past it, the link still attributes but no longer discounts, and checkout says so. Default: no cap, as R6 says.
6. **Free orders skip payments in ticketmesh,** as its phase 15 says: an order of 0 confirms its hold and is published as `orders.order.paid` with amount 0. TicketStudio's checkout shows "Get tickets" with no card list when the hold's total after the code is 0, and the order page goes straight to "Paid".
7. **No code typed by hand in v1.** Only links carry codes, so a buyer cannot guess one at checkout. A code field at checkout is a later choice.
8. **The `promotions` service's language is ticketmesh's ADR,** not this spec's. TicketStudio only needs C16–C19.
9. **Budgets stay** (all of them raised since, by the owner on 2026-12-16, desktop pass M1; see SPEC-studio and SPEC-storefront): checkout ≤ 60 KB (57.7 before slice c, 58.9 after c4; the order page 55.4 of 60), the event Studio page ≤ 65 KB (62.7), the event page ≤ 64 KB with nothing added to it (64.5 since a4, 2026-12-15: the new route's entry in the route table; the referral codes page ≤ 63 KB, both raised by the owner; the codes page ≤ 65 KB since 2026-12-16, the desktop pass's Studio row). The Referrals section may load on demand if it does not fit.

## Commands

The same as [SPEC.md](SPEC.md); no new ones.

## Project structure (additions)

```
src/routes/r/[code]/+page.server.ts        the link: visit, cookies, 302, the designed 404 (decision 1)
src/lib/server/referral-link.ts            the cookies, previewers, the /r limit, what each case answers
src/routes/studio/events/[id]/referrals/   create, stop, results (F1, F2, F6)
src/mocks/                                 C16–C19 in the mock, with its tests
```

## Testing strategy

- Server unit tests: the cookie (7 days, last wins, per event, at most 20 events), the link route (unknown code, code off, rate limit).
- The mock prices orders with codes exactly as decision 3 says, tested against ticketmesh's examples.
- e2e on both stacks: a link discounts an order and shows in the Studio's results; a 100% code gives a paid, free ticket with no card; a stopped code gives no discount; without JavaScript every form still works; axe at 0.
- ticketmesh: unit tests of the price with every discount kind, an integration test that a paid order counts once per code, and its e2e.

## Boundaries

- Always: the price and the discount come from ticketmesh, never computed in the browser; the event page stays cacheable.
- Ask first: a new dependency, a contract change beyond C16–C19, a budget change.
- Never: put the code or the buyer's identity in an analytics URL; trust the referral cookie for anything but naming a code, which ticketmesh checks (the cookie is not signed since slice b's decision 2).

## Order of work (vertical slices)

1. **(a) Codes in the Studio:** C16 in ticketmesh's `promotions` and the mock; create, list, stop; the link with the share component.
2. **(b) The link:** C17, `/r/{code}`, the cookie, visits counted.
3. **(c) The discount:** C18 in `orders`, checkout and the order page with the discount line; free orders end to end.
4. **(d) Results:** C19 from paid orders, the Studio's results table.

Each slice ends in a checkpoint on both stacks, as in F4.

## Risks

| Risk                                                   | Mitigation                                                                                                 |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| A leaked 100% code empties an event                    | Decision 5's cap, turning a code off (F2), and the event's purchase limit still applies to every hold.     |
| A cookie set on one device does not follow the buyer   | Accepted: attribution is per browser. The link still works when opened again on the other device.          |
| The checkout's discount and the order's total disagree | Both come from ticketmesh: checkout asks for a priced preview with the code, the order freezes the same.   |
| A new service adds a hop to every order                | `orders` reads the code from `promotions` once per order with a deadline; on timeout it prices without it. |

## Open questions for the owner

1. (Answered 2026-12-14: all nine decisions as proposed, so the attribution window is 7 days.)
2. Should a business be able to create codes before the event is published (on a draft)?
