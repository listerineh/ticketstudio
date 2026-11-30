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
