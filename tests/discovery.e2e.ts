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

// F4 slice (c), near me (SPEC-discovery.md D3; plan-discovery.md decisions 3–6). Playwright
// sets the browser's position; a real one is never read. The sample events are pinned in Quito,
// Cuenca and Guayaquil on both stacks.
const QUITO = { latitude: -0.21289, longitude: -78.49428 };
const nearMe = (page: Page) => page.getByRole('button', { name: 'Near me' });

test.describe('D3: near me', () => {
	test('a granted position lists by distance, from a rounded point', async ({ browser }) => {
		const context = await browser.newContext({
			geolocation: QUITO,
			permissions: ['geolocation']
		});
		const page = await context.newPage();
		await page.goto('/?city=cuenca');
		await nearMe(page).click();
		// Only 2 decimals leave the page (decision 3); the city is where "Back to" leads.
		await expect(page).toHaveURL(/\/\?near=-0\.21%2C-78\.49&city=cuenca$/);
		const list = onSale(page, 'On sale near you');
		// Against ticketmesh other suites pin events in Quito too, so which card comes first
		// depends on the data: every card says how far it is, and none is nearer than the last.
		const cards = list.getByRole('article');
		await expect(cards.first()).toBeVisible();
		const said = await cards.evaluateAll((all) =>
			all.map((card) => /About ([\d.]+) (m|km) away/.exec(card.textContent ?? ''))
		);
		const metres = said.map((m) => (m ? Number(m[1]) * (m[2] === 'km' ? 1000 : 1) : NaN));
		expect(metres.every(Number.isFinite), JSON.stringify(said)).toBe(true);
		expect(metres).toEqual([...metres].sort((a, b) => a - b));
		expect(metres.every((m) => m <= 25_000)).toBe(true);
		await expect(list.getByText(/^Nearest first, within 25 km\./)).toBeVisible();

		await page.getByRole('link', { name: 'Back to Cuenca' }).click();
		await expect(page).toHaveURL(/\/\?city=cuenca$/);
		await expect(page.getByRole('heading', { name: 'On sale in Cuenca' })).toBeVisible();
		await context.close();
	});

	test('a refused position keeps the list by city and says why', async ({ page }) => {
		await page.goto('/?city=cuenca');
		await nearMe(page).click();
		await expect(page.getByRole('status')).toHaveText(
			'Location is off for this site, so the list stays by city.'
		);
		await expect(page).toHaveURL(/\/\?city=cuenca$/);
		await expect(page.getByRole('heading', { name: 'On sale in Cuenca' })).toBeVisible();
	});

	test('no position in time offers a retry', async ({ page }) => {
		// The first ask times out (code 3), the second finds Quito.
		await page.addInitScript(() => {
			let asks = 0;
			navigator.geolocation.getCurrentPosition = (ok, fail) => {
				asks += 1;
				if (asks === 1) {
					fail?.({ code: 3, message: 'timeout' } as GeolocationPositionError);
					return;
				}
				ok({ coords: { latitude: -0.21289, longitude: -78.49428 } } as GeolocationPosition);
			};
		});
		await page.goto('/?city=all');
		await nearMe(page).click();
		await expect(page.getByRole('status')).toHaveText('Could not find where you are.');
		await page.getByRole('button', { name: 'Try again' }).click();
		// Every city was listed, so the URL names none; "Back to" leads to every city.
		await expect(page).toHaveURL(/\/\?near=-0\.21%2C-78\.49$/);
		await expect(page.getByRole('heading', { name: 'On sale near you' })).toBeVisible();
		await expect(page.getByRole('link', { name: 'Back to every city' })).toHaveAttribute(
			'href',
			'?city=all'
		);
	});

	test('nothing within 25 km offers 100 km', async ({ page }) => {
		// Between Cuenca (about 35 km) and Guayaquil (about 91 km).
		await page.goto('/?near=-2.7,-79.25');
		await expect(page.getByRole('heading', { name: 'Nothing on sale within 25 km' })).toBeVisible();
		await page.getByRole('link', { name: 'Look within 100 km' }).click();
		await expect(page).toHaveURL(/\/\?near=-2\.7%2C-79\.25&radius=100$/);
		const list = onSale(page, 'On sale near you');
		await expect(list.getByRole('article').first()).toContainText('Cuenca');
		await expect(list.getByText(/^Nearest first, within 100 km\./)).toBeVisible();
	});

	test('nothing within 100 km offers the nearest cities, nearest first', async ({ page }) => {
		// The mid-Atlantic: no pin on either stack is within 100 km (decision 6, task c5).
		await page.goto('/?near=10,-30&radius=100');
		await expect(
			page.getByRole('heading', { name: 'Nothing on sale within 100 km' })
		).toBeVisible();
		const offers = picker(page);
		await expect(offers.getByRole('button', { pressed: true })).toHaveCount(0);
		const far = offers.getByRole('button', { name: /, about [\d,]+ km away: \d+ on sale$/ });
		await expect(far.first()).toBeVisible();
		const labels = await far.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')));
		const km = labels.map((l) => Number(/about ([\d,]+) km/.exec(l ?? '')?.[1].replace(/,/g, '')));
		expect(km.length).toBeLessThanOrEqual(3);
		expect(km).toEqual([...km].sort((a, b) => a - b));
		const city = (labels[0] ?? '').replace(/, about .*$/, '');
		await far.first().click();
		await expect(page).toHaveURL(/\/\?city=[^&]+$/);
		await expect(page.getByRole('heading', { name: `On sale in ${city}` })).toBeVisible();
	});

	test('a cell is cached at the edge; a finer point is refused', async ({ request }) => {
		const cell = await request.get('/?near=-0.21,-78.49');
		expect(cell.status()).toBe(200);
		expect(cell.headers()['cache-control']).toBe(
			'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
		);
		expect((await request.get('/?near=-0.213,-78.49')).status()).toBe(400);
		expect((await request.get('/?near=-0.21,-78.49&radius=50')).status()).toBe(400);
	});

	test('without JavaScript there is no near me button', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto('/?city=cuenca');
		await expect(page.getByRole('heading', { name: 'On sale in Cuenca' })).toBeVisible();
		await expect(nearMe(page)).toHaveCount(0);
		await context.close();
	});
});

test('D3 in Spanish: distances in the page’s language', async ({ browser }) => {
	const context = await browser.newContext({ geolocation: QUITO, permissions: ['geolocation'] });
	const page = await context.newPage();
	await page.goto('/es?city=all');
	await page.getByRole('button', { name: 'Cerca de mí' }).click();
	await expect(page.getByRole('heading', { name: 'A la venta cerca de ti' })).toBeVisible();
	await expect(page.getByRole('article').first()).toContainText(/A unos (\d00 m|[\d,]+ km)/);
	await context.close();
});
