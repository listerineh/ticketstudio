import { expect, test } from '@playwright/test';
import { REAL, registerBuyer } from './accounts.js';

// Storefront v1 (SPEC-storefront.md). Against the mock the sample events are known; against
// ticketmesh only their shape is.

test.describe('S1: the home page lists what is on sale', () => {
	test('cards show date, name, venue and from price, and link to the event page', async ({
		page
	}) => {
		await page.goto('/');
		const list = page.getByRole('region', { name: 'On sale' });
		const cards = list.getByRole('article');
		await expect(cards.first()).toBeVisible();
		await expect(list.getByText(/sample data/i).first()).toBeVisible();

		const link = cards.first().getByRole('link');
		await expect(link).toHaveAttribute('href', /^\/events\/[a-z0-9-]+$/);
		await expect(cards.first().getByText(/^From \$\d/)).toBeVisible();

		if (!REAL) {
			await expect(cards).toHaveCount(3);
			const band = list.getByRole('article').filter({ hasText: 'Sample band live' });
			await expect(band).toContainText('Sample theatre · Cuenca');
			await expect(band).toContainText('From $15');
			await expect(band.locator('time')).toHaveText(/Sat, Mar 6, 20:30/);
		}
	});

	test('in Spanish, prices and dates are written for Ecuador', async ({ page }) => {
		await page.goto('/es');
		const list = page.getByRole('region', { name: 'A la venta' });
		await expect(
			list
				.getByRole('article')
				.first()
				.getByText(/^Desde \$\d/)
		).toBeVisible();
		if (!REAL) {
			await expect(
				list.getByRole('article').filter({ hasText: 'Sample band live' }).locator('time')
			).toHaveText(/sáb, 6 mar, 20:30/);
		}
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });
		test('the list is in the server HTML', async ({ page }) => {
			await page.goto('/');
			await expect(
				page.getByRole('region', { name: 'On sale' }).getByRole('article').first()
			).toBeVisible();
		});
	});
});

test.describe('S2: the event page opens from a shared link', () => {
	// Against ticketmesh the slug comes from the first card on the home page.
	async function anEvent(page: import('@playwright/test').Page) {
		if (!REAL) return '/events/sample-band-live';
		await page.goto('/');
		return (await page
			.getByRole('region', { name: 'On sale' })
			.getByRole('link')
			.first()
			.getAttribute('href'))!;
	}

	test('the show leads: date, name, venue, then tickets and the limit', async ({ page }) => {
		const path = await anEvent(page);
		await page.goto(path);
		const h1 = page.getByRole('heading', { level: 1 });
		await expect(h1).toBeVisible();
		// The LCP element never waits for Anton.
		expect(await h1.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Geist/);
		await expect(
			page.getByRole('region', { name: 'Tickets' }).getByRole('listitem').first()
		).toBeVisible();
		if (!REAL) {
			await expect(h1).toHaveText('Sample band live (sample data)');
			await expect(page.getByText('Sample theatre · Cuenca')).toBeVisible();
			await expect(page.getByText('Up to 6 tickets per order.')).toBeVisible();
			const pista = page.getByRole('listitem').filter({ hasText: 'Pista' });
			await expect(pista).toContainText('Standing · 120 places');
			await expect(pista).toContainText('$15');
		}
	});

	test('the seats show their state once availability arrives (never from the cache)', async ({
		page
	}) => {
		const path = await anEvent(page);
		const availability = page.waitForResponse((r) => r.url().includes('/availability?event='));
		await page.goto(path);
		const response = await availability;
		expect(response.headers()['cache-control']).toBe('no-store');
		const seats = page.getByRole('region', { name: 'Seats' });
		await expect(seats.getByText(/Arrow keys move between seats/)).toBeVisible();
		if (!REAL) {
			await expect(seats.getByRole('grid', { name: 'Platea: seat map' })).toBeVisible();
			await expect(
				seats.getByRole('gridcell', { name: /^Platea, row A, seat 2, \$35, / })
			).toBeVisible();
			await expect(seats.locator('[data-state="unknown"]')).toHaveCount(0);
			await expect(seats.getByText(/places left/)).toBeVisible();
		}
	});

	test('a shared link gets a preview and a cacheable page', async ({ page, request }) => {
		const path = await anEvent(page);
		const response = await request.get(path);
		expect(response.headers()['cache-control']).toContain('s-maxage=60');
		const html = await response.text();
		expect(html).toMatch(/<meta property="og:title" content="[^"]+"/);
		expect(html).toMatch(/<meta property="og:description" content="[^"]+ · [^"]+"/);
		expect(html).toContain('<link rel="canonical"');
	});

	test('a signed-in visit is never cached for others', async ({ page }) => {
		const path = await anEvent(page);
		await registerBuyer(page);
		const response = await page.goto(path);
		expect(response?.headers()['cache-control']).toBe('private, no-store');
	});

	test('an unknown slug is the designed 404', async ({ page }) => {
		const response = await page.goto('/events/nothing-here');
		expect(response?.status()).toBe(404);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not on the bill');
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });
		test('the page is complete in the server HTML', async ({ page }) => {
			await page.goto(REAL ? '/' : '/events/sample-band-live');
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		});
	});
});

test.describe('a7: the seat map stays current', () => {
	// The mock moves one seat on every read, as if another buyer acted.
	test.skip(REAL, 'needs seats that change on their own: the mock');

	const snapshot = (page: import('@playwright/test').Page) =>
		page
			.locator('[role="gridcell"]')
			.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-state')).join());

	test('a seat that changes elsewhere repaints within 5 s, without a reload', async ({ page }) => {
		await page.goto('/events/sample-band-live');
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const before = await snapshot(page);
		await page.waitForResponse((r) => r.url().includes('/availability?event='), { timeout: 7000 });
		await expect.poll(() => snapshot(page), { timeout: 2000 }).not.toBe(before);
	});

	test('a hidden tab stops asking, and asks again when it comes back', async ({ page }) => {
		await page.goto('/events/sample-band-live');
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		let requests = 0;
		page.on('request', (r) => {
			if (r.url().includes('/availability?event=')) requests++;
		});
		const setVisibility = (state: 'hidden' | 'visible') =>
			page.evaluate((s) => {
				Object.defineProperty(document, 'visibilityState', { value: s, configurable: true });
				document.dispatchEvent(new Event('visibilitychange'));
			}, state);
		await setVisibility('hidden');
		await page.waitForTimeout(6000);
		expect(requests).toBe(0);
		await setVisibility('visible');
		await expect.poll(() => requests, { timeout: 2000 }).toBe(1);
	});
});
