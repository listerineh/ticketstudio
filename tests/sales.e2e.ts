import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { BUSINESS, REAL, logInTo, registerBuyer } from './accounts.js';
import { buyOneSeat, publishNew } from './new-event.js';

// F6 slice (d), d5: a business reads how its event sells (A10, C26). The event is this run's own
// (50 seats at $20), so its numbers are exact: nothing sold, then one seat at full price, then
// one with a referral code's 20% off. A payment counts a moment after it is made, so the page is
// read again until it shows. Reached from the event's Studio page, with and without JavaScript,
// and axe finds nothing in either theme or language. Mock and real.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** Against ticketmesh, this run's business; against the mock, the wizard's own business. */
const OWNER = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };
const run = Date.now().toString(36);
const name = `E2E Sales ${run}`;

const cells = (page: Page, row: string) => page.locator(`tr[${row}] td`);

/** Follows Refresh until the revenue is `amount`. */
async function refreshUntil(page: Page, amount: string) {
	await expect(async () => {
		await page.getByRole('link', { name: 'Refresh' }).click();
		await expect(page.locator('[data-revenue]')).toHaveText(amount, { timeout: 1_000 });
	}).toPass({ timeout: 15_000 });
}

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

test.describe('d5: how an event sells', () => {
	// axe goes in as an inline script, which the app's CSP rightly refuses.
	test.use({ bypassCSP: true });

	test('sales and a referral discount show per block and in total', async ({ page, browser }) => {
		test.setTimeout(120_000);
		await logInTo(page, OWNER, /\/studio$/);
		const id = await publishNew(page, name);
		const href = await page
			.getByRole('link', { name: 'Open the public page' })
			.getAttribute('href');
		const publicHref = new URL(href!, page.url()).pathname;

		// A code with 20% off, for the second buyer.
		await page.goto(`/studio/events/${id}/referrals`);
		await page.getByLabel(/^Who it is for/).fill(`Sales ${run}`);
		const field = page.getByRole('textbox', { name: 'Code', exact: true });
		await expect(field).not.toHaveValue('');
		const code = await field.inputValue();
		await page.getByRole('radio', { name: 'A percentage' }).check();
		await page.getByLabel(/^Percentage off/).fill('20');
		await page.getByRole('button', { name: 'Create the code' }).click();
		await expect(page.locator(`[data-code="${code}"]`).filter({ visible: true })).toBeVisible();

		await page.goto(`/studio/events/${id}`);
		await page.getByRole('link', { name: 'Sales', exact: true }).click();
		await expect(page).toHaveURL(new RegExp(`/studio/events/${id}/sales$`));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sales');
		await refreshUntil(page, '$0');
		await expect(page.locator('[data-sold]')).toContainText('0 of 50');

		const buy = async (link?: string) => {
			const context = await browser.newContext();
			const buyer = await context.newPage();
			await registerBuyer(buyer);
			if (link) await buyer.goto(link);
			await buyOneSeat(buyer, publicHref);
			await context.close();
		};

		await buy();
		await refreshUntil(page, '$20');
		await expect(cells(page, 'data-block')).toHaveText(['$20', '1 of 50', '$20']);
		await expect(cells(page, 'data-total')).toHaveText(['1 of 50', '$20']);
		await expect(page.locator('tr[data-discounts]')).toHaveCount(0);

		await buy(`/r/${code}`);
		await refreshUntil(page, '$36');
		await expect(page.locator('tr[data-block]').getByRole('rowheader')).toContainText('Section');
		await expect(cells(page, 'data-block')).toHaveText(['$20', '2 of 50', '$40']);
		await expect(cells(page, 'data-gross')).toHaveText(['$40']);
		await expect(cells(page, 'data-discounts')).toHaveText(['-$4']);
		await expect(cells(page, 'data-total')).toHaveText(['2 of 50', '$36']);
		await expect(page.getByText(/^Counting since /)).toBeVisible();
		await expectNoAxeViolations(page);

		// The same numbers with JavaScript off, from the event's page and through Refresh.
		const plain = await browser.newContext({ javaScriptEnabled: false });
		await plain.addCookies(await page.context().cookies());
		const studio = await plain.newPage();
		await studio.goto(`/studio/events/${id}`);
		await studio.getByRole('link', { name: 'Sales', exact: true }).click();
		await studio.getByRole('link', { name: 'Refresh' }).click();
		await expect(studio.locator('[data-revenue]')).toHaveText('$36');
		await plain.close();
	});
});
