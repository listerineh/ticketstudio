import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { ADMIN, REAL, logInTo, registerBuyer } from './accounts.js';

// F6 slice (d), d7: an admin sees what went wrong, sends a message again with a reason, and reads
// it in the audit log's lists (A9, A7, C26, C24). The message is one no service can apply, so it
// comes back one retry later and the test can always run again: the mock seeds it, and on the real
// stack `make e2e` leaves two.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const SUBJECT = REAL ? 'orders.refund.requested' : 'orders.order.paid';

const asAdmin = (page: Page) => logInTo(page, ADMIN, /\/admin$/);
const letters = (page: Page) => page.locator('li[data-problem]').filter({ hasText: SUBJECT });
const needsLetter = async (page: Page) =>
	test.skip(
		REAL && (await letters(page).count()) === 0,
		'no dead letter on this stack: run `make e2e` in ticketmesh first'
	);
const violations = async (page: Page) => {
	await page.addScriptTag({ path: axePath });
	return page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
};

test('a message is sent again with a reason, comes back, and is in the audit log', async ({
	page
}) => {
	await asAdmin(page);
	await page
		.getByRole('navigation', { name: 'Admin' })
		.getByRole('link', { name: 'Problems' })
		.click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Problems');
	await expect(page.getByRole('heading', { name: 'Failed payments' })).toBeVisible();
	await needsLetter(page);

	const ids = () =>
		letters(page).evaluateAll((rows) => rows.map((row) => row.getAttribute('data-problem')));
	const before = await ids();
	const id = before[0];
	const row = page.locator(`li[data-problem="${id}"]`);
	const reason = `Try it once more, e2e ${Date.now().toString(36)}`;
	await row.getByText('Send it again').click();
	await row.getByLabel(/^Reason/).fill(reason);
	await row.getByRole('button', { name: 'Send the message' }).click();
	await expect(page.getByRole('status')).toContainText('Sent again.');
	await expect(row).toHaveCount(0);

	// No service can apply it, so it comes back as a new problem that says it was retried.
	await expect(async () => {
		await page.reload();
		const back = (await ids()).filter((found) => !before.includes(found));
		expect(back).not.toEqual([]);
		await expect(page.locator(`li[data-problem="${back[0]}"]`)).toContainText('Retried before:', {
			timeout: 1000
		});
	}).toPass({ timeout: 30_000 });

	await page.goto('/admin/audit?list=retries');
	const entry = page.locator('tr[data-audit]').filter({ hasText: reason });
	await expect(entry).toContainText('Sent again');
	await expect(entry).toContainText(SUBJECT);
	await expect(entry).toContainText(ADMIN.email);
});

test('the audit log says who created a business', async ({ page }) => {
	await asAdmin(page);
	const name = `E2E audited ${Date.now().toString(36)}`;
	await page.getByLabel(/^Business name/).fill(name);
	await page.getByLabel(/^Member's email/).fill(`audited-${Date.now().toString(36)}@sample.test`);
	await page.getByLabel(/^First password/).fill('a-long-member-password');
	await page.getByRole('button', { name: 'Create business' }).click();
	await expect(page.getByRole('status')).toContainText(`${name} is ready`);

	await page.getByRole('link', { name: 'Audit', exact: true }).click();
	const lists = page.getByRole('navigation', { name: 'List' });
	await expect(lists.getByRole('link', { name: 'Events' })).toHaveAttribute('aria-current', 'page');
	await lists.getByRole('link', { name: 'Businesses' }).click();
	await expect(page).toHaveURL(/list=businesses/);
	const entry = page.locator('tr[data-audit]').filter({ hasText: name });
	await expect(entry).toContainText('Created');
	await expect(entry).toContainText(ADMIN.email);
	await entry.getByRole('link', { name }).click();
	await expect(page).toHaveURL(/\/admin\/events\?business=/);
});

test('a buyer cannot open Problems', async ({ page }) => {
	await registerBuyer(page);
	const answer = await page.goto('/admin/problems');
	expect(answer?.status()).toBe(403);
});

test.describe('Problems without JavaScript', () => {
	test.use({ javaScriptEnabled: false });
	test('a blank reason comes back on its own row', async ({ page }) => {
		await asAdmin(page);
		await page.goto('/admin/problems');
		// Not the message the first test sends again at the same time.
		const all = page.locator('li[data-problem]').filter({ hasText: 'orders.refund.requested' });
		test.skip(REAL && (await all.count()) < 2, 'needs two dead letters: run `make e2e` first');
		const row = all.last();
		await row.getByText('Send it again').click();
		await row.getByLabel(/^Reason/).fill('   ');
		await row.getByRole('button', { name: 'Send the message' }).click();
		await expect(page.getByText('Write why, in 1 to 500 characters.')).toHaveCount(1);
		await expect(page.getByText('Write why, in 1 to 500 characters.')).toBeVisible();
	});
});

test('at 390 px Problems and the audit lists fit the screen, in Spanish too', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await asAdmin(page);
	for (const url of ['/es/admin/problems', '/es/admin/audit?list=retries']) {
		await page.goto(url);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		const width = await page.evaluate(() => document.documentElement.scrollWidth);
		expect(width, url).toBeLessThanOrEqual(390);
		// Five sections do not fit in one line: the current one is still in view.
		const box = await page
			.getByRole('navigation', { name: 'Admin' })
			.locator('a[aria-current]')
			.filter({ visible: true })
			.boundingBox();
		expect(box!.x + box!.width, `${url}: the current section`).toBeLessThanOrEqual(390);
	}
});

for (const colorScheme of ['light', 'dark'] as const)
	test.describe(`axe on Problems and the audit lists, ${colorScheme} theme`, () => {
		// axe goes in as an inline script, which the app's CSP rightly refuses.
		test.use({ colorScheme, bypassCSP: true });
		test('both languages, an open form and each list', async ({ page }) => {
			await asAdmin(page);
			await page.goto('/admin/problems');
			const summary = page.getByText('Send it again').first();
			if (await summary.isVisible()) await summary.click();
			expect(await violations(page), 'the open form').toEqual([]);
			for (const url of [
				'/es/admin/problems',
				'/admin/audit?list=businesses',
				'/es/admin/audit?list=retries'
			]) {
				await page.goto(url);
				expect(await violations(page), url).toEqual([]);
			}
		});
	});
