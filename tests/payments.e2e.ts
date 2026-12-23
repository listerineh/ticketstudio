import { type Browser, type Page, expect, test } from '@playwright/test';
import { registerBuyer } from './accounts.js';
import { ORDER, PAYMENT_PAGE, SETTLE_MS, leaveUnpaid, toPaymentPage } from './pay-on-page.js';
import { EVENT } from './sample-event.js';

// F7 slice (a), C27: Pay leaves for the provider's page and the buyer comes back to the order.
// P1 to P4 of SPEC-payments.md on both stacks. Places in Pista, so no test races another for a
// seat. The live order page (socket, polling, times) is in storefront.e2e.ts, c4.
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const paid = (page: Page, text = 'Paid') =>
	expect(title(page)).toHaveText(text, { timeout: SETTLE_MS });

/** A new buyer holds one standing place and opens checkout; returns checkout's path. */
async function toCheckout(page: Page) {
	await registerBuyer(page);
	await page.goto(`${EVENT}/pista?zones=pista:1`);
	await page.getByRole('button', { name: 'Hold 1 for 10 minutes' }).click();
	await page
		.getByRole('complementary', { name: 'Held for you' })
		.getByRole('link', { name: 'Pay' })
		.click();
	await expect(page).toHaveURL(/\/checkout\/[0-9a-f-]{36}$/);
	return new URL(page.url()).pathname;
}

test('approve, with the bank asking first: paid, and the payment page is closed', async ({
	page
}) => {
	await toCheckout(page);
	await expect(page.getByText('This is a demo: no real payment is made.')).toBeVisible();
	const link = await toPaymentPage(page);
	await expect(title(page)).toHaveText('Sample payment');
	await expect(page.getByRole('definition')).toHaveText('$15');
	await page.getByRole('button', { name: 'Ask my bank' }).click();
	await page.getByRole('button', { name: 'Confirm the payment' }).click();
	await expect(page).toHaveURL(ORDER);
	await paid(page);
	await expect(page.getByRole('link', { name: 'Continue to payment' })).toHaveCount(0);

	// Nobody pays twice: the same page again only leads back to the order.
	await page.goto(link);
	await expect(title(page)).toHaveText('This payment is closed');
	await page.getByRole('link', { name: 'Back to my order' }).click();
	await expect(title(page)).toHaveText('Paid');
});

test('refuse, then approve: the same page and the same order, the place still held', async ({
	page
}) => {
	await toCheckout(page);
	await toPaymentPage(page);
	await page.getByRole('button', { name: 'Refuse' }).click();
	await expect(page.getByRole('alert')).toContainText('The card was refused.');
	await page.getByRole('button', { name: 'Approve' }).click();
	await paid(page);
	await page.goto('/orders');
	const rows = page.getByRole('region', { name: 'My tickets' }).locator('[data-status]:visible');
	await expect(rows).toHaveCount(1);
});

test('leave and continue later, in Spanish: from the order, My tickets and checkout', async ({
	page
}) => {
	const checkout = await toCheckout(page);
	await page.goto(`/es${checkout}`);
	await toPaymentPage(page, /^Pagar /);
	await expect(title(page)).toHaveText('Pago de ejemplo');
	await page.getByRole('link', { name: 'Salir sin pagar' }).click();
	await expect(page).toHaveURL(/\/es\/orders\/[0-9a-f-]{36}$/);
	await expect(title(page)).toHaveText('Esperando tu pago');
	await expect(page.getByRole('timer')).toHaveText(/\d:\d\d/);
	const order = new URL(page.url()).pathname;

	await page.goto('/es/orders');
	await expect(page.locator('[data-status="awaiting_payment"]:visible')).toContainText(
		'Pago pendiente'
	);
	await page.getByRole('link', { name: 'Pagar' }).click();
	await expect(page).toHaveURL(new RegExp(`${order}$`));

	// Pay again from a fresh checkout: no second order, the one that waits.
	await page.goto(`/es${checkout}`);
	await page.getByRole('button', { name: /^Pagar / }).click();
	await expect(page).toHaveURL(new RegExp(`${order}$`));

	await page.getByRole('link', { name: 'Continuar el pago' }).click();
	await page.getByRole('button', { name: 'Aprobar' }).click();
	await expect(page).toHaveURL(new RegExp(`${order}\\?payment=done$`));
	await paid(page, 'Pagado');
});

test('without JavaScript: refuse, leave, continue, approve, and "Paid" shows by itself', async ({
	browser
}: {
	browser: Browser;
}) => {
	const context = await browser.newContext({ javaScriptEnabled: false });
	const page = await context.newPage();
	await toCheckout(page);
	await toPaymentPage(page);
	await page.getByRole('button', { name: 'Refuse' }).click();
	await page.getByRole('link', { name: 'Leave without paying' }).click();
	await expect(title(page)).toHaveText('Waiting for your payment');
	await page.getByRole('link', { name: 'Continue to payment' }).click();
	await expect(page).toHaveURL(PAYMENT_PAGE);
	await page.getByRole('button', { name: 'Approve' }).click();
	await expect(page).toHaveURL(ORDER);
	await paid(page); // the page reloads itself while the payment is confirmed
	await context.close();
});

test('only checkout may post to the provider, and the list never has the link', async ({
	page
}) => {
	const checkout = await toCheckout(page);
	const formAction = async (path: string) =>
		/form-action ([^;]*)/
			.exec((await page.request.get(path)).headers()['content-security-policy'])?.[1]
			.split(' ');
	const allowed = await formAction(checkout);
	const order = await leaveUnpaid(page);
	const link = await page.getByRole('link', { name: 'Continue to payment' }).getAttribute('href');
	expect(allowed).toEqual(["'self'", new URL(link!).origin]);
	for (const path of [order, '/orders', EVENT]) expect(await formAction(path)).toEqual(["'self'"]);
	expect(await (await page.request.get('/orders')).text()).not.toContain('/pay/');
});
