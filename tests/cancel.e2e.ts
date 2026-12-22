import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, REAL, logInTo, registerBuyer } from './accounts.js';
import { buyOneSeat, publishNew } from './new-event.js';

// F6 slice (c), c5: an admin cancels an event from the console (C23) and its page follows the
// refunds. The event is this run's own, published through the wizard and bought from first, so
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

test.describe('c5: an admin cancels an event', () => {
	test.describe.configure({ mode: 'serial' });
	// axe goes in as an inline script, which the app's CSP rightly refuses.
	test.use({ bypassCSP: true });
	let id: string;

	test.beforeAll(async ({ browser }) => {
		const studio = await browser.newContext();
		const member = await studio.newPage();
		await logInTo(member, OWNER, /\/studio$/);
		id = await publishNew(member, name);
		const href = await member
			.getByRole('link', { name: 'Open the public page' })
			.getAttribute('href');
		const publicHref = new URL(href!, member.url()).pathname;
		await studio.close();

		const buyers = await browser.newContext();
		const buyer = await buyers.newPage();
		await registerBuyer(buyer);
		await buyOneSeat(buyer, publicHref);
		await buyers.close();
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

		// It is final: its cancel page leads back.
		await page.goto(`/admin/events/${id}/cancel`);
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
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
