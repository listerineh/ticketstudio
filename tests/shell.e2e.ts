import { expect, test } from '@playwright/test';
import { BUSINESS, logIn, registerBuyer } from './accounts.js';

test('the header language switch keeps the current page', async ({ page }) => {
	await page.goto('/auth/register?from=test');
	await page.getByRole('banner').getByRole('link', { name: 'Español' }).click();
	await expect(page).toHaveURL(/\/es\/auth\/register\?from=test$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crea tu cuenta');
});

test('an unknown page is a designed 404, in the visitor language, with no internals', async ({
	page
}) => {
	const response = await page.goto('/es/no-existe');
	expect(response?.status()).toBe(404);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('No está en cartel');
	await expect(page.getByText('Error 404')).toBeVisible();
	await expect(page.locator('main')).not.toContainText(/not found|stack|at \w+ \(/i);
	await page.getByRole('link', { name: 'Ir al inicio' }).click();
	await expect(page).toHaveURL(/\/es\/?$/);
});

test('the skip link is the first stop and lands on the page content', async ({ page }) => {
	await page.goto('/');
	await page.keyboard.press('Tab');
	const skip = page.getByRole('link', { name: 'Skip to content' });
	await expect(skip).toBeFocused();
	await expect(skip).toBeVisible();
	await page.keyboard.press('Enter');
	await expect(page.locator('main#main')).toBeFocused();
});

test('the theme switch applies at once and is remembered', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/auth/login');
	await page.getByRole('button', { name: 'Dark' }).click();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	await expect(page.getByRole('button', { name: 'Dark' })).toHaveAttribute('aria-pressed', 'true');
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

	await page.getByRole('button', { name: 'Match the device' }).click();
	await page.reload();
	await expect(page.locator('html')).toHaveAttribute('data-theme', '');
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('the theme switch posts and comes back to the same page', async ({ page }) => {
		await page.goto('/es/auth/login');
		await page.getByRole('button', { name: 'Oscuro' }).click();
		await expect(page).toHaveURL(/\/es\/auth\/login$/);
		await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
	});
});

test('the theme endpoint never sends the visitor off the site', async ({ request, baseURL }) => {
	// The same-origin header SvelteKit's CSRF check expects from a real form post.
	const response = await request.post('/theme', {
		headers: { origin: baseURL! },
		form: { theme: 'dark', return: '//evil.example' },
		maxRedirects: 0
	});
	expect(response.status()).toBe(303);
	expect(response.headers().location).toBe('/');
});

for (const width of [320, 1440]) {
	test(`the layout holds at ${width} px`, async ({ page }) => {
		await page.setViewportSize({ width, height: 800 });
		for (const path of ['/', '/es/auth/register', '/missing']) {
			await page.goto(path);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow, path).toBe(0);
		}
	});
}

// Desktop pass a4 (P2, P4): who is signed in shows in the bar from 1024 px, and each area's
// footer leads to the other; the box office's says on every page that events are sample data.
test('the bar names the account from 1024 px, and not on a phone', async ({ page }) => {
	const buyer = await registerBuyer(page);
	const bar = page.getByRole('banner');
	await page.setViewportSize({ width: 1280, height: 800 });
	await page.goto('/orders');
	await expect(bar.getByText(buyer.email)).toBeVisible();
	await page.setViewportSize({ width: 390, height: 844 });
	await expect(bar.getByText(buyer.email)).toBeHidden();
	await bar.getByRole('button', { name: 'Log out' }).click();
	await expect(bar.getByText(buyer.email)).toHaveCount(0);
});

test('each area’s footer leads to the other, and the box office’s says it is sample data', async ({
	page
}) => {
	const footer = page.getByRole('contentinfo');
	for (const path of ['/', '/auth/login', '/no-such-page']) {
		await page.goto(path);
		await expect(footer).toContainText('nothing is really on sale');
		await expect(footer.getByRole('link', { name: 'For businesses' })).toHaveAttribute(
			'href',
			'/studio'
		);
	}
	await page.goto('/es');
	await expect(footer.getByRole('link', { name: 'Para negocios' })).toHaveAttribute(
		'href',
		'/es/studio'
	);

	await page.goto('/auth/login');
	await logIn(page, BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
	await expect(footer).not.toContainText('nothing is really on sale');
	await footer.getByRole('link', { name: 'Go to the box office' }).click();
	await expect(page).toHaveURL(/\/$/);
});
