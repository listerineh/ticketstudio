import { createRequire } from 'node:module';
import { type Browser, type BrowserContext, type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';
import { makeCode, turnOff } from './referral-codes.js';
import { EVENT } from './sample-event.js';

// F5 slice c, task c4: a buyer a link brought sees the discount at checkout, pays the total
// shown, and finds the same lines on the order; a 100% code needs no card; a code turned off
// while checkout is open shows the new price to confirm, with JavaScript off too. Places in Pista
// (15 each), so these tests never race the seat tests for Platea or Balcón seats. axe runs on
// checkout and the order with a discount, in both themes and both languages.
const run = Date.now().toString(36).slice(-5).toUpperCase();
const ORDER = /\/orders\/[0-9a-f-]{36}$/;
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** axe at 0 on the page now open, in both themes and both languages (checkpoint c). */
async function expectNoAxeViolations(page: Page) {
	const path = new URL(page.url()).pathname;
	for (const url of [path, `/es${path}`])
		for (const colorScheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme });
			await page.goto(url);
			await page.addScriptTag({ path: axePath });
			const found = await page.evaluate(async () => {
				const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
				const results = await axe.run(document, { resultTypes: ['violations'] });
				return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
			});
			expect(found, `${url}, ${colorScheme}`).toEqual([]);
		}
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto(path);
}

/** A new buyer who opened `code`'s link, holding `places` in Pista, on checkout. */
async function buyerAtCheckout(browser: Browser, code: string, places: number) {
	// axe goes in as an inline script, which the app's CSP rightly refuses (guards.e2e.ts checks it).
	const context = await browser.newContext({ bypassCSP: true });
	const page = await context.newPage();
	await registerBuyer(page);
	await page.goto(`/r/${code}`);
	await expect(page).toHaveURL(new RegExp(`${EVENT}$`));
	await page.goto(`${EVENT}/pista?zones=pista:${places}`);
	await page.getByRole('button', { name: `Hold ${places} for 10 minutes` }).click();
	await page
		.getByRole('complementary', { name: 'Held for you' })
		.getByRole('link', { name: 'Pay' })
		.click();
	await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
	return { context, page };
}

const lines = (page: Page) => page.locator('dl');

test.describe('c4: the discount at checkout', () => {
	test.describe.configure({ mode: 'serial' });
	let contexts: BrowserContext[] = [];
	test.afterEach(async () => {
		await Promise.all(contexts.map((c) => c.close()));
		contexts = [];
	});

	test('a 20% code: the discount line, the total paid, the same lines on the order', async ({
		page,
		browser
	}) => {
		const label = `Radio ${run}`;
		const code = await makeCode(page, label, false, 20);
		const buyer = await buyerAtCheckout(browser, code, 2);
		contexts.push(buyer.context);
		const checkout = buyer.page;

		await expect(lines(checkout)).toContainText('Subtotal');
		await expect(lines(checkout)).toContainText('$30');
		await expect(lines(checkout).locator('[data-discount]')).toHaveText('−$6');
		await expect(lines(checkout)).toContainText(`${label} discount`);
		await expect(lines(checkout).locator('[data-total]')).toHaveText('$24');
		await expectNoAxeViolations(checkout);

		await checkout.getByRole('radio', { name: 'Approved card' }).check();
		await checkout.getByRole('button', { name: 'Pay $24' }).click();
		await expect(checkout).toHaveURL(ORDER);
		await expect(checkout.getByRole('heading', { level: 1 })).toHaveText('Paid', {
			timeout: 15_000
		});
		await expect(checkout.locator('[data-discount]')).toHaveText('−$6');
		await expect(checkout.locator('[data-total]')).toHaveText('$24');
		await expectNoAxeViolations(checkout);
	});

	test('a 100% code: no card, "Get tickets", paid at once', async ({ page, browser }) => {
		const code = await makeCode(page, `Free ${run}`, false, 100);
		const buyer = await buyerAtCheckout(browser, code, 1);
		contexts.push(buyer.context);
		const checkout = buyer.page;

		await expect(checkout.locator('[data-total]')).toHaveText('$0');
		await expect(
			checkout.getByText('Your code covers the whole price: no card needed.')
		).toBeVisible();
		await expect(checkout.getByRole('radio')).toHaveCount(0);
		await checkout.getByRole('button', { name: 'Get tickets' }).click();
		await expect(checkout).toHaveURL(ORDER);
		await expect(checkout.getByRole('heading', { level: 1 })).toHaveText('Paid');
		await expect(checkout.locator('[data-total]')).toHaveText('$0');
	});

	test('a code turned off meanwhile: the new price to confirm, with no JavaScript', async ({
		page,
		browser
	}) => {
		const code = await makeCode(page, `Late ${run}`, false, 20);
		const buyer = await buyerAtCheckout(browser, code, 1);
		contexts.push(buyer.context);
		const at = buyer.page.url();
		// The same buyer, now with JavaScript off: every step below is a plain form post.
		const plain = await browser.newContext({ javaScriptEnabled: false });
		contexts.push(plain);
		await plain.addCookies(await buyer.context.cookies());
		const checkout = await plain.newPage();
		await checkout.goto(at);
		await expect(checkout.locator('[data-total]')).toHaveText('$12');

		await turnOff(page, code);
		await checkout.getByRole('radio', { name: 'Approved card' }).check();
		await checkout.getByRole('button', { name: 'Pay $12' }).click();
		await expect(
			checkout.getByText('The price changed to $15. Check it, then confirm to go on.')
		).toBeVisible();
		await expect(checkout.locator('[data-total]')).toHaveText('$15');
		await checkout.getByRole('radio', { name: 'Approved card' }).check();
		await checkout.getByRole('button', { name: 'Pay $15' }).click();
		await expect(checkout).toHaveURL(ORDER);
		// No JavaScript follows the payment live: the order page says where it is on each load.
		await expect(async () => {
			await checkout.reload();
			await expect(checkout.getByRole('heading', { level: 1 })).toHaveText('Paid');
		}).toPass({ timeout: 15_000 });
		await expect(checkout.locator('[data-total]')).toHaveText('$15');
	});
});
