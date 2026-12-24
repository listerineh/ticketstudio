import { createRequire } from 'node:module';
import { type Browser, type Page, expect, test } from '@playwright/test';
import { ADMIN, BUSINESS, REAL, logInTo, registerBuyer } from './accounts.js';
import { publishNew, seatToCheckout } from './new-event.js';
import { SETTLE_MS, approveWith, toPaymentPage } from './pay-on-page.js';

// F7 slice (c), c5: an event is cancelled while one buyer has the payment page open, and two have
// paid: the provider holds one's refund for 3 s and the other's comes back. The buyers read what is
// true of their money, and Problems lists the refund a person must make. Mock and real.
const axePath = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const OWNER = REAL ? BUSINESS : { email: 'workshop@sample.test', password: 'sample-password-1' };
const REASON = 'The hall is closed (e2e).';
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const idOf = (page: Page) => /orders\/([0-9a-f-]{36})/.exec(page.url())![1];

async function expectNoAxeViolations(page: Page, label: string) {
	await page.addScriptTag({ path: axePath });
	const found = await page.evaluate(async () => {
		const axe = (window as unknown as { axe: typeof import('axe-core') }).axe;
		const results = await axe.run(document, { resultTypes: ['violations'] });
		return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
	});
	expect(found, label).toEqual([]);
}

/** The cards declined in the last 7 days, as Problems counts them. */
async function declined(admin: Page) {
	await admin.goto('/admin/problems');
	const counts = await admin.locator('tr[data-payments="declined"] td.num').allTextContents();
	return counts.reduce((sum, count) => sum + Number(count), 0);
}

/**
 * What the owner does in the provider's dashboard, by its API. The key is the stand-in's made-up
 * one, which ticketmesh's Compose file names; it opens nothing else.
 */
async function refundAgain(page: Page, paymentPage: string) {
	const headers = { authorization: 'Bearer sk_test_local_sandbox' };
	const session = await page.request.get(paymentPage.replace('/pay/', '/v1/checkout/sessions/'), {
		headers
	});
	const { payment_intent } = (await session.json()) as { payment_intent: string };
	const refund = await page.request.post(`${new URL(paymentPage).origin}/v1/refunds`, {
		headers: { ...headers, 'idempotency-key': `e2e-${payment_intent}` },
		form: { payment_intent }
	});
	expect(refund.status()).toBe(200);
}

test.describe('c5: a cancelled event and its money', () => {
	// axe goes in as an inline script, which the app's CSP rightly refuses.
	test.use({ bypassCSP: true });

	test('its payment page closes, a held refund is not told as done, a failed one is in Problems', async ({
		browser
	}: {
		browser: Browser;
	}) => {
		test.setTimeout(120_000);
		const newPage = async () => (await browser.newContext({ bypassCSP: true })).newPage();
		const member = await newPage();
		await logInTo(member, OWNER, /\/studio$/);
		const name = `E2E Money ${Date.now().toString(36)}`;
		const eventId = await publishNew(member, name);
		const href = await member
			.getByRole('link', { name: 'Open the public page' })
			.getAttribute('href');
		const publicHref = new URL(href!, member.url()).pathname;
		const admin = await newPage();
		await logInTo(admin, ADMIN, /\/admin$/);
		const before = await declined(admin);

		// One buyer's card is refused twice; they leave and keep the order open.
		const unpaid = await newPage();
		await registerBuyer(unpaid);
		await seatToCheckout(unpaid, publicHref);
		const openPage = await toPaymentPage(unpaid);
		for (let attempt = 0; attempt < 2; attempt++) {
			await unpaid.getByRole('button', { name: 'Refuse' }).click();
			await expect(unpaid.getByRole('alert')).toContainText('The card was refused.');
		}
		await unpaid.getByRole('link', { name: 'Leave without paying' }).click();
		await expect(title(unpaid)).toHaveText('Waiting for your payment');

		const pay = async (action: 'approve_refund_waits' | 'approve_refund_fails') => {
			const buyer = await newPage();
			await registerBuyer(buyer);
			await seatToCheckout(buyer, publicHref);
			const link = await toPaymentPage(buyer);
			await approveWith(buyer, action);
			await expect(title(buyer)).toHaveText('Paid', { timeout: SETTLE_MS });
			return { buyer, link, orderId: idOf(buyer) };
		};
		const held = await pay('approve_refund_waits');
		const failed = await pay('approve_refund_fails');

		await admin.goto(`/admin/events/${eventId}/cancel`);
		await admin.getByRole('textbox', { name: 'Reason' }).fill(REASON);
		await admin.getByRole('textbox', { name: "The event's name" }).fill(name);
		await admin.getByRole('button', { name: 'Cancel it and refund' }).click();
		await expect(admin).toHaveURL(/\?cancelled$/);

		// The provider still holds this refund: the order says it is on its way, then that it is done.
		await held.buyer.goto(`/orders/${held.orderId}`);
		await expect(title(held.buyer)).toHaveText('Event cancelled');
		await expect(held.buyer.getByRole('status')).toContainText('Your refund of $20 is on its way');
		await expect(title(held.buyer)).toHaveText('Event cancelled, refunded', { timeout: 20_000 });

		// Nobody reloads this one: it was waiting for a payment that can no longer be made.
		await expect(title(unpaid)).toHaveText('Event cancelled', { timeout: 20_000 });
		await expect(unpaid.getByRole('status')).toContainText('You were not charged.');
		await expect(unpaid.locator('[data-reason]')).toContainText(REASON);
		await expect(unpaid.getByRole('link', { name: 'Continue to payment' })).toHaveCount(0);
		await expectNoAxeViolations(unpaid, 'the unpaid order');
		await expect(async () => {
			await unpaid.goto(openPage);
			await expect(title(unpaid)).toHaveText('This payment is closed', { timeout: 1000 });
		}).toPass({ timeout: 10_000 });

		const row = admin.locator(`li[data-problem="${failed.orderId}"]`);
		await expect(async () => {
			await admin.goto('/admin/problems');
			await expect(row).toBeVisible({ timeout: 1000 });
		}).toPass({ timeout: 30_000 });
		await expect(row).toContainText('A refund is not finished');
		await expect(row).toContainText('$20');
		await expect(row).toContainText('If it failed, refund it again there.');
		await expect(row.getByText('Send it again')).toHaveCount(0);
		await expect(admin.locator(`li[data-problem="${held.orderId}"]`)).toHaveCount(0);
		for (const colorScheme of ['light', 'dark'] as const) {
			await admin.emulateMedia({ colorScheme });
			for (const url of ['/admin/problems', '/es/admin/problems']) {
				await admin.goto(url);
				await expect(row).toContainText(url.startsWith('/es') ? 'Si falló' : 'If it failed');
				await expectNoAxeViolations(admin, `${url} ${colorScheme}`);
			}
		}

		await refundAgain(admin, failed.link);
		await expect(async () => {
			await admin.goto('/admin/problems');
			await expect(title(admin)).toHaveText('Problems');
			await expect(row).toHaveCount(0, { timeout: 1000 });
		}).toPass({ timeout: 20_000 });
		// The buyer was told once, and the failure changed nothing for them.
		await failed.buyer.goto(`/orders/${failed.orderId}`);
		await expect(title(failed.buyer)).toHaveText('Event cancelled, refunded');

		// Other tests refuse cards too: at least these two.
		expect(await declined(admin)).toBeGreaterThanOrEqual(before + 2);
		await Promise.all(browser.contexts().map((context) => context.close()));
	});
});
