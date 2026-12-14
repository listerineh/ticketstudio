import { type Page, expect, test } from '@playwright/test';

// F4 slice (a), lists by city (SPEC-discovery.md D1, D2, D7). The sample events are in Quito,
// Cuenca and Guayaquil on both stacks; the mock also keeps a past show in Quito, which no list
// may show. The wizard's e2e publishes events of its own ("E2E …") during the run, so the
// counts are left to the unit tests.

const onSale = (page: Page, name: string | RegExp) => page.getByRole('region', { name });
const picker = (page: Page) => page.getByRole('form', { name: 'City' });

test.describe('D1: the home page lists one city, soonest first', () => {
	test('the city chosen last comes back, and no event that is over', async ({ page, context }) => {
		await context.addCookies([{ name: 'ts_city', value: 'cuenca', url: 'http://localhost:4173' }]);
		await page.goto('/');
		const list = onSale(page, 'On sale in Cuenca');
		// Against ticketmesh each run adds a copy of this event, so there may be several.
		await expect(
			list.getByRole('article').filter({ hasText: 'Sample band live' }).first()
		).toBeVisible();
		await expect(list.getByText('Sample theatre · Cuenca').first()).toBeVisible();
		await expect(
			picker(page).getByRole('button', { name: /^Cuenca: \d+ on sale$/ })
		).toHaveAttribute('aria-pressed', 'true');

		await page.goto('/?city=all');
		const all = onSale(page, 'On sale');
		await expect(all.getByRole('article').first()).toBeVisible();
		await expect(all.getByText('Sample past show')).toHaveCount(0);
	});

	test('a city in the URL is cached at the edge; a city from the cookie is not', async ({
		request
	}) => {
		const shared = await request.get('/?city=cuenca');
		expect(shared.headers()['cache-control']).toBe(
			'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
		);
		const mine = await request.get('/', { headers: { cookie: 'ts_city=cuenca' } });
		expect(mine.headers()['cache-control']).toBe('private, no-store');
	});
});

for (const javaScriptEnabled of [true, false]) {
	test.describe(`D2: change the city, ${javaScriptEnabled ? 'with' : 'without'} JavaScript`, () => {
		test.use({ javaScriptEnabled });

		test('the choice goes in the URL and is remembered', async ({ page }) => {
			await page.goto('/?city=all');
			await picker(page)
				.getByRole('button', { name: /^Cuenca: \d+ on sale$/ })
				.click();
			await expect(page).toHaveURL(/\/\?city=cuenca$/);
			await expect(onSale(page, 'On sale in Cuenca').getByRole('article').first()).toBeVisible();

			await page.goto('/');
			await expect(page.getByRole('heading', { name: 'On sale in Cuenca' })).toBeVisible();

			await picker(page).getByRole('button', { name: 'All cities' }).click();
			await expect(page).toHaveURL(/\/\?city=all$/);
			await expect(page.getByRole('heading', { name: 'On sale', exact: true })).toBeVisible();
		});
	});
}

test('D2 in Spanish: the picker speaks the page’s language and keeps it', async ({ page }) => {
	await page.goto('/es?city=all');
	await page
		.getByRole('form', { name: 'Ciudad' })
		.getByRole('button', { name: /^Cuenca: \d+ a la venta$/ })
		.click();
	await expect(page).toHaveURL(/\/es\/?\?city=cuenca$/);
	await expect(page.getByRole('heading', { name: 'A la venta en Cuenca' })).toBeVisible();
});

test.describe('D7: an empty city', () => {
	for (const javaScriptEnabled of [true, false]) {
		test(`names the city and offers others, ${javaScriptEnabled ? 'with' : 'without'} JavaScript`, async ({
			browser
		}) => {
			const context = await browser.newContext({ javaScriptEnabled });
			const page = await context.newPage();
			await page.goto('/?city=no-such-city');
			await expect(
				page.getByRole('heading', { name: 'Nothing on sale in no-such-city' })
			).toBeVisible();
			await expect(page.getByRole('article')).toHaveCount(0);
			const offers = picker(page);
			await expect(offers).toHaveCount(1);
			await expect(offers.getByRole('button', { pressed: true })).toHaveCount(0);
			// The busiest cities are offered, so which ones depends on the data: against ticketmesh,
			// `make load-discovery` leaves ten cities of 30 events each. Take the first one offered.
			const first = offers.getByRole('button', { name: /: \d+ on sale$/ }).first();
			const city = ((await first.getAttribute('aria-label')) ?? '').replace(/: \d+ on sale$/, '');
			expect(city).not.toBe('');
			await first.click();
			await expect(page).toHaveURL(/\/\?city=[^&]+$/);
			await expect(page).not.toHaveURL(/city=no-such-city/);
			await expect(page.getByRole('heading', { name: `On sale in ${city}` })).toBeVisible();
			await context.close();
		});
	}
});
