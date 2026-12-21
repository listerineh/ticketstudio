import { createRequire } from 'node:module';
import { type Browser, type Page, expect, test } from '@playwright/test';
import { createBusinessAccount } from '../scripts/sample-gateway.js';
import { ADMIN, BUSINESS, REAL, logIn } from './accounts.js';

// F3 task c5: the venue library (T3, C10). A business member keeps venues with layouts made in
// the block editor; a stale save is "changed elsewhere"; another business never sees them.
// Mock and real: against ticketmesh the venues are new each run, named so.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';

async function logInAs(page: Page, who: { email: string; password: string } = BUSINESS) {
	await page.goto('/auth/login');
	await logIn(page, who);
	await expect(page).toHaveURL(/\/studio$/);
}

/** Another business: against ticketmesh a new one, against the mock the seeded quiet one. */
const otherBusiness = async () =>
	REAL
		? createBusinessAccount(GATEWAY, ADMIN, `E2E other business ${Date.now().toString(36)}`)
		: { email: 'quiet@sample.test', password: 'sample-password-1' };

const blocks = (page: Page) => page.getByRole('list', { name: 'Blocks' });

/** Creates a venue with a seated section and a standing zone; returns its page's URL. */
async function createVenue(page: Page, name: string): Promise<string> {
	await page.goto('/studio/venues/new');
	await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await page.getByRole('textbox', { name: 'Address' }).fill('Calle Larga 7-12');
	await page.getByRole('textbox', { name: 'City' }).fill('Cuenca');
	await expect(blocks(page).getByRole('button', { name: /^Section/ })).toBeVisible();
	await page.getByRole('button', { name: 'Add standing zone' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Standing added.' })).toHaveCount(1);
	await page.getByRole('button', { name: 'Create venue' }).click();
	await expect(page).toHaveURL(/\/studio\/venues\/[0-9a-f-]{36}$/);
	return page.url();
}

const unique = (what: string) => `E2E ${what} ${Date.now().toString(36)}`;

test('the Studio leads to the venues, and a new business sees where to start', async ({ page }) => {
	await logInAs(page);
	await page
		.getByRole('navigation', { name: 'Studio' })
		.getByRole('link', { name: 'Venues' })
		.click();
	await expect(page).toHaveURL(/\/studio\/venues$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Venues');
	await expect(page.getByRole('link', { name: 'Add a venue' }).first()).toBeVisible();
});

test('a venue with a seated section and a standing zone is there after a reload', async ({
	page
}) => {
	await logInAs(page);
	const name = unique('Teatro');
	const url = await createVenue(page, name);
	await page.reload();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(blocks(page).getByRole('button', { name: /^Section/ })).toBeVisible();
	await expect(blocks(page).getByRole('button', { name: /^Standing/ })).toBeVisible();
	await expect(page.getByRole('grid', { name: 'Section: seat map' })).toBeVisible();
	await page.goto('/studio/venues');
	await page.getByRole('link', { name }).click();
	await expect(page).toHaveURL(url);
});

test('a save from a second tab, after the first saved, says it changed elsewhere', async ({
	page,
	context
}) => {
	await logInAs(page);
	const url = await createVenue(page, unique('Two tabs'));
	const second = await context.newPage();
	await second.goto(url);

	await page.getByRole('textbox', { name: 'City' }).fill('Quito');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.')).toBeVisible();

	await second.getByRole('textbox', { name: 'City' }).fill('Loja');
	await second.getByRole('button', { name: 'Save changes' }).click();
	await expect(
		second.getByRole('alert').filter({ hasText: 'changed this venue elsewhere' })
	).toHaveCount(1);
	// The edit stays on screen, unsaved; reloading shows the first tab's save.
	await expect(second.getByRole('textbox', { name: 'City' })).toHaveValue('Loja');
	await second.getByRole('link', { name: 'Reload the venue' }).click();
	await expect(second.getByRole('textbox', { name: 'City' })).toHaveValue('Quito');
});

async function asOther(browser: Browser, run: (page: Page) => Promise<void>) {
	const context = await browser.newContext();
	const page = await context.newPage();
	await logInAs(page, await otherBusiness());
	await run(page);
	await context.close();
}

test('another business gets the designed 404 for my venue, and never lists it', async ({
	page,
	browser
}) => {
	await logInAs(page);
	const name = unique('Private');
	const url = await createVenue(page, name);
	await asOther(browser, async (other) => {
		const response = await other.goto(url);
		expect(response?.status()).toBe(404);
		await expect(other.getByText('Error 404')).toBeVisible();
		await other.goto('/studio/venues');
		await expect(other.getByRole('link', { name })).toHaveCount(0);
	});
});

// F4 b3: a venue's location. The typed coordinates are the pin; the map is an aid, loaded on
// demand. The tests never fetch OpenStreetMap's tiles: the CSP is checked, the tiles are refused.
const noTiles = (page: Page) =>
	page.route('https://tile.openstreetmap.org/**', (route) => route.abort());

test.describe('F4 b3: a venue’s location', () => {
	test('a venue without a pin says so in the list; typed coordinates save, to 5 decimals', async ({
		page
	}) => {
		await logInAs(page);
		const name = unique('Pin');
		const venue = await createVenue(page, name);
		await page.goto('/studio/venues');
		const row = page.locator('[data-venue]:visible').filter({ hasText: name });
		await row.getByRole('link', { name: 'No location: add one' }).click();
		await expect(page).toHaveURL(new RegExp(`${new URL(venue).pathname}#location$`));
		await page.getByRole('textbox', { name: 'Latitude' }).fill('-2.8972345');
		await page.getByRole('textbox', { name: 'Longitude' }).fill('-79,0045');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Saved.')).toBeVisible();
		await page.reload();
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-2.89723');
		await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('-79.0045');
		await page.goto('/studio/venues');
		await expect(
			page
				.locator('[data-venue]:visible')
				.filter({ hasText: name })
				.getByRole('link', { name: /No location/ })
		).toHaveCount(0);
	});

	test('half a pin is refused and kept on screen to fix', async ({ page }) => {
		await logInAs(page);
		await createVenue(page, unique('Half pin'));
		await page.getByRole('textbox', { name: 'Latitude' }).fill('-2.9');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveAttribute(
			'aria-invalid',
			'true'
		);
		await expect(page.getByText(/Give both or neither/)).toBeVisible();
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-2.9');
	});

	test('only the venue pages allow the map’s tiles; the map drops a pin by keyboard', async ({
		page
	}) => {
		await logInAs(page);
		await noTiles(page);
		const home = await page.goto('/');
		expect(home!.headers()['content-security-policy']).not.toContain('tile.openstreetmap.org');
		const list = await page.goto('/studio/venues');
		expect(list!.headers()['content-security-policy']).not.toContain('tile.openstreetmap.org');
		const form = await page.goto('/studio/venues/new');
		expect(form!.headers()['content-security-policy']).toMatch(
			/img-src [^;]*https:\/\/tile\.openstreetmap\.org/
		);
		await page.getByRole('button', { name: 'Show the map' }).click();
		const map = page.getByRole('application', { name: "Map of the venue's location" });
		await expect(map).toBeVisible();
		// Leaflet loads on demand: the map takes keys once it is no longer busy.
		await expect(map).not.toHaveAttribute('aria-busy');
		await map.focus();
		await page.keyboard.press('Enter');
		await expect(page.getByRole('status').filter({ hasText: /^Pin at / })).toHaveCount(1);
		await expect(page.getByRole('textbox', { name: 'Latitude' })).not.toHaveValue('');
		await page.keyboard.press('ArrowUp');
		await expect(map).toBeFocused();
	});
});

// F4 b5: the address search, through the BFF. Only against the mock: the e2e never calls
// OpenStreetMap's Nominatim, whose usage policy forbids automated traffic like a test run.
/** The picker's own announcements. */
const said = (page: Page) => page.locator('#location').getByRole('status');

test.describe('F4 b5: an address search drops the pin', () => {
	test.skip(REAL, 'the BFF would call the real Nominatim; the mock answers instead');

	test('a search lists places; choosing one fills the pin, which saves', async ({ page }) => {
		await logInAs(page);
		await createVenue(page, unique('Search'));
		const search = page.getByRole('searchbox', { name: 'Search an address' });
		await search.fill('ab');
		await search.press('Enter');
		await expect(said(page)).toHaveText('Type at least 3 characters.');
		// Enter searches and does not submit the venue form.
		await search.fill('carlos cueva');
		await search.press('Enter');
		await expect(said(page)).toHaveText('Places found: 1. Choose one to drop the pin.');
		const results = page.getByRole('list', { name: 'Places found' });
		await results.getByRole('button', { name: /Teatro Carlos Cueva Tamariz/ }).click();
		await expect(results).toHaveCount(0);
		await expect(said(page)).toHaveText('Pin at -2.89723, -79.0045.');
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-2.89723');
		await expect(page.getByRole('textbox', { name: 'Longitude' })).toHaveValue('-79.0045');
		await page.getByRole('button', { name: 'Save changes' }).click();
		await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
		await page.reload();
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-2.89723');
	});

	test('nothing found and the search down are said, and the pin still works', async ({ page }) => {
		await logInAs(page);
		await page.goto('/studio/venues/new');
		const search = page.getByRole('searchbox', { name: 'Search an address' });
		await search.fill('nowhere at all');
		await page.getByRole('button', { name: 'Search', exact: true }).click();
		await expect(said(page)).toHaveText(/^Nothing found\./);
		await search.fill('unavailable');
		await search.press('Enter');
		await expect(said(page)).toHaveText(/^The address search is unavailable\./);
		await page.getByRole('textbox', { name: 'Latitude' }).fill('-0.21289');
		await expect(page.getByRole('textbox', { name: 'Latitude' })).toHaveValue('-0.21289');
	});

	test('only a business member reaches the search', async ({ playwright, baseURL }) => {
		const anonymous = await playwright.request.newContext({
			baseURL,
			maxRedirects: 0
		});
		const res = await anonymous.get('/studio/geocode?q=carlos+cueva');
		expect(res.status()).not.toBe(200);
		await anonymous.dispose();
	});
});

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on the venue pages, ${colorScheme} theme`, () => {
		test.use({ colorScheme, bypassCSP: true });

		test('both languages', async ({ page }) => {
			await logInAs(page);
			await noTiles(page);
			const venue = new URL(await createVenue(page, unique('Axe'))).pathname;
			const urls = ['/studio/venues', '/studio/venues/new', venue];
			for (const url of [...urls, ...urls.map((u) => `/es${u}`)]) {
				await page.goto(url);
				// The venue's own page is checked with its map open too (F4 b3).
				const showMap = page.getByRole('button', { name: /^(Show the map|Mostrar el mapa)$/ });
				if (url.endsWith(venue)) {
					await showMap.click();
					await expect(page.getByRole('application')).toBeVisible();
					await expect(page.getByRole('application')).not.toHaveAttribute('aria-busy');
				}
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
