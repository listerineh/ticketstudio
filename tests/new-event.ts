import { type Page, expect } from '@playwright/test';

// Building an event through the Studio's wizard, shared by tests/wizard.e2e.ts and
// tests/unpublish.e2e.ts. The page must be logged in as a business member.

/** Fills the details step and creates the draft; returns its id. */
export async function createDraft(page: Page, name: string): Promise<string> {
	await page.goto('/studio/events/new');
	await page.getByRole('textbox', { name: 'Event name' }).fill(name);
	await page.getByLabel('Date').fill('2027-06-12');
	await page.getByLabel('Time').fill('20:00');
	await page.getByRole('textbox', { name: 'Description' }).fill('Two bands, one night.');
	await page.getByRole('button', { name: 'Create the draft' }).click();
	await expect(page).toHaveURL(/\/studio\/events\/[0-9a-f-]{36}\/edit\/layout$/);
	return /events\/([0-9a-f-]{36})\//.exec(page.url())![1];
}

/** Builds a draft through the wizard (5 rows of 10 at $20, one per account) and publishes it. */
export async function publishNew(page: Page, name: string): Promise<string> {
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

/**
 * A logged-in buyer holds the first free seat of the event's section and pays it with the
 * approved card; returns the order's path once it is paid.
 */
export async function buyOneSeat(buyer: Page, publicHref: string): Promise<string> {
	await buyer.goto(publicHref);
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
	await buyer.getByRole('radio', { name: 'Approved card' }).check();
	await buyer.getByRole('button', { name: /^Pay / }).click();
	await expect(buyer).toHaveURL(/\/orders\/[0-9a-f-]{36}$/);
	await expect(buyer.getByRole('heading', { level: 1 })).toHaveText('Paid', { timeout: 15_000 });
	return new URL(buyer.url()).pathname;
}
