import { createRequire } from 'node:module';
import { type Browser, type Page, expect, test } from '@playwright/test';
import { gatewayClient } from '../scripts/sample-gateway.js';
import { MIXED_EVENT_ID } from '../src/mocks/sample-events.js';
import { ORGANIZER, REAL, logIn } from './accounts.js';
import { EVENT, EVENT_SLUG } from './sample-event.js';

// F5 slice b, task b3: a promoter's link `/r/{code}` lands the visitor on the event's own page,
// remembers the code for that event and needs no JavaScript anywhere. The organizer makes the
// codes in the Studio, as a business would; the visitors open the links in contexts of their own,
// signed out and with JavaScript off. Counting is checked by the server tests and ticketmesh's
// e2e: nothing in the browser shows it until slice d's results.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const GATEWAY = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const run = Date.now().toString(36).slice(-5).toUpperCase();

async function eventId(): Promise<string> {
	if (!REAL) return MIXED_EVENT_ID;
	const found = await gatewayClient(GATEWAY)(`/v1/events/slug/${EVENT_SLUG}`);
	if (found.status !== 200) throw new Error(`sample event: ${found.status}`);
	return found.body.id;
}

/** The organizer makes a code for the sample event, and turns it off when asked. */
async function makeCode(page: Page, label: string, off = false): Promise<string> {
	await page.goto('/auth/login');
	await logIn(page, ORGANIZER);
	await expect(page).toHaveURL(/\/studio$/);
	await page.goto(`/studio/events/${await eventId()}/referrals`);
	await page.getByLabel(/^Who it is for/).fill(label);
	const field = page.getByRole('textbox', { name: 'Code', exact: true });
	await expect(field).not.toHaveValue('');
	const code = await field.inputValue();
	await page.getByRole('button', { name: 'Create the code' }).click();
	const row = page.locator(`li[data-code="${code}"]`);
	await expect(row).toBeVisible();
	if (off) {
		await row.getByRole('button', { name: `Turn off ${code}` }).click();
		await expect(row.getByRole('button', { name: `Turn on ${code}` })).toBeVisible();
	}
	return code;
}

/** A visitor of their own: signed out, JavaScript off. */
const visitor = (browser: Browser) => browser.newContext({ javaScriptEnabled: false });

test('a link opens the event and remembers its code, with no JavaScript', async ({
	page,
	browser
}) => {
	const code = await makeCode(page, `Link ${run}`);
	const id = await eventId();
	const context = await visitor(browser);
	const tab = await context.newPage();

	// Typed in lower case, as people do.
	await tab.goto(`/r/${code.toLowerCase()}`);
	await expect(tab).toHaveURL(new RegExp(`${EVENT}$`));
	await expect(tab.getByRole('heading', { level: 1 })).toBeVisible();
	const cookies = Object.fromEntries((await context.cookies()).map((c) => [c.name, c]));
	expect(cookies.ts_ref?.value).toBe(`${id}:${code}`);
	expect(cookies.ts_ref?.httpOnly).toBe(true);
	expect(cookies.ts_vid?.value).toMatch(/^[0-9a-f-]{36}$/);
	expect(cookies.ts_vid?.httpOnly).toBe(true);

	// Opened again: the same visitor, the same code.
	await tab.goto(`/r/${code}`);
	await expect(tab).toHaveURL(new RegExp(`${EVENT}$`));
	const again = Object.fromEntries((await context.cookies()).map((c) => [c.name, c.value]));
	expect(again.ts_vid).toBe(cookies.ts_vid.value);
	expect(again.ts_ref).toBe(`${id}:${code}`);

	// In Spanish: the event in Spanish.
	await tab.goto(`/es/r/${code}`);
	await expect(tab).toHaveURL(new RegExp(`/es${EVENT}$`));
	await context.close();
});

test('a code that is off still opens the event, remembering nothing', async ({ page, browser }) => {
	const code = await makeCode(page, `Off ${run}`, true);
	const context = await visitor(browser);
	const tab = await context.newPage();
	await tab.goto(`/r/${code}`);
	await expect(tab).toHaveURL(new RegExp(`${EVENT}$`));
	expect((await context.cookies()).map((c) => c.name)).not.toContain('ts_ref');
	await context.close();
});

test('an unknown code is a designed 404 in the visitor’s language', async ({ browser }) => {
	const context = await visitor(browser);
	const tab = await context.newPage();
	const response = await tab.goto(`/r/NOPE-${run}`);
	expect(response?.status()).toBe(404);
	expect(response?.headers()['cache-control']).toBe('private, no-store');
	await expect(tab.getByRole('heading', { level: 1 })).toHaveText('This link leads nowhere');
	await expect(tab.getByRole('link', { name: 'Go to the home page' })).toBeVisible();

	expect((await tab.goto(`/es/r/NOPE-${run}`))?.status()).toBe(404);
	await expect(tab.getByRole('heading', { level: 1 })).toHaveText(
		'Este enlace no lleva a ningún lado'
	);
	await context.close();
});

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on an unknown link, ${colorScheme} theme`, () => {
		test.use({ colorScheme, bypassCSP: true });

		test('both languages', async ({ page }) => {
			for (const lang of ['', '/es']) {
				const url = `${lang}/r/NOPE-${run}`;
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
