import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { gatewayClient } from '../scripts/sample-gateway.js';
import { MIXED_EVENT_ID } from '../src/mocks/sample-events.js';
import { ORGANIZER, REAL, logIn } from './accounts.js';
import { makeCode } from './referral-codes.js';
import { EVENT_SLUG } from './sample-event.js';

// F5 slice a, task a4: a business's referral codes, from the event's Studio page. The organizer
// owns the sample event in both modes: against ticketmesh, the copy tests/global-setup.ts
// published for this run; against the mock, `sample-band-live`. The mock keeps what is created
// for the whole run, so every code here is new per run.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const run = Date.now().toString(36).slice(-5).toUpperCase();

async function eventId(): Promise<string> {
	if (!REAL) return MIXED_EVENT_ID;
	const found = await gatewayClient(GATEWAY)(`/v1/events/slug/${EVENT_SLUG}`);
	if (found.status !== 200) throw new Error(`sample event: ${found.status}`);
	return found.body.id;
}

async function openReferrals(page: Page, lang = '') {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER);
	await expect(page).toHaveURL(/\/studio$/);
	await page.goto(`${lang}/studio/events/${await eventId()}`);
}

/** A code: its card, or from 1024 px its group of rows in the table (desktop pass C3). */
const codeRow = (page: Page, code: string) =>
	page.locator(`[data-code="${code}"]`).filter({ visible: true });
/** The page's "Code … created" line; each code's share component has a status of its own. */
const createdLine = (page: Page) =>
	page.getByRole('status').filter({ hasText: /^Code .* created/ });

test('a business creates a code with a suggested name, shares its link and turns it off', async ({
	page
}) => {
	await openReferrals(page);
	await page.getByRole('link', { name: 'Referral codes' }).click();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Referral codes');

	await page.getByLabel(/^Who it is for/).fill(`Radio ${run}`);
	const code = page.getByRole('textbox', { name: 'Code', exact: true });
	await expect(code).toHaveValue(new RegExp(`^RADIO-${run}-[A-HJ-NP-Z2-9]{3}$`));
	const created = await code.inputValue();
	await page.getByRole('radio', { name: 'A fixed amount' }).check();
	await expect(page.getByLabel(/^Percentage off/)).toBeHidden();
	await page.getByLabel(/^Amount off each ticket/).fill('2.50');
	await page.getByLabel(/^Ticket cap/).fill('10');
	await page.getByRole('button', { name: 'Create the code' }).click();

	await expect(createdLine(page)).toHaveText(`Code ${created} created. Its link is in the list.`);
	const row = codeRow(page, created);
	await expect(row).toContainText('$2.50 off each ticket');
	await expect(row).toContainText('Up to 10 tickets');
	await expect(row.locator('[data-public-url]')).toHaveText(new RegExp(`/r/${created}$`));
	await expect(row).toContainText('On');
	// The form is empty again, ready for the next code.
	await expect(page.getByLabel(/^Who it is for/)).toHaveValue('');

	await row.getByRole('button', { name: `Turn off ${created}` }).click();
	await expect(row.getByRole('button', { name: `Turn on ${created}` })).toBeVisible();
	await expect(row).toContainText('Off, its link still opens the event, with no discount.');

	// A code is unique across the platform: typing it again is refused, keeping what was typed.
	await page.getByLabel(/^Who it is for/).fill('Again');
	await code.fill(created.toLowerCase());
	await page.getByRole('button', { name: 'Create the code' }).click();
	await expect(page.getByText('That code is taken.')).toBeVisible();
	await expect(code).toHaveValue(created);
	await expect(code).toHaveAttribute('aria-invalid', 'true');
});

test('a code that leaves one ticket under 50 cents says at which prices, in both languages (F7 b4)', async ({
	page
}) => {
	const code = await makeCode(page, `Nearly ${run}`, false, 99);
	await expect(codeRow(page, code).locator('[data-warning]')).toHaveText(
		"One ticket at $15, $25, or $35 would cost less than $0.50 with this code, and a card can't be charged so little. Two or more together may reach it."
	);
	await page.goto(`/es/studio/events/${await eventId()}/referrals`);
	await expect(codeRow(page, code).locator('[data-warning]')).toContainText(
		'a una tarjeta no se le puede cobrar tan poco'
	);
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('the code is made from the name, and a wrong percentage is named', async ({ page }) => {
		await openReferrals(page);
		await page.goto(`/studio/events/${await eventId()}/referrals`);
		await page.getByLabel(/^Who it is for/).fill(`Nojs ${run}`);
		await page.getByRole('radio', { name: 'A percentage' }).check();
		// Both kinds' fields show, each saying which kind it is for.
		await expect(page.getByLabel(/^Amount off each ticket/)).toBeVisible();
		await page.getByLabel(/^Percentage off/).fill('101');
		await page.getByRole('button', { name: 'Create the code' }).click();
		await expect(page.getByText('Type a whole number from 1 to 100.')).toBeVisible();
		await expect(page.getByLabel(/^Who it is for/)).toHaveValue(`Nojs ${run}`);

		await page.getByLabel(/^Percentage off/).fill('100');
		await page.getByRole('button', { name: 'Create the code' }).click();
		const status = createdLine(page);
		await expect(status).toHaveText(new RegExp(`^Code NOJS-${run}-[A-HJ-NP-Z2-9]{3} created`));
		const created = (await status.textContent())!.split(' ')[1];
		await expect(codeRow(page, created)).toContainText('100% off the order');
	});
});

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on the referral codes, ${colorScheme} theme`, () => {
		test.use({ colorScheme, bypassCSP: true });

		test('both languages', async ({ page }) => {
			await openReferrals(page);
			for (const lang of ['', '/es']) {
				const url = `${lang}/studio/events/${await eventId()}/referrals`;
				await page.goto(url);
				if (!lang) {
					// At least one code in the list, whatever the other tests have made so far.
					// With the warning (F7 b4), so axe reads that too.
					await page.getByLabel(/^Who it is for/).fill(`Axe ${colorScheme} ${run}`);
					await page.getByRole('radio', { name: 'A percentage' }).check();
					await page.getByLabel(/^Percentage off/).fill('99');
					await page.getByRole('button', { name: 'Create the code' }).click();
					await expect(createdLine(page)).toContainText('created');
				}
				await expect(page.locator('[data-code]').filter({ visible: true }).first()).toBeVisible();
				await expect(
					page.locator('[data-warning]').filter({ visible: true }).first()
				).toBeVisible();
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
