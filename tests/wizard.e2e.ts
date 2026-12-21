import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { createBusinessAccount } from '../scripts/sample-gateway.js';
import { ADMIN, BUSINESS, REAL, logIn, registerBuyer } from './accounts.js';

// F3 slice (d): the event wizard (T5, C11). Each step saves the draft and goes on (d3a, d3b); a
// stale save is "changed elsewhere"; without JavaScript each step is a plain form. With it, a
// step saves itself after a pause and a draft resumes at its first unfinished step (d4). Slice
// (e): the review publishes, the event sells, and its Studio page shares it and edits its
// details. Mock and real: each run makes its own drafts.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

/**
 * Against ticketmesh, this run's business; against the mock, a seeded business of its own, so
 * these drafts never reach the sample business's list that tests/studio.e2e.ts reads.
 */
const WIZARD_BUSINESS = REAL
	? BUSINESS
	: { email: 'workshop@sample.test', password: 'sample-password-1' };

async function logInAs(page: Page) {
	await page.goto('/auth/login');
	await logIn(page, WIZARD_BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
}

const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
/** Another business: against ticketmesh a new one, against the mock the seeded empty one. */
const otherBusiness = async () =>
	REAL
		? createBusinessAccount(GATEWAY, ADMIN, `E2E other business ${Date.now().toString(36)}`)
		: { email: 'quiet@sample.test', password: 'sample-password-1' };

/** Where the step's autosave stands ("saved", "conflict", …). */
const saveState = (page: Page) => page.locator('[data-save-state]');

const unique = (what: string) => `E2E ${what} ${Date.now().toString(36)}`;
const steps = (page: Page) => page.getByRole('navigation', { name: 'Steps' });

/** Fills the details step and creates the draft; returns its id. */
async function createDraft(page: Page, name: string): Promise<string> {
	await page.goto('/studio/events/new');
	await page.getByRole('textbox', { name: 'Event name' }).fill(name);
	await page.getByLabel('Date').fill('2027-06-12');
	await page.getByLabel('Time').fill('20:00');
	await page.getByRole('textbox', { name: 'Description' }).fill('Two bands, one night.');
	await page.getByRole('button', { name: 'Create the draft' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/[0-9a-f-]{36}\/edit\/layout$/);
	return /events\/([0-9a-f-]{36})\//.exec(page.url())![1];
}

test('the details make a draft; the limit is chosen; the review lists it and what is left', async ({
	page
}) => {
	await logInAs(page);
	await page.getByRole('link', { name: 'Create an event' }).first().click();
	await expect(page).toHaveURL(/\/studio\/events\/new$/);
	const name = unique('Wizard');
	const id = await createDraft(page, name);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(steps(page).getByRole('link', { name: /Details\s+Done/ })).toBeVisible();
	await expect(steps(page).locator('[aria-current="step"]')).toContainText('Venue and layout');

	// The layout, built here from the editor's first section (5 rows of 10).
	await page.getByRole('textbox', { name: 'Venue name' }).fill('Casa de la Música');
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
	await page.getByRole('button', { name: 'Save the layout and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/prices$`));
	await expect(steps(page).getByRole('link', { name: /Venue and layout\s+Done/ })).toBeVisible();

	// A price per block: a bad one is named, then fixed.
	const price = page.getByRole('textbox', { name: 'Section', exact: true });
	await price.fill('ten');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page.getByText('Write a price like 15 or 15.50, up to 100000.')).toBeVisible();
	await expect(price).toHaveValue('ten');
	await price.fill('15.50');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/limit$`));

	// Nothing is chosen for the business (R2).
	await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page.getByText('Choose one of the two.')).toBeVisible();
	await page.getByRole('radio', { name: /Several, up to a number per order/ }).check();
	await page.getByRole('button', { name: 'One more' }).click();
	await page.getByRole('button', { name: 'One more' }).click();
	await expect(page.getByRole('spinbutton', { name: 'Up to how many per order' })).toHaveText('6');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/review$`));

	const review = page.getByRole('main');
	await expect(review).toContainText('Up to 6 per order');
	await expect(review).toContainText('Two bands, one night.');
	await expect(review).toContainText(/Sat, Jun 12, 20:00/);
	await expect(review).toContainText('Casa de la Música, Quito');
	await expect(review).toContainText('Section · 50 places · $15.50');
	await expect(page.getByRole('region', { name: 'Still to do' })).toHaveCount(0);
	await expect(review).toContainText('Everything is in place.');

	// What was saved is there after a reload, and the step list says so.
	await page.reload();
	await expect(steps(page).getByRole('link', { name: /Limit per buyer\s+Done/ })).toBeVisible();

	// Back to the details: the saved values, changed and saved again.
	await steps(page)
		.getByRole('link', { name: /Details/ })
		.click();
	await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue(name);
	await expect(page.getByLabel('Time')).toHaveValue('20:00');
	await page.getByRole('textbox', { name: 'Event name' }).fill(`${name} (late show)`);
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} (late show)`);
});

/** A venue in the library with a seated section and a standing zone (needs JavaScript). */
async function createVenue(page: Page, name: string) {
	await page.goto('/studio/venues/new');
	await page.getByRole('textbox', { name: 'Name', exact: true }).fill(name);
	await page.getByRole('textbox', { name: 'Address' }).fill('Calle Larga 7-12');
	await page.getByRole('textbox', { name: 'City' }).fill('Cuenca');
	await page.getByRole('button', { name: 'Add standing zone' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Standing added.' })).toHaveCount(1);
	await page.getByRole('button', { name: 'Create venue' }).click();
	await expect(page).toHaveURL(/\/studio\/venues\/[0-9a-f-]{36}$/);
}

test('a venue’s layout is copied into the event, with and without JavaScript (R9)', async ({
	page,
	browser
}) => {
	await logInAs(page);
	const venue = unique('Teatro');
	await createVenue(page, venue);

	const id = await createDraft(page, unique('Copy'));
	await page.getByRole('button', { name: 'Use this layout' }).click();
	await expect(page.getByText("Choose one of your venues' layouts.")).toBeVisible();
	await page.getByRole('radio', { name: new RegExp(`^${venue} · Main`) }).check();
	await page.getByRole('button', { name: 'Use this layout' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/prices$`));
	await expect(page.getByRole('textbox', { name: 'Section', exact: true })).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Standing', exact: true })).toBeVisible();

	// Without JavaScript: the copy and the prices are plain forms.
	const context = await browser.newContext({ javaScriptEnabled: false });
	const plain = await context.newPage();
	await logInAs(plain);
	const other = await createDraft(plain, unique('Copy no JS'));
	await expect(
		plain.getByText('Building a layout needs JavaScript.', { exact: false })
	).toBeVisible();
	await plain.getByRole('radio', { name: new RegExp(`^${venue} · Main`) }).check();
	await plain.getByRole('button', { name: 'Use this layout' }).click();
	await expect(plain).toHaveURL(new RegExp(`${other}/edit/prices$`));
	await plain.getByRole('textbox', { name: 'Section', exact: true }).fill('20');
	await plain.getByRole('textbox', { name: 'Standing', exact: true }).fill('0');
	await plain.getByRole('button', { name: 'Save and continue' }).click();
	await expect(plain).toHaveURL(new RegExp(`${other}/edit/limit$`));
	await plain.goto(`/studio/events/${other}/edit/review`);
	await expect(plain.getByRole('main')).toContainText(`${venue}, Cuenca`);
	await expect(plain.getByRole('main')).toContainText('Standing · 100 places · $0');
	await context.close();
});

test('an event copies its venue’s pin: typed without JavaScript, or dropped on the map (F4 b4)', async ({
	page,
	browser
}) => {
	await logInAs(page);
	// The tests never fetch OpenStreetMap's tiles.
	await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());

	// Without JavaScript: the coordinates typed on the venue's page, then a draft copies it.
	const typed = unique('Pinned by hand');
	await createVenue(page, typed);
	const typedUrl = page.url();
	const context = await browser.newContext({ javaScriptEnabled: false });
	const plain = await context.newPage();
	await logInAs(plain);
	await plain.goto(typedUrl);
	await plain.getByRole('textbox', { name: 'Latitude' }).fill('-2.8972345');
	await plain.getByRole('textbox', { name: 'Longitude' }).fill('-79,0045');
	await plain.getByRole('button', { name: 'Save changes' }).click();
	await expect(plain.getByText('Saved.', { exact: true })).toBeVisible();
	const byHand = await createDraft(plain, unique('Pin no JS'));
	await plain.getByRole('radio', { name: new RegExp(`^${typed} · Main`) }).check();
	await plain.getByRole('button', { name: 'Use this layout' }).click();
	await expect(plain).toHaveURL(new RegExp(`${byHand}/edit/prices$`));
	await plain.goto(`/studio/events/${byHand}/edit/review`);
	await expect(plain.getByRole('main')).toContainText(
		'Pinned at -2.89723, -79.0045, from the venue'
	);
	await context.close();

	// With JavaScript: the pin dropped on the map with the keyboard, then copied.
	const mapped = unique('Pinned on the map');
	await createVenue(page, mapped);
	await page.getByRole('button', { name: 'Show the map' }).click();
	const map = page.getByRole('application', { name: "Map of the venue's location" });
	await expect(map).not.toHaveAttribute('aria-busy');
	await map.focus();
	await page.keyboard.press('Enter');
	await expect(page.getByRole('status').filter({ hasText: /^Pin at / })).toHaveCount(1);
	const lat = await page.getByRole('textbox', { name: 'Latitude' }).inputValue();
	const lng = await page.getByRole('textbox', { name: 'Longitude' }).inputValue();
	expect(lat).not.toBe('');
	await page.getByRole('button', { name: 'Save changes' }).click();
	await expect(page.getByText('Saved.', { exact: true })).toBeVisible();
	const onMap = await createDraft(page, unique('Pin on map'));
	await page.getByRole('radio', { name: new RegExp(`^${mapped} · Main`) }).check();
	await page.getByRole('button', { name: 'Use this layout' }).click();
	await expect(page).toHaveURL(new RegExp(`${onMap}/edit/prices$`));
	await page.goto(`/studio/events/${onMap}/edit/review`);
	await expect(page.getByRole('main')).toContainText(`Pinned at ${lat}, ${lng}, from the venue`);

	// A layout of the event's own, never copied, has no pin.
	await page.goto(`/studio/events/${await createDraft(page, unique('No pin'))}/edit/review`);
	await expect(page.getByRole('main')).toContainText('No pin. Buyers still find the event');
});

test('a step saved in another tab first says it changed elsewhere and keeps the edit', async ({
	page
}) => {
	await logInAs(page);
	const id = await createDraft(page, unique('Two tabs'));
	const other = await page.context().newPage();
	await other.goto(`/studio/events/${id}/edit/details`);
	await page.goto(`/studio/events/${id}/edit/details`);

	await other.getByRole('textbox', { name: 'Event name' }).fill('Saved first');
	await other.getByRole('button', { name: 'Save and continue' }).click();
	await expect(other).toHaveURL(/\/edit\/layout$/);

	await page.getByRole('textbox', { name: 'Event name' }).fill('Saved second');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page.getByRole('alert')).toContainText('changed this event elsewhere');
	await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Saved second');
	await page.getByRole('link', { name: 'Reload the event' }).click();
	await expect(page.getByRole('textbox', { name: 'Event name' })).toHaveValue('Saved first');
	await other.close();
});

test('a draft saves itself, resumes where it was left on another device, and a stale tab is told (d4)', async ({
	page,
	browser
}) => {
	await logInAs(page);
	const name = unique('Resume');
	const id = await createDraft(page, name);

	// The layout saves itself after a pause: no button pressed, and a reload keeps it.
	await page.getByRole('textbox', { name: 'Venue name' }).fill('Casa de la Música');
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
	await expect(saveState(page)).toHaveAttribute('data-save-state', 'saved');
	await expect(saveState(page)).toHaveText(/Saved/);
	await page.reload();
	await expect(page.getByRole('textbox', { name: 'Venue name' })).toHaveValue('Casa de la Música');
	// The step the page is on is not a link: it is marked as the current one.
	await expect(steps(page).locator('[aria-current="step"]')).toContainText(
		/Venue and layout\s*Done/
	);

	// Another device: the Studio's list opens the draft at its first unfinished step.
	const context = await browser.newContext();
	const other = await context.newPage();
	await logInAs(other);
	// Other tests make drafts in parallel, so this one may be off the first page: check that a
	// draft's row links to where it resumes, then follow this draft's link.
	await expect(
		other.locator('[data-status="draft"]').filter({ visible: true }).first().getByRole('link')
	).toHaveAttribute('href', /\/studio\/events\/[0-9a-f-]{36}$/);
	await other.goto(`/studio/events/${id}`);
	await expect(other).toHaveURL(new RegExp(`${id}/edit/prices$`));
	await other.getByRole('textbox', { name: 'Section', exact: true }).fill('15');
	await expect(saveState(other)).toHaveAttribute('data-save-state', 'saved');
	// Leaving the step at once still saves what was typed.
	await other.getByRole('textbox', { name: 'Section', exact: true }).fill('18');
	await steps(other)
		.getByRole('link', { name: /Limit per buyer/ })
		.click();
	await expect(other).toHaveURL(new RegExp(`${id}/edit/limit$`));
	await other.getByRole('radio', { name: 'One per account' }).check();
	await expect(saveState(other)).toHaveAttribute('data-save-state', 'saved');
	await other.goto(`/studio/events/${id}`);
	await expect(other).toHaveURL(new RegExp(`${id}/edit/review$`));
	const review = other.getByRole('main');
	await expect(review).toContainText('Section · 50 places · $18');
	await expect(review).toContainText('Everything is in place.');

	// The first tab still holds the layout at the version it read: its next save is refused.
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Cuenca');
	await expect(saveState(page)).toHaveAttribute('data-save-state', 'conflict');
	await expect(saveState(page)).toContainText('Someone changed this event elsewhere');
	await expect(saveState(page).getByRole('link', { name: 'Reload the event' })).toBeVisible();
	await context.close();

	// Another business never opens it, by its resume link or a step.
	const rival = await browser.newContext();
	const stranger = await rival.newPage();
	await stranger.goto('/auth/login');
	await logIn(stranger, await otherBusiness());
	await expect(stranger).toHaveURL(/\/studio$/);
	for (const path of [`/studio/events/${id}`, `/studio/events/${id}/edit/details`]) {
		const response = await stranger.goto(path);
		expect(response?.status()).toBe(404);
	}
	await rival.close();
});

test('the review publishes once the box is ticked; the event is then on sale (e2)', async ({
	page,
	browser
}) => {
	await logInAs(page);
	const name = unique('Publish');
	const id = await createDraft(page, name);
	await page.getByRole('textbox', { name: 'Venue name' }).fill('Casa de la Música');
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
	await page.getByRole('button', { name: 'Save the layout and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/prices$`));
	await page.getByRole('textbox', { name: 'Section', exact: true }).fill('20');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/limit$`));
	await page.getByRole('radio', { name: 'One per account' }).check();
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/review$`));

	// What locks and what stays is said before the button; the box must be ticked.
	const publish = page.getByRole('form', { name: 'Publish' });
	await expect(publish).toContainText('the venue, its pin on the map and its layout');
	await expect(publish).toContainText('stay editable');
	await publish.getByRole('button', { name: 'Publish and open sales' }).click();
	await expect(publish.getByText('Tick the box to publish.')).toBeVisible();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/review$`));
	await publish.getByRole('checkbox', { name: /I understand/ }).check();
	await publish.getByRole('button', { name: 'Publish and open sales' }).click();

	// The event's page in the Studio; its steps no longer open.
	await expect(page).toHaveURL(new RegExp(`/studio/events/${id}$`));
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(page.getByText('On sale', { exact: true })).toBeVisible();
	await page.goto(`/studio/events/${id}/edit/prices`);
	await expect(page).toHaveURL(new RegExp(`/studio/events/${id}$`));
	// Server-rendered, the link is relative ("../../events/…"); hydrated, it is absolute. Which
	// one the test reads depends on timing, so it checks where the link leads.
	const href = await page.getByRole('link', { name: 'Open the public page' }).getAttribute('href');
	const publicHref = new URL(href!, page.url()).pathname;
	expect(publicHref).toMatch(/^\/events\/[a-z0-9-]+$/);

	// A buyer finds it and buys a seat. Against ticketmesh the home page lists the 24 soonest
	// events, past ones included, so this run's event may be further down: only the mock checks it.
	const context = await browser.newContext();
	const buyer = await context.newPage();
	if (!REAL) {
		await buyer.goto('/');
		// Cards link relative to the page ("./events/…"): match the slug at the end.
		await expect(
			buyer.getByRole('region', { name: 'On sale' }).getByRole('link', { name, exact: true })
		).toHaveAttribute('href', new RegExp(`${publicHref.slice(1)}$`));
	}
	await registerBuyer(buyer);
	await buyer.goto(publicHref);
	await expect(buyer.getByRole('heading', { level: 1 })).toHaveText(name);
	// The plan's link ends in "#section" (it scrolls to the map): the pick goes before it.
	const sectionLink = await buyer.getByRole('link', { name: /^Section/ }).getAttribute('href');
	const sectionHref = sectionLink!.split('#')[0];
	await buyer.goto(sectionHref);
	await expect(buyer.locator('[data-state="unknown"]')).toHaveCount(0);
	const seat = await buyer
		.locator('[role="gridcell"][data-state="available"]')
		.first()
		.getAttribute('data-seat');
	await buyer.goto(`${sectionHref}?seats=${seat}`);
	await buyer.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
	await buyer
		.getByRole('complementary', { name: 'Held for you' })
		.getByRole('link', { name: 'Pay' })
		.click();
	await expect(buyer.getByRole('button', { name: 'Pay $20' })).toBeVisible();
	await buyer.getByRole('button', { name: /^Pay / }).click();
	await expect(buyer).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
	await context.close();
});

/** Builds a draft through the wizard (5 rows of 10 at $20, one per account) and publishes it. */
async function publishNew(page: Page, name: string): Promise<string> {
	const id = await createDraft(page, name);
	await page.getByRole('textbox', { name: 'Venue name' }).fill('Casa de la Música');
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
	await page.getByRole('button', { name: 'Save the layout and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/prices$`));
	await page.getByRole('textbox', { name: 'Section', exact: true }).fill('20');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/limit$`));
	await page.getByRole('radio', { name: 'One per account' }).check();
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/review$`));
	await page.getByRole('checkbox', { name: /I understand/ }).check();
	await page.getByRole('button', { name: 'Publish and open sales' }).click();
	await expect(page).toHaveURL(new RegExp(`/studio/events/${id}$`));
	return id;
}

/** axe's violations on the page as it is now. */
async function axeViolations(page: Page): Promise<string[]> {
	await page.addScriptTag({ path: axePath });
	return page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
}

test.describe('e3: a published event’s page in the Studio', () => {
	// axe is added as a script tag, which the CSP would refuse.
	test.use({ bypassCSP: true });

	test('the list opens it; tickets left, the link copied, details that save themselves', async ({
		page,
		context
	}) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await logInAs(page);
		const name = unique('Page');
		const id = await publishNew(page, name);

		// Other tests publish in parallel, so this event may be off the list's first page: check
		// that an event on sale links to its Studio page.
		await page.goto('/studio');
		await expect(
			page.locator('[data-status="published"]').filter({ visible: true }).first().getByRole('link')
		).toHaveAttribute('href', /\/studio\/events\/[0-9a-f-]{36}$/);

		await page.goto(`/studio/events/${id}`);
		const main = page.getByRole('main');
		await expect(main).toContainText('Casa de la Música, Quito');
		await expect(main).toContainText(/\d+ of 50 left/);
		const url = (await page.locator('[data-public-url]').textContent())!.trim();
		expect(url).toMatch(/^https?:\/\/[^/]+\/events\/[a-z0-9-]+$/);
		await page.getByRole('button', { name: 'Copy link' }).click();
		await expect(page.getByText('Link copied')).toBeVisible();
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);

		// The details save themselves after a pause; the public page shows the change at once.
		await page.getByRole('textbox', { name: 'Event name' }).fill(`${name} renamed`);
		await expect(saveState(page)).toHaveAttribute('data-save-state', 'saved');
		await page.goto(new URL(url).pathname);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${name} renamed`);

		// axe at 0, both languages and both themes.
		for (const colorScheme of ['light', 'dark'] as const) {
			await page.emulateMedia({ colorScheme });
			for (const path of [`/studio/events/${id}`, `/es/studio/events/${id}`]) {
				await page.goto(path);
				expect(await axeViolations(page), `${path} ${colorScheme}`).toEqual([]);
			}
		}
	});

	test('without JavaScript the link is there to select and the details save with the button', async ({
		page,
		browser
	}) => {
		await logInAs(page);
		const id = await publishNew(page, unique('No JS page'));
		const context = await browser.newContext({ javaScriptEnabled: false });
		const plain = await context.newPage();
		await logInAs(plain);
		await plain.goto(`/studio/events/${id}`);
		await expect(plain.locator('[data-public-url]')).toContainText('/events/');
		await expect(plain.getByRole('button', { name: 'Copy link' })).toHaveCount(0);
		await plain.getByRole('textbox', { name: 'Description' }).fill('Doors at 19:00.');
		await plain.getByRole('button', { name: 'Save the details' }).click();
		await expect(plain.getByRole('status').filter({ hasText: 'Saved' }).first()).toBeVisible();
		await plain.reload();
		await expect(plain.getByRole('textbox', { name: 'Description' })).toHaveValue(
			'Doors at 19:00.'
		);
		// Buyers read it on the public page.
		const url = (await plain.locator('[data-public-url]').textContent())!.trim();
		await plain.goto(new URL(url).pathname);
		await expect(plain.getByRole('main')).toContainText('Doors at 19:00.');
		await context.close();
	});
});

test('without JavaScript every step is a plain form', async ({ browser }) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await logInAs(page);
	const id = await createDraft(page, unique('No JS'));
	await page.goto(`/studio/events/${id}/edit/limit`);
	await page.getByRole('radio', { name: /Several, up to a number per order/ }).check();
	await page.getByRole('combobox', { name: 'Up to how many per order' }).selectOption('3');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(new RegExp(`${id}/edit/review$`));
	await expect(page.getByRole('main')).toContainText('Up to 3 per order');
	await context.close();
});

test('a bad date is refused with how to fix it, and nothing is made', async ({ page }) => {
	await logInAs(page);
	await page.goto('/studio/events/new');
	await page.getByRole('textbox', { name: 'Event name' }).fill(unique('Past'));
	await page.getByLabel('Date').fill('2020-01-01');
	await page.getByLabel('Time').fill('20:00');
	await page.getByRole('button', { name: 'Create the draft' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/new$/);
	await expect(page.getByText('That date has passed: choose one ahead.').first()).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on the wizard, ${colorScheme} theme`, () => {
		test.use({ colorScheme, bypassCSP: true });

		test('both languages', async ({ page }) => {
			await logInAs(page);
			const id = await createDraft(page, unique('Axe'));
			// A built layout, so the prices step has its fields.
			await page.getByRole('textbox', { name: 'Venue name' }).fill('Casa de la Música');
			await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
			await page.getByRole('button', { name: 'Save the layout and continue' }).click();
			await expect(page).toHaveURL(new RegExp(`${id}/edit/prices$`));
			const urls = [
				'/studio/events/new',
				...['details', 'layout', 'prices', 'limit', 'review'].map(
					(s) => `/studio/events/${id}/edit/${s}`
				)
			];
			for (const url of [...urls, ...urls.map((u) => `/es${u}`)]) {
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
