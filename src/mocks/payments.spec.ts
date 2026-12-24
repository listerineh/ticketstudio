import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Order, ProblemPage } from '#lib/api/schemas.js';
import { resetCatalog } from './catalog.js';
import { BUSINESS_ID, mockJwt } from './fixtures.js';
import { GATEWAY } from './handlers.js';
import { releaseHold, resetHolds } from './holds.js';
import { mockGateway } from './node.js';
import { resetNotifier, subscribe } from './notifier.js';
import { getOrder, resetOrders, settleOrders } from './orders.js';
import { type PaymentPage, startPaymentPage } from './payments.js';
import { createReferral, resetReferrals } from './referrals.js';
import { MIXED_EVENT_ID, resetAvailability } from './venues.js';

// An order paid on the provider's page (C27, F7 slice a): the mock's gateway and its sample
// payment page, over HTTP as a browser reads it.
let page: PaymentPage;
beforeAll(async () => {
	mockGateway.listen({ onUnhandledRequest: 'bypass' });
	page = await startPaymentPage(0);
	resetOrders({ settleMs: null });
});
afterEach(() => {
	vi.useRealTimers();
	resetHolds();
	resetOrders({ settleMs: null });
	resetNotifier();
	resetAvailability();
	resetReferrals();
	resetCatalog();
});
afterAll(async () => {
	mockGateway.close();
	await page.close();
});

const RETURN = 'http://localhost:4173/es/orders/{orderId}';
const checkout = { returnUrl: RETURN, locale: 'es' as 'en' | 'es' };

async function call(method: string, path: string, buyer: string, body?: unknown, key?: string) {
	const res = await fetch(`${GATEWAY}${path}`, {
		method,
		headers: {
			'content-type': 'application/json',
			authorization: `Bearer ${buyer}`,
			...(key ? { 'idempotency-key': key } : {})
		},
		...(body ? { body: JSON.stringify(body) } : {})
	});
	return { status: res.status, body: await res.json() };
}
let keys = 0;
async function hold(buyer: string) {
	const res = await call(
		'POST',
		'/v1/inventory/holds',
		buyer,
		{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2'] },
		`pay-hold-${++keys}`
	);
	expect(res.status).toBe(201);
	return res.body.holdId as string;
}
const place = (buyer: string, body: Record<string, unknown>) =>
	call('POST', '/v1/orders', buyer, body, `pay-order-${++keys}`);
const read = async (buyer: string, id: string) =>
	(await call('GET', `/v1/orders/${id}`, buyer)).body as Order;

/** An order waiting on the provider's page, and that page's address. */
async function waiting(buyer: string, locale: 'en' | 'es' = 'es') {
	const holdId = await hold(buyer);
	const placed = await place(buyer, { holdId, checkout: { ...checkout, locale } });
	expect(placed.status).toBe(201);
	const order = await read(buyer, placed.body.orderId);
	expect(order.payment).not.toBeNull();
	return { holdId, id: order.orderId, url: order.payment!.url, order };
}
const press = (url: string, action: string) =>
	fetch(url, { method: 'POST', body: new URLSearchParams({ action }), redirect: 'manual' });

describe('an order paid on the provider’s page (C27)', () => {
	it('waits, with a link only its buyer reads, until the hold’s expiry', async () => {
		const { id, url, order } = await waiting('buyer-1');
		expect(order.status).toBe('awaiting_payment');
		expect(order.payment!.expiresAt).toBe(order.holdExpiresAt);
		expect(new URL(url).origin).toBe(page.origin);
		expect((await call('GET', `/v1/orders/${id}`, 'buyer-2')).status).toBe(404);
	});

	it('is payable in the list, which never carries the link', async () => {
		const { id } = await waiting('buyer-1');
		const [row] = (await call('GET', '/v1/orders', 'buyer-1')).body.items;
		expect(row).toMatchObject({ orderId: id, payable: true });
		expect(row).not.toHaveProperty('payment');
	});

	it('refuses a card token and the page together, and neither', async () => {
		const holdId = await hold('buyer-1');
		const both = await place('buyer-1', { holdId, checkout, paymentToken: 'tok_ok' });
		expect(both.status).toBe(400);
		const neither = await place('buyer-1', { holdId });
		expect([neither.status, neither.body.error.code]).toEqual([422, 'payment_required']);
	});

	it.each([
		'http://localhost:4173/orders/1',
		'javascript:alert(1)//{orderId}',
		'http://user@evil.test/{orderId}',
		'/orders/{orderId}'
	])('refuses the return address %s', async (returnUrl) => {
		const holdId = await hold('buyer-1');
		const res = await place('buyer-1', { holdId, checkout: { returnUrl, locale: 'en' } });
		expect(res.status).toBe(400);
	});

	it('refuses a total under 0.50, and needs no payment for a free order', async () => {
		const holdId = await hold('buyer-1');
		const total = (await call('GET', `/v1/inventory/holds/${holdId}`, 'buyer-1')).body.totalCents;
		for (const [code, amountCents] of [
			['PAY-SMALL', total - 49],
			['PAY-FREE', total]
		] as const)
			expect(
				createReferral(
					MIXED_EVENT_ID,
					{ code, label: code, discount: { kind: 'fixed', amountCents }, maxTickets: null },
					BUSINESS_ID
				).ok
			).toBe(true);
		const small = await place('buyer-1', { holdId, checkout, referralCode: 'PAY-SMALL' });
		expect([small.status, small.body.error.code]).toEqual([422, 'amount_too_small']);
		const free = await place('buyer-1', { holdId, checkout, referralCode: 'PAY-FREE' });
		expect(free.body).toMatchObject({ status: 'paid', totalCents: 0, payment: null });
	});

	it('names the waiting order when its hold is paid again', async () => {
		const { holdId, id } = await waiting('buyer-1');
		const again = await place('buyer-1', { holdId, checkout });
		expect(again.status).toBe(409);
		expect(again.body.error).toMatchObject({
			code: 'order_in_progress',
			details: { orderId: id }
		});
	});

	it('expires with its hold, and its page then takes no payment', async () => {
		const { id, url, order } = await waiting('buyer-1');
		const heard: unknown[] = [];
		subscribe('buyer-1', (m) => heard.push(m));
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(Date.parse(order.holdExpiresAt!) + 1);
		expect((await press(url, 'approve')).status).toBe(410);
		expect(getOrder(id, 'buyer-1')).toMatchObject({ status: 'expired', payment: null });
		vi.useRealTimers();
		expect(heard).toMatchObject([{ type: 'notification', notification: { kind: 'expired' } }]);
	});

	it('refunds a payment for seats already given back: the page still takes it', async () => {
		const { holdId, id, url } = await waiting('buyer-1');
		releaseHold(holdId, 'buyer-1');
		expect(await read('buyer-1', id)).toMatchObject({ status: 'awaiting_payment' });
		expect((await press(url, 'approve')).status).toBe(303);
		settleOrders();
		expect(await read('buyer-1', id)).toMatchObject({
			status: 'refunded',
			refund: { cause: 'hold_lapsed', message: null }
		});
	});

	it('refunds a payment approved just before its hold ran out', async () => {
		const { holdId, id, url } = await waiting('buyer-1');
		expect((await press(url, 'approve')).status).toBe(303);
		releaseHold(holdId, 'buyer-1');
		settleOrders();
		expect(await read('buyer-1', id)).toMatchObject({
			status: 'refunded',
			refund: { cause: 'hold_lapsed', message: null }
		});
	});
});

// F7 slice (c): what ticketmesh does once money is held, comes back or is refused.
describe('refusals, and refunds that wait or fail', () => {
	const asAdmin = mockJwt('admin-c5', ['admin'], 900, Date.now(), { email: 'admin@sample.test' });
	const problems = async () =>
		(await call('GET', '/v1/admin/reports/problems', asAdmin)).body as ProblemPage;
	const refunds = async () => (await problems()).items.filter((p) => p.kind !== 'dead_letter');
	const cancelEvent = async () => {
		const path = `/v1/admin/events/${MIXED_EVENT_ID}/cancel`;
		const res = await call('POST', path, asAdmin, { reason: 'The artist is ill.' });
		expect(res.status).toBe(200);
	};
	/** What an admin does in the provider's dashboard, by the provider's own API. */
	async function refundAgain(url: string) {
		const session = await fetch(url.replace('/pay/', '/v1/checkout/sessions/'));
		const { payment_intent } = (await session.json()) as { payment_intent: string };
		return fetch(`${page.origin}/v1/refunds`, {
			method: 'POST',
			body: new URLSearchParams({ payment_intent })
		});
	}

	it('counts every refused card, and none on a closed page', async () => {
		const { url } = await waiting('buyer-1');
		await press(url, 'refuse');
		await press(url, 'refuse');
		await press(url, 'approve');
		expect((await press(url, 'refuse')).status).toBe(410);
		expect((await problems()).failedPayments.rows).toMatchObject([
			{ reason: 'declined', count: 2 }
		]);
	});

	it('a cancelled event ends its waiting orders at once and closes their pages', async () => {
		const { id, url } = await waiting('buyer-1');
		const heard: unknown[] = [];
		subscribe('buyer-1', (m) => heard.push(m));
		await cancelEvent();
		expect(heard).toMatchObject([{ type: 'notification', notification: { kind: 'expired' } }]);
		expect(await read('buyer-1', id)).toMatchObject({ status: 'expired', payment: null });
		expect((await press(url, 'approve')).status).toBe(410);
	});

	it('a refund the provider holds is not told as done until it is', async () => {
		const { id, url } = await waiting('buyer-1');
		await press(url, 'approve_refund_waits');
		settleOrders();
		await cancelEvent();
		settleOrders();
		expect((await read('buyer-1', id)).status).toBe('refunding');
		settleOrders();
		expect((await read('buyer-1', id)).status).toBe('refunded');
		expect(await refunds()).toEqual([]);
	});

	it('a refund that fails is listed at once, until it is made again', async () => {
		const { id, url } = await waiting('buyer-1');
		await press(url, 'approve_refund_fails');
		settleOrders();
		await cancelEvent();
		settleOrders();
		expect((await read('buyer-1', id)).status).toBe('refunded');
		expect(await refunds()).toEqual([]);
		settleOrders();
		expect(await refunds()).toMatchObject([{ id, cause: 'event_cancelled' }]);
		expect((await read('buyer-1', id)).status).toBe('refunded');
		expect((await refundAgain(url)).status).toBe(200);
		expect(await refunds()).toEqual([]);
		expect((await refundAgain(url)).status).toBe(400); // the money goes back once
	});
});

describe('the sample payment page', () => {
	it.each([
		['en', 'Sample payment', 'Approve'],
		['es', 'Pago de ejemplo', 'Aprobar']
	] as const)('shows the event and the total in %s', async (locale, title, approve) => {
		const { url, order } = await waiting('buyer-1', locale);
		const res = await fetch(url);
		const html = await res.text();
		expect(res.headers.get('cache-control')).toBe('no-store');
		expect(html).toContain(`<html lang="${locale}">`);
		for (const text of [title, approve, order.event!.name]) expect(html).toContain(text);
		expect(html).toContain(String(order.totalCents! / 100).split('.')[0]);
	});

	it('approve sends the buyer back, and the order is paid once', async () => {
		const { id, url } = await waiting('buyer-1');
		const back = await press(url, 'approve');
		expect(back.status).toBe(303);
		expect(back.headers.get('location')).toBe(`${RETURN.replace('{orderId}', id)}?payment=done`);
		// Coming back proves nothing: the order waits for the provider's word.
		expect((await read('buyer-1', id)).status).toBe('awaiting_payment');
		expect((await press(url, 'approve')).status).toBe(410);
		settleOrders();
		expect(await read('buyer-1', id)).toMatchObject({ status: 'paid', payment: null });
	});

	it('refuse says so and lets the buyer try again; the order still waits', async () => {
		const { id, url } = await waiting('buyer-1', 'en');
		const refused = await press(url, 'refuse');
		expect(refused.status).toBe(200);
		expect(await refused.text()).toContain('role="alert"');
		settleOrders();
		expect((await read('buyer-1', id)).status).toBe('awaiting_payment');
		expect((await press(url, 'approve')).status).toBe(303);
	});

	it('the bank’s step comes before the payment', async () => {
		const { id, url } = await waiting('buyer-1', 'en');
		const bank = await press(url, 'bank');
		expect(await bank.text()).toContain('Confirm');
		settleOrders();
		expect((await read('buyer-1', id)).status).toBe('awaiting_payment');
	});

	it('leaving is a plain link to the order, with no claim of payment', async () => {
		const { id, url } = await waiting('buyer-1');
		expect(await (await fetch(url)).text()).toContain(`href="${RETURN.replace('{orderId}', id)}"`);
	});

	it('answers 404 for an unknown payment and 400 for an unknown action', async () => {
		const { url } = await waiting('buyer-1');
		expect((await fetch(`${page.origin}/pay/${crypto.randomUUID()}`)).status).toBe(404);
		expect((await press(url, 'steal')).status).toBe(400);
	});
});
