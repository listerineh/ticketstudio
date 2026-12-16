import { type Page, expect, test } from '@playwright/test';
import { createBusinessAccount } from '../scripts/sample-gateway.js';
import { ADMIN, REAL, logIn, registerBuyer } from './accounts.js';

// F3 e4, SPEC-studio's success measure: a first-time business creates and publishes an event
// with two blocks (a seated section and a standing zone) in at most 3 minutes, and a buyer then
// buys a seat of it on the box office as on the sample event. The clock runs from the login page
// to the published event's page; the buyer's part is timed too, and both go to verified-facts.
const LIMIT_MS = 3 * 60 * 1000;
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';

/** A business with no events: against ticketmesh a new one, against the mock the seeded one. */
const firstTimer = async () =>
	REAL
		? createBusinessAccount(GATEWAY, ADMIN, `E2E first night ${Date.now().toString(36)}`)
		: { email: 'debut@sample.test', password: 'sample-password-1' };

const seconds = (ms: number) => (ms / 1000).toFixed(1);

/** The business's part: from the login page to its event on sale. Returns the public path. */
async function createAndPublish(page: Page, name: string): Promise<string> {
	await page.goto('/auth/login');
	await logIn(page, await firstTimer());
	await expect(page).toHaveURL(/\/studio$/);
	await page.getByRole('link', { name: 'Create an event' }).first().click();

	await page.getByRole('textbox', { name: 'Event name' }).fill(name);
	await page.getByLabel('Date').fill('2027-09-18');
	await page.getByLabel('Time').fill('21:00');
	await page.getByRole('button', { name: 'Create the draft' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/[0-9a-f-]{36}\/edit\/layout$/);

	// Two blocks: the editor's first section, and a standing zone.
	await page.getByRole('textbox', { name: 'Venue name' }).fill('Bar La Ronda');
	await page.getByRole('textbox', { name: 'City', exact: true }).fill('Quito');
	await page.getByRole('button', { name: 'Add standing zone' }).click();
	await expect(page.getByRole('status').filter({ hasText: 'Standing added.' })).toHaveCount(1);
	await page.getByRole('button', { name: 'Save the layout and continue' }).click();
	await expect(page).toHaveURL(/\/edit\/prices$/);

	await page.getByRole('textbox', { name: 'Section', exact: true }).fill('25');
	await page.getByRole('textbox', { name: 'Standing', exact: true }).fill('12');
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(/\/edit\/limit$/);

	await page.getByRole('radio', { name: 'One per account' }).check();
	await page.getByRole('button', { name: 'Save and continue' }).click();
	await expect(page).toHaveURL(/\/edit\/review$/);

	await page.getByRole('checkbox', { name: /I understand/ }).check();
	await page.getByRole('button', { name: 'Publish and open sales' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/[0-9a-f-]{36}$/);
	await expect(page.getByText('On sale', { exact: true })).toBeVisible();
	// Relative when server-rendered, absolute once hydrated: where it leads is the same.
	const href = await page.getByRole('link', { name: 'Open the public page' }).getAttribute('href');
	return new URL(href!, page.url()).pathname;
}

test('a first-time business publishes a two-block event within 3 minutes, and it sells', async ({
	page,
	browser
}) => {
	test.setTimeout(LIMIT_MS + 60_000); // the 3-minute check below is the real limit
	const name = `E2E First night ${Date.now().toString(36)}`;

	const start = Date.now();
	const publicPath = await createAndPublish(page, name);
	const published = Date.now() - start;

	// A buyer buys a seat of it, as on the sample event.
	const context = await browser.newContext();
	const buyer = await context.newPage();
	const buying = Date.now();
	await registerBuyer(buyer);
	await buyer.goto(publicPath);
	await expect(buyer.getByRole('heading', { level: 1 })).toHaveText(name);
	await expect(buyer.getByRole('link', { name: /^Standing/ })).toBeVisible();
	// The plan's link ends in "#section" (it scrolls to the map): the pick goes before it.
	const section = (await buyer.getByRole('link', { name: /^Section/ }).getAttribute('href'))!;
	const sectionPath = section.split('#')[0];
	await buyer.goto(sectionPath);
	await expect(buyer.locator('[data-state="unknown"]')).toHaveCount(0);
	const seat = await buyer
		.locator('[role="gridcell"][data-state="available"]')
		.first()
		.getAttribute('data-seat');
	await buyer.goto(`${sectionPath}?seats=${seat}`);
	await buyer.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
	await buyer
		.getByRole('complementary', { name: 'Held for you' })
		.getByRole('link', { name: 'Pay' })
		.click();
	await buyer.getByRole('radio', { name: 'Approved card' }).check();
	await buyer.getByRole('button', { name: 'Pay $25' }).click();
	await expect(buyer).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
	await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Paid', { timeout: 15_000 });
	await context.close();
	const bought = Date.now() - buying;

	console.log(
		`walkthrough (${REAL ? 'ticketmesh' : 'mock'}): published in ${seconds(published)} s, ` +
			`a seat bought in ${seconds(bought)} s, ${seconds(published + bought)} s in all`
	);
	expect(published).toBeLessThanOrEqual(LIMIT_MS);
});
