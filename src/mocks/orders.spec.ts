import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Order, OrderQuote } from '#lib/api/schemas.js';
import { BUSINESS_ID } from './fixtures.js';
import { GATEWAY } from './handlers.js';
import { resetHolds } from './holds.js';
import { mockGateway } from './node.js';
import { resetNotifier } from './notifier.js';
import { resetOrders, settleOrders } from './orders.js';
import {
	createReferral,
	discountOn,
	patchReferral,
	redeemedOn,
	referralResults,
	resetReferrals,
	sampleReferral
} from './referrals.js';
import { MIXED_EVENT_ID, resetAvailability } from './venues.js';

// Orders priced with a referral code (C18, F5 slice c): the same rules ticketmesh's orders
// follow, so its tests copy the table below.
beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
// Holds take seats on events laid out in blocks, so the codes go on the mixed event.
const twenty = { code: 'SPEC-TWENTY', label: 'Spec radio' };
const plain = { code: 'SPEC-PLAIN', label: 'Spec channel' };
beforeEach(() => {
	for (const [{ code, label }, discount] of [
		[twenty, { kind: 'percent', percent: 20 }],
		[plain, null]
	] as const)
		expect(
			createReferral(MIXED_EVENT_ID, { code, label, discount, maxTickets: null }, BUSINESS_ID).ok
		).toBe(true);
});
afterEach(() => {
	resetHolds();
	resetOrders({ settleMs: null });
	resetNotifier();
	resetAvailability();
	resetReferrals();
});
afterAll(() => mockGateway.close());

async function call(path: string, buyer: string, body: unknown, key?: string) {
	const res = await fetch(`${GATEWAY}${path}`, {
		method: 'POST',
		headers: {
			'content-type': 'application/json',
			authorization: `Bearer ${buyer}`,
			...(key ? { 'idempotency-key': key } : {})
		},
		body: JSON.stringify(body)
	});
	return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

let keys = 0;
/** A hold on two seats of the mixed event; its subtotal is the hold's total. */
let subtotal = 0;
async function holdTwo(buyer: string) {
	const hold = await call(
		'/v1/inventory/holds',
		buyer,
		{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2', 'platea-B-5'] },
		`spec-hold-${++keys}`
	);
	expect(hold.status, JSON.stringify(hold.body)).toBe(201);
	subtotal = hold.body.totalCents as number;
	return hold.body.holdId as string;
}
const fifth = () => Math.floor((subtotal * 20 + 50) / 100);
const quote = async (buyer: string, holdId: string, referralCode?: string) =>
	(await call('/v1/orders/quote', buyer, { holdId, referralCode })).body as unknown as OrderQuote;
const order = (buyer: string, body: Record<string, unknown>) =>
	call('/v1/orders', buyer, body, `spec-order-${++keys}`);
const setDiscount = (patch: Parameters<typeof patchReferral>[2]) =>
	expect(patchReferral(MIXED_EVENT_ID, twenty.code, patch, BUSINESS_ID).ok).toBe(true);

describe('the discount on an order (decision 5)', () => {
	it.each([
		['20% of 50.00', [2500, 2500], { kind: 'percent', percent: 20 }, 1000],
		['15% of 0.33 rounds half up', [33], { kind: 'percent', percent: 15 }, 5],
		['15% of 0.30 is exactly 0.045, half up to 0.05', [30], { kind: 'percent', percent: 15 }, 5],
		['15% of 0.29 rounds down', [29], { kind: 'percent', percent: 15 }, 4],
		['100% is the whole order', [2500, 1000], { kind: 'percent', percent: 100 }, 3500],
		['5.00 off each of two tickets', [2500, 2500], { kind: 'fixed', amountCents: 500 }, 1000],
		['a fixed amount never goes below 0', [2500, 300], { kind: 'fixed', amountCents: 500 }, 800],
		['no discount', [2500], null, 0]
	] as const)('%s', (_, prices, discount, expected) => {
		expect(discountOn([...prices], discount)).toBe(expected);
	});
});

describe('POST /v1/orders/quote (C18)', () => {
	it('prices the hold with the code, reserving nothing', async () => {
		const holdId = await holdTwo('buyer-q');
		expect(await quote('buyer-q', holdId, twenty.code)).toEqual({
			holdId,
			subtotalCents: subtotal,
			discountCents: fifth(),
			totalCents: subtotal - fifth(),
			currency: 'USD',
			referral: { code: twenty.code, label: twenty.label, capReached: false }
		});
		expect(redeemedOn(twenty.code)).toBe(0);
	});

	it('ignores a code that is unknown, off, or not for this event', async () => {
		const holdId = await holdTwo('buyer-q');
		setDiscount({ active: false });
		for (const code of ['NOPE-123', twenty.code, sampleReferral.code, undefined])
			expect(await quote('buyer-q', holdId, code)).toMatchObject({
				discountCents: 0,
				totalCents: subtotal,
				referral: null
			});
	});

	it('names a code with no discount, so the order is still attributed', async () => {
		const holdId = await holdTwo('buyer-q');
		expect(await quote('buyer-q', holdId, plain.code)).toMatchObject({
			discountCents: 0,
			referral: { code: plain.code, capReached: false }
		});
	});

	it("answers someone else's hold as not found", async () => {
		const holdId = await holdTwo('buyer-q');
		const res = await call('/v1/orders/quote', 'buyer-other', { holdId });
		expect(res.status).toBe(404);
	});
});

describe('POST /v1/orders with a code (C18)', () => {
	it('freezes the price on the order and reserves the tickets against the cap', async () => {
		const holdId = await holdTwo('buyer-o');
		const placed = await order('buyer-o', {
			holdId,
			paymentToken: 'tok_ok',
			referralCode: twenty.code,
			expectedTotalCents: subtotal - fifth()
		});
		expect(placed.status).toBe(201);
		expect(placed.body).toMatchObject({
			status: 'awaiting_payment',
			subtotalCents: subtotal,
			discountCents: fifth(),
			totalCents: subtotal - fifth(),
			referral: { code: twenty.code, label: twenty.label }
		});
		expect(redeemedOn(twenty.code)).toBe(2);
		settleOrders();
		expect(redeemedOn(twenty.code)).toBe(2);
	});

	it('refuses a total the buyer was not shown with 409 price_changed and the new quote', async () => {
		const holdId = await holdTwo('buyer-o');
		setDiscount({ active: false });
		const placed = await order('buyer-o', {
			holdId,
			paymentToken: 'tok_ok',
			referralCode: twenty.code,
			expectedTotalCents: subtotal - fifth()
		});
		expect(placed.status).toBe(409);
		expect(placed.body.error).toMatchObject({
			code: 'price_changed',
			details: { totalCents: subtotal, discountCents: 0, referral: null }
		});
	});

	it('gives no discount when the tickets do not all fit under the cap', async () => {
		setDiscount({ maxTickets: 1 });
		const holdId = await holdTwo('buyer-o');
		expect(await quote('buyer-o', holdId, twenty.code)).toMatchObject({
			discountCents: 0,
			totalCents: subtotal,
			referral: { capReached: true }
		});
	});

	it('gives the tickets back to the cap when the card is declined', async () => {
		setDiscount({ maxTickets: 2 });
		const holdId = await holdTwo('buyer-o');
		await order('buyer-o', {
			holdId,
			paymentToken: 'tok_declined',
			referralCode: twenty.code
		});
		expect(redeemedOn(twenty.code)).toBe(2);
		expect(await quote('buyer-o', holdId, twenty.code)).toMatchObject({
			referral: { capReached: true }
		});
		settleOrders();
		expect(redeemedOn(twenty.code)).toBe(0);
		expect(await quote('buyer-o', holdId, twenty.code)).toMatchObject({
			discountCents: fifth(),
			referral: { capReached: false }
		});
	});

	it('pays a free order at once, with no card and no payment record (decision 6)', async () => {
		setDiscount({ discount: { kind: 'percent', percent: 100 } });
		const holdId = await holdTwo('buyer-f');
		const placed = await order('buyer-f', {
			holdId,
			referralCode: twenty.code,
			expectedTotalCents: 0
		});
		expect(placed.status).toBe(201);
		const paid = placed.body as unknown as Order;
		expect(paid).toMatchObject({ status: 'paid', totalCents: 0, paymentId: null });
		const again = await call('/v1/orders/quote', 'buyer-f', { holdId });
		expect(again.status).toBe(409);
	});

	it('still needs a card when the total is above 0', async () => {
		const holdId = await holdTwo('buyer-f');
		const placed = await order('buyer-f', { holdId, referralCode: twenty.code });
		expect(placed.status).toBe(422);
		expect(placed.body.error).toMatchObject({ code: 'payment_required' });
	});
});

describe('paid orders feed the results per code (C19)', () => {
	const row = (code: string) =>
		referralResults(MIXED_EVENT_ID, BUSINESS_ID)?.items.find((i) => i.code === code);

	it('counts a paid order once with its code, tickets and discount; never a declined one', async () => {
		// A declined card first, then another card on the same hold, as checkout allows.
		const holdId = await holdTwo('buyer-r');
		await order('buyer-r', { holdId, paymentToken: 'tok_declined', referralCode: twenty.code });
		settleOrders();
		expect(row(twenty.code)).toMatchObject({ paidOrders: 0, tickets: 0, discountCents: 0 });
		await order('buyer-r', {
			holdId,
			paymentToken: 'tok_ok',
			referralCode: twenty.code,
			expectedTotalCents: subtotal - fifth()
		});
		settleOrders();
		settleOrders();
		expect(row(twenty.code)).toMatchObject({ paidOrders: 1, tickets: 2, discountCents: fifth() });
	});

	it('counts an order whose code gives no discount, at 0', async () => {
		const holdId = await holdTwo('buyer-r');
		await order('buyer-r', { holdId, paymentToken: 'tok_ok', referralCode: plain.code });
		settleOrders();
		expect(row(plain.code)).toMatchObject({ paidOrders: 1, tickets: 2, discountCents: 0 });
	});
});
