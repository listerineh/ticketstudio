import { type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, logIn, registerBuyer } from './accounts.js';

// F6 slice a (tasks/plan-admin.md): the admin console. Task a3: an admin logs in and lands in the
// console, which has the Studio's shell with its own sections; nobody else gets in. Mock and real.

async function logInAsAdmin(page: Page) {
	await page.goto('/auth/login');
	await logIn(page, ADMIN);
	await expect(page).toHaveURL(/\/admin$/);
}

test('an admin logs in and lands in the console', async ({ page }) => {
	await logInAsAdmin(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin');
	await expect(
		page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Businesses' })
	).toHaveAttribute('aria-current', 'page');
	// The bar names the area beside the logo, as in the Studio (the links to Admin are not it).
	await expect(page.getByRole('banner').locator('span', { hasText: /^Admin$/ })).toBeVisible();
});

test('the console speaks Spanish too', async ({ page }) => {
	await logInAsAdmin(page);
	await page.goto('/es/admin');
	await expect(
		page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Negocios' })
	).toHaveAttribute('aria-current', 'page');
});

test('a buyer and a business member get the designed 403', async ({ page }) => {
	await registerBuyer(page);
	let response = await page.goto('/admin');
	expect(response?.status()).toBe(403);
	await expect(page.getByText('Error 403')).toBeVisible();

	await page.context().clearCookies();
	await page.goto('/auth/login');
	await logIn(page, BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
	response = await page.goto('/admin');
	expect(response?.status()).toBe(403);
});

test('an anonymous visitor is sent to log in, then back to the console', async ({ page }) => {
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/auth\/login\?next=%2Fadmin$/);
	await logIn(page, ADMIN);
	await expect(page).toHaveURL(/\/admin$/);
});
