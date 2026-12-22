import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, REAL, logInTo, registerBuyer } from './accounts.js';
import { buyOneSeat, publishNew } from './new-event.js';

// F6 slice (d), d6: an admin reads revenue by day and by business and downloads it (A8, C26).
// Other tests sell at the same time, so a day's numbers are compared before and after a sale of
// this run's own ($20), never read as exact. Mock and real.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const OWNER = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };

const asAdmin = (page: Page) => logInTo(page, ADMIN, /\/admin$/);
const revenue = async (page: Page) => {
	const total = page.locator('[data-revenue]');
	return (await total.count()) ? Number((await total.innerText()).replace(/[^\d.-]/g, '')) : 0;
};

test('a sale shows in the revenue by day and by business, and in the CSV', async ({
	page,
	browser
}) => {
	test.setTimeout(120_000);
	await asAdmin(page);
	await page
		.getByRole('navigation', { name: 'Admin' })
		.getByRole('link', { name: 'Reports' })
		.click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reports');
	const before = await revenue(page);

	const studio = await browser.newContext();
	const member = await studio.newPage();
	await logInTo(member, OWNER, /\/studio$/);
	await publishNew(member, `E2E Reports ${Date.now().toString(36)}`);
	const href = await member
		.getByRole('link', { name: 'Open the public page' })
		.getAttribute('href');
	const publicHref = new URL(href!, member.url()).pathname;
	await studio.close();
	const shop = await browser.newContext();
	const buyer = await shop.newPage();
	await registerBuyer(buyer);
	await buyOneSeat(buyer, publicHref);
	await shop.close();

	await expect(async () => {
		await page.reload();
		expect(await revenue(page)).toBeGreaterThanOrEqual(before + 20);
	}).toPass({ timeout: 15_000 });
	await expect(page.locator('tr[data-row]').last()).toContainText('Orders:');

	// By business: each row is a business by name, and leads to its events.
	await page.getByRole('link', { name: 'By business' }).click();
	await expect(page).toHaveURL(/by=business/);
	const rows = page.locator('tr[data-row]');
	await expect(rows.first().getByRole('link')).toHaveAttribute(
		'href',
		/\/admin\/events\?business=/
	);

	const [file] = await Promise.all([
		page.waitForEvent('download'),
		page.getByRole('link', { name: 'Download CSV' }).click()
	]);
	expect(file.suggestedFilename()).toMatch(/^revenue-by-business-[\d-]+-to-[\d-]+\.csv$/);
	const lines = (await readFile(await file.path(), 'utf8')).trimEnd().split('\r\n');
	expect(lines[0]).toContain('business_id,business,currency,orders,tickets,paid');
	expect(lines.length).toBeGreaterThan(1);
	const first = await rows.first().getAttribute('data-row');
	expect(lines.some((l) => l.startsWith(`${first},`))).toBe(true);
});

test.describe('Reports without JavaScript', () => {
	test.use({ javaScriptEnabled: false });
	test('the ranges, the dates and a refused range work', async ({ page }) => {
		await asAdmin(page);
		await page.goto('/admin/reports?by=business');
		await page.getByRole('link', { name: 'Last 7 days' }).click();
		await expect(page.getByRole('link', { name: 'Last 7 days' })).toHaveAttribute(
			'aria-current',
			'page'
		);
		await page.getByLabel('From').fill('2020-01-10');
		await page.getByLabel('To', { exact: true }).fill('2020-01-01');
		await page.getByRole('button', { name: 'Show' }).click();
		await expect(page.getByText('The first day cannot be after the last one.')).toBeVisible();
		await expect(page.getByLabel('From')).toHaveValue('2020-01-10');
		await page.getByLabel('To', { exact: true }).fill('2020-01-31');
		await page.getByRole('button', { name: 'Show' }).click();
		await expect(page).toHaveURL(/by=business/);
		await expect(page.getByText('No sales in these days')).toBeVisible();
	});
});

test('at 390 px the report fits the screen, in Spanish too', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await asAdmin(page);
	await page.goto('/es/admin/reports');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Reportes');
	expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

for (const colorScheme of ['light', 'dark'] as const)
	test.describe(`axe on Reports, ${colorScheme} theme`, () => {
		// axe goes in as an inline script, which the app's CSP rightly refuses.
		test.use({ colorScheme, bypassCSP: true });
		test('both languages, both views and a refused range', async ({ page }) => {
			await asAdmin(page);
			for (const url of [
				'/admin/reports',
				'/es/admin/reports?by=business',
				'/admin/reports?from=2026-02-02&to=2026-02-01'
			]) {
				await page.goto(url);
				await page.addScriptTag({ path: axePath });
				const found = await page.evaluate(async () => {
					const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
					const results = await axe.run(document, { resultTypes: ['violations'] });
					return results.violations.map(
						(v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`
					);
				});
				expect(found, url).toEqual([]);
			}
		});
	});
