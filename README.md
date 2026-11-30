# TicketStudio

**Powered by [ticketmesh](https://github.com/listerineh/ticketmesh).** [Leer en español](README.es.md)

TicketStudio is the web product on top of ticketmesh, a flash-sale ticketing backend. It has two areas in one SvelteKit app:

- **Box office:** buyers find an event, pick seats on a live map, hold them with a countdown, pay, and watch the outcome arrive in real time.
- **Studio:** organizers create events and seat maps, publish them, and follow their sales.

It is a portfolio and learning project, built phase by phase. Only measured numbers are claimed: see [docs/verified-facts.md](docs/verified-facts.md).

> **Status:** phase 1 (design system and platform), task 2 of 9. The product screens do not exist yet. The plan is in [tasks/plan.md](tasks/plan.md).

## How it fits

```mermaid
flowchart LR
    browser([browser]) -->|HTML, form actions| kit[TicketStudio<br/><sub>SvelteKit · server side is the BFF</sub>]
    kit -->|bearer token from the session cookie| gw[ticketmesh gateway]
    browser -.->|WebSocket, single-use ticket| gw
    gw --> services[auth · catalog · inventory · orders · notifier]
```

The browser never holds a token.

- **Session:** SvelteKit's server exchanges credentials with ticketmesh auth, keeps the JWT in an httpOnly cookie, and calls the gateway on the user's behalf. That makes it a backend-for-frontend (BFF).
- **Live updates:** only the WebSocket for live notifications goes straight from the browser to the gateway. It opens with a single-use, 30-second ticket that the server mints.

## Stack

| Concern    | Choice                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Framework  | SvelteKit 3 (Svelte 5 runes), TypeScript strict, Node 24                    |
| Styling    | Tailwind CSS 4, design tokens as CSS variables                              |
| Components | Own design system on Bits UI headless primitives                            |
| i18n       | Paraglide, English and Spanish; the URL carries the language (`/`, `/es/…`) |
| Tests      | Vitest (node and browser mode), Playwright                                  |
| Hosting    | Vercel (adapter-vercel)                                                     |

Dependencies are installed with a 14-day cutoff (`npm install --before=…`) and pinned by the lockfile, so a freshly published version never enters the build. The reasons for every choice are in [SPEC.md](SPEC.md).

## Getting started

```bash
nvm use                               # Node 24, from .nvmrc
npm ci
git config core.hooksPath .githooks   # rejects non-conventional commit messages
npm run dev                           # http://localhost:5173
```

The app talks to the ticketmesh gateway (`make up` in the ticketmesh repo serves it on `http://localhost:8080`). Until the platform tasks land, the home page needs nothing running.

| Command                      | What it does                                                                     |
| ---------------------------- | -------------------------------------------------------------------------------- |
| `npm run dev`                | Dev server                                                                       |
| `npm run check`              | Compiles the messages, then svelte-check and TypeScript                          |
| `npm run lint`               | Prettier and ESLint                                                              |
| `npm run test:unit -- --run` | Vitest: unit tests (node) and component tests (browser)                          |
| `npm run test:e2e`           | Playwright against the production build (`npx playwright install chromium` once) |
| `npm run build`              | Production build for Vercel                                                      |

## Roadmap

| Phase | Module          | What it delivers                                                                                   | Status         |
| ----- | --------------- | -------------------------------------------------------------------------------------------------- | -------------- |
| 1     | `design-system` | Tokens, light and dark themes, accessible components on Bits UI, Storybook                         | 🚧 in progress |
| 1     | `platform`      | App shell, BFF session (register, log in, log out), typed gateway client, guards, security headers | 🚧 in progress |
| 2     | `storefront`    | Events, seat map, holds with a countdown, checkout, live order status, my orders                   | 🗓 planned      |
| 3     | `studio`        | Event and seat-map editor, publish flow; sales and occupancy once ticketmesh serves them           | 🗓 planned      |

Backend work that the frontend depends on is tracked in the ticketmesh plan: buyer and organizer reads, the organizer role, seat push, a real payment gateway (phase 11), reporting (phase 12) and analytics (phase 13).

## Documentation

- [SPEC.md](SPEC.md): objective, stack, capability map, backend contract and gaps, design principles, testing strategy
- [tasks/plan.md](tasks/plan.md): the phase 1 plan, task by task, with acceptance criteria
- [docs/verified-facts.md](docs/verified-facts.md): measured results only

## License

MIT
