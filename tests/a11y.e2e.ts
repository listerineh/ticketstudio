import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { menu, registerBuyer } from './accounts.js';
import { ORDER, SETTLE_MS, leaveUnpaid } from './pay-on-page.js';
import { EVENT as event } from './sample-event.js';

// Checkpoint F2: axe at 0 on every box-office page, in both languages and both themes. The
// component specs run axe without layout; here the pages are real, fonts and all, so colour
// contrast is checked too. Places in Pista, not Platea seats: the mock keeps what is held for
// the whole run, and Platea's seats are counted out by storefront.e2e.ts.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

async function expectNoAxeViolations(page: Page, label: string) {
	await page.addScriptTag({ path: axePath });
	const found = await page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
	expect(found, label).toEqual([]);
}

/** The same page in Spanish: the locale is the path's first segment. */
const es = (path: string) => `/es${path === '/' ? '' : path}`;

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe, ${colorScheme} theme`, () => {
		// axe goes in as an inline script, which the app's CSP rightly refuses; guards.e2e.ts
		// checks the CSP itself.
		test.use({ colorScheme, bypassCSP: true });
		test.describe.configure({ mode: 'serial' });

		test('pages anyone can open', async ({ page }) => {
			for (const path of [
				'/',
				'/?city=cuenca',
				'/?city=no-such-city',
				'/?near=-0.21,-78.49&city=quito',
				'/?near=-2.7,-79.25',
				'/?near=10,-30&radius=100',
				event,
				`${event}/platea`,
				`${event}/pista?zones=pista:2`,
				'/auth/login',
				'/auth/register',
				'/no-such-page'
			]) {
				for (const url of [path, es(path)]) {
					await page.goto(url);
					await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
					await expectNoAxeViolations(page, url);
				}
			}
		});

		test('a buyer’s pages: the hold, checkout, the order, My tickets', async ({ page }) => {
			await registerBuyer(page);
			await page.goto(`${event}/pista?zones=pista:1`);
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			const bar = page.getByRole('complementary', { name: 'Held for you' });
			await expect(bar).toBeVisible();
			const held = `${event}/pista`;
			await bar.getByRole('link', { name: 'Pay' }).click();
			await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
			const checkout = new URL(page.url()).pathname;
			for (const url of [held, es(held), checkout, es(checkout)]) {
				await page.goto(url);
				await expectNoAxeViolations(page, url);
			}
			await page.goto(checkout);
			// F7: the order while it waits for its payment, the sample payment page, then paid.
			const order = await leaveUnpaid(page);
			const orderPages = [order, es(order), '/orders', es('/orders')];
			for (const url of orderPages) {
				await page.goto(url);
				await expectNoAxeViolations(page, `${url}, waiting for its payment`);
			}
			await page.goto(order);
			await page.getByRole('link', { name: 'Continue to payment' }).click();
			await expectNoAxeViolations(page, 'the payment page');
			await page.getByRole('button', { name: 'Refuse' }).click();
			await expectNoAxeViolations(page, 'the payment page, refused');
			await page.getByRole('button', { name: 'Approve' }).click();
			await expect(page).toHaveURL(ORDER);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paid', {
				timeout: SETTLE_MS
			});
			for (const url of orderPages) {
				await page.goto(url);
				await expectNoAxeViolations(page, `${url}, paid`);
			}
		});

		// Desktop pass a5: the header's menu, open, signed in and not, at both widths.
		test('the header’s menu, open', async ({ page }) => {
			for (const width of [1280, 390]) {
				await page.setViewportSize({ width, height: 800 });
				for (const url of ['/', es('/')]) {
					await page.goto(url);
					await menu(page);
					await expectNoAxeViolations(page, `${url} menu at ${width}`);
				}
			}
			await registerBuyer(page);
			await page.goto('/orders');
			await menu(page);
			await expectNoAxeViolations(page, '/orders menu, signed in');
		});
	});
}
