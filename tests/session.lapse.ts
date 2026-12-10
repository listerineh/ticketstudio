import { expect, test } from '@playwright/test';
import { BUSINESS, logIn } from './accounts.js';

// F3 task a5 with a real expiry: playwright.lapse.config.ts gives mock access tokens 4 seconds
// (MOCK_ACCESS_TTL_SECONDS), so the token and its cookie truly run out between two pages and
// the BFF renews the session from the refresh token.
test('a business member is still signed in after the access token ran out', async ({ page }) => {
	await page.goto('/auth/login');
	await logIn(page, BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
	const first = (await page.context().cookies()).find((c) => c.name === 'ts_session')?.value;

	await page.waitForTimeout(5000);
	const response = await page.goto('/studio');
	expect(response?.status()).toBe(200);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Studio');
	const renewed = (await page.context().cookies()).find((c) => c.name === 'ts_session')?.value;
	expect(renewed).toBeTruthy();
	expect(renewed).not.toBe(first);
});
