import { expect, test } from '@playwright/test';

test('home renders in English by default', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Seats for every show, sold fairly.'
	);
});

test('the language switch keeps the page and changes the text', async ({ page }) => {
	await page.goto('/');
	await page
		.getByRole('navigation', { name: 'Language' })
		.getByRole('link', { name: 'Español' })
		.click();
	await expect(page.locator('html')).toHaveAttribute('lang', 'es');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(
		'Asientos para cada función, vendidos de forma justa.'
	);
	await expect(page.getByRole('link', { name: 'Español' })).toHaveAttribute('aria-current', 'true');
});
