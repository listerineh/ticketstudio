import { type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';

// Checkpoint (c): a hold that runs out at checkout. Run by playwright.lapse.config.ts, where mock
// holds last 6 seconds instead of 10 minutes.
const platea = '/events/sample-band-live/platea';
const bar = (page: Page) => page.getByRole('complementary', { name: 'Held for you' });
const lapsed = (page: Page) => page.getByRole('heading', { name: 'Your hold ran out' });

/** Holds the first free Platea seat as a new buyer and returns it with the checkout's path. */
async function holdAndCheckout(page: Page) {
	await registerBuyer(page);
	await page.goto(platea);
	await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
	const id =
		(await page
			.locator('[role="gridcell"][data-state="available"]')
			.first()
			.getAttribute('data-seat')) ?? '';
	await page.goto(`${platea}?seats=${id}`);
	await page.getByRole('button', { name: /^Hold 1 for / }).click();
	const checkout = (await bar(page).getByRole('link', { name: 'Pay' }).getAttribute('href')) ?? '';
	return { id, checkout };
}

test('the countdown reaches zero at checkout and the page says the hold ran out', async ({
	page
}) => {
	const { id, checkout } = await holdAndCheckout(page);
	await page.goto(checkout);
	await expect(page.getByRole('timer')).toHaveText(/^0:0\d left$/);
	await page.evaluate(() => ((window as unknown as { same: boolean }).same = true));
	await expect(lapsed(page)).toBeVisible({ timeout: 15_000 });
	expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBe(true);
	await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0);

	// The seat is back on sale.
	await page.goto(platea);
	await expect(page.locator(`[data-seat="${id}"]`)).toHaveAttribute('data-state', 'available');
});

test('without JavaScript, paying a hold that ran out says so, and no order is placed', async ({
	browser
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	const finder = await browser.newPage();
	// Availability loads in the browser: find a free seat with JavaScript, hold it without. The
	// last one, so the test beside it (which takes the first) never races it for the same seat.
	await finder.goto(platea);
	await expect(finder.locator('[data-state="unknown"]')).toHaveCount(0);
	const id =
		(await finder
			.locator('[role="gridcell"][data-state="available"]')
			.last()
			.getAttribute('data-seat')) ?? '';
	await finder.close();

	await registerBuyer(page);
	await page.goto(`${platea}?seats=${id}`);
	await page.getByRole('button', { name: /^Hold 1 for / }).click();
	await bar(page).getByRole('link', { name: 'Pay' }).click();
	await expect(page.getByRole('button', { name: /^Pay / })).toBeVisible();

	await page.waitForTimeout(7_000); // past the 6-second hold
	await page.getByRole('button', { name: /^Pay / }).click();
	await expect(lapsed(page)).toBeVisible();
	await expect(page).not.toHaveURL(/\/orders\//);
	await context.close();
});
