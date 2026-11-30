import { type Page, expect, test } from '@playwright/test';

// Seeded in the mocked gateway (src/mocks/handlers.ts).
const ORGANIZER = { email: 'organizer@sample.test', password: 'sample-password-1' };

async function logIn(page: Page, email: string, password: string) {
	await page.getByLabel(/^Email/).fill(email);
	await page.getByLabel(/^Password/).fill(password);
	await page.getByRole('button', { name: 'Log in' }).click();
}

const sessionCookie = async (page: Page) =>
	(await page.context().cookies()).find((c) => c.name === 'ts_session');

test('registering signs the buyer in, with a safe session cookie', async ({ page }) => {
	const email = `buyer-${Date.now()}@sample.test`;
	await page.goto('/auth/register');
	await page.getByLabel(/^Email/).fill(email);
	await page.getByLabel(/^Password/).fill('a-long-password-1');
	await page.getByRole('button', { name: 'Create account' }).click();

	await expect(page).toHaveURL(/\/$/);
	await expect(page.getByRole('banner').getByRole('button', { name: 'Log out' })).toBeVisible();
	// A buyer does not see the studio.
	await expect(page.getByRole('link', { name: 'Studio', exact: true })).toHaveCount(0);

	const cookie = await sessionCookie(page);
	expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' });
	const lifetime = cookie!.expires - Date.now() / 1000;
	expect(lifetime).toBeGreaterThan(890);
	expect(lifetime).toBeLessThanOrEqual(900);
	expect(await page.evaluate(() => document.cookie)).not.toContain('ts_session');
});

test('registering checks both fields at once', async ({ page }) => {
	await page.goto('/auth/register');
	await page.getByLabel(/^Email/).fill('not-an-email');
	await page.getByLabel(/^Password/).fill('short');
	// Skip the browser's own checks to reach the server's.
	await page.locator('main form').evaluate((f: HTMLFormElement) => (f.noValidate = true));
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByText('Enter an email like name@example.com.')).toBeVisible();
	await expect(page.getByText('Use 12 to 128 characters.')).toBeVisible();
	await expect(page.getByLabel(/^Email/)).toHaveAttribute('aria-invalid', 'true');
});

test('an email that already has an account says so', async ({ page }) => {
	await page.goto('/auth/register');
	await page.getByLabel(/^Email/).fill(ORGANIZER.email);
	await page.getByLabel(/^Password/).fill('a-long-password-1');
	await page.getByRole('button', { name: 'Create account' }).click();
	await expect(page.getByRole('alert')).toContainText('already has an account');
});

test('wrong credentials get one message, whichever half was wrong', async ({ page }) => {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER.email, 'wrong-password-123');
	const wrongPassword = await page.getByRole('alert').textContent();
	await logIn(page, 'nobody@sample.test', ORGANIZER.password);
	const unknownEmail = await page.getByRole('alert').textContent();
	expect(wrongPassword).toContain("don't match an account");
	expect(unknownEmail).toBe(wrongPassword);
	expect(await sessionCookie(page)).toBeUndefined();
});

test('logging in returns to the page that asked, in its language', async ({ page }) => {
	// The studio is guarded: the visitor lands on the login page, which remembers the way back.
	await page.goto('/es/studio');
	await expect(page).toHaveURL(/\/es\/auth\/login\?next=%2Fes%2Fstudio$/);
	await page.getByLabel(/^Correo/).fill(ORGANIZER.email);
	await page.getByLabel(/^Contraseña/).fill(ORGANIZER.password);
	await page.getByRole('button', { name: 'Entrar' }).click();
	await expect(page).toHaveURL(/\/es\/studio$/);
	// The organizer sees the studio in the main navigation.
	await expect(
		page.getByRole('navigation', { name: 'Principal' }).getByRole('link', { name: 'Estudio' })
	).toHaveAttribute('aria-current', 'page');
});

test('next never leads off the site', async ({ page }) => {
	await page.goto('/auth/login?next=//evil.example');
	await logIn(page, ORGANIZER.email, ORGANIZER.password);
	await expect(page).toHaveURL(/^http:\/\/localhost:4173\/$/);
});

test('logging out ends the session', async ({ page }) => {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER.email, ORGANIZER.password);
	await page.getByRole('banner').getByRole('button', { name: 'Log out' }).click();
	await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
	expect(await sessionCookie(page)).toBeUndefined();
});

test('a signed-in visitor skips the login page', async ({ page }) => {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER.email, ORGANIZER.password);
	await page.goto('/auth/login?next=/studio');
	await expect(page).toHaveURL(/\/studio$/);
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('login and logout still work', async ({ page }) => {
		await page.goto('/auth/login');
		await logIn(page, ORGANIZER.email, ORGANIZER.password);
		await expect(page.getByRole('banner').getByRole('button', { name: 'Log out' })).toBeVisible();
		await page.getByRole('banner').getByRole('button', { name: 'Log out' }).click();
		await expect(page.getByRole('banner').getByRole('link', { name: 'Log in' })).toBeVisible();
	});
});
