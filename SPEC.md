# Spec: TicketStudio — Powered by ticketmesh

> Status: **draft for review**. Nothing is scaffolded until this spec and the capability map below are approved.

## Objective

TicketStudio is the web product on top of [ticketmesh](https://github.com/listerineh/ticketmesh), the flash-sale ticketing backend. It has two areas in one app:

- **Studio (console):** organizers create events and seat maps, publish them, and follow their sales.
- **Box office (storefront):** buyers find an event, pick seats on a live map, hold them, pay, and see the outcome arrive in real time.

It is a portfolio and learning project. Like the backend, it is built in phases, explained as it is built, and only measured numbers are claimed.

**What success looks like:**

- **Design:** UI and UX on par with the best product consoles, in English and Spanish.
- **Seat picker:** stays fluid during a flash sale. It handles 409 conflicts, hold countdowns and payment outcomes without the buyer ever wondering what happened.
- **Cost:** $0 to run (free tiers), like the backend.

### User stories (first release)

| As a…     | I want to…                                                                    | So that…                                                           |
| --------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| buyer     | browse published events and see seats available right now                     | I know what I can still get                                        |
| buyer     | select seats on a map and hold them with a visible countdown                  | I don't lose them while I pay                                      |
| buyer     | see clearly when someone else took my seat (409) and pick another in one step | a conflict costs me seconds, not the sale                          |
| buyer     | pay and watch the order go from processing to paid or cancelled live          | I never refresh to know if I have a ticket                         |
| buyer     | see my orders and notifications                                               | I can find my tickets later                                        |
| organizer | create an event with a seat-map layout (sections, rows, seats, prices)        | I can sell any venue                                               |
| organizer | publish an event and see its seats materialise                                | I know it is on sale                                               |
| organizer | see sales and occupancy per event                                             | I know how a sale is going (**needs backend reporting, phase 12**) |

## Tech stack

| Concern                | Choice                                                                                                                                                      | Version (npm latest, 2026-11-29)       |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Framework              | SvelteKit (Svelte 5 runes)                                                                                                                                  | `@sveltejs/kit` 3.4.x, `svelte` 5.59.x |
| Language               | TypeScript, strict                                                                                                                                          | 7.0.x                                  |
| Styling                | Tailwind CSS v4, design tokens as CSS variables                                                                                                             | 4.3.x                                  |
| Components             | Our own design system on **Bits UI** headless primitives (shadcn-svelte as a source of patterns, copied and restyled, not themed)                           | `bits-ui` 2.22.x                       |
| Server data            | Load functions and form actions; TanStack Query only for live, client-refreshed data (seat map, order status)                                               | `@tanstack/svelte-query` 6.4.x         |
| Validation             | Zod schemas, shared by forms and API responses                                                                                                              | 4.6.x                                  |
| Auth                   | BFF: SvelteKit server exchanges credentials with ticketmesh auth, keeps the JWT in an httpOnly, Secure, SameSite=Lax cookie; the browser never sees a token | —                                      |
| Realtime               | WebSocket to the notifier through the gateway, opened with the single-use ticket minted server-side                                                         | —                                      |
| i18n                   | Paraglide (compile-time messages), English and Spanish                                                                                                      | via `sv add`                           |
| Unit / component tests | Vitest + Vitest browser mode                                                                                                                                | 5.1.x                                  |
| E2E / visual           | Playwright, against a mocked API and against the real Compose stack                                                                                         | 1.65.x                                 |
| Component workshop     | Storybook for Svelte                                                                                                                                        | 10.6.x                                 |
| Hosting                | Vercel (`adapter-vercel`), free tier; Cloud Run (`adapter-node`) kept as an option next to ticketmesh                                                       | 7.0.x / 6.0.x                          |

**Version policy:** dependencies install with a 14-day cooldown (`npm install --before=<today − 14 days>`), pinned through the lockfile, and Renovate or Dependabot proposes updates. This keeps freshly published versions, the usual supply-chain attack window, out of the build.

### Why these choices

- **The BFF over a token in the browser.** The gateway issues RS256 JWTs. Keeping them server-side removes XSS token theft and CORS from the design, and SvelteKit's server hooks are a natural BFF.
- **Load functions first, TanStack Query only where data is live.** Most pages are server-rendered from the gateway. Only the seat map, the hold countdown and order status refresh in the browser.
- **Headless primitives plus our own tokens.** Accessible behaviour comes from Bits UI. The look is entirely ours: no default shadcn theme, no generic dashboard aesthetic.

## Capability map

| Module id       | Responsibility                                                                                                                                                         | Depends on      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `design-system` | Tokens (color, type, spacing, radius, motion), light and dark themes, accessible components on Bits UI, Storybook, reduced motion                                      | —               |
| `platform`      | App shell and routing, BFF auth (login, register, logout, session refresh), typed gateway client, error, loading and empty states, i18n, telemetry hooks               | `design-system` |
| `storefront`    | Event discovery, event page, seat map and selection, holds with countdown, checkout with `paymentToken`, live order status over WebSocket, my orders and notifications | `platform`      |
| `studio`        | Event and seat-map editor, publish flow, event list; sales and occupancy once the backend exposes them                                                                 | `platform`      |

Build order: `design-system` → `platform` → `storefront` → `studio`.

The storefront comes before the studio because the flash-sale experience is the heart of the product, and the backend already seeds an event to buy from. The studio's editor is its own large piece (a seat-map editor), and its sales view waits for the reporting phase in the backend.

Each module gets its own spec (`SPEC-<module>.md`) when its turn comes. The map is the index.

## Backend contract (ticketmesh today)

Through the gateway only:

- **auth:** `POST /v1/auth/register`, `POST /v1/auth/token`;
- **catalog:** `GET /v1/events`, `GET /v1/events/{id}`, `POST /v1/events`, `POST /v1/events/{id}/publish`;
- **inventory:** `GET /v1/inventory/events/{id}/seats`, `POST /v1/inventory/holds`, `GET /v1/inventory/holds/{id}`, `DELETE /v1/inventory/holds/{id}`;
- **orders:** `POST /v1/orders`, `GET /v1/orders/{id}`;
- **notifier:** `POST /v1/notifications/ws-ticket`, `GET /v1/notifications/ws`, `GET /v1/notifications`.

**Gaps the frontend will need** (they become backend work, not frontend workarounds):

1. **Lists for the buyer:** `GET /v1/orders` (my orders); `GET /v1/inventory/holds?mine` (resume a hold after a reload).
2. **Organizer reads:** sales, revenue and occupancy per event, and orders per event. These are phase 12 (reporting) in the backend plan.
3. **Organizer accounts:** today the only organizer is seeded. There is no way to grant the role.
4. **Live seat availability:** the seat map polls `GET …/seats` (a few seconds apart) until the backend pushes seat changes. Push is a candidate for the notifier.
5. **Payments:** the client sends a simulated `paymentToken`. A real gateway (phase 11) changes checkout to a hosted payment step.
6. **Sessions:** auth issues only 15-minute access tokens, with no refresh token. Until it does, the BFF ends the session when the token expires and sends the user back to log in, returning them where they were.

## Commands

```
Install:    npm ci
Dev:        npm run dev            # http://localhost:5173, GATEWAY_URL defaults to http://localhost:8080
Check:      npm run check          # svelte-check + tsc
Lint:       npm run lint           # eslint + prettier --check
Unit:       npm run test:unit      # vitest (node + browser mode)
E2E:        npm run test:e2e       # playwright against the mocked API
E2E (real): npm run test:e2e:stack # playwright against ticketmesh `make up`
Storybook:  npm run storybook
Build:      npm run build && npm run preview
```

## Project structure

```
src/
  lib/
    design/        tokens.css, themes, motion
    components/    the design system (one folder per component, with its story and test)
    api/           typed gateway client, Zod schemas, error mapping (server-only where it holds tokens)
    server/        BFF: session cookie, token exchange, WebSocket ticket minting
    i18n/          Paraglide messages (en, es)
  routes/
    (storefront)/  events, event/[id], checkout, orders, account
    studio/        events, events/new, events/[id]  (organizer only, guarded in hooks)
    auth/          login, register, logout
  hooks.server.ts  session, auth guard, security headers (CSP), request id
tests/             playwright e2e and visual tests
docs/              decisions (ADRs), verified facts
```

## Code style

Svelte 5 runes only: no stores for local state, and no `export let`. Components are small, typed, and their states are explicit.

```svelte
<script lang="ts">
	import { SeatButton } from '$lib/components/seat';
	import type { Seat } from '$lib/api/schemas';

	let {
		seat,
		selected = false,
		onToggle
	}: {
		seat: Seat;
		selected?: boolean;
		onToggle: (id: string) => void;
	} = $props();

	// A held or sold seat cannot be toggled, and the reason is announced.
	const disabled = $derived(seat.status !== 'available');
</script>

<SeatButton
	aria-pressed={selected}
	aria-disabled={disabled}
	aria-label={`${seat.row}${seat.number}, ${seat.status}`}
	onclick={() => !disabled && onToggle(seat.id)}
/>
```

Conventions:

- **Naming:** kebab-case files, PascalCase components.
- **Data access:** server-only modules end in `.server.ts`; gateway errors map to typed results, never thrown strings.
- **States:** every async view designs its loading, empty, error and success states.
- **Commits:** Conventional Commits with the module id as scope (`feat(storefront): …`).

## Design principles

The skills `impeccable`, `apple-design` and `frontend-ui-engineering` apply.

- **The seat map is the product.** It must be fast, legible, colour-blind safe (state never conveyed by colour alone), keyboard-navigable and zoomable on touch.
- **Time is visible.** A hold shows its countdown. Payment shows each step. Conflicts explain themselves and offer the next move.
- **Calm under pressure.** Motion is physical and interruptible and respects `prefers-reduced-motion`. No neon gradients, glassmorphism or generic centered cards.
- **Accessibility:** WCAG 2.2 AA, checked with axe in CI.
- **Performance budget, measured in CI:**
  - storefront LCP < 2.0 s on a mid-range phone over 4G, CLS < 0.05, INP < 200 ms;
  - JavaScript under 120 KB gzipped on the event page.

## Testing strategy

| Level         | What                                                                                        | Where                                      |
| ------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Unit          | Pure logic: seat selection rules, countdown, error mapping, schema parsing                  | `src/**/*.test.ts` (Vitest, node)          |
| Component     | Each design-system component and its states, keyboard and ARIA                              | Vitest browser mode, next to the component |
| E2E (mocked)  | Every user story against a mocked gateway (MSW), including 409, 401, 503 and a slow network | `tests/` (Playwright), every PR            |
| E2E (real)    | Buy a seat end to end against ticketmesh in Compose                                         | `tests/stack/`, nightly or manual          |
| Accessibility | axe on every page and story                                                                 | Playwright + Storybook test runner         |
| Visual        | Screenshot diffs of key screens in light, dark, en and es                                   | Playwright                                 |
| Performance   | Lighthouse CI on the storefront                                                             | CI                                         |

## Boundaries

- **Always:**
  - run check, lint and tests before a commit;
  - design every state;
  - keep tokens out of the browser;
  - write every visible string in both languages;
  - record measured numbers only in `docs/verified-facts.md`.
- **Ask first:**
  - adding a dependency;
  - changing the backend contract (a ticketmesh change);
  - changing CI or hosting;
  - anything that costs money.
- **Never:**
  - store a JWT in `localStorage` or a non-httpOnly cookie;
  - use bare native form controls where the design system has (or should have) a component;
  - commit secrets;
  - skip or delete a failing test to get green.

## Success criteria (first release: `design-system` + `platform` + `storefront`)

- A buyer can register, browse, hold seats, pay with each simulated token (`tok_ok`, `tok_declined`, `tok_flaky`) and see the final state live, against the real ticketmesh stack.
- A 409 on a hold is recovered in one interaction, covered by an e2e test.
- Accessibility: axe reports 0 violations; the seat map is fully operable by keyboard and screen reader.
- The performance budget above holds in CI.
- English and Spanish are complete.
- CI is green: check, lint, unit, component, mocked e2e, accessibility, visual.

## Open questions

1. **Brand:** "TicketStudio · Powered by ticketmesh". Do we want a logo mark and an accent colour of its own, or should it echo your portfolio's Lumen look?
2. **Domain and hosting:** Vercel's free domain (`ticketstudio.vercel.app`) or a subdomain of yours?
3. **Live seats:** start with polling (simple) and ask the backend for push later, or add push to the notifier first?
4. **Mock data:** a fixture venue for the mocked e2e and Storybook. Any real venue you want it to resemble (for example a theatre in Quito)?
