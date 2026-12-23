import { createRequire } from 'node:module';
import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, REAL, logInTo, registerBuyer } from './accounts.js';
import { buyOneSeat, publishNew } from './new-event.js';

// F6 slice (c), c5 and c6: an admin cancels an event from the console (C23) and its page follows
// the refunds, while three buyers have it open: one paid, one is at checkout, one is picking. The
// event is this run's own, published through the wizard and bought from first, so
// the suite's sample event stays on sale. Mock and real.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** Against ticketmesh, this run's business; against the mock, the wizard's own business. */
const OWNER = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };
const name = `E2E Cancel ${Date.now().toString(36)}`;
const REASON = 'The artist is ill (e2e).';

async function expectNoAxeViolations(page: Page, label: string) {
	await page.addScriptTag({ path: axePath });
	const found = await page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
	expect(found, label).toEqual([]);
}

test.describe('c5 and c6: an admin cancels an event', () => {
	test.describe.configure({ mode: 'serial' });
	// axe goes in as an inline script, which the app's CSP rightly refuses.
	test.use({ bypassCSP: true });
	let id: string;
	let publicHref: string;
	let sectionHref: string;
	let orderPath: string;
	// Each buyer keeps the page it had open when the event was cancelled.
	let paid: Page;
	let paying: Page;
	let picking: Page;
	const contexts: BrowserContext[] = [];

	test.beforeAll(async ({ browser }) => {
		const studio = await browser.newContext();
		const member = await studio.newPage();
		await logInTo(member, OWNER, /\/studio$/);
		id = await publishNew(member, name);
		const href = await member
			.getByRole('link', { name: 'Open the public page' })
			.getAttribute('href');
		publicHref = new URL(href!, member.url()).pathname;
		await studio.close();

		const newBuyer = async () => {
			// The options `test.use` gives `page` are not given to a context made by hand.
			const context = await browser.newContext({ bypassCSP: true });
			contexts.push(context);
			const page = await context.newPage();
			await registerBuyer(page);
			return page;
		};
		paid = await newBuyer();
		orderPath = await buyOneSeat(paid, publicHref);

		/** Picks the last free seat but `skip` in the event's section, and stays there. */
		const pick = async (page: Page, skip: number) => {
			await page.goto(publicHref);
			const link = await page.getByRole('link', { name: /^Section/ }).getAttribute('href');
			sectionHref = link!.split('#')[0];
			await page.goto(sectionHref);
			await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
			const free = page.locator('[role="gridcell"][data-state="available"]');
			const seat = await free.nth((await free.count()) - 1 - skip).getAttribute('data-seat');
			await page.goto(`${sectionHref}?seats=${seat}`);
			await expect(page.getByRole('button', { name: 'Hold 1 for 10 minutes' })).toBeVisible();
		};
		paying = await newBuyer();
		await pick(paying, 0);
		await paying.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
		await paying
			.getByRole('complementary', { name: 'Held for you' })
			.getByRole('link', { name: 'Pay' })
			.click();
		await expect(paying.getByRole('button', { name: /^Pay / })).toBeVisible();
		picking = await newBuyer();
		await pick(picking, 1);
	});
	test.afterAll(async () => {
		await Promise.all(contexts.map((c) => c.close()));
	});

	test('without JavaScript the page counts the orders and refuses a wrong name', async ({
		browser
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/events/${id}`);
		await page.getByRole('link', { name: 'Cancel the event' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}/cancel$`));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Cancel ${name}?`);
		await expect(page.getByText('Paid orders to refund: 1')).toBeVisible();
		await page.getByRole('textbox', { name: 'Reason' }).fill('   ');
		await page.getByRole('textbox', { name: "The event's name" }).fill('Another event');
		await page.getByRole('button', { name: 'Cancel it and refund' }).click();
		await expect(page.getByText('Write why, in 1 to 500 characters.')).toBeVisible();
		await expect(page.getByText("It doesn't match the event's name.")).toBeVisible();
		await expect(page.getByRole('textbox', { name: "The event's name" })).toHaveValue(
			'Another event'
		);
		await page.getByRole('link', { name: "Don't cancel it" }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
		await expect(page.getByText('On sale', { exact: true })).toBeVisible();
		await context.close();
	});

	test('the reason and the name cancel it, and the page follows the refund to its end', async ({
		page
	}) => {
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/es/admin/events/${id}/cancel`);
		await expect(page.getByRole('button', { name: 'Cancelarlo y reembolsar' })).toBeVisible();
		await expectNoAxeViolations(page, 'the cancel page in Spanish');

		await page.goto(`/admin/events/${id}/cancel`);
		await page.getByRole('textbox', { name: 'Reason' }).fill(REASON);
		await page.getByRole('textbox', { name: "The event's name" }).fill('Another event');
		await page.getByRole('button', { name: 'Cancel it and refund' }).click();
		await expect(page.getByText("It doesn't match the event's name.")).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Reason' })).toHaveValue(REASON);
		await expectNoAxeViolations(page, 'the cancel page, refused');

		await page.getByRole('textbox', { name: "The event's name" }).fill(` ${name} `);
		await page.getByRole('button', { name: 'Cancel it and refund' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}\\?cancelled$`));
		await expect(
			page.getByText('Cancelled. It is off the site, and its refunds are below.')
		).toBeVisible();
		// Read again by the page itself: nobody reloads it.
		await expect(page.getByText('All refunded. Orders: 1')).toBeVisible({ timeout: 20_000 });

		const why = page.getByRole('region', { name: 'Why it was cancelled' });
		await expect(why).toContainText(REASON);
		await expect(page.getByRole('link', { name: 'Cancel the event' })).toHaveCount(0);
		await expect(page.getByRole('link', { name: 'Unpublish' })).toHaveCount(0);
		const row = page.getByRole('region', { name: 'History' }).getByRole('listitem');
		await expect(row).toHaveCount(1);
		await expect(row).toContainText('Cancelled');
		await expect(row).toContainText(REASON);
		await expectNoAxeViolations(page, 'the cancelled event');

		await page.getByRole('link', { name: 'Open its public page' }).click();
		await expect(page).toHaveURL(new RegExp(`${publicHref}$`));
		await expect(page.getByRole('heading', { level: 2, name: 'Cancelled' })).toBeVisible();

		// It is final: its cancel page leads back.
		await page.goto(`/admin/events/${id}/cancel`);
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
	});

	test('the paid order, open since before, says so by itself: refunded, how much and why (c6)', async () => {
		await expect(paid).toHaveURL(new RegExp(`${orderPath}(\\?payment=done)?$`));
		await expect(paid.getByRole('heading', { level: 1 })).toHaveText('Event cancelled, refunded', {
			timeout: 20_000
		});
		await expect(paid.getByText('We refunded $20: everything you paid.')).toBeVisible();
		await expect(paid.locator('[data-reason]')).toContainText(REASON);
		await expectNoAxeViolations(paid, 'the refunded order');

		await paid.goto('/es/orders');
		const row = paid.locator('[data-status="refunded"]:visible');
		await expect(row).toContainText(name);
		await expect(row).toContainText('Evento cancelado');
		await expect(row).toContainText('Reembolsada');
		await expect(row).toContainText('$20');
		await expectNoAxeViolations(paid, 'My tickets in Spanish');
	});

	test('paying a hold open since before says the event was cancelled, and charges nothing (c6)', async () => {
		await paying.getByRole('button', { name: /^Pay / }).click();
		await expect(paying.getByRole('heading', { name: 'This event was cancelled' })).toBeVisible();
		await expect(paying.getByText(REASON)).toBeVisible();
		await expectNoAxeViolations(paying, 'checkout, cancelled');
		await paying.goto('/orders');
		await expect(paying.getByRole('heading', { name: 'No tickets yet' })).toBeVisible();
	});

	test('holding a pick open since before leads to the event’s page, which says why (c6)', async () => {
		await picking.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
		await expect(picking).toHaveURL(new RegExp(`${publicHref}$`));
		await expect(picking.getByRole('heading', { level: 1 })).toHaveText(name);
		await expect(picking.getByRole('heading', { level: 2, name: 'Cancelled' })).toBeVisible();
		await expect(picking.locator('[data-reason]')).toContainText(REASON);
		await expectNoAxeViolations(picking, 'the cancelled event');
	});

	test('its public page answers 200 without JavaScript, sells nothing, and no list has it (c6)', async ({
		browser
	}) => {
		const context = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 }
		});
		const page = await context.newPage();
		const response = await page.goto(`/es${publicHref}`);
		expect(response?.status()).toBe(200);
		await expect(page.getByRole('heading', { level: 2, name: 'Cancelado' })).toBeVisible();
		await expect(page.locator('[data-reason]')).toContainText(REASON);
		await expect(page.getByRole('link', { name: /^Sec/ })).toHaveCount(0);
		await page.goto(sectionHref);
		await expect(page).toHaveURL(new RegExp(`${publicHref}$`));
		await page.goto('/');
		await expect(page.getByText(name)).toHaveCount(0);
		await context.close();
	});

	test('a phone without JavaScript reads the reason, the refunds and the audit row', async ({
		browser
	}) => {
		const context = await browser.newContext({
			javaScriptEnabled: false,
			viewport: { width: 390, height: 844 }
		});
		const page = await context.newPage();
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/events/${id}`);
		await expect(page.getByText('All refunded. Orders: 1')).toBeVisible();
		await page.getByRole('link', { name: 'See it in the audit log' }).click();
		const row = page.locator('[data-audit]:visible');
		await expect(row).toHaveCount(1);
		await expect(row).toContainText('Cancelled');
		await expect(row).toContainText(REASON);
		await context.close();
	});

	test('the business reads the reason on the event’s Studio page', async ({ page }) => {
		await logInTo(page, OWNER, /\/studio$/);
		await page.goto(`/studio/events/${id}`);
		await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
		await expect(page.locator('[data-cancellation]')).toContainText(REASON);
		await expect(page.getByRole('button', { name: 'Save the details' })).toHaveCount(0);
		await expectNoAxeViolations(page, 'the cancelled event in the Studio');
	});
});
