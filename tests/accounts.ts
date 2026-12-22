import { type Page, expect } from '@playwright/test';

/**
 * Test accounts. Against the mock (default) they are seeded in src/mocks/accounts.ts; against
 * ticketmesh (E2E_GATEWAY=real) the organizer and the admin are the dev seeds in its
 * docker-compose.yml (AUTH_DEV_SEED_ORGANIZER, AUTH_DEV_SEED_ADMIN). Since B11 the organizer is
 * the member of a sample business. Buyers are always registered fresh, so both modes behave alike.
 */
export const REAL = process.env.E2E_GATEWAY === 'real';

export const ORGANIZER = REAL
	? { email: 'organizer@ticketmesh.test', password: 'local-organizer-pass' }
	: { email: 'organizer@sample.test', password: 'sample-password-1' };

export const ADMIN = REAL
	? { email: 'admin@ticketmesh.test', password: 'local-admin-password' }
	: { email: 'admin@sample.test', password: 'sample-password-1' };

/**
 * A business member of its own business. Against ticketmesh, a new business per run, made by
 * tests/global-setup.ts through the admin endpoint; against the mock, which starts fresh each
 * run, the seeded sample business's member.
 */
export const BUSINESS =
	REAL && process.env.E2E_BUSINESS_EMAIL
		? { email: process.env.E2E_BUSINESS_EMAIL, password: process.env.E2E_BUSINESS_PASSWORD ?? '' }
		: ORGANIZER;

/**
 * Opens the header's menu (desktop pass a5) and returns its panel: the pages, the language and
 * theme, and the account (Log out, or Log in). Works with and without JavaScript (a popover).
 */
export async function menu(page: Page) {
	await page
		.getByRole('banner')
		.getByRole('button', { name: /^(Menu|Menú)$/ })
		.click();
	const panel = page.getByRole('dialog', { name: /^(Menu|Menú)$/ });
	await expect(panel).toBeVisible();
	return panel;
}

/**
 * Where the account is: in the Studio from 1024 px the sidebar (desktop pass S1), which has
 * replaced the bar's menu there; anywhere else the header's menu, opened.
 */
export async function account(page: Page) {
	const side = page.locator('.side');
	const button = page.getByRole('banner').getByRole('button', { name: /^(Menu|Menú)$/ });
	// Wait for the page to show one of them: right after a login lands, neither may be painted yet.
	await expect(side.or(button).first()).toBeVisible();
	if (await side.isVisible()) return side;
	return menu(page);
}

/** Signed in: the menu offers Log out. Closes the menu again. */
export async function expectSignedIn(page: Page) {
	await expect((await menu(page)).getByRole('button', { name: 'Log out' })).toBeVisible();
	await page.keyboard.press('Escape');
}

export async function logIn(page: Page, who: { email: string; password: string }) {
	await page.getByLabel(/^Email/).fill(who.email);
	await page.getByLabel(/^Password/).fill(who.password);
	await page.getByRole('button', { name: 'Log in' }).click();
}

/**
 * Logs in and waits for the landing: a `goto` right after the click cancels the login request,
 * which ticketmesh answers more slowly than the mock.
 */
export async function logInTo(
	page: Page,
	who: { email: string; password: string },
	landing: RegExp
) {
	await page.goto('/auth/login');
	await logIn(page, who);
	await expect(page).toHaveURL(landing);
}

/** Registers a new buyer through the UI; registering signs them in. */
export async function registerBuyer(page: Page) {
	const buyer = {
		email: `buyer-${Date.now()}-${Math.floor(Math.random() * 1e6)}@sample.test`,
		password: 'a-long-password-1'
	};
	await page.goto('/auth/register');
	await page.getByLabel(/^Email/).fill(buyer.email);
	await page.getByLabel(/^Password/).fill(buyer.password);
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page).not.toHaveURL(/\/auth\/register/);
	await expectSignedIn(page);
	return buyer;
}
