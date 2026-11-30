import { expect, test } from '@playwright/test';
import { REAL } from './accounts.js';

// Storefront v1 (SPEC-storefront.md). Against the mock the sample events are known; against
// ticketmesh only their shape is.

test.describe('S1: the home page lists what is on sale', () => {
	test('cards show date, name, venue and from price, and link to the event page', async ({
		page
	}) => {
		await page.goto('/');
		const list = page.getByRole('region', { name: 'On sale' });
		const cards = list.getByRole('article');
		await expect(cards.first()).toBeVisible();
		await expect(list.getByText(/sample data/i).first()).toBeVisible();

		const link = cards.first().getByRole('link');
		await expect(link).toHaveAttribute('href', /^\/events\/[a-z0-9-]+$/);
		await expect(cards.first().getByText(/^From \$\d/)).toBeVisible();

		if (!REAL) {
			await expect(cards).toHaveCount(3);
			const band = list.getByRole('article').filter({ hasText: 'Sample band live' });
			await expect(band).toContainText('Sample theatre · Cuenca');
			await expect(band).toContainText('From $15');
			await expect(band.locator('time')).toHaveText(/Sat, Mar 6, 20:30/);
		}
	});

	test('in Spanish, prices and dates are written for Ecuador', async ({ page }) => {
		await page.goto('/es');
		const list = page.getByRole('region', { name: 'A la venta' });
		await expect(
			list
				.getByRole('article')
				.first()
				.getByText(/^Desde \$\d/)
		).toBeVisible();
		if (!REAL) {
			await expect(
				list.getByRole('article').filter({ hasText: 'Sample band live' }).locator('time')
			).toHaveText(/sáb, 6 mar, 20:30/);
		}
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });
		test('the list is in the server HTML', async ({ page }) => {
			await page.goto('/');
			await expect(
				page.getByRole('region', { name: 'On sale' }).getByRole('article').first()
			).toBeVisible();
		});
	});
});
