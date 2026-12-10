import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { BUSINESS, logIn } from './accounts.js';

// F3 task a5: the Studio door. A business member (C8) logs in and lands on the Studio; the
// session outlives its access token through the refresh token (C9). A buyer's 403 is in
// guards.e2e.ts. Mock and real: against ticketmesh the member's business is new each run.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

const cookie = async (page: Page, name: string) =>
	(await page.context().cookies()).find((c) => c.name === name)?.value;

async function logInAsBusiness(page: Page) {
	await page.goto('/auth/login');
	await logIn(page, BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
}

test('a business member logs in and lands on the Studio', async ({ page }) => {
	await logInAsBusiness(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Studio');
	await expect(
		page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Studio' })
	).toHaveAttribute('aria-current', 'page');
});

test('the session outlives the access token, without a new login', async ({ page }) => {
	await logInAsBusiness(page);
	const refreshBefore = await cookie(page, 'ts_refresh');
	expect(refreshBefore).toBeTruthy();
	// The access cookie dies with its token; the refresh cookie stays.
	await page.context().clearCookies({ name: 'ts_session' });

	const response = await page.goto('/studio');
	expect(response?.status()).toBe(200);
	await expect(page).toHaveURL(/\/studio$/);
	expect(await cookie(page, 'ts_session')).toBeTruthy();
	// The refresh token was spent and replaced (rotation).
	expect(await cookie(page, 'ts_refresh')).not.toBe(refreshBefore);
});

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on the Studio, ${colorScheme} theme`, () => {
		test.use({ colorScheme, bypassCSP: true });

		test('both languages', async ({ page }) => {
			await logInAsBusiness(page);
			for (const url of ['/studio', '/es/studio']) {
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
}
