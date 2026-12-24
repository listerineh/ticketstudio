import { type Page, expect } from '@playwright/test';

/**
 * Paying on the provider's page (C27, F7 slice a). The mock's page (`src/mocks/payments.ts`) and
 * ticketmesh's `psp-sandbox` use the same words, so the suites pay the same way on both stacks.
 */
export const PAYMENT_PAGE = /\/pay\/[\w-]+$/;
/** An order's page, also as the buyer comes back from a finished payment. */
export const ORDER = /\/orders\/[0-9a-f-]{36}(\?payment=done)?$/;
/** How long a payment may take to show: the webhook, the saga and the notification. */
export const SETTLE_MS = 15_000;

/** From checkout, presses Pay and arrives at the payment page; returns its address. */
export async function toPaymentPage(page: Page, button: RegExp | string = /^Pay /) {
	await page.getByRole('button', { name: button }).click();
	await expect(page).toHaveURL(PAYMENT_PAGE);
	return page.url();
}

/**
 * Approves with an action no button shows and only tests know: the page's form is sent with it.
 * `approve_silently` loses the webhook; the other two decide what becomes of a later refund.
 */
export async function approveWith(
	page: Page,
	action: 'approve_silently' | 'approve_refund_waits' | 'approve_refund_fails'
) {
	const approve = page.getByRole('button', { name: 'Approve' });
	await approve.evaluate((button: HTMLButtonElement, value) => (button.value = value), action);
	await approve.click();
	await expect(page).toHaveURL(ORDER);
}

/** From checkout, pays and comes back to the order, which says "Paid" by itself. */
export async function payOnPage(page: Page, button: RegExp | string = /^Pay /) {
	await toPaymentPage(page, button);
	await page.getByRole('button', { name: 'Approve' }).click();
	await expect(page).toHaveURL(ORDER);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Paid', { timeout: SETTLE_MS });
}

/** From checkout, goes to the payment page and leaves it unpaid; returns the order's path. */
export async function leaveUnpaid(page: Page) {
	await toPaymentPage(page);
	await page.getByRole('link', { name: 'Leave without paying' }).click();
	await expect(page).toHaveURL(ORDER);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Waiting for your payment');
	return new URL(page.url()).pathname;
}

/** Approves the waiting order's payment in another tab: `page` stays where it is and follows. */
export async function approveInAnotherTab(page: Page) {
	const link = await page.getByRole('link', { name: 'Continue to payment' }).getAttribute('href');
	const tab = await page.context().newPage();
	await tab.goto(link!);
	await tab.getByRole('button', { name: 'Approve' }).click();
	await expect(tab).toHaveURL(ORDER);
	await tab.close();
}
