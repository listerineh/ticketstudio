# Implementation Plan: TicketStudio, phase 1 (`design-system` + `platform`)

## Overview

The first two modules of the [capability map](../SPEC.md#capability-map). Phase 1 delivers:

- a SvelteKit 3 app with its tooling and CI;
- the design system: tokens, themes and the core components, each with its states, story and tests;
- the platform:
  - an app shell in English and Spanish;
  - a typed, server-only client for the ticketmesh gateway;
  - the BFF session: register, log in and log out, with the JWT in an httpOnly cookie;
  - guarded routes and security headers.

When it is done, a person can open the app, switch language and theme, register, log in and reach a guarded page, against a mocked gateway and against ticketmesh in Compose. The storefront (phase 2) builds on exactly this.

## Architecture decisions

- **Scaffold with** `sv create` **(sv 1.7) on SvelteKit 3.** Add-ons: TypeScript, Tailwind v4, ESLint, Prettier, Vitest (node + browser), Playwright, Paraglide (en, es). Adapter: Vercel. Dependencies install with a 14-day cooldown (`--before`), and the lockfile is committed.
- **Tokens are CSS variables** (`src/lib/design/tokens.css`), mapped into Tailwind v4's `@theme`. Components read tokens, never raw colours, so themes are one file and dark mode is a variable swap.
- **Components wrap Bits UI.** Our markup, our classes, Bits for focus, keyboard and ARIA. Every component ships a story and a browser-mode test of its keyboard behaviour and states.
- **The gateway client is server-only** (`$lib/server/gateway.ts`):
  - `fetch` with the session's bearer token, an `X-Request-Id` and a deadline;
  - responses parsed with Zod;
  - errors mapped to a typed `Result` (`unauthorized`, `forbidden`, `not_found`, `conflict`, `rate_limited`, `unavailable`, `invalid`). Pages never see raw HTTP.
- **Session:** the BFF calls `POST /v1/auth/token` and stores the access token in an httpOnly, Secure, SameSite=Lax cookie that expires with the token.
  - `hooks.server.ts` decodes the claims (subject, roles, expiry) for the UI only. The ticketmesh sidecars still verify every request.
  - Without refresh tokens (spec gap 6), an expired or rejected token sends the user to `/auth/login?next=…`.
- **Mocked gateway for tests:** MSW handlers built from the same Zod schemas, so mocked and real responses cannot drift apart silently. An env switch runs Playwright against the real stack.
- **Security headers** in hooks:
  - a CSP built from SvelteKit's `kit.csp` with nonces;
  - `frame-ancestors 'none'`;
  - Referrer-Policy and Permissions-Policy.

## Task list

### Phase A: foundation

- [x] **Task 1: scaffold and tooling.** `sv create` with the add-ons above; strict TypeScript; scripts as in the spec; a placeholder home page in both languages.
  - Acceptance:
    - `npm run check`, `lint`, `test:unit`, `test:e2e` and `build` all pass on the empty app;
    - the lockfile reflects the 14-day cooldown.
  - Verify: the commands above; the app opens at `localhost:5173` in en and es.
  - Files: generated project, `package.json`, `svelte.config.js`, `vite.config.ts`, `src/routes/+page.svelte`, `messages/{en,es}.json`. Size: M (generated).
- [x] **Task 2: CI, conventions and README.** A GitHub Actions workflow (check, lint, unit, e2e with the Playwright cache), commitlint with module scopes, a README in English and Spanish, and `docs/verified-facts.md`.
  - Acceptance: CI is green on the first push; a non-conventional commit message is rejected by the hook.
  - Verify: the CI run; `echo "bad" | npx commitlint` fails.
  - Files: `.github/workflows/ci.yml`, `commitlint.config.js`, `README.md`, `README.es.md`, `docs/verified-facts.md`. Size: S.

### Checkpoint A

- [x] Clean clone → `npm ci` → every command green, locally and in CI.

### Phase B: design system

- [x] **Task 3: tokens, themes and type.**
  - Colour, type scale, spacing, radius, elevation and motion tokens, in light and dark.
  - The theme follows the system and can be switched, with no flash on load (the theme is set server-side from a cookie).
  - `prefers-reduced-motion` is honoured.
  - A Storybook page shows the tokens.
  - Acceptance:
    - every text and background pair meets WCAG AA contrast, checked by a test over the token pairs;
    - no flash of the wrong theme on reload.
  - Verify: the contrast unit test; a Playwright reload in dark mode with no flash; Storybook.
  - Files: `src/lib/design/tokens.css`, `src/app.css`, `src/lib/design/contrast.test.ts`, `src/hooks.server.ts` (theme), `.storybook/*`. Size: M.
- [x] **Task 4: actions and fields.** Button (variants, sizes, loading, icon), Field (label, hint, error, required), TextInput, PasswordInput (reveal), and Select on Bits.
  - Acceptance:
    - each component works by keyboard alone;
    - errors are announced (`aria-describedby`, `aria-invalid`);
    - axe reports 0 violations in every story.
  - Verify: browser-mode tests; Storybook test runner with axe.
  - Files: `src/lib/components/{button,field,text-input,password-input,select}/*`. Size: M.
- [x] **Task 5: feedback and overlays.**
  - Toast region (polite and assertive).
  - Dialog and Sheet (focus trap, restore focus, Escape).
  - Skeleton, EmptyState and ErrorState (with a retry action).
  - Badge.
  - Acceptance:
    - focus returns to the trigger when a dialog closes;
    - toasts never steal focus;
    - the three state components cover loading, empty and error for any list.
  - Verify: browser-mode tests; axe; stories for every state.
  - Files: `src/lib/components/{toast,dialog,sheet,skeleton,empty-state,error-state,badge}/*`. Size: M.

### Checkpoint B

- [x] Storybook builds; every story passes axe; the components look right in light, dark, en and es. **Review the visual direction with you before building pages on it.** (Approved by the owner on 2026-11-30.)

### Phase B2: brand mark

- [x] **Task 5b: logo mark, favicon and social preview.** Done 2026-11-30 (the owner chose "el talón").
  - A mark of its own in the chicha poster world, designed with the impeccable flow (directions on the decision page, the owner chooses), drawn as SVG: a symbol, the wordmark lockup, and one-colour versions for black and paper.
  - Shipped as the favicon (SVG plus PNG fallbacks), the Apple touch icon, the web manifest icons, and a default Open Graph image for pages without their own.
  - Acceptance:
    - the symbol stays legible at 16 px and works on black, on paper and on every band ink;
    - the wordmark lockup includes "Powered by ticketmesh" without crowding;
    - every icon file is referenced from `app.html` or the manifest and loads without errors.
  - Verify: Storybook page for the mark at every size; the favicon in a real browser tab in both themes; Lighthouse finds the manifest icons.
  - Files: `static/` (icons, manifest, OG image), `src/app.html`, `src/lib/brand/*`. Size: M.

### Phase C: platform

- [x] **Task 6: app shell.** Done 2026-11-30.
  - Layout with header and navigation for the storefront and studio groups.
  - Language switch (Paraglide; the URL keeps the locale) and theme switch.
  - Footer: "TicketStudio · Powered by ticketmesh".
  - Designed 404 and error pages.
  - Skip link and landmarks.
  - Acceptance:
    - switching language keeps the current page;
    - the error page never leaks a stack trace;
    - the layout holds from 320 px to 1440 px.
  - Verify: Playwright (language switch, 404, keyboard skip link); visual snapshots at 375 and 1280.
  - Files: `src/routes/+layout.svelte`, `+error.svelte`, `src/lib/components/shell/*`. Size: M.
- [x] **Task 7: typed gateway client and the mocked gateway.** Done 2026-11-30.
  - `$lib/server/gateway.ts`, with Zod schemas for auth, events, seats, holds, orders and notifications.
  - Error mapping to the typed `Result`.
  - MSW handlers from the same schemas.
  - Acceptance:
    - every ticketmesh error envelope maps to its `Result` kind;
    - a schema mismatch fails loudly in development and is reported in production;
    - the token never appears in a client bundle.
  - Verify:
    - unit tests per status code (401, 403, 404, 409, 429, 503, invalid body);
    - a build check that `$lib/server` is absent from client chunks.
  - Files: `src/lib/server/gateway.ts`, `src/lib/api/schemas.ts`, `src/lib/api/result.ts`, `src/mocks/*`, tests. Size: M.
- [x] **Task 8: session — register, log in, log out.** Done 2026-11-30.
  - Pages and form actions with progressive enhancement: they work without JavaScript.
  - The token exchange and the httpOnly cookie.
  - The hooks decode the session; `next=` returns the user after login.
  - Acceptance:
    - the cookie is httpOnly, Secure and SameSite=Lax, and expires with the token;
    - wrong credentials show one uniform message;
    - logout clears the session.
  - Verify: Playwright against the mock (register → logged in; wrong password; logout); a cookie-attribute assertion.
  - Files: `src/routes/auth/{login,register,logout}/*`, `src/lib/server/session.ts`, `src/hooks.server.ts`. Size: M.
- [x] **Task 9: guards and security headers.** Done 2026-11-30.
  - Guards per role: `studio/*` requires a business member, `admin/*` an admin, buyer-only pages a buyer, and anonymous users are redirected. Until ticketmesh B11 adds the business and admin roles, the seeded organizer stands in for a business.
  - An expired or rejected token ends the session and redirects (spec gap 6).
  - CSP with nonces, `frame-ancestors 'none'`, Referrer-Policy and Permissions-Policy.
  - Acceptance:
    - a buyer gets a designed 403 on `/studio`;
    - an expired cookie redirects to login with `next`;
    - the CSP has no `unsafe-inline` for scripts.
  - Verify: Playwright for each role and for expiry; a header assertion test.
  - Files: `src/hooks.server.ts`, `src/lib/server/guards.ts`, `svelte.config.js` (csp), tests. Size: S.

### Checkpoint C (end of phase 1)

Phase 1 closed on 2026-11-30: Playwright 29 of 29 against the mock and against ticketmesh, the numbers in `docs/verified-facts.md` (Phase 1). Phase 2 continues in `tasks/plan-storefront.md`, phase 3 in `tasks/plan-studio.md`.

- [x] Against the mock and against ticketmesh `make up`: register, log in as the seeded organizer, reach `/studio`, log out.
- [x] CI green: check, lint, unit, browser, e2e, axe.
- [x] `docs/verified-facts.md` records the bundle size of the shell and the Lighthouse numbers of the home page.
- [x] Review with you; then `SPEC-storefront.md` (phase 2).

## Risks and mitigations

| Risk                                                                                     | Impact | Mitigation                                                                                                                                             |
| ---------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| SvelteKit 3 is weeks old; some add-ons (Storybook, Paraglide, Bits UI) may lag behind it | High   | Task 1 proves every add-on on the empty app before anything is built on it; fall back to the last 2.x if an add-on is blocked, and record it in an ADR |
| The 14-day cooldown pins versions older than the newest SvelteKit 3 patches              | Low    | Accept it; Renovate proposes updates after the cooldown                                                                                                |
| No refresh tokens: sessions end every 15 minutes                                         | Medium | Redirect with `next=` and keep form state; the backend change is tracked in ticketmesh                                                                 |
| MSW mocks drift from the real gateway                                                    | Medium | Mocks are generated from the same Zod schemas, and the nightly e2e runs against the real stack                                                         |
| The design gets "generic dashboard" by default                                           | High   | Checkpoint B is a visual review with you before any page is built                                                                                      |
| The WebSocket goes straight from the browser to the gateway, outside the BFF             | Low    | The ticket is single-use, 30 s, minted server-side; the CSP allows only the gateway origin for `connect-src`                                           |

## Open questions

- From the spec: brand (own logo and accent, or Lumen), domain, polling vs. push for seats, the fixture venue. None blocks phase A; the brand question is needed by task 3.
