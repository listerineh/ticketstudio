import { createRequire } from 'node:module';
import { type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, ORGANIZER, logIn, registerBuyer } from './accounts.js';

const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');

// F6 slice a (tasks/plan-admin.md): the admin console. Task a3: an admin logs in and lands in the
// console, which has the Studio's shell with its own sections; nobody else gets in. Mock and real.

async function logInAsAdmin(page: Page) {
	await page.goto('/auth/login');
	await logIn(page, ADMIN);
	await expect(page).toHaveURL(/\/admin$/);
}

test('an admin logs in and lands in the console', async ({ page }) => {
	await logInAsAdmin(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Businesses');
	await expect(
		page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Businesses' })
	).toHaveAttribute('aria-current', 'page');
	// The bar names the area beside the logo, as in the Studio (the links to Admin are not it).
	await expect(page.getByRole('banner').locator('span', { hasText: /^Admin$/ })).toBeVisible();
});

test('the console speaks Spanish too', async ({ page }) => {
	await logInAsAdmin(page);
	await page.goto('/es/admin');
	await expect(
		page.getByRole('navigation', { name: 'Admin' }).getByRole('link', { name: 'Negocios' })
	).toHaveAttribute('aria-current', 'page');
});

test('a buyer and a business member get the designed 403', async ({ page }) => {
	await registerBuyer(page);
	let response = await page.goto('/admin');
	expect(response?.status()).toBe(403);
	await expect(page.getByText('Error 403')).toBeVisible();

	await page.context().clearCookies();
	await page.goto('/auth/login');
	await logIn(page, BUSINESS);
	await expect(page).toHaveURL(/\/studio$/);
	response = await page.goto('/admin');
	expect(response?.status()).toBe(403);
});

test('an admin without a business has no Studio: no link, and the designed 403 (F6 b5)', async ({
	page
}) => {
	await logInAsAdmin(page);
	await expect(page.getByRole('link', { name: 'Studio', exact: true })).toHaveCount(0);
	const response = await page.goto('/studio');
	expect(response?.status()).toBe(403);
	await expect(page.getByText('Error 403')).toBeVisible();
});

test('an anonymous visitor is sent to log in, then back to the console', async ({ page }) => {
	await page.goto('/admin');
	await expect(page).toHaveURL(/\/auth\/login\?next=%2Fadmin$/);
	await logIn(page, ADMIN);
	await expect(page).toHaveURL(/\/admin$/);
});

// Task a4: the businesses page (A1, A2).
const fresh = () =>
	`owner-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6)}@sample.test`;
const rows = (page: Page) => page.locator('[data-business]').filter({ visible: true });

async function fillBusiness(
	page: Page,
	name: string,
	email: string,
	password: string,
	// Skip the browser's own checks (required, type=email) to reach the server's.
	serverChecks = false
) {
	if (serverChecks)
		await page
			.locator('form[action="?/create"]')
			.evaluate((f: HTMLFormElement) => (f.noValidate = true));
	await page.getByLabel(/^Business name/).fill(name);
	await page.getByLabel(/^Member's email/).fill(email);
	await page.getByLabel(/^First password/).fill(password);
	await page.getByRole('button', { name: 'Create business' }).click();
}

test('an admin creates a business, finds it first, and its member logs in to the Studio', async ({
	page
}) => {
	await logInAsAdmin(page);
	const email = fresh();
	const name = `E2E hall ${Date.now().toString(36)}`;
	await fillBusiness(page, name, email, 'a-long-member-password');
	await expect(page.getByRole('status')).toContainText(`${name} is ready`);
	await expect(rows(page).first()).toContainText(name);
	await expect(rows(page).first()).toContainText(email);
	// The form is empty again for the next one.
	await expect(page.getByLabel(/^Business name/)).toHaveValue('');

	await page.context().clearCookies();
	await page.goto('/auth/login');
	await logIn(page, { email, password: 'a-long-member-password' });
	await expect(page).toHaveURL(/\/studio$/);
});

test('every wrong field is named at once, and a taken email on its field', async ({ page }) => {
	await logInAsAdmin(page);
	await fillBusiness(page, ' ', 'not-an-email', 'short', true);
	await expect(page.getByText("Enter the business's name, 1 to 120 characters.")).toBeVisible();
	await expect(page.getByText('Enter an email like name@example.com.')).toBeVisible();
	await expect(page.getByText('Use 12 to 128 characters.')).toBeVisible();

	await fillBusiness(page, 'Taken hall', ORGANIZER.email, 'a-long-member-password');
	await expect(
		page.getByText('That email already has an account.', { exact: false })
	).toBeVisible();
	await expect(page.getByLabel(/^Business name/)).toHaveValue('Taken hall');
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });
	test('the list and the form work', async ({ page }) => {
		await logInAsAdmin(page);
		await expect(rows(page).first()).toBeVisible();
		const email = fresh();
		await fillBusiness(page, 'No-JS hall', email, 'a-long-member-password');
		await expect(page.getByRole('status')).toContainText('No-JS hall is ready');
		await expect(rows(page).first()).toContainText(email);
	});
});

// Task b4: the events list (A3, C21 with C20's names). Mock and real.
const eventRows = (page: Page) => page.locator('[data-event]').filter({ visible: true });
/** Rows whose status badge reads exactly this (an event's or business's name may say "draft"). */
const withStatus = (page: Page, label: string) =>
	eventRows(page).filter({ has: page.getByText(label, { exact: true }) });

test('an admin lists every event with its business, filters it, and opens one', async ({
	page
}) => {
	await logInAsAdmin(page);
	await page
		.getByRole('navigation', { name: 'Admin' })
		.getByRole('link', { name: 'Events' })
		.click();
	await expect(page).toHaveURL(/\/admin\/events$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Events');
	await expect(eventRows(page).first()).toBeVisible();
	// The latest event names its business (C20's ids=). What the first page holds depends on the
	// data, so each status is checked through its own filter below, not side by side.
	await expect(eventRows(page).first()).not.toContainText('Unknown business');

	// A status is a link: its events, and the URL keeps it.
	const status = page.getByRole('navigation', { name: 'Status' });
	await expect(status.getByRole('link', { name: 'Any status' })).toHaveAttribute(
		'aria-current',
		'page'
	);
	await status.getByRole('link', { name: 'On sale' }).click();
	await expect(page).toHaveURL(/status=published/);
	await expect(withStatus(page, 'On sale').first()).toBeVisible();
	await expect(withStatus(page, 'Draft')).toHaveCount(0);
	await status.getByRole('link', { name: 'Draft' }).click();
	await expect(page).toHaveURL(/status=draft/);
	await expect(withStatus(page, 'On sale')).toHaveCount(0);
	await expect(withStatus(page, 'Draft').first()).toBeVisible();
	await expect(status.getByRole('link', { name: 'Draft' })).toHaveAttribute('aria-current', 'page');

	// A name nobody uses: the designed empty state, and a way out.
	await page.getByLabel(/^Event name/).fill('zz no such event');
	await page.getByRole('button', { name: 'Show', exact: true }).click();
	await expect(page.getByText('No events match')).toBeVisible();
	await page.getByRole('link', { name: 'Clear filters' }).first().click();
	await expect(page).toHaveURL(/\/admin\/events$/);

	// Each row leads to the event's admin page (b5 builds it).
	const first = eventRows(page).first();
	const id = await first.getAttribute('data-event');
	await expect(first.getByRole('link')).toHaveAttribute('href', `/admin/events/${id}`);
});

test.describe('the events list without JavaScript', () => {
	test.use({ javaScriptEnabled: false });
	test('the status links and the search work', async ({ page }) => {
		await logInAsAdmin(page);
		await page.goto('/admin/events');
		await page
			.getByRole('navigation', { name: 'Status' })
			.getByRole('link', { name: 'Draft' })
			.click();
		await expect(page).toHaveURL(/status=draft/);
		await expect(eventRows(page).first()).toContainText('Draft');
		await page.getByLabel(/^Event name/).fill('zz no such event');
		await page.getByRole('button', { name: 'Show', exact: true }).click();
		// The search keeps the chosen status (the form's order puts q first).
		await expect(page).toHaveURL(
			(url) =>
				url.searchParams.get('status') === 'draft' &&
				url.searchParams.get('q') === 'zz no such event'
		);
		await expect(page.getByText('No events match')).toBeVisible();
	});
});

test('the events list at 390 px is cards, in Spanish too', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await logInAsAdmin(page);
	await page.goto('/es/admin/events');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Eventos');
	await expect(page.locator('li[data-event]').first()).toBeVisible();
	await expect(page.locator('table')).toBeHidden();
});

async function expectNoAxeViolations(page: Page, label: string) {
	await page.addScriptTag({ path: axePath });
	const found = await page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
	expect(found, label).toEqual([]);
}

for (const colorScheme of ['light', 'dark'] as const) {
	test.describe(`axe on the console, ${colorScheme} theme`, () => {
		// axe goes in as an inline script, which the app's CSP rightly refuses.
		test.use({ colorScheme, bypassCSP: true });
		test('both languages, and a refused form', async ({ page }) => {
			await logInAsAdmin(page);
			await expectNoAxeViolations(page, '/admin');
			await fillBusiness(page, ' ', 'nope', 'short', true);
			await expect(page.getByText('Use 12 to 128 characters.')).toBeVisible();
			await expectNoAxeViolations(page, '/admin, refused');
			await page.goto('/es/admin');
			await expectNoAxeViolations(page, '/es/admin');
			await page.goto('/admin/events');
			await expectNoAxeViolations(page, '/admin/events');
			await page.goto('/es/admin/events?q=zz-nada');
			await expectNoAxeViolations(page, '/es/admin/events, no match');
			// The audit log filtered by a business that does not exist: the empty state (b6).
			await page.goto('/admin/audit?business=00000000-0000-4000-8000-000000000000');
			await expect(page.getByText('Nothing here yet')).toBeVisible();
			await expectNoAxeViolations(page, '/admin/audit, empty');
			// An event on sale: its page, and its unpublish page with a refused reason (b5).
			await page.goto('/admin/events?status=published');
			await page.locator('[data-event]:visible a').first().click();
			await expect(page).toHaveURL(/\/admin\/events\/[0-9a-f-]{36}$/);
			await expectNoAxeViolations(page, 'an event’s page');
			await page.goto(`${page.url()}/unpublish`);
			await page.getByRole('textbox', { name: 'Reason' }).fill('   ');
			await page.getByRole('button', { name: 'Unpublish the event' }).click();
			await expect(page.getByText('Write why, in 1 to 500 characters.')).toBeVisible();
			await expectNoAxeViolations(page, 'the unpublish page, refused');
		});
	});
}
