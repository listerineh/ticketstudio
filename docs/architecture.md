# TicketStudio — architecture

TicketStudio is the web product on [ticketmesh](https://github.com/listerineh/ticketmesh)'s API. This file draws TicketStudio's side in the [C4 model](https://c4model.com/): its containers (level 2), the components of its server, which is the BFF (level 3), and two dynamic views. The system context and ticketmesh's own containers are drawn once, in [ticketmesh's architecture](https://github.com/listerineh/ticketmesh/blob/main/docs/architecture.md#architecture-in-c4), and are not copied here.

In every view, a solid arrow is a call the caller waits for, and a dotted arrow is asynchronous or optional. Each arrow names its protocol.

Each view is also exported to [`docs/c4/`](c4/) as SVG and PNG, beside its Mermaid source (`.mmd`), for slides and documents:

| View                           | Source                           | SVG                              | PNG                              |
| ------------------------------ | -------------------------------- | -------------------------------- | -------------------------------- |
| Level 2: containers            | [mmd](c4/01-containers.mmd)      | [svg](c4/01-containers.svg)      | [png](c4/01-containers.png)      |
| Level 3: the BFF               | [mmd](c4/02-bff-components.mmd)  | [svg](c4/02-bff-components.svg)  | [png](c4/02-bff-components.png)  |
| Dynamic: checkout              | [mmd](c4/03-checkout.mmd)        | [svg](c4/03-checkout.svg)        | [png](c4/03-checkout.png)        |
| Dynamic: the live seat map     | [mmd](c4/04-live-seat-map.mmd)   | [svg](c4/04-live-seat-map.svg)   | [png](c4/04-live-seat-map.png)   |
| Dynamic: a session that renews | [mmd](c4/05-session-renewal.mmd) | [svg](c4/05-session-renewal.svg) | [png](c4/05-session-renewal.png) |

The `.mmd` sources match this file as of 2026-12-23 (F7 task a5: the provider's page, C27, in the containers and checkout views; F6 tasks d5 to d7: a business's Sales and the console's Reports and Problems, C26, and the audit log's three lists, C24, in the BFF's view; F6 tasks c5 and c6: Cancel and its refunds, C23, and the buyer's side, C25, in the BFF's view; F6 slice b: the console's events, C21, C22 and C24, and the Studio for members only in the BFF's view; F6 slice a: the admin in the containers view, `/admin` and C20 in the BFF's view; F4 slice b: OpenStreetMap in the containers view; the geocode route and the geocoder in the BFF's view; slice d: the `og.png` route and Share in the BFF's view; F5 slice c: the quote in the BFF's view and the checkout view; F5 slice d: the results page in the BFF's view; the containers', the BFF's and checkout's exports are not yet redrawn). The containers and BFF views were exported again with Mermaid 11 on 2026-12-14 (owner); the other exports date from 2026-12-11. The diagrams in this file are the source of truth, so an edit to one must also update its `.mmd` and be exported again (for example with `npx @mermaid-js/mermaid-cli -i docs/c4/<view>.mmd -o docs/c4/<view>.svg`, and `-s 3` for the PNG).

## Level 2: containers

```mermaid
flowchart TB
    buyer(["<b>Buyer</b><br/><sub>[Person]</sub>"])
    member(["<b>Business member</b><br/><sub>[Person]</sub>"])
    admin(["<b>Admin</b><br/><sub>[Person]</sub>"])

    subgraph ts["TicketStudio [Software system]"]
        client["<b>Browser app</b><br/><sub>[Container: Svelte 5, in the browser]<br/>box office: seat map, pick, hold bar,<br/>countdown, live map, order status;<br/>Studio: block editor, event wizard,<br/>venue pin picker (Leaflet, on demand);<br/>the admin console</sub>"]
        edge["<b>Edge cache</b><br/><sub>[Container: Vercel CDN]<br/>anonymous event pages, 60 s;<br/>static assets</sub>"]
        bff["<b>SvelteKit server, the BFF</b><br/><sub>[Container: Node 24, adapter-vercel]<br/>pages, form actions, session cookie,<br/>CSP, the only caller of the gateway<br/>and of Nominatim</sub>"]
        subgraph mock["mock, MOCK_GATEWAY=1 only"]
            msw["<b>Mock gateway</b><br/><sub>[Container: MSW, in the BFF's process]<br/>the same contract, sample data;<br/>a few places for the address search</sub>"]
            mockws["<b>Mock notifier</b><br/><sub>[Container: ws server, port 4175]<br/>order status, event channels</sub>"]
            mockpay["<b>Mock payment page</b><br/><sub>[Container: Node http server, port 4179]<br/>stands in for the provider's page (C27)</sub>"]
        end
    end

    tm["<b>ticketmesh gateway</b><br/><sub>[Software system]<br/>see ticketmesh's level 2</sub>"]
    osm["<b>OpenStreetMap</b><br/><sub>[External system]<br/>map tiles; Nominatim's address search</sub>"]
    psp["<b>Payment provider's page</b><br/><sub>[External; ticketmesh's psp-sandbox locally]<br/>takes the payment and sends the buyer back</sub>"]

    buyer -->|uses| client
    member -->|uses| client
    admin -->|uses| client
    client -->|HTTPS: pages, form actions, fetch| edge
    edge -->|HTTPS, on a miss or never cached| bff
    bff -->|HTTPS, JSON, bearer token from the cookie| tm
    client -.->|WebSocket: an order with a single-use ticket,<br/>an event's public channel| tm
    client -.->|HTTPS, images: map tiles,<br/>venue pages only, when the map opens| osm
    client -->|HTTPS: sent there by Pay (C27)| psp
    bff -.->|HTTPS, JSON: address search, Studio only,<br/>1 call a second, cached a day| osm
    bff -.->|in process, instead of HTTPS| msw
    client -.->|WebSocket, instead of the gateway's| mockws
    client -.->|HTTP: pay, instead of the provider's page| mockpay
```

The browser never holds a token. The BFF keeps ticketmesh's access token in an httpOnly cookie and calls the gateway for the user. Only WebSockets go from the browser to the gateway directly, and the BFF adds their origin to the page's `connect-src`. The other origin the browser reaches is OpenStreetMap's tile server, for the venue pin picker's map (F4 b3) (Pay also sends the buyer to the payment provider's page, see checkout below): only the Studio's venue pages (`/studio/venues/new` and `/studio/venues/[id]`) add it to `img-src`, and Leaflet loads only when the map is opened. The BFF calls one origin besides the gateway: OpenStreetMap's Nominatim, for the picker's address search (F4 b5), from `/studio/geocode` only. Its usage policy asks for at most one request a second, an identifying User-Agent, answers cached on our side and no autocomplete, so the BFF keeps one call a second per server instance (on Vercel each instance keeps its own; accepted at a portfolio's traffic), caches answers for a day, and the picker searches only on a button or Enter. The e2e never calls it: the mock answers instead, and the search tests skip against ticketmesh.

**The edge-cache boundary:**

| Response                                                                                      | Cache-Control                                                      | Why                                                                                                                                                                                                                       |
| --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An event page and its section pages, anonymous (`/events/{slug}`, `/events/{slug}/{section}`) | `public, max-age=0, s-maxage=60, stale-while-revalidate=300`       | The same for everyone. Seat states are never in it: the page shows "checking" until the browser reads availability. A cancelled event's page (F6 c6) is cached the same way and says why; its sections redirect to it.    |
| The same pages with a session                                                                 | `private, no-store`                                                | The hold bar and the pick belong to one buyer.                                                                                                                                                                            |
| Availability (`/events/{slug}/availability`)                                                  | `no-store`                                                         | Live data, read by the browser after the page shows.                                                                                                                                                                      |
| Checkout, an order, My tickets (`/checkout/…`, `/orders/…`)                                   | `private, no-store`                                                | One buyer's hold, order and payment state.                                                                                                                                                                                |
| The socket ticket (`/orders/ws-ticket`)                                                       | `no-store`                                                         | A single-use credential, minted on demand by the page's script.                                                                                                                                                           |
| The home page with the city in its URL, anonymous (`/?city=…`)                                | `public, max-age=0, s-maxage=60, stale-while-revalidate=300`       | The same for everyone who opens that link (F4 slice a).                                                                                                                                                                   |
| Near me, anonymous (`/?near=-0.21,-78.49`, with `radius`, `offset`, `city`)                   | `public, max-age=0, s-maxage=60, stale-while-revalidate=300`       | The point is rounded to 2 decimals (about 1 km), so every buyer in a cell shares one list (F4 slice c).                                                                                                                   |
| The home page otherwise: no city or point in the URL, or a session                            | `private, no-store`                                                | The city may come from the buyer's cookie or IP address, and the edge does not key on either.                                                                                                                             |
| An event's share image (`/events/{slug}/og.png?v=…`, F4 d4)                                   | `public, max-age=0, s-maxage=86400, stale-while-revalidate=604800` | Drawn on request; `v` is the event's last change (`updatedAt`), so an edit gets a new URL. The default image answers 404 for an unknown or unpublished event (`s-maxage=60`) and 503, `no-store`, when the gateway fails. |
| The Studio (`/studio/…`)                                                                      | `private, no-store`                                                | One business's events, drafts and venues.                                                                                                                                                                                 |
| Everything else, sign-in included                                                             | no cache header (not cached)                                       |                                                                                                                                                                                                                           |
| Built assets (`/_app/immutable/…`)                                                            | immutable, from the build                                          | Their file names change with their content.                                                                                                                                                                               |

## The shell (desktop pass, slice (a))

The root layout draws the shell for every route: the top bar, the menu and the footer. Their fixed labels come rendered from its server load (`ShellLabels`), so the messages are not in every route's JavaScript; a language switch reloads the page. The menu is an HTML `popover`, so it opens, closes on Esc and moves focus with or without JavaScript. The Studio's layout and the admin console's (F6) add the sidebar through one component, `AreaShell`, each with its own sections, so only those routes pay for it; an account with both roles finds the other area linked from the sidebar's account block, and an admin lands on `/admin` after logging in. The Studio is for business members only (`canUseStudio`, F6 b5): an admin without a business gets the designed 403 there and no link to it. From 1024 px the Studio's window stops scrolling: the bar, the sidebar and a one-row footer stay put and the column scrolls (`.app:has(.studio)` in `src/routes/layout.css`). Everywhere else the window scrolls and the bar is sticky. Motion is CSS on the design tokens (120, 220 and 420 ms, all 0 under `prefers-reduced-motion`): page changes cross-fade through the View Transitions API (`onNavigate` in the root layout), with the bar and the sidebar kept out of the fade, and the menu slides in with `@starting-style`. No animation library. The plan and its decisions: [tasks/plan-desktop.md](../tasks/plan-desktop.md).

### Page layouts (desktop pass, slices (b) and (c))

Three layout classes in `src/routes/layout.css` lay a page out from 1024 px, in CSS only, so a page sends the same HTML at every width and pays no JavaScript for its layout. `.split` is a main column and a 22rem aside that stays in view while the main column scrolls (the event page, checkout, an order). `.picker` is a section's page: the seat map on the left, and on the right, in this order, the pick with Hold, the price and the limit, and the room (Hold has to be in the first screen). `.table` is a list as a table (My tickets): the same rows are also rendered as the phone's cards, and CSS shows one. Below 1024 px each class is one column. The Studio (slice (c)) uses the same three: its lists (events, venues, referral codes) are `.table`s whose name is the row's link and the whole row its target; an event's Studio page and the referral codes are a `.split`, the aside first in the HTML and moved right with `lg:order-2` so a phone keeps its order; a form keeps a measure of about 40rem at the column's edge, and the block editor and the wizard keep their own columns at the column's width. The plan: [tasks/plan-desktop.md](../tasks/plan-desktop.md).

## Level 3: the BFF

```mermaid
flowchart LR
    client["<b>Browser app</b><br/><sub>[Container]</sub>"]

    subgraph bff["SvelteKit server, the BFF [Container: Node 24]"]
        hooks["<b>hooks</b><br/><sub>[Component]<br/>security headers and CSP, session,<br/>theme, language, guard</sub>"]

        subgraph routes["routes [Components]"]
            home["<b>/</b><br/><sub>events on sale in one city (C12),<br/>the cities on sale (C13); the city from<br/>the URL, the ts_city cookie or the IP city;<br/>near me: events near a rounded point (C14)</sub>"]
            authr["<b>/auth</b><br/><sub>login, register, logout</sub>"]
            event["<b>/events/{slug}</b><br/><sub>layout: show, plan, hold bar, Share;<br/>/{section}: hold, release</sub>"]
            og["<b>/events/{slug}/og.png</b><br/><sub>the event's preview image (F4 d4):<br/>satori and resvg, a day at the edge</sub>"]
            avail["<b>/events/{slug}/availability</b><br/><sub>C2 proxy, no-store</sub>"]
            checkout["<b>/checkout/{holdId}</b><br/><sub>quote with the code, pay</sub>"]
            orders["<b>/orders, /orders/{id}</b><br/><sub>My tickets, one order, live<br/>until its show or its refund (C25)</sub>"]
            ticket["<b>/orders/ws-ticket</b><br/><sub>single-use socket ticket</sub>"]
            studio["<b>/studio</b><br/><sub>business members only (phase F3; F6 b5):<br/>my business's events (C11), tickets left (C2);<br/>/studio/venues: venues and layouts in the block editor (C10);<br/>/studio/events/new and …/edit/{step}: the event wizard (C11 drafts),<br/>saved after a pause; /studio/events/{id} resumes a draft;<br/>a venue's pin, copied onto an event with its layout (F4);<br/>/studio/events/{id}/referrals: the event's referral codes (C16, F5);<br/>…/referrals/results: what each code brought (C19);<br/>…/sales: sold and revenue per block (C26, F6)</sub>"]
            adminr["<b>/admin</b><br/><sub>admins only (phase F6): every business,<br/>the newest first (C20), and a new one<br/>with its first member (C8);<br/>/admin/events: every event (C21);<br/>/admin/events/{id}: one event, its history (C24),<br/>Unpublish (C22), Cancel and its refunds (C23);<br/>/admin/audit: what admins did, to events,<br/>businesses and messages (C24);<br/>/admin/reports: revenue by day or business,<br/>and its CSV (C26);<br/>/admin/problems: refunds and messages that<br/>failed, and their retry (C26)</sub>"]
            geocode["<b>/studio/geocode</b><br/><sub>the pin picker's address search,<br/>private, no-store (F4 b5)</sub>"]
            theme["<b>/theme</b><br/><sub>theme cookie</sub>"]
            city["<b>/city</b><br/><sub>the city picker's form:<br/>ts_city cookie, back to ?city=</sub>"]
            refl["<b>/r/{code}</b><br/><sub>a referral link (C17, F5): the visit,<br/>ts_vid and ts_ref cookies, 302 to the event;<br/>30 a minute per address, private, no-store</sub>"]
        end

        gateway["<b>gateway client</b><br/><sub>[Component: gateway.ts]<br/>every ticketmesh call, zod-checked,<br/>typed Result, deadlines</sub>"]
        session["<b>session</b><br/><sub>[Component: session.ts, refresh.ts]<br/>httpOnly cookies, claims for the UI,<br/>one refresh per token, shared;<br/>a lost answer's successor, 30 s</sub>"]
        guards["<b>guards</b><br/><sub>[Component]<br/>who may use which area</sub>"]
        holdkey["<b>hold key</b><br/><sub>[Component]<br/>Idempotency-Key derived from<br/>buyer, event, pick, attempt</sub>"]
        notifier["<b>notifier URL</b><br/><sub>[Component]<br/>socket origin and URLs,<br/>connect-src</sub>"]
        geocoder["<b>geocoder</b><br/><sub>[Component: geocode.ts]<br/>Nominatim: 1 call a second per instance,<br/>a day's cache, TicketStudio's User-Agent</sub>"]
        schemas["<b>schemas</b><br/><sub>[Component: api/schemas.ts]<br/>the HTTP contract, C1 to C9,<br/>C10 venues, C11's list,<br/>C12 by city and C13 cities,<br/>C20 businesses</sub>"]
    end

    tm["<b>ticketmesh gateway</b><br/><sub>[Software system]</sub>"]
    osm["<b>OpenStreetMap's Nominatim</b><br/><sub>[External system]</sub>"]

    client -->|HTTPS| hooks
    hooks --> session & guards & notifier
    hooks --> routes
    home & authr & event & og & avail & checkout & orders & ticket & studio & adminr & refl --> gateway
    event --> holdkey
    event & ticket --> notifier
    gateway --> schemas
    gateway -->|HTTPS, JSON| tm
    geocode --> geocoder
    geocoder -->|HTTPS, JSON| osm
```

`gateway-instance.ts` and `notifier-instance.ts` pick the real gateway or the mock for the current request. Browser-side, `LiveAvailability` with `followAvailability` (the live map) and `followOrder` (an order's status while it is paid for or refunded, and a paid one until the show, since its event may be cancelled) open the sockets the BFF names.

## Dynamic view: a session that renews (C9)

The access token lasts 15 minutes; the refresh token, 30 days. Before each request the hook looks at the access token: gone, or under a minute left, it trades the refresh token once. Requests that arrive together share that one trade, because ticketmesh answers a token spent twice within 5 s with the same pair; later, it answers the same successor only while that successor is unused, and otherwise revokes the family. A trade's answer can also be lost: the browser drops the response of a request from a page it is leaving, so the rotated cookie never arrives and the browser comes back later with the spent token. For 30 seconds the server remembers which token replaced each one it spent, and trades the newest instead, which ticketmesh has not seen spent (found by the lapse e2e on 2026-12-10). It keeps that in the process's memory, so on several instances it helps only when the browser's next request reaches the same one; since 2026-12-11 ticketmesh applies the same rule itself ([its ADR 0011](https://github.com/listerineh/ticketmesh/blob/main/docs/adr/0011-a-lost-refresh-answer.md)): a spent token whose successor has never been used gets that successor again, from any instance. The BFF's memory now only saves a round trip.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant H as hooks + session
    participant A as ticketmesh auth
    B->>H: GET /studio (ts_refresh, ts_session gone or about to expire)
    H->>A: POST /v1/auth/refresh (one trade per token, shared)
    alt refresh token valid
        A-->>H: new access + refresh token
        H-->>B: page, with both cookies set again
    else refused (spent late, revoked, expired)
        A-->>H: 401 invalid_refresh
        H-->>B: both cookies deleted, then the guard sends the visitor to log in
    else gateway down
        H-->>B: the access token is kept while it lasts
    end
```

## Dynamic view: checkout

A signed-in buyer with a hold presses Pay, pays on the provider's own page and comes back to an order that says "Paid" without a reload (S5, S6, C27). TicketStudio never sees a card. Since F5 slice (c) checkout shows the price ticketmesh sets: with a code a referral link left for the event, the BFF asks `orders` for a quote and the order carries the total the page showed, so a buyer is never charged another (C18). TicketStudio never computes a price; `src/lib/server/checkout-price.ts` only reads the cookie, builds the order and reads a `price_changed` refusal.

```mermaid
sequenceDiagram
    autonumber
    actor B as Browser app
    participant S as BFF
    participant G as ticketmesh gateway
    participant P as Provider's payment page

    B->>S: GET /checkout/{holdId}
    S->>G: GET /v1/inventory/holds/{id}
    opt a link left a code for this event (ts_ref)
        S->>G: POST /v1/orders/quote {holdId, referralCode}
        G->>S: subtotal, discount, total (orders asks promotions)
    end
    S->>B: checkout: the price lines, the total to pay
    B->>S: POST /checkout/{holdId}?/pay (form action, with the total shown)
    S->>G: POST /v1/orders {holdId, checkout: {returnUrl, locale}, referralCode,<br/>expectedTotalCents}, Idempotency-Key from buyer, hold, page, attempt
    alt the price is the one shown
        G->>S: 201 awaiting_payment (a total of 0: paid at once, straight to the order)
    else the code was turned off or ran out meanwhile
        G->>S: 409 price_changed, the new quote
        S->>B: checkout again: the new total to confirm
    end
    loop every 100 ms, up to 3 s
        S->>G: GET /v1/orders/{id}
        G->>S: payment.url once the page is ready
    end
    alt the link is on PAYMENTS_ORIGIN
        S->>B: 303 to the provider's page
        B->>P: approve, refuse, or leave
        P->>B: 303 to /orders/{id}?payment=done (a hint, never a proof)
    else no link in time, or one to another origin (logged, never followed)
        S->>B: 303 to /orders/{id}
    end
    B->>S: GET /orders/{id}
    S->>G: GET /v1/orders/{id}
    G->>S: 200 awaiting_payment
    S->>B: the order page, private, no-store
    B->>S: POST /orders/ws-ticket (fetch)
    S->>G: POST /v1/notifications/ws-ticket
    G->>S: single-use ticket, 30 s
    S->>B: the socket URL, no-store
    B->>G: GET /v1/notifications/ws?ticket=…, WebSocket
    G-->>B: {type: paid}
    B->>B: "Paid", without a reload
    Note over B,S: No ticket, or the socket fails: the page reads the order every 3 s instead.
```

The same form sent twice carries the same Idempotency-Key, so ticketmesh answers with the order it already has, and a buyer is never charged twice. A quote that does not answer in time leaves checkout with the hold's own price; if ticketmesh then prices the code after all, the order is refused with the new price to confirm, never charged silently.

What the provider's page adds (F7 slice a, `src/lib/server/payment-link.ts`):

- **One origin.** A buyer is sent only to `PAYMENTS_ORIGIN` (the mock's page with `MOCK_GATEWAY`). A link to any other origin is not followed: the order's page takes over and an error is logged without the link, since whoever holds it can pay.
- **The CSP.** Browsers apply `form-action` to the redirect after a form post, so checkout, and no other page, adds that origin to it. It matters without JavaScript, when Pay is a native post; with it, Pay is a `fetch` and the browser then navigates.
- **Leaving is not losing.** An order that waits for its buyer shows the time left on the hold and "Continue to payment". My tickets marks it "Payment pending", and Pay on its hold goes to that order. A second Pay on the same hold does too (409 `order_in_progress`).
- **Coming back proves nothing.** `?payment=done` only changes the words from "waiting for your payment" to "paying"; "Paid" comes from the order.
- **A cancelled event closes its payment pages.** An order that was waiting turns by itself to "Event cancelled" and "You were not charged". A paid one says its refund is on its way until the provider has made it. If the money comes back, the buyer's order does not change: Problems lists the refund until a person makes it again in the provider's dashboard.
- **A lost webhook is not the page's problem.** The page follows the order, not the payment: ticketmesh asks the provider when no webhook came, and the order turns to "Paid" with nothing pressed or reloaded ([how a payment ends](https://github.com/listerineh/ticketmesh/blob/main/docs/architecture.md#how-a-payment-on-the-providers-page-ends)).
- **Paid too late is refunded, and says why** (slice b, b4). If the money arrives when the seats are no longer the buyer's (the hold ran out, or they gave the seats back), ticketmesh refunds it with the cause `hold_lapsed`, and the order names the reason and the amount.
- **A code can make a ticket too cheap to charge.** The provider takes nothing under $0.50, so the Studio warns on a referral code's row when it leaves one ticket at 1 to 49 cents, and at which prices (`src/lib/server/small-charge.ts`). The sentence is written on the server, as that page is at its JavaScript budget. It warns and does not block: two tickets together may pass the minimum.
- **Nothing pushes "your page is ready"**, so an order without its link asks every 3 s. Without JavaScript the page reloads itself every 3 s until there is something to do.

## Dynamic view: a cancelled event reaches its buyers

An admin cancels an event while a buyer has a paid order open (C23 and C25, F6 slice c).

```mermaid
sequenceDiagram
    autonumber
    actor A as Admin's browser
    participant S as BFF
    participant G as ticketmesh gateway
    actor B as Buyer's browser

    Note over B,G: The order's page keeps the socket it opened while paying, until the show starts
    A->>S: POST /admin/events/{id}/cancel (reason, the event's name)
    S->>S: the name typed is the event's
    S->>G: POST /v1/admin/events/{id}/cancel {reason}
    G->>S: 200, the event cancelled
    S->>A: 303 to the event's console page
    loop every 2 s while visible, until none is in progress
        A->>S: GET /admin/events/{id}/refunds
        S->>G: GET /v1/admin/events/{id}/refunds
        G->>S: orders, refunded, in progress
        S->>A: the counts
    end
    G-->>B: {type: refunded, refund: {cause, message}}
    B->>B: "Event cancelled, refunded" with the reason, no reload
    Note over B,S: No socket: the page reads the order every 30 s while paid, every 3 s while refunding.
```

The event's public page says it was cancelled and why, in text from the server. A copy cached at the edge can show it on sale for its 60 s and one revalidation, but sells nothing: availability and holds are never cached.

## Dynamic view: the live seat map

Two buyers on one section: buyer A's hold shows on buyer B's map as it happens (C2 and C3, slice f).

```mermaid
sequenceDiagram
    autonumber
    actor B as Buyer B's browser
    participant E as Edge cache
    participant S as BFF
    participant G as ticketmesh gateway
    actor A as Buyer A

    B->>E: GET /events/{slug}/{section}
    E->>B: the page, from the cache, with seats "checking"<br/>and the channel URL in its data
    B->>S: GET /events/{slug}/availability (fetch)
    S->>G: GET /v1/inventory/events/{id}/availability
    G->>S: states and seq
    S->>B: states and seq, no-store
    B->>G: GET /v1/notifications/events/{id}/ws, WebSocket, anonymous
    G-->>B: ready
    B->>S: availability again (now that the channel listens)
    S->>B: states and seq n
    A->>S: hold a seat (form action)
    S->>G: POST /v1/inventory/holds
    G-->>B: {type: availability, seq n+1, the seat held}
    B->>B: the seat shows held
    Note over B,G: A later seq waits up to 500 ms for the missing one, then availability is read again.<br/>The channel down: availability every 5 s while the page is visible, and a new socket after 1, 2, 5, 10, then every 30 s.
```

Measured on ticketmesh: from A's hold to B's map, p95 18 ms over 20 holds ([verified facts](verified-facts.md)).
