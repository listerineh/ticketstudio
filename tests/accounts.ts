import { type Page, expect } from '@playwright/test';

/**
 * Test accounts. Against the mock (default) they are seeded in src/mocks/handlers.ts; against
 * ticketmesh (E2E_GATEWAY=real) the organizer is the dev seed in its docker-compose.yml
 * (AUTH_DEV_SEED_ORGANIZER). Buyers are always registered fresh, so both modes behave alike.
 */
export const REAL = process.env.E2E_GATEWAY === 'real';

export const ORGANIZER = REAL
	? { email: 'organizer@ticketmesh.test', password: 'local-organizer-pass' }
	: { email: 'organizer@sample.test', password: 'sample-password-1' };

export async function logIn(page: Page, who: { email: string; password: string }) {
	await page.getByLabel(/^Email/).fill(who.email);
	await page.getByLabel(/^Password/).fill(who.password);
	await page.getByRole('button', { name: 'Log in' }).click();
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
	await expect(page.getByRole('banner').getByRole('button', { name: 'Log out' })).toBeVisible();
	return buyer;
}
