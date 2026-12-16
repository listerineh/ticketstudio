import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';
import { eventId, makeCode, turnOff } from './referral-codes.js';
import { EVENT } from './sample-event.js';

// F5 slice d, task d3: a business reads what each code brought. A buyer opens a 20% code's link
// (one visit) and pays for 2 places in Pista (15 each): the code's row reaches 1 visit, 1 paid
// order, 2 tickets and $6 given, a few seconds behind the payment (decision 4), so the page is
// reloaded until it does. The page is reached from the codes page and from the event's Studio
// page, works with JavaScript off, says when a code is off, and axe finds nothing in either
// theme or language.
const run = Date.now().toString(36).slice(-5).toUpperCase();
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

const row = (page: Page, code: string) => page.locator(`tr[data-code="${code}"]`);
const cells = (page: Page, code: string) => row(page, code).locator('td');

/** axe at 0 on the page now open, in both themes and both languages. */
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

test.describe('d3: results per referral code', () => {
	test.describe.configure({ mode: 'serial' });
	// axe goes in as an inline script, which the app's CSP rightly refuses (guards.e2e.ts checks it).
	test.use({ bypassCSP: true });

	test('a link opened and an order paid show in the code’s row and the total', async ({
		page,
		browser
	}) => {
		const label = `Results ${run}`;
		const code = await makeCode(page, label, false, 20);

		// The buyer: the link (one visit), 2 places, paid with the code's 20% off.
		const buyer = await browser.newContext();
		const shop = await buyer.newPage();
		await registerBuyer(shop);
		await shop.goto(`/r/${code}`);
		await expect(shop).toHaveURL(new RegExp(`${EVENT}$`));
		await shop.goto(`${EVENT}/pista?zones=pista:2`);
		await shop.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await shop
			.getByRole('complementary', { name: 'Held for you' })
			.getByRole('link', { name: 'Pay' })
			.click();
		await shop.getByRole('radio', { name: 'Approved card' }).check();
		await shop.getByRole('button', { name: 'Pay $24' }).click();
		await expect(shop.getByRole('heading', { level: 1 })).toHaveText('Paid', { timeout: 15_000 });
		await buyer.close();

		// The organizer, from the codes page's link.
		await page.getByRole('link', { name: 'See the results' }).click();
		await expect(page).toHaveURL(/\/referrals\/results$/);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Referral results');
		await expect(async () => {
			await page.reload();
			await expect(cells(page, code)).toHaveText(['1', '1', '2', '$6'], { timeout: 1_000 });
		}).toPass({ timeout: 15_000 });
		await expect(row(page, code).getByRole('rowheader')).toContainText(label);
		await expect(page.locator('tr[data-total] th')).toHaveText('Total');
		await expect(page.locator('tr[data-total] td')).toHaveCount(4);
		await expectNoAxeViolations(page);
	});

	test('from the event’s Studio page, with no JavaScript; a code that is off says so', async ({
		page,
		browser
	}) => {
		const code = await makeCode(page, `Quiet ${run}`);
		await turnOff(page, code);
		const plain = await browser.newContext({ javaScriptEnabled: false });
		await plain.addCookies(await page.context().cookies());
		const studio = await plain.newPage();
		await studio.goto(`/studio/events/${await eventId()}`);
		await studio.getByRole('link', { name: 'Referral results' }).click();
		await expect(studio).toHaveURL(/\/referrals\/results$/);
		await expect(row(studio, code).getByRole('rowheader')).toContainText('Off');
		await expect(cells(studio, code)).toHaveText(['0', '0', '0', '$0']);
		await plain.close();
	});
});
