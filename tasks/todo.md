# TicketStudio — tasks (phase 1: design-system + platform)

Details, acceptance criteria and verification for each task: [plan.md](plan.md).

- [x] 1. Scaffold and tooling (sv create, SvelteKit 3, add-ons, 14-day cooldown)
- [x] 2. CI, commitlint, README (en, es), verified-facts
- [x] Checkpoint A: clean clone → every command green, locally and in CI
- [x] 3. Tokens, themes and type (contrast test, no theme flash, reduced motion) — the Storybook token page moves to task 4
- [x] 4. Storybook (with the token page), actions and fields (Button, Field, TextInput, PasswordInput, Select)
- [x] 5. Feedback and overlays (Toast, Dialog, Sheet, Skeleton, EmptyState, ErrorState, Badge)
- [x] Checkpoint B: Storybook + axe green; visual review with the owner (approved 2026-11-30)
- [x] 5b. Logo mark, favicon, app icons and default social preview
- [x] 6. App shell (layout, language and theme switch, 404/error, skip link)
- [x] 7. Typed gateway client + mocked gateway (Zod, Result, MSW)
- [x] 8. Session: register, log in, log out (BFF, httpOnly cookie)
- [x] 9. Guards and security headers (roles, expiry, CSP)
- [x] Checkpoint C: end-to-end against the mock and ticketmesh; review; then SPEC-storefront.md
  - 2026-11-30: 29/29 e2e against both; Lighthouse home FCP 1.5 s, LCP 2.0 s; the LCP budget is met on the event page in phase 2 (owner's decision)

## Follow-ups

- [x] (Done 2026-12-11 as Checkpoint F3's F3-1: ticketmesh ADR 0011 answers a spent token's unused successor from any instance; the mock follows.) The BFF's refresh guards live in one process's memory: `trading` (one trade per token for requests that arrive together) and, since 2026-12-10, `successors` (a spent token leads to the one that replaced it, for 30 s). On Vercel each function instance has its own memory, so two instances can still spend one token twice (ticketmesh's 5 s grace covers requests that arrive together) and a lost answer is recovered only if the browser's next request reaches the same instance. Found in Checkpoint (e)'s review. Options to weigh before the first deploy: a shared store (Redis or Vercel KV), or ticketmesh answering a spent token with its successor while that successor is unused (one rule, in the one place every instance asks). Needs the owner's call; it touches the C9 contract if it moves to ticketmesh.
- [ ] The 3-minute walkthrough is timed by a script (about 1 s on both stacks). It proves the flow has no extra steps and the app adds no waits, not that a person finishes in 3 minutes. If the owner wants a human measure, time one person's first run once and record it in verified-facts.
- [x] (Fixed 2026-12-10: the BFF trades a spent token's successor for 30 s; the no-JavaScript lapse test takes the last free seat.) Flaky: `tests/checkout.lapse.ts:26` (the hold running out at checkout) sometimes logs the buyer out instead. CI `1000931` (2026-12-10) and the owner's run of 2026-12-10 after e3. The mock's log (added in `5f228e0`) says why: `refresh refused (reused after the grace, family revoked, spent 7023 ms ago)`. A refresh token was rotated, and 7 s later the browser sent the old one again, so the rotated cookie never reached it. A likely cause: the refresh happened in a request whose response the browser dropped (a navigation or `invalidate` that superseded it), so its `Set-Cookie` was lost. Next: read that run's trace for the request that rotated it.
- [x] (Done 2026-12-10, slice e.) The public event page never shows the event's description: only its share preview (`og:description`) uses it. A business writes it in the wizard and may edit it after publishing (e1), so buyers should see it. Found by the e3 e2e on 2026-12-10. A storefront change; its route budget (63 KB) has room (62.2 KB).
- [x] Closed 2026-12-13 by F4 task a3 (C12's 3-hour window in catalog). Was: the home page lists the 24 soonest published events, past ones included (catalog does not filter by date). On a long-lived ticketmesh stack, old e2e events fill it, so the wizard's e2e checks the home page on the mock only. Decide whether the storefront should hide past events (a C1 change, both repos).
- [ ] Improve the app's top bar and footer (owner's request, 2026-12-10). Scope and design to agree first: what each area (storefront, Studio) shows in them, on phone and desktop, in both languages and themes.
- [ ] Checkpoint F3's review (2026-12-11): tap Pay → "Paid" against ticketmesh rose from p95 659 ms (Checkpoint (e)) to 768 ms, still inside the test's limit (the page adds at most 300 ms to the saga); the saga's own time is what grew, so watch it at the next checkpoint before it is read as a trend.
- [ ] The C4 export command runs `npx -y @mermaid-js/mermaid-cli` unpinned, so each render may fetch a new release past the dependency cooldown; pin a version in both repos' `docs/architecture.md` (ask first: it is a tool the docs tell people to install).
- [ ] Checkpoint (b)'s review (F4, 2026-12-14): when the gateway refuses a call with 400, the BFF logs only the code and request id (`draft not saved (validation_failed, …)`), not the `details` naming the field; finding b4's failure against ticketmesh took catalog's own logs. Log the details' field paths (not their values) for 4xx answers.
- [ ] Checkpoint (b)'s review: `/studio/geocode`'s rate limit and cache live in one server instance's memory; on Vercel each instance keeps its own, so the one-a-second promise to Nominatim holds per instance only (accepted in slice (b)'s risks). If the Studio ever has real traffic, move both to a shared store or a geocoder with a key.
- [ ] The component INP probes fail now and then on the CI runner with no change to their components: the block editor's 2,000-seat typing probe measured 590 ms (`1000931`, 2026-12-10) and 235.6 ms (`fe3680a`, 2026-12-14) against 200 ms, and passed on the next runs. A shared runner's CPU is not the budget's phone. Options to decide with the owner (relaxing or retrying a test needs the owner's OK): keep the 200 ms gate for local Chromium runs and report the number in CI, or measure on the runner over several runs and gate on the median.
- [ ] Flaky (ticketmesh's images checkpoint, 2026-12-14): CI at `0c38ea9` failed the Chromium component test of the venue form's location: axe found `color-contrast` on a `#location` button carrying `hover:bg-text hover:text-ground`, then passed at `02e0d4f` with no code change. Likely axe measured the button mid-hover transition. Reproduce (run that test repeatedly), then either move the pointer away or disable transitions in component tests, never by relaxing the axe rule.
