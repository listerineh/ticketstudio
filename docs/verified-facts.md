# Verified facts

Only numbers that were measured, each with how it was measured and under what conditions. Nothing here is an estimate.

## Phase 1

- 2026-11-29, Node 24.14.1, SvelteKit 3.2.0, Svelte 5.57.3, Vite 8.3.8, macOS arm64:
  - **Gates:** the scaffold (task 1) passed `npm run check` (0 errors, 0 warnings), `npm run lint`, `npm run build`, Vitest 2 of 2 (both languages define the same messages; none is empty) and Playwright 2 of 2. The e2e cover English by default and the language switch to Spanish and back.
  - **Bug found:** the language-switch e2e failed on the first run. Paraglide's default strategy ignored the URL, so `/es` rendered in English. The fix put `url` first in the strategy.
- 2026-11-29, same toolchain: the home page with no components ships **22.8 KB of JavaScript gzipped** (54.7 KB raw, 12 files). Measured over every entry in the Vite client manifest and its imports, after `npm run build`. This is the framework baseline that the spec's budget (120 KB on the event page) is measured against.
- 2026-11-29, GitHub Actions (ubuntu-latest, Node 24 from `.nvmrc`): the first CI run failed in lint on a clean checkout, because Paraglide's generated files under `project.inlang/` were unformatted. After ignoring them, run `ca2b9fc` passed all three jobs: commits 22 s, quality 48 s (check, lint, unit, build), browser 58 s (Chromium, component tests, e2e). Checkpoint A met.
