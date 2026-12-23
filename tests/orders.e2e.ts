import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';
import { ORDER, SETTLE_MS, leaveUnpaid, payOnPage } from './pay-on-page.js';
import { EVENT } from './sample-event.js';

// e3, S7: My tickets. playwright.config.ts pages it by 2 (ORDERS_PAGE_SIZE), so three orders
// make a second page. One buyer, one flow, tests in order.
// Balcón, not Platea: CI runs this file beside storefront.e2e.ts on another worker, and the mock's
// seats are shared, so two files taking "the first free seats" of one section race each other.
const balcon = `${EVENT}/balcon`;
const name = (id: string) => id.replace(/^balcon-/, 'Balcón ');
const bar = (page: Page) => page.getByRole('complementary', { name: 'Held for you' });
// An order's row: a card below 1024 px, a table row from there (desktop pass B5); one shows.
const list = (page: Page) =>
	page.getByRole('region', { name: 'My tickets' }).locator('[data-status]:visible');

async function freeSeats(page: Page, count: number): Promise<string[]> {
	await page.goto(balcon);
	await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
	const ids = await page
		.locator('[role="gridcell"][data-state="available"]')
		.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-seat') ?? ''));
	const seats = ids.slice(0, count);
	expect(seats).toHaveLength(count);
	return seats;
}

/** Holds one seat and follows Pay to checkout; returns checkout's path. */
async function holdToCheckout(page: Page, id: string): Promise<string> {
	await page.goto(`${balcon}?seats=${id}`);
	await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
	await bar(page).getByRole('link', { name: 'Pay' }).click();
	await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
	return new URL(page.url()).pathname;
}

test.describe('e3: my tickets', () => {
	test.describe.configure({ mode: 'serial' });
	let context: BrowserContext;
	let page: Page;
	let seats: string[];

	test.beforeAll(async ({ browser }) => {
		context = await browser.newContext();
		page = await context.newPage();
		await registerBuyer(page);
		seats = await freeSeats(page, 4);
	});
	test.afterAll(async () => context.close());

	test('a new buyer finds My tickets in the header and an empty list', async () => {
		await page.goto('/');
		await page.getByRole('banner').getByRole('link', { name: 'My tickets' }).click();
		await expect(page).toHaveURL(/\/orders$/);
		await expect(page.getByRole('heading', { name: 'No tickets yet' })).toBeVisible();
	});

	test('newest first: one waiting for its payment, a paid one, then a second page', async () => {
		const [a, b, c] = seats;
		await holdToCheckout(page, a);
		await payOnPage(page);
		await holdToCheckout(page, b);
		await payOnPage(page);
		await holdToCheckout(page, c);
		const waiting = await leaveUnpaid(page);

		await page.goto('/orders');
		await expect(list(page)).toHaveCount(2);
		await expect(list(page).nth(0)).toHaveAttribute('data-status', 'awaiting_payment');
		await expect(list(page).nth(0)).toContainText('Payment pending');
		await expect(list(page).nth(0)).toContainText(name(c));
		await expect(list(page).nth(1)).toHaveAttribute('data-status', 'paid');
		await expect(list(page).nth(1)).toContainText(name(b));

		await page.getByRole('link', { name: 'Older orders' }).click();
		await expect(list(page)).toHaveCount(1);
		await expect(list(page).nth(0)).toContainText(name(a));
		await page.getByRole('link', { name: 'Newest orders' }).click();
		await expect(list(page).nth(0)).toContainText(name(c));

		// Its hold leads the list, and Pay there goes on with the order that waits.
		const held = page.getByRole('region', { name: 'Held for you' });
		await held.getByRole('link', { name: 'Pay' }).click();
		await expect(page).toHaveURL(new RegExp(`${waiting}$`));
		await page.getByRole('link', { name: 'Continue to payment' }).click();
		await page.getByRole('button', { name: 'Approve' }).click();
		await expect(page).toHaveURL(ORDER);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paid', {
			timeout: SETTLE_MS
		});
		await page.goto('/orders');
		await expect(held).toHaveCount(0);
		await expect(list(page).nth(0)).toHaveAttribute('data-status', 'paid');
		await list(page).nth(0).getByRole('link').click();
		await expect(page).toHaveURL(new RegExp(`${waiting}$`));
	});

	test('a running hold heads the list with its time left and Pay', async () => {
		await page.goto(`${balcon}?seats=${seats[3]}`);
		await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
		await expect(bar(page)).toBeVisible();
		await page.goto('/orders');
		const held = page.getByRole('region', { name: 'Held for you' });
		await expect(held).toContainText(name(seats[3]));
		await expect(held.getByRole('timer')).toHaveText(/^(10:00|9:\d\d) left$/);
		await held.getByRole('link', { name: 'Pay' }).click();
		await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
	});

	test('without JavaScript the list and its pages work', async ({ browser }) => {
		const plain = await browser.newContext({
			javaScriptEnabled: false,
			storageState: await context.storageState()
		});
		const p = await plain.newPage();
		await p.goto('/orders');
		await expect(list(p)).toHaveCount(2);
		await p.getByRole('link', { name: 'Older orders' }).click();
		await expect(list(p)).toHaveCount(1);
		await plain.close();
	});

	test('another buyer sees none of it', async ({ browser }) => {
		const other = await browser.newContext();
		const p = await other.newPage();
		await registerBuyer(p);
		await p.goto('/orders');
		await expect(p.getByRole('heading', { name: 'No tickets yet' })).toBeVisible();
		await expect(list(p)).toHaveCount(0);
		await other.close();
	});
});
