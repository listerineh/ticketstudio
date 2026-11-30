import { type Page, expect, test } from '@playwright/test';

// Seeded in the mocked gateway (src/mocks/handlers.ts).
const BUYER = { email: 'buyer@sample.test', password: 'sample-password-1' };

async function logIn(page: Page, who: typeof BUYER) {
	await page.goto('/auth/login');
	await page.getByLabel(/^Email/).fill(who.email);
	await page.getByLabel(/^Password/).fill(who.password);
	await page.getByRole('button', { name: 'Log in' }).click();
	await expect(page.getByRole('banner').getByRole('button', { name: 'Log out' })).toBeVisible();
}

/** An unsigned JWT like the mock's, with any expiry. */
const jwt = (exp: number) => {
	const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
	return `${part({ alg: 'none' })}.${part({ sub: 'user-1', roles: ['organizer'], exp })}.x`;
};

test('an anonymous visitor is sent to log in, then back', async ({ page }) => {
	await page.goto('/es/studio');
	await expect(page).toHaveURL(/\/es\/auth\/login\?next=%2Fes%2Fstudio$/);
});

test('a buyer gets the designed 403 on the studio', async ({ page }) => {
	await logIn(page, BUYER);
	const response = await page.goto('/studio');
	expect(response?.status()).toBe(403);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Backstage only');
	await expect(page.getByText('Error 403')).toBeVisible();
	// One step to switch accounts.
	await expect(page.getByRole('main').getByRole('button', { name: 'Log out' })).toBeVisible();
});

test('a buyer cannot post to the studio either', async ({ page, baseURL }) => {
	await logIn(page, BUYER);
	const response = await page.request.post('/studio', {
		headers: { origin: baseURL!, accept: 'application/json' },
		form: { anything: '1' }
	});
	expect(response.status()).toBe(403);
});

test('an expired session redirects to log in with next', async ({ page, context, baseURL }) => {
	const expired = Math.floor(Date.now() / 1000) - 60;
	await context.addCookies([{ name: 'ts_session', value: jwt(expired), url: baseURL! }]);
	await page.goto('/studio');
	await expect(page).toHaveURL(/\/auth\/login\?next=%2Fstudio$/);
	// The stale cookie is gone, not left to be sent again.
	expect((await context.cookies()).find((c) => c.name === 'ts_session')).toBeUndefined();
});

test('security headers are on every page', async ({ page }) => {
	const response = await page.goto('/');
	const headers = response!.headers();
	const csp = headers['content-security-policy'];
	expect(csp).toMatch(/script-src 'self' 'nonce-[^']+'/);
	expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
	expect(csp).toContain("frame-ancestors 'none'");
	expect(csp).toContain("object-src 'none'");
	expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
	expect(headers['x-content-type-options']).toBe('nosniff');
	expect(headers['permissions-policy']).toContain('camera=()');
});

test('the app runs under the CSP: no violations while using it', async ({ page }) => {
	const violations: string[] = [];
	page.on('console', (msg) => {
		if (/Content Security Policy/i.test(msg.text())) violations.push(msg.text());
	});
	await page.goto('/');
	await page.getByRole('button', { name: 'Dark' }).click();
	await page.goto('/auth/login');
	await page.getByRole('button', { name: 'Show password' }).click();
	expect(violations).toEqual([]);
});
