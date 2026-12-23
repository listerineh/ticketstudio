import { type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';
import { leaveUnpaid } from './pay-on-page.js';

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

test('an order left unpaid says so when its hold runs out, and stays in My tickets, expired', async ({
	page
}) => {
	const { checkout } = await holdAndCheckout(page);
	await page.goto(checkout);
	await leaveUnpaid(page);
	const link = await page.getByRole('link', { name: 'Continue to payment' }).getAttribute('href');
	await expect(page.locator('h1[data-status="expired"]')).toHaveText('Your hold ran out', {
		timeout: 15_000
	});
	await expect(page.getByRole('link', { name: 'Continue to payment' })).toHaveCount(0);

	// Its payment page is closed too, so nobody pays for seats that went back on sale.
	await page.goto(link!);
	await expect(page.getByRole('heading', { name: 'This payment is closed' })).toBeVisible();
	await page.goto('/orders');
	const row = page.locator('[data-status="expired"]:visible');
	await expect(row).toHaveCount(1);
	await expect(row).toContainText('Expired');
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
