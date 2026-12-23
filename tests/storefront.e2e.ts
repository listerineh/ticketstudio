import { expect, test } from '@playwright/test';
import { REAL, logIn, registerBuyer } from './accounts.js';
import {
	ORDER,
	PAYMENT_PAGE,
	SETTLE_MS,
	approveInAnotherTab,
	leaveUnpaid,
	payOnPage
} from './pay-on-page.js';
import { EVENT } from './sample-event.js';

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
			// The sample events; the wizard's e2e publishes events of its own ("E2E …") as it runs.
			await expect(cards.filter({ hasNotText: /E2E / })).toHaveCount(3);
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
	// The same sample event in both modes: the mock serves it, and against ticketmesh the global
	// setup creates a copy per run (tests/sample-event.ts).
	async function anEvent(_page: import('@playwright/test').Page) {
		return EVENT;
	}

	test('the show leads: date, name, venue, then tickets and the limit', async ({ page }) => {
		const path = await anEvent(page);
		await page.goto(path);
		const h1 = page.getByRole('heading', { level: 1 });
		await expect(h1).toBeVisible();
		// The LCP element never waits for Anton.
		expect(await h1.evaluate((el) => getComputedStyle(el).fontFamily)).toMatch(/^"?Geist/);
		await expect(h1).toHaveText('Sample band live (sample data)');
		await expect(page.getByText('Sample theatre · Cuenca')).toBeVisible();
		await expect(page.getByText('Up to 6 tickets per order.')).toBeVisible();
	});

	test('the room reads like a cinema: the stage, then each section with its price and what is left', async ({
		page
	}) => {
		await page.goto(await anEvent(page));
		const room = page.getByRole('region', { name: 'The room' });
		await expect(room.getByText('Stage', { exact: true })).toBeVisible();
		const sections = room.getByRole('list', { name: 'The room' }).getByRole('link');
		await expect(sections).toHaveCount(3);
		await expect(sections.nth(0)).toContainText('Platea');
		await expect(sections.nth(2)).toContainText('Standing · $15');
		await expect(sections.nth(0)).toContainText(/\d+ seats left/);
	});

	test('the seats show their state once availability arrives (never from the cache)', async ({
		page
	}) => {
		const availability = page.waitForResponse((r) => r.url().includes('/availability?event='));
		await page.goto(`${await anEvent(page)}/platea`);
		const response = await availability;
		expect(response.headers()['cache-control']).toBe('no-store');
		const section = page.getByRole('region', { name: /^Platea/ });
		await expect(section.getByRole('grid', { name: 'Platea: seat map' })).toBeVisible();
		await expect(
			section.getByRole('gridcell', { name: /^Platea, row A, seat 2, \$35, / })
		).toBeVisible();
		await expect(section.locator('[data-state="unknown"]')).toHaveCount(0);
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

	test('D4: the preview tags name the image, the language and one address', async ({ request }) => {
		const path = EVENT;
		const html = await (await request.get(`${path}?from=a-test`)).text();
		const meta = (property: string) =>
			[...html.matchAll(new RegExp(`<meta property="${property}" content="([^"]*)"`, 'g'))].map(
				(match) => match[1]
			);
		expect(meta('og:image')).toHaveLength(1);
		expect(meta('og:image')[0]).toMatch(
			new RegExp(`^https?://[^/]+${path}/og\\.png\\?v=[0-9a-z]+$`)
		);
		expect(meta('og:image:width')).toEqual(['1200']);
		expect(meta('og:image:height')).toEqual(['630']);
		expect(meta('og:image:alt')[0]).toMatch(/^Sample band live .+ Cuenca\. A ticket/);
		expect(html).toContain('<meta name="twitter:card" content="summary_large_image"');
		expect(meta('og:locale')).toEqual(['en_US']);
		expect(meta('og:locale:alternate')).toEqual(['es_EC']);
		// The query a link was shared with never becomes the page's address.
		const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
		expect(canonical).toMatch(new RegExp(`${path}$`));
		expect(meta('og:url')).toEqual([canonical]);
		const es = await (await request.get(`/es${path}`)).text();
		expect(es).toContain('<meta property="og:locale" content="es_EC"');
		expect(es).toContain('<meta property="og:locale:alternate" content="en_US"');
		expect(es).toMatch(/<link rel="canonical" href="[^"]+\/es\/events\//);
	});

	test('D4: the event’s image is a 1200 × 630 PNG, kept a day at the edge', async ({ request }) => {
		const html = await (await request.get(`/es${EVENT}`)).text();
		const image = html.match(/<meta property="og:image" content="([^"]+)"/)![1];
		expect(new URL(image).pathname).toBe(`/es${EVENT}/og.png`);
		const response = await request.get(image);
		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toBe('image/png');
		expect(response.headers()['cache-control']).toBe(
			'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800'
		);
		const png = await response.body();
		expect([...png.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
		expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
	});

	test('D4: an unknown event’s image is the default one, as a 404', async ({ request }) => {
		const response = await request.get('/events/nothing-here/og.png');
		expect(response.status()).toBe(404);
		expect(response.headers()['content-type']).toBe('image/png');
		const fallback = await response.body();
		const standard = await (await request.get('/og-default.png')).body();
		expect(fallback.equals(standard)).toBe(true);
	});

	test('Checkpoint (d): the image renders within 300 ms at p95, warm', async ({ request }) => {
		const html = await (await request.get(EVENT)).text();
		const image = html.match(/<meta property="og:image" content="([^"]+)"/)![1];
		await request.get(image);
		const times: number[] = [];
		for (let i = 0; i < 20; i++) {
			const start = performance.now();
			expect((await request.get(image)).status()).toBe(200);
			times.push(performance.now() - start);
		}
		times.sort((a, b) => a - b);
		const at = (q: number) => Math.round(times[Math.ceil(q * times.length) - 1]);
		console.log(`share image render (20, warm): p50 ${at(0.5)} ms, p95 ${at(0.95)} ms`);
		expect(at(0.95)).toBeLessThanOrEqual(300);
	});

	test('D4: Share copies the page’s own address and says so', async ({ browser }) => {
		const context = await browser.newContext({
			permissions: ['clipboard-read', 'clipboard-write']
		});
		const page = await context.newPage();
		const path = await anEvent(page);
		await page.goto(`${path}?from=a-test`);
		const share = page.getByRole('region', { name: 'Share' });
		const address = new URL(path, page.url()).href;
		// What is shared is the page itself, never the query it was opened with.
		await expect(share.locator('[data-public-url]')).toHaveText(address);
		await share.getByRole('button', { name: 'Copy link' }).click();
		await expect(share.getByRole('status')).toHaveText('Link copied');
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);
		await context.close();
	});

	test('D4 without JavaScript: the address is there to select, with no buttons', async ({
		browser
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(await anEvent(page));
		const share = page.getByRole('region', { name: 'Share' });
		await expect(share.locator('[data-public-url]')).toContainText('/events/');
		await expect(share.getByRole('button')).toHaveCount(0);
		await context.close();
	});

	test('D4 in Spanish: the section speaks the page’s language', async ({ page }) => {
		await page.goto(`/es${await anEvent(page)}`);
		const share = page.getByRole('region', { name: 'Compartir' });
		await expect(share.locator('[data-public-url]')).toContainText('/es/events/');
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
			await page.goto(EVENT);
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		});
	});
});

test.describe('a7: without the live channel, the seat map still stays current', () => {
	// The mock moves one seat on every read, as if another buyer acted.
	test.skip(REAL, 'needs seats that change on their own: the mock');
	// The event's channel (f4) refused: the page falls back to reading C2 every 5 s.
	test.beforeEach(async ({ page }) => {
		await page.routeWebSocket(/\/v1\/notifications\/events\/[^/]+\/ws$/, (ws) => ws.close());
	});

	const snapshot = (page: import('@playwright/test').Page) =>
		page
			.locator('[role="gridcell"]')
			.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-state')).join());

	test('a seat that changes elsewhere repaints within 5 s, without a reload', async ({ page }) => {
		await page.goto(`${EVENT}/platea`);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const before = await snapshot(page);
		await page.waitForResponse((r) => r.url().includes('/availability?event='), { timeout: 7000 });
		await expect.poll(() => snapshot(page), { timeout: 2000 }).not.toBe(before);
	});

	test('a hidden tab stops asking, and asks again when it comes back', async ({ page }) => {
		await page.goto(`${EVENT}/platea`);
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

test.describe('b3: picking seats in a section', () => {
	const platea = `${EVENT}/platea`;
	// Free seats at the front of the Platea in the mock (A-5 is a background sale).
	const FRONT = ['A-2', 'A-3', 'A-4', 'A-6', 'B-2', 'B-3', 'B-4'];
	const seat = (page: import('@playwright/test').Page, name: string) => {
		const [row, number] = name.split('-');
		return page.getByRole('gridcell', {
			name: new RegExp(`^Platea, row ${row}, seat ${number}, `)
		});
	};
	async function pick(page: import('@playwright/test').Page, name: string) {
		await seat(page, name).click();
		await expect(seat(page, name)).toHaveAttribute('aria-selected', 'true');
	}
	const ready = (page: import('@playwright/test').Page) =>
		expect(page.locator('[data-state="unknown"]')).toHaveCount(0);

	test('a section opens from the plan, also without JavaScript', async ({ browser }) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await page.goto(EVENT);
		await page
			.getByRole('list', { name: 'The room' })
			.getByRole('link')
			.filter({ hasText: 'Balcón' })
			.click();
		await expect(page).toHaveURL(new RegExp(`${EVENT}/balcon`));
		await expect(page.getByRole('grid', { name: 'Balcón: seat map' })).toBeVisible();
		await context.close();
	});

	test('a link from before the picker had its own route still lands on it, with its pick', async ({
		page
	}) => {
		await page.goto(`${EVENT}?section=platea&seats=platea-A-2`);
		await expect(page).toHaveURL(new RegExp(`${EVENT}/platea\\?seats=platea-A-2`));
		await expect(seat(page, 'A-2')).toHaveAttribute('aria-selected', 'true');
	});

	test('a section the room does not have is the designed 404', async ({ page }) => {
		const response = await page.goto(`${EVENT}/palco`);
		expect(response?.status()).toBe(404);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Not on the bill');
	});

	test('picked seats are marked, summed and kept in the URL across a reload', async ({ page }) => {
		await page.goto(platea);
		await ready(page);
		await pick(page, 'A-2');
		await pick(page, 'A-3');
		await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveCount(2);
		await expect(page.getByText(/^2 picked · \$70$/)).toBeVisible();
		await expect(page).toHaveURL(/seats=platea-A-2,platea-A-3/);
		await page.reload();
		await expect(seat(page, 'A-2')).toHaveAttribute('aria-selected', 'true');
		await expect(seat(page, 'A-3')).toHaveAttribute('aria-selected', 'true');
	});

	test('the keyboard picks too: Space toggles the focused seat', async ({ page }) => {
		await page.goto(platea);
		await ready(page);
		await page.getByRole('grid', { name: 'Platea: seat map' }).locator('[tabindex="0"]').focus();
		await page.keyboard.press('Space');
		await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveCount(1);
	});

	test('the event’s limit stops a seventh seat and says why', async ({ page }) => {
		await page.goto(platea);
		await ready(page);
		for (const name of FRONT.slice(0, 6)) await pick(page, name);
		await seat(page, FRONT[6]).click();
		await expect(seat(page, FRONT[6])).toHaveAttribute('aria-selected', 'false');
		await expect(page.locator('[role="gridcell"][aria-selected="true"]')).toHaveCount(6);
		await expect(
			page.getByRole('status').filter({ hasText: 'Up to 6 tickets per order.' })
		).toBeVisible();
	});

	test('a standing section counts its places with a stepper, within the event’s limit', async ({
		page
	}) => {
		await page.goto(`${EVENT}/pista`);
		const howMany = page.getByRole('spinbutton', { name: 'How many' });
		await expect(howMany).toHaveAttribute('aria-valuenow', '0');
		await expect(howMany).toHaveAccessibleDescription('Up to 6 tickets per order.');
		await page.getByRole('button', { name: 'One more' }).click();
		await page.getByRole('button', { name: 'One more' }).click();
		await expect(howMany).toHaveAttribute('aria-valuenow', '2');
		await expect(page.getByText(/^2 picked · \$30$/)).toBeVisible();
		await expect(page.getByText('Pista × 2')).toBeVisible();
		await expect(page).toHaveURL(/zones=pista:2/);
	});
});

test.describe('b4: holding the pick', () => {
	// Holds last 10 minutes and the stack (mock or real) keeps them across runs, so each test
	// picks seats that are free right now, never the b3 seats, and the tests run one at a time.
	test.describe.configure({ mode: 'serial' });
	const B3 = new Set(['A-2', 'A-3', 'A-4', 'A-6', 'B-2', 'B-3', 'B-4'].map((s) => `platea-${s}`));
	const platea = `${EVENT}/platea`;
	type Page = import('@playwright/test').Page;

	/** The first `count` free Platea seats at the front, outside the b3 set. */
	async function freeSeats(page: Page, count: number): Promise<string[]> {
		await page.goto(platea);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const ids = await page
			.locator('[role="gridcell"][data-state="available"]')
			.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-seat') ?? ''));
		const seats = ids.filter((id) => !B3.has(id)).slice(0, count);
		expect(seats).toHaveLength(count);
		return seats;
	}
	const name = (id: string) => id.replace(/^platea-/, 'Platea ');
	const withSeats = (seats: string[]) => `${platea}?seats=${seats.join('%2C')}`;
	/** The hold bar (b5), where a held pick shows. */
	const bar = (page: Page) => page.getByRole('complementary', { name: 'Held for you' });

	test('an anonymous hold goes to log in and comes back with the same pick', async ({
		browser,
		page
	}) => {
		const setup = await browser.newContext();
		const buyer = await registerBuyer(await setup.newPage());
		await setup.close();

		const seats = await freeSeats(page, 2);
		await page.goto(withSeats(seats));
		await page.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await expect(page).toHaveURL(/\/auth\/login\?next=/);
		await logIn(page, buyer);
		await expect(page).toHaveURL(new RegExp(`seats=${seats.join('%2C')}`));
		await expect(page.getByRole('button', { name: 'Hold 2 for 10 minutes' })).toBeVisible();
	});

	test('a signed-in buyer holds the pick and sees it held, with its total and time left', async ({
		page
	}) => {
		await registerBuyer(page);
		const seats = await freeSeats(page, 2);
		await page.goto(withSeats(seats));
		await page.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await expect(bar(page)).toBeVisible();
		await expect(bar(page)).toContainText(`${name(seats[0])}, ${name(seats[1])} · $70`);
		await expect(bar(page).getByRole('timer')).toHaveText(/^(10:00|9:5\d) left$/);
		await expect(page.getByRole('button', { name: /^Hold / })).toHaveCount(0);
	});

	test('without JavaScript, a seat someone took is named and the rest of the pick stays', async ({
		browser
	}) => {
		const rival = await browser.newPage();
		await registerBuyer(rival);
		const [taken, kept] = await freeSeats(rival, 2);
		await rival.goto(withSeats([taken]));
		await rival.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
		await expect(bar(rival)).toBeVisible();
		await rival.close();

		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await registerBuyer(page);
		await page.goto(withSeats([taken, kept]));
		await page.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await expect(
			page.getByText(`Someone else just took ${name(taken)}. The rest of your pick is still here.`)
		).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hold 1 for 10 minutes' })).toBeVisible();
		await context.close();
	});

	test.describe('b5: the hold bar', () => {
		async function holdOne(page: Page) {
			await registerBuyer(page);
			const [id] = await freeSeats(page, 1);
			await page.goto(withSeats([id]));
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await expect(bar(page)).toBeVisible();
			return id;
		}

		test('the hold shows in a bar with its countdown, and a reload finds it again', async ({
			page
		}) => {
			const id = await holdOne(page);
			await expect(bar(page)).toContainText(`${name(id)} · $35`);
			await expect(bar(page).getByRole('timer')).toHaveText(/^(10:00|9:5\d) left$/);
			await page.reload();
			await expect(bar(page)).toContainText(name(id));
			// The event page (the plan) shows it too, from the server (C6).
			await page.goto(EVENT);
			await expect(bar(page)).toContainText(name(id));
		});

		test('on a phone the bar stays at the bottom of the screen', async ({ page }) => {
			await page.setViewportSize({ width: 375, height: 812 });
			await holdOne(page);
			// The bar slides up when it appears (desktop pass B4); measure where it rests.
			await bar(page).evaluate((el) =>
				Promise.all(el.getAnimations().map((animation) => animation.finished))
			);
			const box = await bar(page).boundingBox();
			expect(box && Math.round(box.y + box.height)).toBe(812);
		});

		test('Release frees the seat on the map and gives it back to the pick', async ({ page }) => {
			const id = await holdOne(page);
			await bar(page).getByRole('button', { name: 'Release' }).click();
			await expect(bar(page)).toHaveCount(0);
			const cell = page.locator(`[data-seat="${id}"]`);
			await expect(cell).toHaveAttribute('aria-selected', 'true');
			await expect(cell).toHaveAttribute('data-state', 'available');
			await expect(page.getByRole('button', { name: 'Hold 1 for 10 minutes' })).toBeVisible();
		});

		test('the countdown is right when the phone’s clock is 3 minutes fast', async ({ page }) => {
			await page.clock.install({ time: Date.now() + 3 * 60_000 });
			await holdOne(page);
			await expect(bar(page).getByRole('timer')).toHaveText(/^(10:00|9:5\d) left$/);
		});

		test('without JavaScript, Release works as a plain form', async ({ browser }) => {
			// Free seats come from availability, which needs JavaScript: find one first.
			const scout = await browser.newPage();
			const [id] = await freeSeats(scout, 1);
			await scout.close();
			const context = await browser.newContext({ javaScriptEnabled: false });
			const page = await context.newPage();
			await registerBuyer(page);
			await page.goto(withSeats([id]));
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await expect(bar(page)).toBeVisible();
			await bar(page).getByRole('button', { name: 'Release' }).click();
			await expect(bar(page)).toHaveCount(0);
			await expect(page).toHaveURL(new RegExp(`seats=${id}`));
			await context.close();
		});

		// ticketmesh publishes the hold on the event's channel as it commits, so the map can show
		// the seat held before the hold's own answer arrives. Found on the real stack 2026-12-09:
		// the page took that for someone else's hold, emptied the pick and lost the answer.
		test('our own hold seen first on the live map is not someone else’s', async ({ browser }) => {
			const scout = await browser.newPage();
			const [id] = await freeSeats(scout, 1);
			await scout.close();
			const context = await browser.newContext();
			const page = await context.newPage();
			await registerBuyer(page);
			await page.goto(withSeats([id]));
			await expect(page.locator(`[data-seat="${id}"]`)).toHaveAttribute('data-state', 'available');
			// The answer waits until the map shows the seat held.
			await page.route(
				(url) => url.search.startsWith('?/hold'),
				async (route) => {
					const response = await route.fetch();
					await expect(page.locator(`[data-seat="${id}"]`)).not.toHaveAttribute(
						'data-state',
						'available'
					);
					await route.fulfill({ response });
				}
			);
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await expect(bar(page)).toContainText(name(id));
			await expect(page.getByText('Someone else just took', { exact: false })).toHaveCount(0);
			await bar(page).getByRole('button', { name: 'Release' }).click();
			await expect(bar(page)).toHaveCount(0);
			await context.close();
		});

		test('one hold per event: a second tab is told, shows the first hold and holds nothing', async ({
			page
		}) => {
			await registerBuyer(page);
			const [first, second] = await freeSeats(page, 2);
			// The other tab opens before the hold, so it still offers its own.
			const other = await page.context().newPage();
			await other.goto(withSeats([second]));
			await expect(other.getByRole('button', { name: 'Hold 1 for 10 minutes' })).toBeVisible();

			await page.goto(withSeats([first]));
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await expect(bar(page)).toBeVisible();

			await other.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await expect(bar(other)).toContainText(name(first));
			await expect(bar(other)).not.toContainText(name(second));
			await expect(other.getByText("You're holding seats.", { exact: false })).toBeVisible();
			await expect(other.locator(`[data-seat="${second}"]`)).toHaveAttribute(
				'data-state',
				'available'
			);
			await other.close();
		});
	});

	test.describe('Checkpoint (b)', () => {
		test('two buyers race for one seat: one holds it, the other holds the rest in one tap', async ({
			browser
		}) => {
			const scout = await browser.newPage();
			const [shared, ownA, ownB] = await freeSeats(scout, 3);
			await scout.close();
			const buyers = await Promise.all(
				[ownA, ownB].map(async (own) => {
					const context = await browser.newContext();
					const page = await context.newPage();
					await registerBuyer(page);
					await page.goto(withSeats([shared, own]));
					return { context, page, own };
				})
			);
			// Both tap at once. The winner's hold can reach the other map before its tap lands and
			// take the shared seat out of that pick, so its button reads "Hold 1": either is the tap.
			await Promise.all(
				buyers.map((b) =>
					b.page.getByRole('button', { name: /^Hold [12] for 10 minutes$/ }).click()
				)
			);
			const told = (page: Page) =>
				page.getByText(
					`Someone else just took ${name(shared)}. The rest of your pick is still here.`
				);
			// The loser is told and holds the rest with one more tap. On a slow runner the live map
			// can take the seat out of the loser's pick before its tap lands (the notice, then the
			// button says "Hold 1"), and that tap already holds the rest: both are the spec's.
			const holds = (page: Page) =>
				bar(page)
					.filter({ hasText: name(shared) })
					.count();
			const done = async (page: Page) => (await told(page).count()) + (await bar(page).count()) > 0;
			await expect
				.poll(async () => {
					const [a, b] = buyers;
					const won = (await holds(a.page)) + (await holds(b.page));
					return won === 1 && (await done(a.page)) && (await done(b.page)) ? 'settled' : 'racing';
				})
				.toBe('settled');
			const aWon = (await holds(buyers[0].page)) === 1;
			const [winner, loser] = aWon ? buyers : [buyers[1], buyers[0]];
			await expect(bar(winner.page)).toContainText(name(shared));
			// Its first tap may still be holding the rest (the button busy, then gone once it lands):
			// tap again only when the button is free and nothing is held yet.
			const holdRest = loser.page.getByRole('button', { name: 'Hold 1 for 10 minutes' });
			await expect
				.poll(async () => {
					if ((await bar(loser.page).count()) > 0) return 'held';
					if (await holdRest.isEnabled({ timeout: 200 }).catch(() => false))
						await holdRest.click({ timeout: 1_000 }).catch(() => undefined);
					return 'holding';
				})
				.toBe('held');
			await expect(bar(loser.page)).toContainText(name(loser.own));
			await expect(bar(loser.page)).not.toContainText(name(shared));
			for (const b of buyers) await b.context.close();
		});

		test('tap → hold confirmed: p95 within 400 ms over 20 holds', async ({ page }) => {
			test.setTimeout(60_000); // 20 holds and releases
			await registerBuyer(page);
			const [id] = await freeSeats(page, 1);
			const times: number[] = [];
			for (let i = 0; i < 20; i++) {
				await page.goto(withSeats([id]));
				const button = page.getByRole('button', { name: 'Hold 1 for 10 minutes' });
				await button.waitFor();
				// Timed in the page: from the hold form's submit to the hold bar in the DOM. Listened
				// for on the document, so a form drawn again before the tap is still heard.
				await page.evaluate(() => {
					const w = window as unknown as { holdMs?: Promise<number> };
					w.holdMs = new Promise((resolve) => {
						const onSubmit = (event: Event) => {
							const form = event.target as HTMLFormElement;
							if (form.getAttribute('action') !== '?/hold') return;
							document.removeEventListener('submit', onSubmit, true);
							const start = performance.now();
							const observer = new MutationObserver(() => {
								if (!document.querySelector('aside[aria-labelledby="hold-title"]')) return;
								observer.disconnect();
								resolve(performance.now() - start);
							});
							observer.observe(document.body, { childList: true, subtree: true });
						};
						document.addEventListener('submit', onSubmit, true);
					});
				});
				await button.click();
				times.push(
					await page.evaluate(() => (window as unknown as { holdMs: Promise<number> }).holdMs)
				);
				await bar(page).getByRole('button', { name: 'Release' }).click();
				await expect(bar(page)).toHaveCount(0);
			}
			const sorted = [...times].sort((a, b) => a - b);
			const p = (q: number) => sorted[Math.ceil(q * sorted.length) - 1];
			console.log(
				`tap → hold confirmed (${REAL ? 'ticketmesh' : 'mock'}, ${times.length} holds): ` +
					`p50 ${p(0.5).toFixed(0)} ms, p95 ${p(0.95).toFixed(0)} ms, max ${sorted.at(-1)?.toFixed(0)} ms`
			);
			expect(p(0.95)).toBeLessThanOrEqual(400);
		});
	});

	test.describe('c3: checkout from the hold', () => {
		/** Holds one free seat as a new buyer and follows Pay from the hold bar to checkout. */
		async function toCheckout(page: Page) {
			await registerBuyer(page);
			const [id] = await freeSeats(page, 1);
			await page.goto(withSeats([id]));
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await bar(page).getByRole('link', { name: 'Pay' }).click();
			await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
			return { id, checkout: new URL(page.url()).pathname };
		}

		test('Pay in the bar opens checkout: the seats, the total, the time left and Pay', async ({
			page
		}) => {
			const { id } = await toCheckout(page);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Pay for your seats');
			await expect(page.getByText(name(id))).toBeVisible();
			await expect(page.getByRole('timer')).toHaveText(/^(10:00|9:5\d) left$/);
			// Nothing here asks for a card: it is the provider's page that does (F7).
			await expect(page.getByText(/^You pay on the next page/)).toBeVisible();
			await expect(page.getByRole('main').getByRole('radio')).toHaveCount(0);
			await expect(page.getByRole('main').getByRole('textbox')).toHaveCount(0);
			await expect(page.getByRole('button', { name: 'Pay $35' })).toBeVisible();
		});

		test('Pay leads to the payment page and back to a paid order', async ({ page }) => {
			await toCheckout(page);
			await payOnPage(page, 'Pay $35');
		});

		test('leaving the payment page keeps the hold, ready to go on', async ({ page }) => {
			const { id } = await toCheckout(page);
			const order = await leaveUnpaid(page);
			await page.goto(EVENT);
			await expect(bar(page)).toContainText(name(id));
			await bar(page).getByRole('link', { name: 'Pay' }).click();
			await page.getByRole('button', { name: /^Pay / }).click();
			await expect(page).toHaveURL(new RegExp(`${order}$`));
		});

		test('without JavaScript the same form posted twice is one order', async ({
			browser,
			baseURL
		}) => {
			// Finding a free seat reads availability, which needs JavaScript: a separate page.
			const finder = await browser.newPage();
			const [id] = await freeSeats(finder, 1);
			await finder.close();

			const context = await browser.newContext({ javaScriptEnabled: false });
			const page = await context.newPage();
			await registerBuyer(page);
			await page.goto(withSeats([id]));
			await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
			await bar(page).getByRole('link', { name: 'Pay' }).click();
			const checkout = new URL(page.url()).pathname;

			// The form, posted twice as a double tap would: one order, the same payment page.
			const form = {
				// The total the page showed (C18): the order must cost exactly that.
				expected: (await page.locator('input[name="expected"]').getAttribute('value')) ?? '',
				page: (await page.locator('input[name="page"]').getAttribute('value')) ?? '',
				attempt: (await page.locator('input[name="attempt"]').getAttribute('value')) ?? '0'
			};
			const post = () =>
				context.request.post(`${checkout}?/pay`, {
					form,
					// A browser's form post: without text/html, SvelteKit answers as to `enhance` (JSON).
					headers: { origin: baseURL ?? '', accept: 'text/html' },
					maxRedirects: 0
				});
			const [first, second] = [await post(), await post()];
			expect(first.status()).toBe(303);
			expect(first.headers().location).toMatch(PAYMENT_PAGE);
			expect(second.headers().location).toBe(first.headers().location);
			await context.close();
		});

		test('someone else’s hold is not there, and an anonymous visit logs in first', async ({
			browser,
			page
		}) => {
			const { checkout } = await toCheckout(page);
			const other = await browser.newPage();
			await registerBuyer(other);
			await other.goto(checkout);
			await expect(
				other.getByRole('heading', { level: 1, name: "This hold isn't here" })
			).toBeVisible();
			await expect(other.getByRole('button', { name: /^Pay / })).toHaveCount(0);
			await other.close();

			const anonymous = await browser.newPage();
			await anonymous.goto(checkout);
			await expect(anonymous).toHaveURL(/\/auth\/login\?next=/);
			await anonymous.close();
		});

		test('a released hold is not there any more, and Pay is gone', async ({ page }) => {
			const { checkout } = await toCheckout(page);
			await page.goto(EVENT);
			await bar(page).getByRole('button', { name: 'Release' }).click();
			await expect(bar(page)).toHaveCount(0);
			await page.goto(checkout);
			await expect(
				page.getByRole('heading', { level: 1, name: "This hold isn't here" })
			).toBeVisible();
			await expect(page.getByRole('button', { name: /^Pay / })).toHaveCount(0);
		});

		test.describe('c4: the order page, live', () => {
			/**
			 * Leaves a fresh hold's payment page and lands on the waiting order, counting ticket
			 * requests. Paying in another tab keeps this document, so what it shows it learned live.
			 */
			async function unpaid(page: Page) {
				const tickets = { count: 0 };
				page.on('request', (r) => {
					if (r.url().endsWith('/orders/ws-ticket')) tickets.count++;
				});
				await toCheckout(page);
				await leaveUnpaid(page);
				// Marks this document: a full reload would lose it.
				await page.evaluate(() => ((window as unknown as { same: boolean }).same = true));
				return { tickets };
			}
			const title = (page: Page) => page.getByRole('heading', { level: 1 });
			const sameDocument = (page: Page) =>
				page.evaluate(() => (window as unknown as { same?: boolean }).same === true);

			test('paid elsewhere, the waiting order turns to "Paid" without a reload', async ({
				page
			}) => {
				const { tickets } = await unpaid(page);
				await expect(page.getByRole('timer')).toHaveText(/^(10:00|9:\d\d) left$/);
				await approveInAnotherTab(page);
				await expect(title(page)).toHaveText('Paid', { timeout: SETTLE_MS });
				expect(await sameDocument(page)).toBe(true);
				await expect(page.getByText('The seats are yours.')).toBeVisible();
				await expect(page.getByRole('link', { name: 'Continue to payment' })).toHaveCount(0);
				// One ticket for the one socket: a refresh must not open it again.
				expect(tickets.count).toBeLessThanOrEqual(1);
			});

			test('a reload mid-payment shows where it is and keeps following', async ({ page }) => {
				await unpaid(page);
				await page.reload();
				await expect(title(page)).toHaveText('Waiting for your payment');
				await approveInAnotherTab(page);
				await expect(title(page)).toHaveText('Paid', { timeout: SETTLE_MS });
			});

			test('without a socket it polls, and still settles', async ({ page }) => {
				await page.route('**/orders/ws-ticket', (route) => route.fulfill({ status: 503 }));
				await unpaid(page);
				await approveInAnotherTab(page);
				await expect(title(page)).toHaveText('Paid', { timeout: SETTLE_MS });
				expect(await sameDocument(page)).toBe(true);
			});

			test('the ticket never reaches the HTML, and only the notifier joins connect-src', async ({
				page
			}) => {
				await unpaid(page);
				const response = await page.request.get(page.url());
				expect(await response.text()).not.toContain('ticket=');
				expect(response.headers()['cache-control']).toBe('private, no-store');
				const connect = /connect-src ([^;]*)/.exec(response.headers()['content-security-policy']);
				expect(connect?.[1].split(' ')).toEqual(["'self'", expect.stringMatching(/^wss?:\/\//)]);
			});

			test('tap Pay → the payment page (p95 ≤ 2 s), approve → "Paid" (p95 ≤ 1.5 s)', async ({
				page
			}) => {
				// Paid seats stay sold: ticketmesh keeps them across runs, and the mock for the whole
				// run. Platea has 63 seats outside b3 for every test that holds or pays one, and 20
				// pays here left d5 3 seats in CI. 10 pays: the p95 is the slowest of them, so E2E_PAYS
				// asks for more when this test runs alone (`-g`).
				const pays = Number(process.env.E2E_PAYS ?? 10);
				test.setTimeout(pays * 10_000);
				// This tab waits on the order and notes when the notifier's messages arrive, before the
				// page reads them. Another tab pays, as a buyer coming back from the provider does.
				await page.addInitScript(() => {
					const w = window as unknown as { listening?: boolean; wsAt?: number };
					const Native = window.WebSocket;
					window.WebSocket = class extends Native {
						constructor(...args: ConstructorParameters<typeof WebSocket>) {
							super(...args);
							this.addEventListener('message', (m) => {
								if (String(m.data).includes('"ready"')) w.listening = true;
								if (String(m.data).includes('"paid"')) w.wsAt = performance.now();
							});
						}
					};
				});
				await registerBuyer(page);
				const buyer = await page.context().newPage();
				// The page itself notes when it says "Paid": waitFor looks again only every 500 ms after
				// the first tries, so its own time is rounded up to the next look.
				await buyer.addInitScript(() => {
					new MutationObserver((_, observer) => {
						if (!document.querySelector('h1[data-status="paid"]')) return;
						observer.disconnect();
						(window as unknown as { paidAt?: number }).paidAt = Date.now();
					}).observe(document, { childList: true, subtree: true, attributes: true });
				});
				const toPage: number[] = [];
				const toPaid: number[] = [];
				const share: number[] = [];
				for (let i = 0; i < pays; i++) {
					const [id] = await freeSeats(page, 1);
					await page.goto(withSeats([id]));
					await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
					await bar(page).getByRole('link', { name: 'Pay' }).click();
					await expect(page).toHaveURL(/\/checkout\//);
					const pay = page.getByRole('button', { name: /^Pay / });
					await expect(pay).toBeVisible();
					const pressed = Date.now();
					await pay.click();
					await page.waitForURL(PAYMENT_PAGE, { waitUntil: 'domcontentloaded' });
					toPage.push(Date.now() - pressed);

					const link = page.url();
					await page.getByRole('link', { name: 'Leave without paying' }).click();
					await expect(page).toHaveURL(ORDER);
					await page.waitForFunction(
						() => (window as unknown as { listening?: boolean }).listening
					);
					await page.evaluate(() => {
						const w = window as unknown as { paid?: Promise<number> };
						w.paid = new Promise((resolve) => {
							const observer = new MutationObserver(() => {
								if (!document.querySelector('h1[data-status="paid"]')) return;
								observer.disconnect();
								resolve(performance.now());
							});
							observer.observe(document.body, {
								childList: true,
								subtree: true,
								attributes: true
							});
						});
					});

					await buyer.goto(link);
					const approved = Date.now();
					await buyer.getByRole('button', { name: 'Approve' }).click();
					await buyer.locator('h1[data-status="paid"]').waitFor({ timeout: SETTLE_MS });
					const paidAt = await buyer.evaluate(
						() => (window as unknown as { paidAt?: number }).paidAt
					);
					expect(paidAt).toBeGreaterThan(approved);
					toPaid.push(paidAt! - approved);
					const t = await page.evaluate(async () => {
						const w = window as unknown as { paid: Promise<number>; wsAt?: number };
						const painted = await w.paid;
						return { ws: w.wsAt, painted };
					});
					// Only when the socket said it first: otherwise a poll already showed it.
					if (t.ws !== undefined && t.ws <= t.painted) share.push(t.painted - t.ws);
				}
				await buyer.close();
				const p = (xs: number[], q: number) => {
					const sorted = [...xs].sort((a, b) => a - b);
					return sorted[Math.ceil(q * sorted.length) - 1];
				};
				const times = (xs: number[]) =>
					`p50 ${p(xs, 0.5).toFixed(0)} ms, p95 ${p(xs, 0.95).toFixed(0)} ms`;
				console.log(
					`${REAL ? 'ticketmesh' : 'mock'}, ${pays} pays: tap Pay → payment page ${times(toPage)}; ` +
						`approve → "Paid" ${times(toPaid)}; ` +
						`notification → painted over ${share.length}: ${times(share)}; ` +
						`approve → "Paid" in order: ${toPaid.join(' ')}`
				);
				expect(share.length).toBeGreaterThan(pays / 2);
				expect(p(share, 0.95)).toBeLessThanOrEqual(300);
				expect(p(toPage, 0.95)).toBeLessThanOrEqual(2_000);
				expect(p(toPaid, 0.95)).toBeLessThanOrEqual(1_500);
			});

			test('someone else’s order is the designed 404, and an anonymous visit logs in first', async ({
				browser,
				page
			}) => {
				await unpaid(page);
				const order = new URL(page.url()).pathname;
				const other = await browser.newPage();
				await registerBuyer(other);
				const response = await other.goto(order);
				expect(response?.status()).toBe(404);
				await other.close();

				const anonymous = await browser.newPage();
				await anonymous.goto(order);
				await expect(anonymous).toHaveURL(/\/auth\/login\?next=/);
				await anonymous.close();
			});
		});
	});
});

test.describe('d5: standing places and one pick across sections', () => {
	// Holds last 10 minutes and the stack keeps them, so each test picks what is free now.
	test.describe.configure({ mode: 'serial' });
	type Page = import('@playwright/test').Page;
	const event = EVENT;
	const pista = `${event}/pista`;
	const bar = (page: Page) => page.getByRole('complementary', { name: 'Held for you' });
	const howMany = (page: Page) => page.getByRole('spinbutton', { name: 'How many' });
	const B3 = new Set(['A-2', 'A-3', 'A-4', 'A-6', 'B-2', 'B-3', 'B-4'].map((s) => `platea-${s}`));

	/** The first `count` free Platea seats, outside the b3 set. */
	async function freeSeats(page: Page, count: number): Promise<string[]> {
		await page.goto(`${event}/platea`);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const ids = await page
			.locator('[role="gridcell"][data-state="available"]')
			.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-seat') ?? ''));
		const seats = ids.filter((id) => !B3.has(id)).slice(0, count);
		expect(seats).toHaveLength(count);
		return seats;
	}

	test('the pick goes along to another section, and the limit counts seats and places', async ({
		page
	}) => {
		const seats = await freeSeats(page, 4);
		await page.goto(`${event}/platea?seats=${seats.join(',')}`);
		await expect(page.getByText(/^4 picked · \$140$/)).toBeVisible();
		await page
			.getByRole('list', { name: 'The room' })
			.getByRole('link')
			.filter({ hasText: 'Pista' })
			.click();
		await expect(page).toHaveURL(/\/pista\?seats=/);
		await expect(page.getByText(/^4 picked · \$140$/)).toBeVisible();
		await page.getByRole('button', { name: 'One more' }).click();
		await page.getByRole('button', { name: 'One more' }).click();
		// 4 seats and 2 places: the event's 6. Plus is off.
		await expect(howMany(page)).toHaveAttribute('aria-valuenow', '2');
		await expect(howMany(page)).toHaveAttribute('aria-valuemax', '2');
		await expect(page.getByRole('button', { name: 'One more' })).toHaveAttribute(
			'aria-disabled',
			'true'
		);
		await expect(page.getByText(/^6 picked · \$170$/)).toBeVisible();
		await expect(page.getByRole('button', { name: 'Hold 6 for 10 minutes' })).toBeVisible();
	});

	test('a mixed pick is held at once and paid, its places listed on each page', async ({
		page
	}) => {
		await registerBuyer(page);
		const [id] = await freeSeats(page, 1);
		await page.goto(`${pista}?seats=${id}&zones=pista:2`);
		await page.getByRole('button', { name: 'Hold 3 for 10 minutes' }).click();
		await expect(bar(page)).toContainText(`${id.replace(/^platea-/, 'Platea ')}, Pista × 2 · $65`);
		await bar(page).getByRole('link', { name: 'Pay' }).click();
		await expect(page.getByText('Pista × 2')).toBeVisible();
		await payOnPage(page, 'Pay $65');
		await expect(page.getByText('Pista × 2')).toBeVisible();
	});

	test('two places alone are held and paid', async ({ page }) => {
		await registerBuyer(page);
		await page.goto(`${pista}?zones=pista:2`);
		await page.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await expect(bar(page)).toContainText('Pista × 2 · $30');
		await bar(page).getByRole('link', { name: 'Pay' }).click();
		await payOnPage(page, 'Pay $30');
	});

	test('without JavaScript, the stepper’s buttons count and the places are held', async ({
		browser
	}) => {
		const context = await browser.newContext({ javaScriptEnabled: false });
		const page = await context.newPage();
		await registerBuyer(page);
		await page.goto(pista);
		await page.getByRole('button', { name: 'One more' }).click();
		await page.getByRole('button', { name: 'One more' }).click();
		await expect(howMany(page)).toHaveAttribute('aria-valuenow', '2');
		await page.getByRole('button', { name: 'Hold 2 for 10 minutes' }).click();
		await expect(bar(page)).toContainText('Pista × 2');
		await context.close();
	});

	test('a form posted by hand past the limit is refused, and nothing is held', async ({
		page,
		baseURL
	}) => {
		await registerBuyer(page);
		await page.goto(pista);
		const answer = await page.request.post(`${pista}?/hold`, {
			form: { zones: 'pista:7', page: '', attempt: '0' },
			headers: { origin: baseURL ?? '', 'x-sveltekit-action': 'true' }
		});
		const body = (await answer.json()) as { type: string; data: string };
		expect(body.type).toBe('failure');
		expect(body.data).toContain('limit');
		await page.goto(pista);
		await expect(bar(page)).toHaveCount(0);
	});
});

test.describe('f4: the map follows the room', () => {
	type Page = import('@playwright/test').Page;
	const platea = `${EVENT}/platea`;
	const B3 = new Set(['A-2', 'A-3', 'A-4', 'A-6', 'B-2', 'B-3', 'B-4'].map((s) => `platea-${s}`));
	const state = (page: Page, seat: string) =>
		page.locator(`[data-seat="${seat}"]`).getAttribute('data-state');

	test("another buyer's hold shows on this map in under a second, without asking again", async ({
		browser,
		page
	}) => {
		let reads = 0;
		page.on('request', (r) => {
			if (r.url().includes('/availability?event=')) reads++;
		});
		await page.goto(platea);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		// Listening: the first read, then the one after the channel said ready, then none.
		await expect.poll(() => reads, { timeout: 3000 }).toBe(2);
		const seat = (
			await page
				.locator('[role="gridcell"][data-state="available"]')
				.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-seat') ?? ''))
		)
			.filter((id) => !B3.has(id))
			.at(-1);
		expect(seat).toBeTruthy();

		const rival = await (await browser.newContext()).newPage();
		await registerBuyer(rival);
		await rival.goto(`${platea}?seats=${seat}`);
		await rival.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
		const held = Date.now();
		await expect.poll(() => state(page, seat!), { timeout: 1000 }).toBe('held');
		console.log(`hold → seat shown held on the other map: ${Date.now() - held} ms`);
		expect(reads).toBe(2);
		await rival.context().close();
	});

	test('Checkpoint (f): a hold shows on another map within 1 s at p95, over 20 holds', async ({
		browser,
		page
	}) => {
		// 20 holds and releases: about 30 s on a laptop, three times that on CI's 2-core runner.
		test.setTimeout(180_000);
		await page.goto(platea);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const seat = (
			await page
				.locator('[role="gridcell"][data-state="available"]')
				.evaluateAll((cells) => cells.map((c) => c.getAttribute('data-seat') ?? ''))
		)
			.filter((id) => !B3.has(id))
			.at(-2)!;
		const rival = await (await browser.newContext()).newPage();
		await registerBuyer(rival);
		const bar = rival.getByRole('complementary', { name: 'Held for you' });
		const times: number[] = [];
		for (let i = 0; i < 20; i++) {
			await rival.goto(`${platea}?seats=${seat}`);
			const button = rival.getByRole('button', { name: 'Hold 1 for 10 minutes' });
			await button.waitFor();
			// Both pages run on this machine, so their wall clocks agree: the rival stamps the
			// hold form's submit, the watching page the moment the seat turns held.
			await page.evaluate((id) => {
				const w = window as unknown as { heldAt?: Promise<number> };
				w.heldAt = new Promise((resolve) => {
					const observer = new MutationObserver(() => {
						if (
							document.querySelector(`[data-seat="${id}"]`)?.getAttribute('data-state') !== 'held'
						)
							return;
						observer.disconnect();
						resolve(Date.now());
					});
					observer.observe(document.body, { attributes: true, subtree: true });
				});
			}, seat);
			await rival.evaluate(() => {
				const w = window as unknown as { submittedAt?: number };
				document.addEventListener('submit', () => (w.submittedAt ??= Date.now()), {
					capture: true,
					once: true
				});
			});
			await button.click();
			const heldAt = await page.evaluate(
				() => (window as unknown as { heldAt: Promise<number> }).heldAt
			);
			const submittedAt = await rival.evaluate(
				() => (window as unknown as { submittedAt: number }).submittedAt
			);
			times.push(heldAt - submittedAt);
			await bar.getByRole('button', { name: 'Release' }).click();
			await expect(bar).toHaveCount(0);
			await expect.poll(() => state(page, seat), { timeout: 5000 }).toBe('available');
		}
		const sorted = [...times].sort((a, b) => a - b);
		const p = (q: number) => sorted[Math.ceil(q * sorted.length) - 1];
		console.log(
			`hold → seat held on another map (${REAL ? 'ticketmesh' : 'mock'}, ${times.length} holds): ` +
				`p50 ${p(0.5)} ms, p95 ${p(0.95)} ms, max ${sorted.at(-1)} ms`
		);
		expect(p(0.95)).toBeLessThan(1000);
		await rival.context().close();
	});
});
