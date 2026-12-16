# Plan: the desktop pass (between F5 and F6)

The owner's request of 2026-12-15 (`tasks/todo.md`): TicketStudio is designed for the phone, and its desktop must be designed to the same standard, not a stretched phone (PRODUCT.md, Operating Context). Chosen by the owner on 2026-12-16 to come before F6, so the admin pages are built on the desktop patterns instead of being redone. Layout in CSS; no new JavaScript; budgets unchanged.

## The audit (2026-12-16, sandbox, mock, 1440 × 900, dark theme, English)

Measured in the browser and from each route's width classes. Not yet looked at: 1280 px (the same classes apply, since the widest container is 1152 px), the light theme and Spanish, which change colour and text length, not layout.

1. **Three left edges that do not line up.** The header and footer sit in a 1152 px container (`max-w-6xl`). Most pages sit in a 768 px column (`max-w-3xl`) centred on its own, so at 1440 px their content starts 192 px to the right of the logo. Other widths in use: 672 px (checkout, an order), 448 px (login, register), 896 px (referral results), 1280 px (the venue editor). The event page uses two in one page: its title in 1152 px, the room in 768 px.
2. **Only three layouts change at desktop:** the home page's list (three columns), the event wizard (a step rail beside the form, aligned with the header), and the block editor (three columns). Every other page is the phone's layout, centred.
3. **The section picker puts the seat map below the fold.** The room plan comes first and the seats after it; at 1440 × 900 only the legend is visible and the buyer scrolls to pick. The page's task is the map.
4. **Lists are cards in one column.** The Studio's events and venues and the buyer's My tickets show one card per row at 768 px; at a desk, a business compares dates, places and tickets left, which a table with columns reads faster.
5. **Forms come after their lists.** On the referral codes page the form to make a code is below every code; on an event's Studio page the facts, sharing and the details form are one long column.
6. **Checkout and an order are one column of 672 px:** what is held, the total and the cards are read in turn, with the pay button at the end.
7. **The event page's title is set in Geist at about 40 px in a 1152 px column.** The surface brief's poster (the name in the condensed display face, set huge and filling the width) is what the phone was designed from; at desktop it reads as a document heading. A design question for the owner, not a width bug (decision 6).

What already works at desktop and stays: the wizard's rail, the block editor's three columns, the home page's three-column list, the referral results table.

## Decisions this pass needs (proposed 2026-12-16; all seven confirmed by the owner on 2026-12-16, decision 6 as option a)

1. **One page grid.** The header, the footer and every page share one container (1152 px with the same padding). A page that reads better narrow keeps a narrow column inside it, aligned to the grid's left edge, not centred on its own. So every page starts under the logo.
2. **Desktop from 1024 px (`lg`).** Below it, the phone's layout, wider. At and above it, each page's desktop layout. Checked at 1024, 1280 and 1440 px.
3. **Layout lives in CSS classes, not in the templates.** Svelte compiles class strings into the page's JavaScript, and two pages have no room left (the referral codes page at 62.999 KB of 63, the event page at 64.0 of 64.5). The grid and the few desktop layouts become named classes in the design system's CSS (for example `.page`, `.page-narrow`, `.split`), so a page names one short class and its JavaScript does not grow. Each slice measures every touched route's budget.
4. **The desktop layout per area:**
   - **Storefront:** the event page with the room plan beside the event's facts; the section picker with the seat map beside the plan and the pick's summary, so the map is in the first viewport; checkout in two columns (what is held and the total beside the cards, the total kept in view); an order the same; My tickets as a table.
   - **Studio:** the events and venues lists as tables (date, name, venue, tickets left, status); an event's Studio page in two columns (facts and sharing beside the details form); the referral codes beside the form to make one; the results table aligned to the grid.
   - **Login and register:** stay narrow, aligned to the grid.
5. **How the e2e guard it: layout assertions, not pixel snapshots.** Pixel snapshots differ between the owner's Mac and CI's Linux and would fail on fonts alone. Instead, a desktop project in Playwright (1440 × 900) asserts the layout with bounding boxes: every page's content starts at the header's left edge; the seat map is beside the plan and inside the first viewport; checkout's total is beside the cards. Screenshots at 1440 px are attached to the report for a person to look at, not compared. axe runs at both widths.
6. **The event page's poster at desktop (owner's call; the owner chose (a)).** (a) Keep the current heading and only fix the layout; or (b) carry the phone's poster to desktop: the name in the display face, set to the width, the date and place as bands. (b) is a design change to the storefront's first surface; it would get its own design pass and the owner's review of screenshots before it ships.
7. **The top bar and footer go in this pass** (the owner's other request in `tasks/todo.md`): on the grid of decision 1, and what each area shows in them agreed with the owner with screenshots at both widths before building.

## Slices (confirmed with the decisions, 2026-12-16)

- **(a) The grid:** the page container and the CSS classes (decisions 1–3), every page moved onto it, the top bar and footer (decision 7), the desktop Playwright project and its first assertion (every page aligned). Checkpoint: e2e on both stacks, budgets measured, axe at both widths.
- **(b) The storefront:** the event page, the section picker, checkout, an order, My tickets (decision 4), and decision 6 if the owner picks (b).
- **(c) The Studio:** the lists as tables, an event's Studio page, the referral codes and results, the venue pages.

## Slice (a): the grid

### Tasks

- [x] **a1, the page grid.** The design system's CSS gains the layout classes (decision 3): `.page` (the 1152 px container with the header's padding), `.page-narrow` (a reading column aligned to its left edge) and `.split` (two columns from `lg`, one below). The header and footer use `.page`; every route moves onto `.page` or `.page-narrow` instead of its own `mx-auto max-w-*`. Nothing else changes in this task: same order, same content. Done when every page's content starts at the logo's left edge at 1024, 1280 and 1440 px, both themes and languages look as before on the phone, the gate passes, and every route's budget is measured from the build (none may grow by more than what the class names cost, and the two pages at their limit must still pass).
  - Built 2026-12-16: `.page`, `.page-narrow` (its width from `--narrow`, 45rem unless a page sets it: 39rem checkout and an order, 53rem the referral results, 25.5rem login and register, 65ch the error page) and `.band-inset` (a full-width poster band whose words sit on the grid from 640 px; on a phone each band keeps its own inset) in `src/routes/layout.css`. `.split` waits for slice (b), its first user. 20 files moved onto them. Checked in the browser against the mock: on every page a business member and a buyer open (12), the first words of the content start at the logo's left edge at 1440 px (x = 168), and on the pages checked at 1280 (x = 88) and 1024 (x = 24); on a 375 px phone the home page's insets are unchanged (bands 20 px, content 16 px). Changed on a phone: login, register and the error page's text move from 20 to 16 px, the gutter every other page uses. Left for slice (b): the hold bar, a bordered box 1152 px wide from 640 px, which stands 24 px outside the grid's content on each side. Budgets, all lower than before: home 57.9, event page 63.97 (64.5), seat picker 69.0, checkout 58.9, order 55.5, My tickets 56.7, Studio 56.3, venues 54.8, venue editor 74.3, wizard 82.0, new event 58.9, referral codes 62.96 (63), referral results 55.9, event's Studio page 62.9 KB. Sandbox gate: svelte-check 0 errors, eslint and prettier clean, server vitest 647 passed. Owner's e2e: 174 passed against the mock and 168 against ticketmesh, lapse 3 of 3 on both ([verified facts](../docs/verified-facts.md)).
- [x] **a2, the desktop e2e project.** A Playwright project at 1440 × 900 beside the phone's, running the layout spec only (decision 5): for every page a signed-out buyer, a buyer and a business member can open, the main content's left edge equals the header's within 1 px; screenshots of each attached to the report; axe at 1440 px on the pages the a11y specs already cover. Done when it passes against the mock in the sandbox's checks and the owner's runs on both stacks.
  - Built 2026-12-16: `playwright.config.ts` has two projects, `default` (every `*.e2e.ts`, at Playwright's 1280 × 720, as before) and `desktop` (every `*.layout.ts`, at 1440 × 900). `tests/desktop.layout.ts` opens 21 pages in four tests (a visitor's 8, including Spanish and the 404; a buyer's hold, checkout, order and My tickets; the organizer's Studio, event page, referral codes and results; a business's venues, new venue, a venue's editor, new event and the wizard's layout step, from a venue and a draft it makes) and on each asserts that the leftmost visible words or field in `main` are within 1 px of the logo's left edge, that nothing scrolls sideways, and axe at 0 in both themes; a full-page screenshot of each is attached to the report. The measure was tried in the sandbox's browser against the mock at 1440: login, new event, new venue, a venue's editor and the wizard's layout step at x = 168 (the logo), the venues list at 167; the rest were measured the same way in a1. Owner's runs: the project 4 of 4; the whole suite 178 passed against the mock and 172 against ticketmesh, lapse 3 of 3 on both, after two fixes the runs found (the spec's theme switch, and the mock's simulated buyer that made a7 flaky) ([verified facts](../docs/verified-facts.md)).
- [ ] **a3, the top bar and footer, agreed first (decision 7).** Screenshots of today's header and footer at 390 and 1440 px, in both areas (storefront, Studio), and a proposal of what each shows at each width, for the owner to confirm before building. Nothing is built in a3.
- [ ] **a4, the top bar and footer, built** as the owner confirmed in a3, on the grid, with their e2e and axe.

### Checkpoint (a)

- [ ] Both CIs green; `contracts/http` unchanged.
- [ ] e2e on both stacks, the desktop project included; axe at 0 at both widths; every budget measured.
- [ ] Docs: this plan, `docs/architecture.md` if the shell's structure changed, the READMEs' status; verified facts.
- [ ] Review; slice (b)'s tasks detailed.

## Risks

| Risk                                                           | Impact | Mitigation                                                                                                          |
| -------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------- |
| A page at its budget grows with the new classes                | High   | Decision 3; measured on every touched route before each commit                                                      |
| Tables on a phone                                              | Medium | A table only from `lg`; below it, the cards as today                                                                |
| The seat map beside the plan is too narrow for a large section | Medium | The map's column takes the larger share; a section wider than its column scrolls inside it, as it does on the phone |
| Layout assertions are brittle                                  | Low    | Assert edges and order with a tolerance, never exact pixels                                                         |
