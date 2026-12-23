# Spec: TicketStudio — Powered by ticketmesh

> Status: **draft for review**. Nothing is scaffolded until this spec and the capability map below are approved.

## Objective

TicketStudio is the web product on top of [ticketmesh](https://github.com/listerineh/ticketmesh), a ticketing backend built so that a seat is never sold twice. It serves small and medium events (bars, theatres, fairs, small concerts) in three areas of one app:

- **Box office (storefront):** buyers discover events near them, pick seats or standing tickets, hold them, pay, and see the outcome arrive in real time.
- **Studio (business console):** businesses create events and venue layouts with a block editor, publish, share on social media, hand out referral links with discounts, and follow their sales.
- **Admin:** platform operators create business accounts, control events (unpublish to draft, cancel by regulation with refunds), and see revenue, reports and problems.

**The differentiator is speed.** TicketStudio must be the fastest and most efficient way to create an event and to buy a ticket: no bottlenecks and no slow screens, with every page held to a budget measured in CI ([Performance](#performance)).

It is a portfolio and learning project. Like the backend, it is built in phases, explained as it is built, and only measured numbers are claimed. Product truth lives in [PRODUCT.md](PRODUCT.md); the visual direction in `.impeccable/surfaces/`.

### Business rules (confirmed)

| #   | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                      | Where it lives                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| R1  | A venue layout is built from blocks: **seated sections** (rows × seats, numbering, aisles, removed seats) and **standing zones** (a capacity). Each block has a price. One event can mix both.                                                                                                                                                                                                                                            | ticketmesh catalog (layout) and inventory (seats and zone counters) |
| R2  | **Every event chooses its purchase limit when it is created**, always, as a functional requirement: **one ticket per account** (one per buyer account with a verified email: a hold of 1, and no second one while it is held or paid), or **several**, up to a **maximum N** the business sets (1 to 10, the most one hold takes). The Studio's event form always asks; the buyer sees the limit and the backend enforces it at the hold. | ticketmesh inventory (enforced at the hold), Studio (configured)    |
| R3  | **Three roles:** buyer, business, admin. Admins create business accounts; a business can have members.                                                                                                                                                                                                                                                                                                                                    | ticketmesh auth                                                     |
| R4  | A **block editor** for layouts: add, edit, reorder blocks with a live preview; no free-hand drawing.                                                                                                                                                                                                                                                                                                                                      | Studio                                                              |
| R5  | **Nearby events:** the buyer picks a city (suggested from an approximate location) and may share their location to sort by distance. Venues are placed with a pin on a map (OpenStreetMap).                                                                                                                                                                                                                                               | ticketmesh catalog (geo index), Box office                          |
| R6  | **Referral links** with a code per promoter or channel, optionally carrying a **discount**: a fixed amount or a percentage, with no cap, so 100% makes a free ticket. A discount never takes a price below zero, and a free order skips payment. The business sees visits and sales per link.                                                                                                                                             | ticketmesh promotions and orders (price), Studio                    |
| R7  | **Event lifecycle:** draft → published → (ended); an admin can **unpublish to draft** (sales stop) or **cancel with a reason** (paid orders are refunded, buyers notified).                                                                                                                                                                                                                                                               | ticketmesh catalog, orders, payments, notifier; Admin               |
| R8  | Every event has a **public, shareable page** with social previews (Open Graph).                                                                                                                                                                                                                                                                                                                                                           | Box office (SSR + edge cache)                                       |
| R9  | **A venue library:** a venue and its layout are saved once and reused by later events, so a business that already built bar X's layout picks it instead of drawing it again. An event takes a copy of the layout, so editing one event never changes another.                                                                                                                                                                             | ticketmesh catalog (venues), Studio                                 |
| R10 | **Give a ticket to someone else:** a buyer hands a paid ticket to another person, who receives it directly in their TicketStudio account (it shows in their "My tickets"); the giver no longer has it. Noted 2026-12-08; details are open questions below.                                                                                                                                                                                | ticketmesh (ticket ownership and transfer), Box office              |

### User stories

| As a…    | I want to…                                                                                   | So that…                                  |
| -------- | -------------------------------------------------------------------------------------------- | ----------------------------------------- |
| buyer    | see events in my city, sorted by distance when I share my location                           | I find something to do tonight            |
| buyer    | open an event from a shared link and see it instantly                                        | the link I was sent is worth tapping      |
| buyer    | pick seats on a map or a quantity in a standing zone, and hold them with a visible countdown | I don't lose them while I pay             |
| buyer    | recover from a taken seat in one step                                                        | a conflict costs me seconds, not the sale |
| buyer    | pay and watch the order settle live, and find my tickets later                               | I never refresh to know if I'm in         |
| business | create an event and its layout from blocks in a few minutes                                  | selling is not a project                  |
| business | set price per block and the purchase limit (max per order, or one per person)                | the sale follows my rules                 |
| business | publish, share to social media and create referral links with a discount                     | I can promote it and see what works       |
| business | see sales, occupancy and referral results per event                                          | I know how the sale is going              |
| admin    | create a business account                                                                    | businesses can start selling              |
| admin    | unpublish an event to draft, or cancel it with a reason and refunds                          | the platform stays within the rules       |
| admin    | see revenue, reports and problems (failed payments, dead letters)                            | I can run the platform                    |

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

| Module id       | Responsibility                                                                                                                                              | Depends on      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `design-system` | Tokens (the chicha poster world), light and dark themes, accessible components on Bits UI, Storybook                                                        | —               |
| `platform`      | App shell and routing, BFF session (register, log in, log out, roles), typed gateway client, guards per role, security headers, performance instrumentation | `design-system` |
| `storefront`    | Box office: discovery (city, near me), public event page, seat map and standing zones, holds with countdown, checkout, live order status, my orders         | `platform`      |
| `studio`        | Business console: event wizard, venue block editor, prices and purchase limits, publish, share, referral links with discounts, sales and occupancy          | `platform`      |
| `admin`         | Admin console: business accounts, event controls (unpublish, cancel with refunds), revenue, reports, problems                                               | `platform`      |

Each module gets its own spec (`SPEC-<module>.md`) when its turn comes. The map is the index.

## Build order: frontend and backend together

Everything runs locally end to end: ticketmesh in Compose (`make up`) and TicketStudio against its gateway. So each frontend phase lands together with the backend phase it needs, and both are tested at once (TicketStudio's `test:e2e:stack` drives the real stack).

| Frontend phase                            | Delivers                                                                          | Backend phase it needs (ticketmesh `docs/plan.md`)                            |
| ----------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **F1** `design-system` + `platform` (now) | Tokens, components, shell, session, guards                                        | Existing auth; refresh tokens arrive in B11                                   |
| **F2** `storefront` v1                    | Event page, seats and standing zones, hold, checkout, live status, my orders      | **B12** venues and mixed inventory, purchase limits, buyer order list         |
| **F3** `studio` v1                        | Event wizard, block editor, prices, limits, publish                               | **B11** accounts and roles (business accounts) · **B12** layout blocks        |
| **F4** discovery and sharing              | City and near-me lists, public pages with social previews, share                  | **B14** discovery and public pages (geo index, list endpoints, cache headers) |
| **F5** referrals                          | Referral links with discounts, results per link                                   | **B15** referrals and discounts                                               |
| **F6** `admin`                            | Business accounts, unpublish and cancel, revenue and reports                      | **B13** event lifecycle and admin controls · **B16** reporting                |
| **F7** real payments                      | Hosted payment step in checkout                                                   | **B17** real payment gateway                                                  |
| **F8** give a ticket                      | A buyer gives a paid ticket to another account, which receives it in "My tickets" | **B19** tickets and transfer                                                  |

The order follows value and dependencies: a buyer can buy (F2) before a business can create (F3) because ticketmesh already seeds an event; F3 needs roles first. Later phases can be reordered if the product asks for it.

## Performance

Speed is the differentiator (PRODUCT.md), so performance is a requirement with numbers, checked in CI, not a polish pass.

### Budgets

| Surface                                       | Metric                                                               | Budget                                                                                                                                                | Measured by                   |
| --------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Every page                                    | CLS                                                                  | ≤ 0.05                                                                                                                                                | Lighthouse CI                 |
| Public event page (opened from a shared link) | LCP, mid-range phone on 4G                                           | ≤ 1.2 s                                                                                                                                               | Lighthouse CI, mobile profile |
| Public event page                             | JavaScript shipped                                                   | ≤ 68 KB gzip (60 KB in phase 1; raised step by step by the owner, last on 2026-12-16, desktop pass M1; every route's budget in `tests/bundle.e2e.ts`) | build manifest script in CI   |
| Discovery list                                | LCP                                                                  | ≤ 1.5 s                                                                                                                                               | Lighthouse CI                 |
| Seat map                                      | INP when tapping a seat                                              | ≤ 100 ms, with a 2,000-seat layout                                                                                                                    | Playwright + web-vitals       |
| Hold                                          | tap → hold confirmed on screen, local stack, 4G profile              | p95 ≤ 400 ms                                                                                                                                          | e2e timing                    |
| Checkout                                      | Pay → the payment page; approve → "Paid" on screen (F7)              | p95 ≤ 2 s; p95 ≤ 1.5 s, with ≤ 300 ms of it ours                                                                                                      | e2e timing                    |
| Studio                                        | a first-time business creates and publishes an event with two blocks | ≤ 3 minutes, scripted walkthrough                                                                                                                     | e2e timing                    |
| Studio, Admin                                 | INP of any interaction                                               | ≤ 200 ms                                                                                                                                              | Playwright + web-vitals       |

Backend budgets (availability, holds, publish, list queries) live in ticketmesh's k6 suite and its `verified-facts.md`.

### How the speed is built in

- **Server-rendered first paint, no client fetch before it.** Load functions return what the first viewport needs; anything else is streamed as a promise.
- **Public pages are cached at the edge.** The event page and discovery lists are the same for everyone, so they carry `s-maxage` plus `stale-while-revalidate`. Live availability is a separate tiny JSON request, so the cached page never goes stale on seats.
- **The first paint never waits for a web font.** Measured in phase 1 (`docs/verified-facts.md`): with the stylesheet inlined and the fonts preloaded, the home page's LCP stayed at 2.0 s on Lighthouse's mobile profile, because its LCP element is set in Anton (`font-display: swap`) and is only final once Anton arrives. The event page (budget 1.2 s) is designed so its LCP element does not depend on Anton: the event's name in Geist or a sized fallback, Anton in the bands; or Anton with `font-display: optional`. Decided by the owner on 2026-11-30: solve it in phase 2, on the event page itself.
- **The stylesheet ships inside the HTML** (`inlineStyleThreshold`), and the first screen's fonts are preloaded from the root layout; `tests/first-paint.e2e.ts` guards both.
- **Small pages.** No UI framework runtime beyond Svelte; icons imported one by one; the seat map is plain SVG (one element per seat), enough for small and medium venues without virtualization.
- **Instant navigation.** Preload on intent (hover or touch start), and prefetch the seat map when the event page is idle.
- **Optimistic holds.** A tapped seat shows as held at once, the server confirms, and a 409 rolls it back with an explanation.
- **Fonts without layout shift.** Anton and Geist are subset and self-hosted, the display face is preloaded, and the fallback is metric-matched.
- **One live connection per page at most** (the notifier WebSocket).

## Backend contract (ticketmesh today)

Through the gateway only:

- **auth:** `POST /v1/auth/register`, `POST /v1/auth/token`;
- **catalog:** `GET /v1/events`, `GET /v1/events/{id}`, `POST /v1/events`, `POST /v1/events/{id}/publish`;
- **inventory:** `GET /v1/inventory/events/{id}/seats`, `POST /v1/inventory/holds`, `GET /v1/inventory/holds/{id}`, `DELETE /v1/inventory/holds/{id}`;
- **orders:** `POST /v1/orders`, `GET /v1/orders/{id}`;
- **notifier:** `POST /v1/notifications/ws-ticket`, `GET /v1/notifications/ws`, `GET /v1/notifications`.

**Gaps the frontend will need** (they become backend work, not frontend workarounds), each owned by a backend phase:

1. **Buyer lists:** `GET /v1/orders` (my orders) and my current hold, to resume after a reload. → **B12** ✅ closed: the buyer's active holds (slice b), My tickets on `GET /v1/orders` (slice e).
2. **Standing zones and purchase limits:** zone counters in inventory, max per order and one per account in orders. → **B12** ✅ closed in slice (d): inventory enforces both at the hold.
3. **Live seat availability:** inventory publishes each seat and zone change, and the notifier sends it on a public channel per event; the seat map follows it and polls availability every 5 s only while the channel is down. → **B12** ✅ closed in slice (f), 2026-12-08.
4. **Roles and business accounts:** today the only organizer is seeded; there is no way to grant a role, and no business entity. → **Closed by B11** on the backend: an admin creates a business and its first member (ticketmesh task a2), and events belong to a business, whose members alone publish them (task a4). The Studio door opened in F3 task a5. → **B11**
5. **Sessions:** auth issues only 15-minute access tokens, with no refresh token. → **Closed by B11** (C9 in [SPEC-studio.md](SPEC-studio.md)): auth returns a rotating refresh token (ticketmesh task a3) and the BFF trades it before the access token runs out (F3 task a1). Before that, the BFF ended the session when the token expired and returns the user where they were after logging in. → **B11**
6. **Event lifecycle:** unpublish to draft and cancel with refunds. → **B13**
7. **Discovery:** list by city, by distance, and public event data with cache headers. → **B14**
8. **Referrals and discounts.** → **B15**
9. **Business and admin reads:** sales, revenue, occupancy, referral results, platform revenue. → **B16**
10. **Payments:** the client sends a simulated `paymentToken`; a real gateway changes checkout to a hosted payment step. → **B17**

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
- **The chicha poster world** (`.impeccable/surfaces/`) owns the storefront; Studio and Admin keep its tokens and components but let the task lead: denser, quieter, built for work.
- **Phone first, desktop first-class** (owner, 2026-12-15). Buyers arrive mostly on phones, so every flow is designed for a phone first; but the desktop is not a stretched phone. Each page has a desktop layout of its own, refined to the same standard: it uses the width (two columns, the seat map beside the summary, lists that show more at once), keeps line lengths readable, and is checked at desktop widths in both themes and languages like the phone. Built in the desktop pass (2026-12-16 to 2026-12-21, [tasks/plan-desktop.md](tasks/plan-desktop.md)): from 1024 px a page is a main column with a sticky aside (`.split`), a seat map with its pick beside it (`.picker`), or a list as a table (`.table`); forms keep a reading width of about 40rem; the Studio is an app with a sidebar. Below 1024 px every page is its phone layout.
- **Speed is part of the design:** see [Performance](#performance). A design that breaks a budget is not finished.

## Testing strategy

| Level         | What                                                                                                                                               | Where                                                  |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Unit          | Pure logic: seat selection rules, countdown, error mapping, schema parsing                                                                         | `src/**/*.test.ts` (Vitest, node)                      |
| Component     | Each design-system component and its states, keyboard and ARIA                                                                                     | Vitest browser mode, next to the component             |
| E2E (mocked)  | Every user story against a mocked gateway (MSW), including 409, 401, 503 and a slow network                                                        | `tests/` (Playwright), every PR                        |
| E2E (real)    | Buy a seat end to end against ticketmesh in Compose                                                                                                | `tests/stack/`, nightly or manual                      |
| Accessibility | axe on every page and story                                                                                                                        | Playwright + Storybook test runner                     |
| Visual        | Screenshot diffs of key screens in light, dark, en and es                                                                                          | Playwright                                             |
| Performance   | Lighthouse CI on public pages (LCP, CLS); a JS-size check on the build manifest; web-vitals (INP) and timings (hold, checkout, publish) inside e2e | CI, against the budgets in [Performance](#performance) |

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

## Success criteria

Per frontend phase (see [Build order](#build-order-frontend-and-backend-together)); each phase is done when:

- its user stories pass e2e against the mocked gateway in CI **and** against the real ticketmesh stack locally;
- its pages meet the [performance budgets](#budgets) in CI;
- axe reports 0 violations, and every visible string exists in English and Spanish;
- `docs/verified-facts.md` records what was measured.

For F2 in particular: a buyer can register, browse, hold seats or a standing quantity, pay with each simulated token and see the final state live; a 409 on a hold is recovered in one interaction.

## Decisions on the former open questions

1. **Domain:** Vercel's free domain for now; `ticketstudio.online` (or similar) once the owner buys it.
2. **Logo:** TicketStudio gets its own mark (favicon, app icon, social previews): a task of its own before the shell (phase 1).
3. **Sample venues:** no real venues in fixtures; sample data is synthetic and labelled. Real venues enter through the venue library (R9) as businesses create them.
4. **Discounts:** configurable as a fixed amount or a percentage, no cap; 100% gives a free ticket. Validation keeps every price at zero or above, and a free order completes without the payment step (R6).

## Open questions

- None blocking phase 1.
- **R10, giving a ticket** (noted 2026-12-08, planned as F8 with ticketmesh B19 after F2, since it needs "My tickets"): how the recipient is named (their account's email; and if they have no account yet, an invitation that waits for sign-up?); whether a one-per-account event lets someone receive a ticket when they already have one (recommended: no); whether a received ticket can be given again, and until when before the event; who gets a refund if the event is cancelled (recommended: whoever holds the ticket then, paid back to the original card).
