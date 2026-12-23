import { createRequire } from 'node:module';
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, ORGANIZER, REAL, logIn, registerBuyer } from './accounts.js';
import { SETTLE_MS, approveInAnotherTab, leaveUnpaid } from './pay-on-page.js';
import { eventId } from './referral-codes.js';
import { EVENT as event } from './sample-event.js';

// Desktop pass, task a2 (tasks/plan-desktop.md, decision 5): the `desktop` project runs this
// file at 1440 × 900. On every page a visitor, a buyer and a business member can open, the
// content starts at the logo's left edge (decision 1, the page grid), within 1 px. In the Studio
// the sidebar (S2) sits under the logo, so its pages start at the content column's edge instead
// (the column's left plus the gutter), and the sidebar's first link under the logo. Layout is
// asserted with boxes, not pixels: a screenshot of each page is attached to the report for a
// person to look at, never compared. axe runs on each page at this width in both themes.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/** Against the mock, the seeded business the wizard's drafts go to; against ticketmesh, this run's. */
const WORKSHOP = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };

/**
 * Where the page's words start, against where they should: the logo link's left edge, or in the
 * Studio the content column's edge; and the leftmost visible text or form field in `main`, the
 * Studio's sidebar left out. Full-width bands count by their words, not their colour, and text
 * that is only for screen readers (a 1 px box) is left out.
 */
async function edges(page: Page) {
	return page.evaluate(() => {
		const logo = document.querySelector('header a')!.getBoundingClientRect().left;
		const column = document.querySelector('.studio-column');
		const gutter = parseFloat(
			getComputedStyle(document.querySelector('header .page')!).paddingLeft
		);
		const anchor = column ? column.getBoundingClientRect().left + gutter : logo;
		const side = document.querySelector('.side-link')?.getBoundingClientRect().left;
		const main = document.querySelector('main')!;
		const lefts: number[] = [];
		const seen = (r: DOMRect) => r.width > 2 && r.height > 2;
		const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node; node = walker.nextNode()) {
			if (!node.textContent?.trim()) continue;
			const host = node.parentElement!;
			if (host.closest('[aria-hidden="true"], [hidden], .side')) continue;
			if (getComputedStyle(host).visibility !== 'visible') continue;
			const range = document.createRange();
			range.selectNodeContents(node);
			for (const r of range.getClientRects()) if (seen(r)) lefts.push(r.left);
		}
		for (const field of main.querySelectorAll('input:not([type=hidden]), select, textarea')) {
			if (field.closest('.side')) continue;
			const r = field.getBoundingClientRect();
			if (seen(r)) lefts.push(r.left);
		}
		return { logo, anchor, side, content: Math.min(...lefts) };
	});
}

/** The widest visible form field in `main`, in px: a form keeps its measure, about 40rem (C4). */
async function widestField(page: Page) {
	return page.evaluate(() =>
		Math.max(
			0,
			...[...document.querySelectorAll('main :is(input:not([type=hidden]), select, textarea)')]
				.map((field) => field.getBoundingClientRect().width)
				.filter((width) => width > 2)
		)
	);
}

async function expectNoAxeViolations(page: Page, label: string) {
	for (const colorScheme of ['light', 'dark'] as const) {
		// The theme set before the page loads, as the a11y specs do: switched on an open page,
		// its colours are still mid-transition when axe reads them.
		await page.emulateMedia({ colorScheme });
		await page.reload();
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		await page.addScriptTag({ path: axePath });
		const found = await page.evaluate(async () => {
			const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
			const results = await axe.run(document, { resultTypes: ['violations'] });
			return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
		});
		expect(found, `${label}, ${colorScheme}`).toEqual([]);
	}
	await page.emulateMedia({ colorScheme: 'light' });
}

/** Opens each page: aligned to the grid, no sideways scroll, axe at 0, a screenshot attached. */
async function checkPages(page: Page, info: TestInfo, paths: string[]) {
	for (const path of paths) {
		await page.goto(path);
		await expect(page.locator('[data-state="unknown"]')).toHaveCount(0);
		const { logo, anchor, side, content } = await edges(page);
		expect(
			Math.abs(content - anchor),
			`${path}: content at ${content}, its edge at ${anchor}`
		).toBeLessThanOrEqual(1);
		if (side !== undefined)
			expect(
				Math.abs(side - logo),
				`${path}: sidebar at ${side}, logo at ${logo}`
			).toBeLessThanOrEqual(1);
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth
		);
		expect(overflow, `${path}: sideways scroll`).toBe(0);
		await info.attach(`${path} at 1440`, {
			body: await page.screenshot({ fullPage: true }),
			contentType: 'image/png'
		});
		await expectNoAxeViolations(page, path);
	}
}

// axe goes in as an inline script, which the app's CSP rightly refuses (guards.e2e.ts checks it).
test.use({ bypassCSP: true });

test('a visitor’s pages start under the logo', async ({ page }, info) => {
	await checkPages(page, info, [
		'/',
		'/es',
		event,
		`${event}/platea`,
		`${event}/pista?zones=pista:2`,
		'/auth/login',
		'/auth/register',
		'/no-such-page'
	]);
});

// Slice b2 (decision B2): the room beside the price, the limit and Share, all in the first view.
test('the event page puts the room beside the price and Share', async ({ page }) => {
	await page.goto(event);
	const room = (await page.locator('section[aria-labelledby="room"]').boundingBox())!;
	const share = (await page.getByRole('heading', { name: 'Share' }).boundingBox())!;
	const price = (await page.getByText(/^From /).boundingBox())!;
	const viewport = page.viewportSize()!;
	expect(share.x).toBeGreaterThan(room.x + room.width);
	expect(price.x).toBeGreaterThan(room.x + room.width);
	expect(Math.abs(price.y - room.y)).toBeLessThan(40);
	expect(share.y + share.height).toBeLessThan(viewport.height);
});

test('a section leads with its seat map, the room and the pick beside it', async ({ page }) => {
	await page.goto(`${event}/platea`);
	const map = page.getByRole('grid');
	await expect(map).toBeVisible();
	const mapBox = (await map.boundingBox())!;
	const room = (await page.locator('section[aria-labelledby="room"]').boundingBox())!;
	const viewport = page.viewportSize()!;
	expect(mapBox.y).toBeLessThan(viewport.height / 2);
	expect(room.x).toBeGreaterThan(mapBox.x + mapBox.width);
	await map.locator('[data-state="available"]').first().click();
	const hold = page.getByRole('button', { name: /^Hold/ });
	await expect(hold).toBeInViewport();
	expect((await hold.boundingBox())!.x).toBeGreaterThan(mapBox.x + mapBox.width);
});

test('a buyer’s pages start under the logo: the hold, checkout, the order, My tickets', async ({
	page
}, info) => {
	await registerBuyer(page);
	await page.goto(`${event}/pista?zones=pista:1`);
	await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
	const bar = page.getByRole('complementary', { name: 'Held for you' });
	await bar.getByRole('link', { name: 'Pay' }).click();
	await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
	const checkout = new URL(page.url()).pathname;
	await checkPages(page, info, [`${event}/pista`, checkout]);
	await page.goto(checkout);
	// Desktop pass B2: what is held on the left, the total and Pay beside it, in view.
	const held = (await page.locator('section[aria-labelledby="checkout-hold"]').boundingBox())!;
	const pay = page.getByRole('button', { name: /^Pay / });
	await expect(pay).toBeInViewport();
	expect((await pay.boundingBox())!.x).toBeGreaterThan(held.x + held.width);
	// The order waiting for its payment, then paid.
	const order = await leaveUnpaid(page);
	await expect(page.getByRole('link', { name: 'Continue to payment' })).toBeInViewport();
	await checkPages(page, info, [order]);
	await page.goto(order);
	await approveInAnotherTab(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paid', { timeout: SETTLE_MS });
	// The order: the tickets on the left, the total and the way back beside them.
	const tickets = (await page.locator('section[aria-labelledby="order-event"]').boundingBox())!;
	const back = page.getByRole('link', { name: 'Back to the event' });
	await expect(back).toBeInViewport();
	expect((await back.boundingBox())!.x).toBeGreaterThan(tickets.x + tickets.width);
	await checkPages(page, info, [order, '/orders']);
	// My tickets from 1024 px: a table with its columns, the order a row whose name opens it.
	await page.goto('/orders');
	const table = page.getByRole('table', { name: 'My tickets' });
	await expect(table.getByRole('columnheader')).toHaveText([
		'Date',
		'Event',
		'Venue',
		'Tickets',
		'Status',
		'Total'
	]);
	await expect(table.getByRole('row')).toHaveCount(2);
	await table.getByRole('row').nth(1).getByRole('link').click();
	await expect(page).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
});

// F6 slice a: the admin console wears the Studio's shell, so its pages keep the same edges.
test('the admin console starts at the column’s edge, the sidebar under the logo', async ({
	page
}, info) => {
	await page.goto('/auth/login');
	await logIn(page, ADMIN);
	await expect(page).toHaveURL(/\/admin$/);
	await checkPages(page, info, [
		'/admin',
		'/es/admin',
		'/admin/audit',
		'/admin/reports',
		'/admin/problems'
	]);
});

test('the Studio’s event pages start at the column’s edge, the sidebar under the logo', async ({
	page
}, info) => {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER);
	await expect(page).toHaveURL(/\/studio$/);
	// The events from 1024 px (C1): a table with its columns at the column's edge, each row a link.
	const events = page.getByRole('table', { name: 'Your events' });
	await expect(events.getByRole('columnheader')).toHaveText([
		'Date',
		'Event',
		'Venue',
		'Tickets left',
		'Status'
	]);
	await expect(page.getByRole('list').filter({ has: page.locator('[data-status]') })).toBeHidden();
	await expect(events.getByRole('row').nth(1).getByRole('link')).toHaveAttribute(
		'href',
		/\/studio\/events\/[0-9a-f-]{36}$/
	);
	const id = await eventId();
	// An event's page (C2): the details form on the left at a form's measure, and beside it the
	// facts, Share and the links, which stay in view while the column scrolls.
	await page.goto(`/studio/events/${id}`);
	const details = page.getByRole('region', { name: 'Details' });
	const codes = page.getByRole('link', { name: 'Referral codes' });
	await expect(codes).toBeInViewport();
	const form = (await details.boundingBox())!;
	expect(form.width).toBeLessThanOrEqual(640);
	expect((await codes.boundingBox())!.x).toBeGreaterThan(form.x + form.width);
	await page.locator('.studio-column').evaluate((column) => (column.scrollTop = 400));
	await expect(codes).toBeInViewport();
	// The referral codes (C3): a table with the form to make one beside it, in the first screen.
	await codes.click();
	// One code at least, whatever the other specs have made on this event so far.
	await page.getByRole('textbox', { name: /^Who it is for/ }).fill(`Desktop layout ${Date.now()}`);
	await page.getByRole('button', { name: 'Create the code' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'created' })).toBeVisible();
	await expect(page.getByRole('table', { name: 'Codes' }).getByRole('columnheader')).toHaveText([
		'Code',
		'Discount',
		'Limit',
		'Status'
	]);
	// Making the code kept the scroll at the form's button: the page as it opens.
	await page.reload();
	const list = (await page.getByRole('region', { name: 'Codes' }).boundingBox())!;
	const label = page.getByRole('textbox', { name: /^Who it is for/ });
	await expect(label).toBeInViewport();
	expect((await label.boundingBox())!.x).toBeGreaterThan(list.x + list.width);
	await checkPages(page, info, [
		'/studio',
		`/studio/events/${id}`,
		`/studio/events/${id}/referrals`,
		`/studio/events/${id}/referrals/results`
	]);
});

test('the Studio’s venues, a new event and the wizard start at the column’s edge', async ({
	page
}, info) => {
	await page.goto('/auth/login');
	await logIn(page, WORKSHOP);
	await expect(page).toHaveURL(/\/studio$/);
	const run = Date.now().toString(36);

	await page.goto('/studio/venues/new');
	await page.getByRole('textbox', { name: 'Name', exact: true }).fill(`E2E desktop venue ${run}`);
	await page.getByRole('textbox', { name: 'Address' }).fill('Calle Larga 7-12');
	await page.getByRole('textbox', { name: 'City' }).fill('Cuenca');
	// The editor's first section is there once the page is ready to save.
	await expect(
		page.getByRole('list', { name: 'Blocks' }).getByRole('button', { name: /^Section/ })
	).toBeVisible();
	await page.getByRole('button', { name: 'Create venue' }).click();
	await expect(page).toHaveURL(/\/studio\/venues\/[0-9a-f-]{36}$/);
	const venue = new URL(page.url()).pathname;

	await page.goto('/studio/events/new');
	await page.getByRole('textbox', { name: 'Event name' }).fill(`E2E desktop ${run}`);
	await page.getByLabel('Date').fill('2027-06-12');
	await page.getByLabel('Time').fill('20:00');
	await page.getByRole('textbox', { name: 'Description' }).fill('One page grid.');
	await page.getByRole('button', { name: 'Create the draft' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/[0-9a-f-]{36}\/edit\/layout$/);
	const layout = new URL(page.url()).pathname;

	// The venues from 1024 px (C1): a table whose rows open their editor.
	await page.goto('/studio/venues');
	const venues = page.getByRole('table', { name: 'Venues' });
	await expect(venues.getByRole('columnheader')).toHaveText([
		'Venue',
		'City',
		'Layouts',
		'Last changed'
	]);
	// Other tests add venues in parallel, so the first row is not always this one: it opens an editor.
	await venues.getByRole('row').nth(1).getByRole('link').first().click();
	await expect(page).toHaveURL(/\/studio\/venues\/[0-9a-f-]{36}$/);

	// The editor, a new event and the wizard at the column's width (C4): no field past its measure.
	for (const path of [venue, '/studio/events/new', layout]) {
		await page.goto(path);
		await expect(page.locator('main form').first()).toBeVisible();
		expect(await widestField(page), path).toBeLessThanOrEqual(640);
	}

	await checkPages(page, info, [
		'/studio/venues',
		'/studio/venues/new',
		venue,
		'/studio/events/new',
		layout
	]);
});
