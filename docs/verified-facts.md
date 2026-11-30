# Verified facts

Only numbers that were measured, each with how it was measured and under what conditions. Nothing here is an estimate.

## Phase 1

- 2026-11-29, Node 24.14.1, SvelteKit 3.2.0, Svelte 5.57.3, Vite 8.3.8, macOS arm64:
  - **Gates:** the scaffold (task 1) passed `npm run check` (0 errors, 0 warnings), `npm run lint`, `npm run build`, Vitest 2 of 2 (both languages define the same messages; none is empty) and Playwright 2 of 2. The e2e cover English by default and the language switch to Spanish and back.
  - **Bug found:** the language-switch e2e failed on the first run. Paraglide's default strategy ignored the URL, so `/es` rendered in English. The fix put `url` first in the strategy.
- 2026-11-29, same toolchain: the home page with no components ships **22.8 KB of JavaScript gzipped** (54.7 KB raw, 12 files). Measured over every entry in the Vite client manifest and its imports, after `npm run build`. This is the framework baseline that the spec's budget (120 KB on the event page) is measured against.
- 2026-11-29, GitHub Actions (ubuntu-latest, Node 24 from `.nvmrc`): the first CI run failed in lint on a clean checkout, because Paraglide's generated files under `project.inlang/` were unformatted. After ignoring them, run `ca2b9fc` passed all three jobs: commits 22 s, quality 48 s (check, lint, unit, build), browser 58 s (Chromium, component tests, e2e). Checkpoint A met.
- 2026-11-30, task 3 (the chicha poster world, chosen by the owner on the decision page):
  - **Contrast:** 32 token pairs in two themes meet WCAG AA in `src/lib/design/contrast.spec.ts`. The tightest is black lettering on the pink band, 6.08:1 (minimum 4.5). The world's forbidden pair, yellow ink as text on paper, measures 1.14:1, which is why inks only appear as bands or as display lettering on black.
  - **No theme flash:** Playwright with JavaScript disabled, a `theme=dark` cookie and a light system renders the first paint black. With no cookie, the page follows the system. 5 of 5 e2e pass.
  - **Type at 375 px:** Anton sets the wordmark at 71.25 px across the width with no horizontal overflow, in both themes and both languages.
- 2026-11-30, task 4:
  - **Components:** Button, Field, TextInput, PasswordInput and Select pass 15 of 15 component tests in Chromium (Vitest browser mode). The tests cover keyboard-only use, `aria-busy` while loading, labelling and descriptions, and axe with 0 violations in every variant tested.
  - **E2E:** still 5 of 5.
  - **Accessibility gap found:** Bits UI 2.21 marks a disabled option only with `data-disabled`, so a screen reader did not hear that "Palco" was sold out. The Select now adds `aria-disabled`, verified in the browser.
  - **Storybook 10.6.7 on SvelteKit 3:** the dev server failed with `__STORYBOOK_MODULE_TEST__ is not defined`, because `@storybook/sveltekit` only removes SvelteKit 2's app plugins. Filtering SvelteKit 3's new ones (setup, manifest, remote, adapter, service-worker) in `.storybook/main.ts` fixed it. The static build works once `svelte-kit sync` has generated `$app/tsconfig`.
- 2026-11-30, task 5:
  - **Tests:** the design system's 22 component tests pass in Chromium, with axe at 0. They now also cover toasts (polite and assertive, never taking focus, errors persist), Dialog and Sheet (named, focus trapped, Escape closes, focus returns), Skeleton and ErrorState. E2E: 5 of 5.
  - **Bug found by axe:** the toast live regions were `<ul role="alert">` and `<ul role="status">`. A list cannot take those roles, and its items lost their list. The regions are now `<div>`s around a plain list.
- 2026-11-30, tasks 5b to 9 (brand, shell, gateway client, session, guards):
  - **Tests:** Vitest 92 of 92 in Node (gateway errors for every status from 400 to 504, timeout, network, contract breaks; session cookie; guards) and Playwright 29 of 29 against the in-process mock gateway (`MOCK_GATEWAY=1`). The e2e cover language and theme with and without JavaScript, the 404 and 403 pages, the skip link, register, log in, log out, `next`, an expired cookie, the security headers and a CSP-violation watch.
  - **Against ticketmesh** (`make up`, 22 containers healthy, gateway on :8080): Playwright 29 of 29 with `E2E_GATEWAY=real`. Its seeded organizer logs in with role `organizer` and a 900 s token, the same lifetime as the mock's. Real responses parse with the shared Zod schemas: a page of 14 events, a token, and the 401 and 404 error envelopes.
  - **JavaScript shipped**, measured over the Vite client manifest after `npm run build` (gzip level 9): the home page **32.1 KB** (79.0 KB raw, 14 files); the login page **53.5 KB** (134.5 KB raw, 18 files); every route together 58.1 KB. The Svelte runtime (18.7 KB) and SvelteKit's client router (15.7 KB) are about 34 KB of every page; the rest of the login page is its form (enhance, field, password reveal, icons). Budget for the public event page: 60 KB.
  - **Lighthouse 12.6.1, home page** (`npm run build && npm run preview`, mobile profile, simulated throttling: 150 ms RTT, 1.6 Mbps, CPU ×4): performance 97, accessibility 100, FCP 2.1 s, **LCP 2.1 s**, CLS 0, TBT 0 ms. The LCP element is the wordmark `<h1>` in Anton: TTFB 453 ms, then 1,658 ms of render delay. The stylesheet (7 KB) blocks rendering (estimated saving 600 ms), and the fonts are only discovered after it is parsed; Anton's `latin-ext` file (31 KB) downloads too. The spec's budget, LCP ≤ 1.2 s, applies to the public event page (phase 2); the home page shows the shell is not there yet.
  - **After the first-paint fix** (stylesheet inlined with `inlineStyleThreshold`, Anton and Geist preloaded from the layout, Anton's `latin-ext` dropped), same Lighthouse setup on a fresh build: performance 99, accessibility 100, **FCP 1.5 s** (was 2.1), **LCP 2.0 s** (was 2.1), CLS 0, no stylesheet request. The fonts now start with the scripts instead of after the CSS, but under the simulated 1.6 Mbps link Anton (18 KB) shares bandwidth with 16 scripts (about 50 KB) and Geist (29 KB); with `font-display: swap`, the wordmark's LCP waits for Anton.
  - **Measurement trap:** a `vite preview` started before a rebuild keeps serving the old HTML, whose stylesheet the rebuild deleted. Lighthouse then measured an unstyled page (LCP 1.4 s, accessibility 96 from 18 px-tall links). Check that the report requested no stale stylesheet before trusting a run.
  - **Security headers**, read from a running server: `Content-Security-Policy` with `script-src 'self' 'nonce-…'` and no `unsafe-inline` for scripts, `frame-ancestors 'none'`, `object-src 'none'`, `form-action 'self'`; `Referrer-Policy: strict-origin-when-cross-origin`; `X-Content-Type-Options: nosniff`; a `Permissions-Policy` that turns off camera, microphone and payment.
  - **Bugs found:**
    - `npm run check` recompiled Paraglide without the `url` strategy, so in development the cookie overrode the URL and the language switch stopped working. The script now passes the strategy, and a test compares it with the Vite plugin's.
    - At 320 px the 12-letter wordmark in `display-xl` pushed the page 3 px sideways. The token's minimum went from 4 rem to 3.5 rem, and headings now wrap a word longer than the screen.
    - The development server re-ran `init` on every hooks reload, and MSW refused to start twice. The mock now starts once per process.

## Phase 2 (storefront, F2)

- 2026-11-30, slice (a), task a5, the event page (`/events/sample-band-live`, mock gateway, `npm run build` + `vite preview`, Lighthouse 12.6.1 mobile profile: 150 ms RTT, 1.6 Mbps, CPU ×4):
  - **Applied throttling** (`--throttling-method=devtools`, the network and CPU really slowed): performance 100, **FCP 0.8 s, LCP 0.8 s**. The LCP element is the event's name in Geist, painted in the first frame. The budget (LCP ≤ 1.2 s) is met.
  - **Simulated throttling** (Lighthouse's default, Lantern): performance 99, accessibility 100, FCP 1.5 s, LCP 2.0 s, CLS 0, no stylesheet request. The observed LCP in that same run was 121 ms, equal to FCP; Lantern's estimate counts every request started before it (16 scripts of about 50 KB and two fonts of 47 KB) as competing for the 1.6 Mbps link. The budget is judged on applied throttling, which measures the page instead of a model of it.
  - **JavaScript:** 33.6 KB gzip for the route (entry, app, root layout and page, from the Vite manifest), budget 60 KB; checked in `tests/bundle.e2e.ts`.
  - **E2E:** 39 of 39 against the mock, including S1 and S2 (content, the h1's font, share tags, cache headers per session, 404, no JavaScript).
- 2026-11-30, slice (a), task a6, the seat map (read-only):
  - **2,000 seats** (40 rows × 50, the mock's large hall) in Chromium, Vitest browser mode: rendered in 31 ms; the slowest of seven key presses (arrows, Home, End) took 32 ms by the Event Timing API (budget: INP ≤ 100 ms). Not yet measured on a throttled mid-range phone.
  - **JavaScript:** the event page with the map ships 36.7 KB gzip (was 33.6 KB without it), budget 60 KB.
  - **Tests:** the seat model's 6 unit tests; 4 component tests (grid roles and names, axe 0, "checking" before availability, one tab stop and keyboard moves); 40 of 40 e2e, including the map with live states and an uncached availability request.
