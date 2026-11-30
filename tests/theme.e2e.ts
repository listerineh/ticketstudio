import { expect, test } from '@playwright/test';

const BLACK = 'rgb(11, 11, 11)';
const PAPER = 'rgb(247, 243, 234)';

const background = (page: import('@playwright/test').Page) =>
	page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

test.describe('theme', () => {
	test('follows the system when nothing is chosen', async ({ page }) => {
		await page.emulateMedia({ colorScheme: 'light' });
		await page.goto('/');
		expect(await background(page)).toBe(PAPER);

		await page.emulateMedia({ colorScheme: 'dark' });
		expect(await background(page)).toBe(BLACK);
	});

	// Without JavaScript, the first paint can only come from the server's HTML:
	// if this passes, a chosen theme never flashes the system one first.
	test.describe('a chosen theme is in the first paint', () => {
		test.use({ javaScriptEnabled: false, colorScheme: 'light' });

		test('dark wins over a light system', async ({ page, context, baseURL }) => {
			await context.addCookies([{ name: 'theme', value: 'dark', url: baseURL! }]);
			await page.goto('/');
			await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
			expect(await background(page)).toBe(BLACK);
		});

		test('an unknown value falls back to the system', async ({ page, context, baseURL }) => {
			await context.addCookies([{ name: 'theme', value: 'neon', url: baseURL! }]);
			await page.goto('/');
			expect(await background(page)).toBe(PAPER);
		});
	});
});
