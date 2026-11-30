import { expect, test } from '@playwright/test';

test('home renders in English by default', async ({ page }) => {
	await page.goto('/');
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('TicketStudio');
	await expect(page.getByText('Seats for every show, sold fairly.')).toBeVisible();
});

test('the language switch keeps the page and changes the text', async ({ page }) => {
	await page.goto('/');
	await page
		.getByRole('navigation', { name: 'Language' })
		.getByRole('link', { name: 'Español' })
		.click();
	await expect(page.locator('html')).toHaveAttribute('lang', 'es');
	await expect(
		page.getByText('Asientos para cada función, vendidos de forma justa.')
	).toBeVisible();
	await expect(
		page.getByRole('navigation', { name: 'Idioma' }).getByRole('link', { name: 'Español' })
	).toHaveAttribute('aria-current', 'true');

	await page
		.getByRole('navigation', { name: 'Idioma' })
		.getByRole('link', { name: 'English' })
		.click();
	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});
