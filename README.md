# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Leer en español](README.es.md)

TicketStudio is the web product on top of ticketmesh, a ticketing backend that never sells a seat twice, for small and medium events. Its goal is to be the fastest way to create an event and to buy a ticket. One SvelteKit app has three areas:

- **Box office:** buyers find events near them, pick seats or standing tickets, hold them with a countdown, pay, and watch the outcome arrive in real time.
- **Studio:** businesses create events and venue layouts from blocks (seated sections and standing zones), publish, share them, hand out referral links, and follow their sales.
- **Admin:** operators create business accounts, control events (back to draft, cancel with refunds) and see revenue and reports.

It is a portfolio and learning project, built phase by phase. Only measured numbers are claimed: see [docs/verified-facts.md](docs/verified-facts.md).

> **Status:** phase F4, discovery and sharing, has started: its slice (a), lists by city, is built and measured (2026-12-14). The home page lists what is on sale in one city, soonest first, and never an event that started more than 3 hours ago; the city comes from the link, the buyer's last choice or their IP address's city, and a city picker changes it with or without JavaScript. Its LCP is 0.8 s (budget 1.5 s), and ticketmesh answers its reads with a p95 under 6 ms at 200 a second. Slice (b), a pin on venues and events, is built and passed on both stacks (2026-12-14): a business pins a venue by typing its coordinates (without JavaScript), on a map (Leaflet, loaded only when opened, keyboard-operable), with "Use my location" or by searching an address (OpenStreetMap's Nominatim, through the BFF, one call a second); an event copies the pin with the venue's layout. The venue editor loads 74.0 KB of JavaScript (budget 90), the map 40.8 KB more on demand. Slice (c), near me, is built and passed on both stacks (2026-12-14): one tap asks the browser for its position, which leaves the page rounded to about 1 km (`/?near=-0.21,-78.49`), so each cell is cached at the edge; the list comes nearest first with each card's distance ("About 3.2 km away"), widens to 100 km when nothing is within 25, then offers the nearest cities; a refused or missing position keeps the list by city and says why. The home page loads 57.6 KB of JavaScript (budget 60), and ticketmesh answers a near read with a p95 of 4.6 ms ([verified facts](docs/verified-facts.md)). Next: sharing.
>
> Before that, phase F2, the box office, is done (Checkpoint F2, 2026-12-09): every story passes against the mock and against ticketmesh within its budgets (event page LCP 0.8 s), with axe at 0 in both languages. Phase F3, the Studio, has all five slices built: a business publishes an event from the wizard's review, shares its link from the event's Studio page, edits its name, date and description afterwards, and the event sells on the box office. The scripted 3-minute walkthrough (a new business publishes a two-block event, then a buyer pays for a seat) passes against the mock and against ticketmesh; its times are in verified-facts. Phase F3 closed with its checkpoint on 2026-12-11: a session now survives a lost refresh answer on any instance (ticketmesh ADR 0011), and the Studio's refresh and event list (p95 under 20 ms for 50 businesses) and the wizard's prices step (INP 32 ms on 2,000 seats) are measured. Both repos test the same HTTP contract.
>
> A business member can:
>
> - log in to the Studio and stay signed in while working (the session renews itself with ticketmesh's refresh tokens);
> - see the business's events, drafts included, newest first, with the tickets each has left;
> - keep a library of venues, with layouts drawn in a block editor (seated sections with rows, aisles and missing seats, and standing zones) that previews them as a buyer will see them;
> - create an event in a five-step wizard (details, venue and layout, prices, purchase limit, review), copying a venue's layout into the event or building one there; every step also works without JavaScript;
> - leave a draft and come back to it on any device: with JavaScript each step saves itself after a pause, and a draft opens at its first unfinished step.
>
> Two people editing the same venue or draft never overwrite each other: the second is told it changed elsewhere. A buyer can:
>
> - find what is on sale in their city, or in every city, and change city with or without JavaScript;
> - browse events and open a section;
> - pick seats and standing places across sections, while other buyers' holds show on the map as they happen;
> - hold the pick at once, with a countdown;
> - pay with a sample card and watch the order settle live;
> - find their orders in My tickets.
>
> The plans are in [tasks/plan-storefront.md](tasks/plan-storefront.md) , [tasks/plan-studio.md](tasks/plan-studio.md) and [tasks/plan-discovery.md](tasks/plan-discovery.md); measured results are in [docs/verified-facts.md](docs/verified-facts.md).

## How it fits

```mermaid
flowchart LR
    browser([browser]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · server side is the BFF</sub>]
    kit -->|bearer token from the session cookie| gw[ticketmesh gateway]
    browser -.->|WebSocket: an order with a single-use ticket,<br/>an event's public channel| gw
    gw --> services[auth · catalog · inventory · orders · notifier]
    kit -.->|address search, Studio only| osm[OpenStreetMap]
    browser -.->|map tiles, venue pages only| osm
```

The browser never holds a token. [docs/architecture.md](docs/architecture.md) draws TicketStudio in C4: its containers and what the edge may cache, the BFF's components, and checkout and the live seat map step by step. The views are also exported as SVG and PNG in [docs/c4](docs/c4).

- **Session:** SvelteKit's server exchanges credentials with ticketmesh auth, keeps the JWT in an httpOnly cookie, and calls the gateway on the user's behalf. That makes it a backend-for-frontend (BFF). It renews the access token with the refresh token before it runs out, spends each refresh token once even when requests arrive together, and recovers when the browser loses a renewal's answer (see [the session](docs/architecture.md)).
- **Live updates:** only WebSockets go straight from the browser to the gateway. An order's status opens with a single-use, 30-second ticket that the server mints. An event's seat map opens the event's public channel, with no ticket: each hold, release or sale shows on every open map at once. While that channel is down, the map reads availability every 5 s.
- **Maps:** a venue's pin is picked on OpenStreetMap. The map (Leaflet) loads only when a business opens it, and only the venue pages allow its tiles in the CSP. The address search goes through the BFF to Nominatim, as its usage policy asks: one call a second, answers cached for a day, searched only when asked. The e2e never calls OpenStreetMap; the mock answers instead.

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

The app talks to the ticketmesh gateway (`make up` in the ticketmesh repo serves it on `http://localhost:8080`). Without it, `MOCK_GATEWAY=1 npm run dev` serves the same API from in-process mocks (MSW), including a mock notifier WebSocket on port 4175; `npm run seed:sample` creates the sample events on a real gateway, and `npm run seed:business` creates a business and its first member there (through the admin endpoint) and prints the member's login, the way into the Studio; on the mock, `organizer@sample.test` is already the sample business's member, and the business already has one venue, "Sample theatre". `E2E_GATEWAY=real npx playwright test` runs the e2e against ticketmesh; it needs no seeding and no fresh volumes, because each run creates and publishes its own copy of the sample event, and a business of its own (`tests/global-setup.ts`).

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

| Phase | What it delivers                                                                                       | ticketmesh phase               | Status                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------ | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1    | Design system (✅ tokens, components, Storybook) and platform (shell, session, gateway client, guards) | existing auth                  | ✅ done                                                                                                                                                                                                                                                                                                                                                                                                     |
| F2    | Box office: event page, seats and standing zones, hold, checkout, live status, my orders               | B12 venues and mixed inventory | ✅ done                                                                                                                                                                                                                                                                                                                                                                                                     |
| F3    | Studio: event wizard, venue block editor, prices and purchase limits, publish                          | B11 roles · B12                | ✅ done (Checkpoint F3, 2026-12-11): slice (a) (business accounts, sessions that renew, the Studio door); slice (b) done (the Studio lists my business's events); slice (c) done (the venue library and its block editor); slice (d) done (the event wizard, drafts that save themselves and resume); slice (e) done (publish, the event's Studio page with its link and details, the 3-minute walkthrough) |
| F4    | Discovery and sharing: by city and near me, public pages with social previews                          | B14 discovery                  | 🚧 in progress: slices (a) lists by city (LCP 0.8 s), (b) a pin on venues and events and (c) near me done; next (d) sharing                                                                                                                                                                                                                                                                                 |
| F5    | Referral links with discounts                                                                          | B15 referrals                  | 🗓 planned                                                                                                                                                                                                                                                                                                                                                                                                   |
| F6    | Admin: business accounts, unpublish and cancel, revenue and reports                                    | B13 lifecycle · B16 reporting  | 🗓 planned                                                                                                                                                                                                                                                                                                                                                                                                   |
| F7    | Real payments: hosted payment step                                                                     | B17 payment gateway            | 🗓 planned                                                                                                                                                                                                                                                                                                                                                                                                   |
| F8    | Give a ticket: a buyer hands a paid ticket to another account                                          | B19 tickets and transfer       | 🗓 planned                                                                                                                                                                                                                                                                                                                                                                                                   |

## Documentation

- [SPEC.md](SPEC.md): objective, stack, capability map, backend contract and gaps, design principles, testing strategy
- [tasks/plan.md](tasks/plan.md): the phase 1 plan, task by task, with acceptance criteria
- [SPEC-storefront.md](SPEC-storefront.md) and [tasks/plan-storefront.md](tasks/plan-storefront.md): phase F2, its screens, the backend contract (C1–C7) and the slices (a)–(g)
- [SPEC-discovery.md](SPEC-discovery.md) and [tasks/plan-discovery.md](tasks/plan-discovery.md): phase F4, discovery and sharing (lists by city, near me, a pin on venues, previews and share), its contract with ticketmesh B14 (C12–C15) and its slices.
- [SPEC-studio.md](SPEC-studio.md) and [tasks/plan-studio.md](tasks/plan-studio.md): phase F3, the Studio, its contract with ticketmesh B11 and B12 (C8–C11) and the slices (a)–(e)
- [contracts/http](contracts/http): the HTTP and WebSocket contract TicketStudio reads from ticketmesh, as JSON Schema with an example each. They are exported from the zod schemas by `npm run contracts:export`; a test fails when they drift, and the mock is checked against them.
- [docs/architecture.md](docs/architecture.md): C4 views (containers, the BFF, checkout, the live seat map) and the edge-cache rules
- [ticketmesh's docs/observability.md](https://github.com/listerineh/ticketmesh/blob/main/docs/observability.md): follow a request from this app through the backend: the gateway's `X-Trace-Id`, the trace in Jaeger, the Grafana dashboards
- [docs/verified-facts.md](docs/verified-facts.md): every measured number (bundle sizes, LCP, INP, hold latency) and the bugs each checkpoint found

## License

MIT
