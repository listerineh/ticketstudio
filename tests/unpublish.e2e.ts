import { createRequire } from 'node:module';
import { type BrowserContext, type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, REAL, logIn, registerBuyer } from './accounts.js';
import { buyOneSeat, publishNew } from './new-event.js';

// F6 slice (b), b5: an admin unpublishes an event from its console page (C22). The event is this
// run's own, published through the wizard and bought from first, so the suite's sample event
// stays on sale. The audit log then has the row (b6). After the unpublish its public page is 404 and the buyer's paid order still
// names it (decision 7, from the order's snapshot since ticketmesh's b5a). Mock and real.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** Against ticketmesh, this run's business; against the mock, the wizard's own business. */
const OWNER = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };
const name = `E2E Unpublish ${Date.now().toString(36)}`;
const REASON = 'The venue cancelled the date (e2e).';

async function expectNoAxeViolations(page: Page, label: string) {
	await page.addScriptTag({ path: axePath });
	const found = await page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
	expect(found, label).toEqual([]);
}

/**
 * Logs in and waits for the landing: a `goto` right after the click cancels the login request,
 * which ticketmesh answers more slowly than the mock.
 */
async function logInTo(page: Page, who: { email: string; password: string }, landing: RegExp) {
	await page.goto('/auth/login');
	await logIn(page, who);
	await expect(page).toHaveURL(landing);
}

test.describe('b5: an admin unpublishes an event', () => {
	test.describe.configure({ mode: 'serial' });
	// axe goes in as an inline script, which the app's CSP rightly refuses.
	test.use({ bypassCSP: true });
	let id: string;
	let publicHref: string;
	let orderPath: string;
	let buyer: Page;
	let buyerContext: BrowserContext;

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

		buyerContext = await browser.newContext();
		buyer = await buyerContext.newPage();
		await registerBuyer(buyer);
		orderPath = await buyOneSeat(buyer, publicHref);
	});
	test.afterAll(async () => buyerContext.close());

	test('the console page shows the event on sale, its business, an empty history', async ({
		page
	}) => {
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/events/${id}`);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
		await expect(page.getByText('On sale', { exact: true })).toBeVisible();
		await expect(page.getByText('Casa de la Música, Quito')).toBeVisible();
		const history = page.getByRole('region', { name: 'History' });
		await expect(history.getByText('No admin has acted on this event yet.')).toBeVisible();
		await expectNoAxeViolations(page, 'the event page');
		await page.goto(`/es/admin/events/${id}`);
		await expect(page.getByRole('link', { name: 'Despublicar' })).toBeVisible();
		await expectNoAxeViolations(page, 'the event page in Spanish');
	});

	test('without JavaScript Unpublish is its own page, and a blank reason is refused', async ({
		browser
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/events/${id}`);
		await page.getByRole('link', { name: 'Unpublish' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}/unpublish$`));
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(`Unpublish ${name}?`);
		await page.getByRole('textbox', { name: 'Reason' }).fill('   ');
		await page.getByRole('button', { name: 'Unpublish the event' }).click();
		await expect(page.getByText('Write why, in 1 to 500 characters.')).toBeVisible();
		await page.getByRole('link', { name: 'Keep it on sale' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
		await expect(page.getByText('On sale', { exact: true })).toBeVisible();
		await context.close();
	});

	test('the dialog asks for a reason; then the event is a draft with the row in its history', async ({
		page
	}) => {
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/events/${id}`);
		await page.getByRole('link', { name: 'Unpublish' }).click();
		const dialog = page.getByRole('dialog', { name: `Unpublish ${name}?` });
		await expect(dialog).toBeVisible();
		// The page stays where it was: the dialog came, not the unpublish page.
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
		// Focus moved into the dialog (bits-ui traps it there).
		await expect(dialog.locator(':focus')).toHaveCount(1);
		await expectNoAxeViolations(page, 'the dialog');
		await dialog.getByRole('button', { name: 'Keep it on sale' }).click();
		await expect(dialog).toBeHidden();

		await page.getByRole('link', { name: 'Unpublish' }).click();
		await dialog.getByRole('textbox', { name: 'Reason' }).fill(REASON);
		await dialog.getByRole('button', { name: 'Unpublish the event' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}\\?unpublished$`));
		await expect(dialog).toBeHidden();
		await expect(page.getByRole('status')).toContainText('Unpublished. It is a draft again');
		await expect(page.getByText('Draft', { exact: true })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Unpublish' })).toHaveCount(0);
		const row = page.getByRole('region', { name: 'History' }).getByRole('listitem');
		await expect(row).toHaveCount(1);
		await expect(row).toContainText('Unpublished');
		await expect(row).toContainText(REASON);
		await expect(row).toContainText(`by ${ADMIN.email}`);
	});

	test('the audit log has the row, by event and by business (b6)', async ({ page }) => {
		await logInTo(page, ADMIN, /\/admin$/);
		const rows = page.locator('[data-audit]:visible');
		// Newest first, but another worker may act too: this event's row, not the first one.
		await page.getByRole('link', { name: 'Audit', exact: true }).click();
		await expect(page).toHaveURL(/\/admin\/audit$/);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Audit');
		const mine = rows.filter({ hasText: name });
		await expect(mine).toHaveCount(1);
		await expect(mine).toContainText('Unpublished');
		await expect(mine).toContainText(REASON);
		await expect(mine).toContainText(`by ${ADMIN.email}`);
		await expect(mine).not.toContainText('Unknown business');
		await expectNoAxeViolations(page, 'the audit log');

		// From the event's page: only its row.
		await mine.getByRole('link', { name }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/events/${id}$`));
		await page.getByRole('link', { name: 'See it in the audit log' }).click();
		await expect(page).toHaveURL(new RegExp(`/admin/audit\\?event=${id}$`));
		await expect(page.getByText(`Only the event ${name}.`)).toBeVisible();
		await expect(rows).toHaveCount(1);

		// From the row's business: that business's rows, this one among them.
		await rows.getByRole('link').last().click();
		await expect(page).toHaveURL(/\/admin\/audit\?business=[0-9a-f-]{36}$/);
		await expect(page.getByText(/^Only events of /)).toBeVisible();
		await expect(mine).toHaveCount(1);
		await page.getByRole('link', { name: 'Show everything' }).click();
		await expect(page).toHaveURL(/\/admin\/audit$/);

		// A phone, in Spanish: cards, no sideways scroll.
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`/es/admin/audit?event=${id}`);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Auditoría');
		await expect(page.locator('li[data-audit]')).toContainText(REASON);
		await expect(page.locator('table')).toBeHidden();
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
		).toBeLessThanOrEqual(0);
		await expectNoAxeViolations(page, 'the audit log at 390 px, in Spanish');
	});

	test('the audit log works without JavaScript', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await logInTo(page, ADMIN, /\/admin$/);
		await page.goto(`/admin/audit?event=${id}`);
		await expect(page.locator('[data-audit]:visible')).toContainText(REASON);
		await page.getByRole('link', { name: 'Show everything' }).click();
		await expect(page).toHaveURL(/\/admin\/audit$/);
		await context.close();
	});

	test('the public page is gone, and the buyer’s paid order still names the event', async () => {
		const response = await buyer.goto(publicHref);
		expect(response?.status()).toBe(404);

		await buyer.goto(orderPath);
		await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Paid');
		await expect(buyer.getByRole('heading', { level: 2, name })).toBeVisible();
		await expect(buyer.getByText('Casa de la Música, Quito')).toBeVisible();
		// No event page to go back to: the way back is My tickets.
		await buyer.getByRole('link', { name: 'My tickets' }).last().click();
		await expect(buyer).toHaveURL(/\/orders$/);
		await expect(
			buyer.getByRole('region', { name: 'My tickets' }).locator('[data-status]:visible')
		).toContainText([name]);
	});
});
