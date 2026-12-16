import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { createBusinessAccount, gatewayClient, organizerAuth } from '../scripts/sample-gateway.js';
import { mixedEventData } from '../src/mocks/sample-events.js';
import { ADMIN, BUSINESS, REAL, logIn, menu } from './accounts.js';

// F3 task a5: the Studio door. A business member (C8) logs in and lands on the Studio; the
// session outlives its access token through the refresh token (C9). A buyer's 403 is in
// guards.e2e.ts. Mock and real: against ticketmesh the member's business is new each run.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

const cookie = async (page: Page, name: string) =>
	(await page.context().cookies()).find((c) => c.name === name)?.value;

async function logInAsBusiness(page: Page, who: { email: string; password: string } = BUSINESS) {
	await page.goto('/auth/login');
	await logIn(page, who);
	await expect(page).toHaveURL(/\/studio$/);
}

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
/** A business with no events: against ticketmesh a new one, against the mock the seeded one. */
const emptyBusiness = async () =>
	REAL
		? createBusinessAccount(GATEWAY, ADMIN, `E2E empty business ${Date.now().toString(36)}`)
		: { email: 'quiet@sample.test', password: 'sample-password-1' };
const rows = (page: Page) =>
	page
		.getByRole('list')
		.filter({ has: page.locator('[data-status]') })
		.locator('li');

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
			for (const url of ['/studio', '/es/studio', '/studio/events/new', '/es/studio/events/new']) {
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

// F3 task b3: the Studio lists my business's events (T2, C11).
test('a new business sees the empty state, and "Create an event" leads to what comes next', async ({
	page
}) => {
	await logInAsBusiness(page, await emptyBusiness());
	await expect(page.getByRole('heading', { name: 'No events yet' })).toBeVisible();
	await page.getByRole('link', { name: 'Create an event' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/new$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('New event');
	await page
		.getByRole('navigation', { name: 'Studio' })
		.getByRole('link', { name: 'Events' })
		.click();
	await expect(page).toHaveURL(/\/studio$/);
});

test.describe('the sample business’s list (mock)', () => {
	test.skip(REAL, 'the mock seeds the sample business with a draft and three shows on sale');

	for (const javaScriptEnabled of [true, false]) {
		test(`newest first, the draft not on sale, then a second page (JavaScript ${javaScriptEnabled ? 'on' : 'off'})`, async ({
			browser
		}) => {
			const context = await browser.newContext({ javaScriptEnabled });
			const page = await context.newPage();
			await page.goto('/auth/login');
			await logIn(page, BUSINESS);
			await page.goto('/studio');
			// Two per page in the e2e (STUDIO_PAGE_SIZE).
			await expect(rows(page)).toHaveCount(2);
			const draft = rows(page).nth(0);
			await expect(draft).toHaveAttribute('data-status', 'draft');
			await expect(draft).toContainText('Draft');
			await expect(draft).toContainText('Not on sale yet');
			await expect(rows(page).nth(1)).toContainText('On sale');
			await expect(rows(page).nth(1)).toContainText(/[\d,]+ of [\d,]+ left/);
			await page.getByRole('link', { name: 'Show more' }).click();
			await expect(rows(page)).toHaveCount(2);
			await expect(page.getByText('Sample band live (sample data)')).toBeVisible();
			await expect(page.getByRole('link', { name: 'Show more' })).toHaveCount(0);
			await expect(page.getByRole('link', { name: 'Newest events' })).toBeVisible();
			await context.close();
		});
	}
});

test('an event made through the gateway shows as a draft, then on sale; another business never sees it', async ({
	page
}) => {
	test.skip(
		!REAL,
		'creates through ticketmesh; the mock’s list is covered above and in unit tests'
	);
	const owner = await emptyBusiness();
	const call = gatewayClient(GATEWAY);
	// Only the credentials: auth refuses a login body with any other field.
	const auth = await organizerAuth(GATEWAY, { email: owner.email, password: owner.password });
	const slug = `studio-${Date.now().toString(36)}`;
	const { venue, startsAt, currency, seatMap, limits } = mixedEventData;
	const created = await call('/v1/events', {
		method: 'POST',
		headers: auth,
		body: JSON.stringify({
			slug,
			name: `Studio e2e ${slug}`,
			venue,
			startsAt,
			currency,
			seatMap,
			limits
		})
	});
	expect(created.status).toBe(201);

	await logInAsBusiness(page, owner);
	await expect(rows(page)).toHaveCount(1);
	await expect(rows(page).first()).toContainText('Draft');
	await expect(rows(page).first()).toContainText('Not on sale yet');

	const id = created.body.id as string;
	expect((await call(`/v1/events/${id}/publish`, { method: 'POST', headers: auth })).status).toBe(
		200
	);
	// Inventory materialises the seats from the published event, asynchronously.
	await expect
		.poll(async () => (await call(`/v1/inventory/events/${id}/availability`)).status, {
			timeout: 15_000
		})
		.toBe(200);
	await page.reload();
	await expect(rows(page).first()).toContainText('On sale');
	await expect(rows(page).first()).toContainText(/220 of 220 left/);

	const other = await emptyBusiness();
	await (await menu(page)).getByRole('button', { name: 'Log out' }).click();
	await logInAsBusiness(page, other);
	await expect(page.getByRole('heading', { name: 'No events yet' })).toBeVisible();
	await expect(page.getByText(`Studio e2e ${slug}`)).toHaveCount(0);
});

// Desktop pass a4 (P1, P3): the Studio has its own row, Events · Venues, the current list
// marked on every page under it, and the bar names the area. The storefront has neither.
test('the Studio’s row marks the list a page belongs to, and the bar names the area', async ({
	page
}) => {
	await logInAsBusiness(page);
	const row = page.getByRole('navigation', { name: 'Studio' });
	const bar = page.getByRole('banner');
	for (const [path, current] of [
		['/studio', 'Events'],
		['/studio/events/new', 'Events'],
		['/studio/venues', 'Venues'],
		['/studio/venues/new', 'Venues']
	] as const) {
		await page.goto(path);
		await expect(row.getByRole('link', { name: current })).toHaveAttribute('aria-current', 'page');
		await expect(row.locator('[aria-current]')).toHaveCount(1);
		// The area's name after the logo, besides the bar's Studio link.
		await expect(bar.locator('span', { hasText: /^Studio$/ })).toBeVisible();
	}
	await row.getByRole('link', { name: 'Events' }).click();
	await expect(page).toHaveURL(/\/studio$/);

	await page.goto('/es/studio/venues');
	await expect(
		page.getByRole('navigation', { name: 'Studio' }).getByRole('link', { name: 'Eventos' })
	).toBeVisible();

	await page.goto('/');
	await expect(page.getByRole('navigation', { name: 'Studio' })).toHaveCount(0);
	await expect(page.getByRole('banner').locator('span', { hasText: /^Studio$/ })).toHaveCount(0);
});
