# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Leer en español](README.es.md)

TicketStudio is the web product on top of ticketmesh, a ticketing backend that never sells a seat twice, for small and medium events. Its goal is to be the fastest way to create an event and to buy a ticket. One SvelteKit app has three areas:

- **Box office:** buyers find events near them, pick seats or standing tickets, hold them with a countdown, pay, and watch the outcome arrive in real time.
- **Studio:** businesses create events and venue layouts from blocks (seated sections and standing zones), publish, share them, hand out referral links, and follow their sales.
- **Admin:** operators create business accounts, control events (back to draft, cancel with refunds) and see revenue and reports.

It is a portfolio and learning project, built phase by phase. Only measured numbers are claimed: see [docs/verified-facts.md](docs/verified-facts.md).

> **Status:** phase F6, the admin console, was done on 2026-12-23 with ticketmesh's phases 13 and 16. An admin lands on `/admin`, in the Studio's shell with its own sections:
>
> - **Businesses:** every business, the newest first, beside the form that creates one with its first member (C20).
> - **Events:** any event by status, name or business (C21). An admin unpublishes one with a reason, which makes its public page a 404 while paid orders still name it (C22), or cancels it for good with a reason and its name typed in. Every paid order is then refunded once, and a buyer with the order open sees how much and why with no reload (C23, C25).
> - **Reports:** revenue by day or by business over up to 366 days, and the same as CSV (C26). A business sees how each of its events sells, per block and in total, with discounts and refunds apart.
> - **Problems:** refunds that did not finish or failed at the provider, messages a service gave up on, which an admin sends again with a reason, and every card refused in the last 7 days (C26).
> - **Audit log:** what admins did, in three lists: events, businesses and retries (C24).
>
> Every form works without JavaScript. Every e2e passed on both stacks at its last checkpoint, 235 against the mock and 229 against ticketmesh, with axe at 0 and every budget met; a sale reaches the numbers in 768 ms at p95, of a 5 s target ([verified facts](docs/verified-facts.md)).
>
> **Now: phase F7, real payments,** with ticketmesh's phase 17. Slices (a), (b) and (c) were done on 2026-12-23. Pay leaves for the payment provider's own page (a sample one: no real payment is made) and the buyer comes back to an order that turns "Paid" by itself, with or without JavaScript. Leaving that page keeps the seats and the order, with the time left and "Continue to payment", also from My tickets. No card is ever typed here. Against ticketmesh, Pay → the payment page took 863 ms at p95 (target 2 s) and approve → "Paid" 721 ms (target 1.5 s); 232 tests passed there, with axe at 0 and every budget met ([verified facts](docs/verified-facts.md)). The provider's messages may repeat, lie or never come, and no buyer is charged without seats or a refund: a payment that lands after the hold ended is refunded and the order says why. The Studio warns about a referral code that leaves a ticket too cheap for a card. "Refunded" means the provider gave the money back: a refund that fails is in the console's Problems, with what to do about it, and a cancelled event closes its open payment pages. The e2e passed on both stacks, 241 tests on the mock and 236 against ticketmesh. It has not run against Stripe yet: that is slice (d), next.

> **Before it:** phase F5, referral links with discounts, was done on 2026-12-16 with ticketmesh's phase 15. A business makes referral codes on a published event's Studio page, suggested from who they are for ("Radio Sur" → `RADIO-SUR-HKG`) or typed, each with an optional fixed or percentage discount, a ticket cap and its `/r/{code}` link to share. A buyer who opens a link lands on the event's own page, which stays one cached page for everyone: the code waits in an httpOnly cookie for 7 days, and the visit counts once a day per visitor, a random id, never an IP. At checkout ticketmesh prices the order with the code: the discount line shows before paying, a 100% code needs no card, and a price that changed meanwhile is shown to confirm, with or without JavaScript. The business then reads each code's visits, paid orders, tickets and discount given, with a total. Every e2e passed on both stacks at the last checkpoint, 168 against ticketmesh with axe at 0 and every budget met ([verified facts](docs/verified-facts.md)). Phase F4, discovery and sharing, was done on 2026-12-14 (see the roadmap).

> **Desktop pass (before F6):** slice (a), the grid and the shell, was done on 2026-12-18. Every page sits on one page grid; the box office has a top bar with a menu (pages, language, theme, the account) and a footer that says its events are sample data. From 1024 px the Studio works like an app: a sidebar with its sections, the language, the theme and the account, a bar and a one-row footer that stay put, and pages that scroll in the column beside the sidebar at its full width. Page changes cross-fade and the menu slides in, in CSS on the motion tokens, and none of it moves under reduced motion. Both stacks' e2e passed, 183 against the mock and 178 against ticketmesh, every budget met ([verified facts](docs/verified-facts.md)). Slice (b), the box office's pages, was done on 2026-12-20: from 1024 px the event page sets the room beside its price and Share, a section leads with its seat map with the pick and the room beside it, checkout and an order put the total and Pay (or the order's links) beside the tickets, and My tickets is a table whose rows open their order; below 1024 px every page is the phone layout it was. The event page's LCP is 0.9 s and the seat tap's INP 60 ms (Lighthouse, mobile); e2e passed on both stacks, 186 against the mock and 180 against ticketmesh. Slice (c), the Studio's pages, was done on 2026-12-21, and with it the desktop pass: from 1024 px the events, venues and referral codes are tables whose rows open their page, an event's Studio page keeps its form at a reading width with its facts and Share in a sticky aside, a referral code is made in a form beside the list, and the block editor and the wizard use the column's width with no field wider than 40rem. The block editor's INP is 32 ms with 2,000 seats; e2e passed on both stacks, 186 against the mock and 180 against ticketmesh, every budget met. Next: F6.
>
> Before that, phase F2, the box office, is done (Checkpoint F2, 2026-12-09): every story passes against the mock and against ticketmesh within its budgets (event page LCP 0.8 s), with axe at 0 in both languages. Phase F3, the Studio, has all five slices built: a business publishes an event from the wizard's review, shares its link from the event's Studio page, edits its name, date and description afterwards, and the event sells on the box office. The scripted 3-minute walkthrough (a new business publishes a two-block event, then a buyer pays for a seat) passes against the mock and against ticketmesh; its times are in verified-facts. Phase F3 closed with its checkpoint on 2026-12-11: a session now survives a lost refresh answer on any instance (ticketmesh ADR 0011), and the Studio's refresh and event list (p95 under 20 ms for 50 businesses) and the wizard's prices step (INP 32 ms on 2,000 seats) are measured. Both repos test the same HTTP contract.
>
> A business member can:
>
> - log in to the Studio and stay signed in while working (the session renews itself with ticketmesh's refresh tokens);
> - see the business's events, drafts included, newest first, with the tickets each has left;
> - keep a library of venues, with layouts drawn in a block editor (seated sections with rows, aisles and missing seats, and standing zones) that previews them as a buyer will see them;
> - create an event in a five-step wizard (details, venue and layout, prices, purchase limit, review), copying a venue's layout into the event or building one there; every step also works without JavaScript;
> - leave a draft and come back to it on any device: with JavaScript each step saves itself after a pause, and a draft opens at its first unfinished step;
> - make referral codes for a published event, each with a link to share and an optional discount, and see what each code brought.
>
> Two people editing the same venue or draft never overwrite each other: the second is told it changed elsewhere. A buyer can:
>
> - find what is on sale in their city, or in every city, and change city with or without JavaScript;
> - browse events and open a section;
> - pick seats and standing places across sections, while other buyers' holds show on the map as they happen;
> - hold the pick at once, with a countdown;
> - pay on the payment provider's own page (a sample one: no real payment is made), leave and continue later, and watch the order settle live;
> - find their orders in My tickets;
> - open a promoter's link and land on the event, with the code remembered for it and its discount shown at checkout and on the order.
>
> The plans are in [tasks/plan-storefront.md](tasks/plan-storefront.md) , [tasks/plan-studio.md](tasks/plan-studio.md) and [tasks/plan-discovery.md](tasks/plan-discovery.md); measured results are in [docs/verified-facts.md](docs/verified-facts.md).

## How it fits

```mermaid
flowchart LR
    browser([browser]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · server side is the BFF</sub>]
    kit -->|bearer token from the session cookie| gw[ticketmesh gateway]
    browser -.->|WebSocket: an order with a single-use ticket,<br/>an event's public channel| gw
    gw --> services[auth · catalog · inventory · orders · notifier · promotions]
    kit -.->|address search, Studio only| osm[OpenStreetMap]
    browser -.->|map tiles, venue pages only| osm
```

The browser never holds a token. [docs/architecture.md](docs/architecture.md) draws TicketStudio in C4: its containers and what the edge may cache, the BFF's components, and checkout and the live seat map step by step. The views are also exported as SVG and PNG in [docs/c4](docs/c4).

- **Session:** SvelteKit's server exchanges credentials with ticketmesh auth, keeps the JWT in an httpOnly cookie, and calls the gateway on the user's behalf. That makes it a backend-for-frontend (BFF). It renews the access token with the refresh token before it runs out, spends each refresh token once even when requests arrive together, and recovers when the browser loses a renewal's answer (see [the session](docs/architecture.md)).
- **Live updates:** only WebSockets go straight from the browser to the gateway. An order's status opens with a single-use, 30-second ticket that the server mints. An event's seat map opens the event's public channel, with no ticket: each hold, release or sale shows on every open map at once. While that channel is down, the map reads availability every 5 s.
- **Maps:** a venue's pin is picked on OpenStreetMap. The map (Leaflet) loads only when a business opens it, and only the venue pages allow its tiles in the CSP. The address search goes through the BFF to Nominatim, as its usage policy asks: one call a second, answers cached for a day, searched only when asked. The e2e never calls OpenStreetMap; the mock answers instead.
- **Referral links:** `/r/{code}` is server code only. It asks ticketmesh where the code leads (C17, within 1 s, or the visitor goes home), sets two httpOnly cookies, the visitor's random id (`ts_vid`, a year) and the code per event (`ts_ref`, 7 days), and answers 302 to the event. Link previews and prefetches get the same redirect but no cookies; `/r` takes 30 opens a minute per address.

## Stack

| Concern    | Choice                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Framework  | SvelteKit 3 (Svelte 5 runes), TypeScript strict, Node 24                    |
| Styling    | Tailwind CSS 4, design tokens as CSS variables                              |
| Components | Own design system on Bits UI headless primitives                            |
| i18n       | Paraglide, English and Spanish; the URL carries the language (`/`, `/es/…`) |
| Tests      | Vitest (node and browser mode), Playwright                                  |
| Hosting    | Vercel (adapter-vercel)                                                     |
| Maps       | Leaflet 1.9 on OpenStreetMap tiles, on demand; Nominatim for addresses      |

Dependencies are installed with a 14-day cutoff (`npm install --before=…`) and pinned by the lockfile, so a freshly published version never enters the build. The reasons for every choice are in [SPEC.md](SPEC.md).

## Getting started

```bash
nvm use                               # Node 24, from .nvmrc
npm ci
git config core.hooksPath .githooks   # rejects non-conventional commit messages
npm run dev                           # http://localhost:5173
```

The app talks to the ticketmesh gateway (`make up` in the ticketmesh repo serves it on `http://localhost:8080`). Without it, `MOCK_GATEWAY=1 npm run dev` serves the same API from in-process mocks (MSW), including a mock notifier WebSocket on port 4175 and a sample payment page on 4179 (against a real gateway, `PAYMENTS_ORIGIN` names the provider's origin, ticketmesh's local stand-in on `http://localhost:8090` by default); `npm run seed:sample` creates the sample events on a real gateway, and `npm run seed:business` creates a business and its first member there (through the admin endpoint) and prints the member's login, the way into the Studio; on the mock, `organizer@sample.test` is already the sample business's member, and the business already has one venue, "Sample theatre". `E2E_GATEWAY=real npx playwright test` runs the e2e against ticketmesh; it needs no seeding and no fresh volumes, because each run creates and publishes its own copy of the sample event, and a business of its own (`tests/global-setup.ts`).

| Command                      | What it does                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`                | Dev server                                                                       |
| `npm run check`              | Compiles the messages, then svelte-check and TypeScript                          |
| `npm run lint`               | Prettier and ESLint                                                              |
| `npm run test:unit -- --run` | Vitest: unit tests (node) and component tests (browser)                          |
| `npm run test:e2e`           | Playwright against the production build (`npx playwright install chromium` once) |
| `npm run build`              | Production build for Vercel                                                      |

## Roadmap

Each frontend phase lands with the ticketmesh phase it needs, and the whole system runs locally while both grow ([SPEC.md](SPEC.md#build-order-frontend-and-backend-together)).

| Phase | What it delivers                                                                                                                           | ticketmesh phase               | Status                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1    | Design system (✅ tokens, components, Storybook) and platform (shell, session, gateway client, guards)                                     | existing auth                  | ✅ done                                                                                                                                                                                                                                                                                                                                                                                                     |
| F2    | Box office: event page, seats and standing zones, hold, checkout, live status, my orders                                                   | B12 venues and mixed inventory | ✅ done                                                                                                                                                                                                                                                                                                                                                                                                     |
| F3    | Studio: event wizard, venue block editor, prices and purchase limits, publish                                                              | B11 roles · B12                | ✅ done (Checkpoint F3, 2026-12-11): slice (a) (business accounts, sessions that renew, the Studio door); slice (b) done (the Studio lists my business's events); slice (c) done (the venue library and its block editor); slice (d) done (the event wizard, drafts that save themselves and resume); slice (e) done (publish, the event's Studio page with its link and details, the 3-minute walkthrough) |
| F4    | Discovery and sharing: by city and near me, public pages with social previews                                                              | B14 discovery                  | ✅ done (2026-12-14): lists by city (LCP 0.8 s), a pin on venues and events, near me, Share and the event's own preview image                                                                                                                                                                                                                                                                               |
| F5    | Referral links with discounts                                                                                                              | B15 referrals                  | ✅ done (2026-12-16): codes in the Studio, the `/r/{code}` link, the discount at checkout with free orders, results per code                                                                                                                                                                                                                                                                                |
| D     | Desktop pass: a page grid, the top bar, menu and footer, the Studio as an app with a sidebar, motion, then every page laid out for desktop | —                              | ✅ done (2026-12-21): slice (a) the grid and the shell, (b) the box office's pages, (c) the Studio's pages                                                                                                                                                                                                                                                                                                  |
| F6    | Admin: business accounts, unpublish and cancel, revenue and reports                                                                        | B13 lifecycle · B16 reporting  | ✅ done (2026-12-23): slice (a) the console and its businesses, (b) events, unpublish and the audit log, (c) cancel with refunds, (d) reports, problems and a business's sales                                                                                                                                                                                                                              |
| F7    | Real payments: hosted payment step                                                                                                         | B17 payment gateway            | 🚧 slices (a), (b) and (c) done 2026-12-23: pay on the provider's page and come back, whatever its webhook or its refunds do; (d) Stripe itself, next                                                                                                                                                                                                                                                       |
| F8    | Give a ticket: a buyer hands a paid ticket to another account                                                                              | B19 tickets and transfer       | 🗓 planned                                                                                                                                                                                                                                                                                                                                                                                                   |

## Documentation

- [SPEC.md](SPEC.md): objective, stack, capability map, backend contract and gaps, design principles, testing strategy
- [tasks/plan.md](tasks/plan.md): the phase 1 plan, task by task, with acceptance criteria
- [SPEC-storefront.md](SPEC-storefront.md) and [tasks/plan-storefront.md](tasks/plan-storefront.md): phase F2, its screens, the backend contract (C1–C7) and the slices (a)–(g)
- [SPEC-discovery.md](SPEC-discovery.md) and [tasks/plan-discovery.md](tasks/plan-discovery.md): phase F4, discovery and sharing (lists by city, near me, a pin on venues, previews and share), its contract with ticketmesh B14 (C12–C15) and its slices.
- [SPEC-referrals.md](SPEC-referrals.md) and [tasks/plan-referrals.md](tasks/plan-referrals.md): phase F5, referral links with discounts, its contract with ticketmesh B15 (C16–C19) and its slices.
- [SPEC-studio.md](SPEC-studio.md) and [tasks/plan-studio.md](tasks/plan-studio.md): phase F3, the Studio, its contract with ticketmesh B11 and B12 (C8–C11) and the slices (a)–(e)
- [tasks/plan-desktop.md](tasks/plan-desktop.md): the desktop pass, before F6: its decisions (the grid, the shell, the Studio's sidebar, motion and the budgets for it) and slices (a)–(c)
- [SPEC-admin.md](SPEC-admin.md) and [tasks/plan-admin.md](tasks/plan-admin.md): phase F6, the admin console (businesses, unpublish, cancel with refunds, the audit log, reports), its contract with ticketmesh B13 and B16 (C20–C26) and its slices
- [SPEC-payments.md](SPEC-payments.md) and [tasks/plan-payments.md](tasks/plan-payments.md): phase F7, real payments in test mode, on the provider's own page, with ticketmesh B17 (C27–C28)
- [contracts/http](contracts/http): the HTTP and WebSocket contract TicketStudio reads from ticketmesh, as JSON Schema with an example each. They are exported from the zod schemas by `npm run contracts:export`; a test fails when they drift, and the mock is checked against them.
- [docs/architecture.md](docs/architecture.md): C4 views (containers, the BFF, checkout, the live seat map) and the edge-cache rules
- [ticketmesh's docs/observability.md](https://github.com/listerineh/ticketmesh/blob/main/docs/observability.md): follow a request from this app through the backend: the gateway's `X-Trace-Id`, the trace in Jaeger, the Grafana dashboards
- [docs/verified-facts.md](docs/verified-facts.md): every measured number (bundle sizes, LCP, INP, hold latency) and the bugs each checkpoint found

## License

MIT
