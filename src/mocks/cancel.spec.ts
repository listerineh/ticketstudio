import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	AvailabilityDelta,
	CatalogEvent,
	EventRefunds,
	Notification
} from '#lib/api/schemas.js';
import { admin, resetAccounts } from './accounts.js';
import { subscribeAvailability } from './availability-feed.js';
import {
	DRAFT_EVENT_ID,
	auditLog,
	eventById,
	publicEvents,
	publishEvent,
	resetCatalog
} from './catalog.js';
import { BUSINESS_ID, mockJwt } from './fixtures.js';
import { GATEWAY } from './handlers.js';
import { getHold, placeHold, resetHolds } from './holds.js';
import { mockGateway } from './node.js';
import { resetNotifier, subscribe } from './notifier.js';
import { getOrder, placeOrderFromHold, resetOrders, settleOrders } from './orders.js';
import { createReferral, resetReferrals } from './referrals.js';
import { availabilityFor, background, mixedEvent } from './venues.js';

// Cancel with refunds in the mock (C23, C25; F6 slice c), by the rules agreed for ticketmesh.
let token: string;
beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
	resetOrders({ settleMs: null });
	const res = await fetch(`${GATEWAY}/v1/auth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(admin)
	});
	token = ((await res.json()) as { access_token: string }).access_token;
});
afterEach(() => {
	vi.useRealTimers();
	resetCatalog();
	resetOrders();
	resetHolds();
	resetNotifier();
	resetReferrals();
	resetAccounts();
});
afterAll(() => mockGateway.close());

const UNKNOWN = 'e0000000-0000-4000-8000-0000000000ff';
const get = (path: string, as: string | null = token) =>
	fetch(`${GATEWAY}${path}`, { headers: as ? { authorization: `Bearer ${as}` } : {} });
const post = (path: string, body: unknown, as = token) =>
	fetch(`${GATEWAY}${path}`, {
		method: 'POST',
		headers: { authorization: `Bearer ${as}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
const cancel = (id: string, reason: unknown = 'The artist is ill.', as = token) =>
	post(`/v1/admin/events/${id}/cancel`, { reason }, as);
const refunds = async (id = mixedEvent.id) =>
	(await (await get(`/v1/admin/events/${id}/refunds`)).json()) as EventRefunds;
const codeOf = async (res: Response) =>
	((await res.json()) as { error: { code: string } }).error.code;

function hold(buyer: string) {
	const placed = placeHold(
		mixedEvent,
		buyer,
		`hold-${buyer}`,
		{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 1 }] },
		background
	);
	if (placed.kind !== 'created') throw new Error(placed.kind);
	return placed.hold;
}
function order(buyer: string, paymentToken = 'tok_ok', referralCode?: string) {
	const placed = placeOrderFromHold(buyer, `pay-${buyer}`, {
		holdId: hold(buyer).holdId,
		paymentToken,
		referralCode
	});
	if (placed.kind !== 'created') throw new Error(placed.kind);
	return placed.order.orderId;
}
function heard(buyer: string) {
	const got: Notification[] = [];
	subscribe(buyer, (m) => {
		if (m.type === 'notification') got.push(m.notification);
	});
	return got;
}

describe('C23 in the mock: cancel an event', () => {
	it('is final: off every list, its public page says why, its open holds freed', async () => {
		const open = hold('buyer-1');
		const res = await cancel(mixedEvent.id, '  The artist is ill.  ');
		expect(res.status).toBe(200);
		expect(await res.json()).toMatchObject({
			status: 'cancelled',
			version: 2,
			cancellation: { at: expect.any(String), reason: 'The artist is ill.' }
		});
		expect(getHold(open.holdId, 'buyer-1')?.status).toBe('released');
		expect(publicEvents().map((e) => e.id)).not.toContain(mixedEvent.id);
		for (const path of [`/v1/events/${mixedEvent.id}`, `/v1/events/slug/${mixedEvent.slug}`]) {
			const read = await get(path, null);
			expect(read.status).toBe(200);
			expect(((await read.json()) as CatalogEvent).cancellation?.reason).toBe('The artist is ill.');
		}
		expect((await get(`/v1/inventory/events/${mixedEvent.id}/availability`, null)).status).toBe(
			404
		);
		const publish = publishEvent(mixedEvent.id, { userId: 'm', businessId: BUSINESS_ID });
		expect(publish).toMatchObject({ ok: false, status: 409 });
	});

	// The full e2e run of 2026-12-22: the cancel freed another buyer's hold, and the simulated
	// buyer then took a picked seat of an event nobody can buy any more, so the pick left its page.
	it('no simulated buyer takes a seat of an event off sale; its freed seats are heard free', async () => {
		const seats = Object.entries(availabilityFor(mixedEvent, { buyer: false }).seats);
		const free = seats.filter(([, state]) => state === 'available').map(([id]) => id);
		const last = free.at(-1)!;
		const placed = placeHold(
			mixedEvent,
			'b1',
			'hold-last-seat',
			{ eventId: mixedEvent.id, seatIds: [last] },
			background
		);
		expect(placed.kind).toBe('created');
		const heard: AvailabilityDelta[] = [];
		const stop = subscribeAvailability(mixedEvent.id, (delta) => heard.push(delta));
		await cancel(mixedEvent.id);
		stop();
		expect(heard.at(-1)?.seats[last]).toBe('available');

		const event = eventById(mixedEvent.id)!;
		vi.useFakeTimers({ toFake: ['Date'] });
		for (let second = 0; second < seats.length; second++) {
			vi.setSystemTime(Date.now() + 1000);
			const now = availabilityFor(event).seats;
			for (const id of free) expect(now[id], `${id} at ${second} s`).toBe('available');
		}
	});

	it('cancelling again answers the same event: the first reason, one audit row', async () => {
		await cancel(mixedEvent.id, 'first');
		const again = await cancel(mixedEvent.id, 'second');
		expect(again.status).toBe(200);
		expect(await again.json()).toMatchObject({ version: 2, cancellation: { reason: 'first' } });
		expect(auditLog({ limit: 50, cursor: null })!.items).toEqual([
			expect.objectContaining({ action: 'event.cancelled', reason: 'first' })
		]);
	});

	it('takes an unpublished event, never a draft that was not on sale', async () => {
		const draft = await cancel(DRAFT_EVENT_ID);
		expect(draft.status).toBe(409);
		expect(await codeOf(draft)).toBe('event_not_cancellable');
		await post(`/v1/admin/events/${mixedEvent.id}/unpublish`, { reason: 'Off.' });
		expect((await cancel(mixedEvent.id)).status).toBe(200);
	});

	it('refuses a bad reason, an unknown event and anyone but an admin', async () => {
		for (const reason of ['   ', 'x'.repeat(501), null])
			expect((await cancel(mixedEvent.id, reason)).status).toBe(400);
		expect((await cancel(UNKNOWN)).status).toBe(404);
		const member = mockJwt('m', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		expect((await cancel(mixedEvent.id, 'x', member)).status).toBe(403);
		const path = `/v1/admin/events/${mixedEvent.id}/refunds`;
		expect((await get(path, member)).status).toBe(403);
		expect((await get(path, null)).status).toBe(401);
		expect((await get('/v1/admin/events/nope/refunds')).status).toBe(400);
		expect(auditLog({ limit: 50, cursor: null })!.items).toEqual([]);
	});
});

describe('C23 and C25 in the mock: the refunds', () => {
	it('refunds each paid order once, counts them, and tells the buyer why', async () => {
		const got = heard('buyer-1');
		const paid = order('buyer-1');
		const declined = order('buyer-2', 'tok_declined');
		settleOrders();
		expect(await refunds()).toEqual({ orders: 1, refunded: 0, inProgress: 0 });

		await cancel(mixedEvent.id);
		expect(getOrder(paid, 'buyer-1')?.status).toBe('refunding');
		expect(await refunds()).toEqual({ orders: 1, refunded: 0, inProgress: 1 });
		settleOrders();
		await cancel(mixedEvent.id);
		settleOrders();

		const refund = { cause: 'event_cancelled', message: 'The artist is ill.' };
		expect(getOrder(paid, 'buyer-1')).toMatchObject({ status: 'refunded', refund });
		expect(getOrder(declined, 'buyer-2')?.status).toBe('cancelled');
		expect(await refunds()).toEqual({ orders: 1, refunded: 1, inProgress: 0 });
		expect(got.map((n) => n.kind)).toEqual(['paid', 'refunded']);
		expect(got[1].refund).toEqual(refund);
	});

	it('refunds an order whose payment lands after the cancel', async () => {
		const got = heard('buyer-1');
		const late = order('buyer-1');
		await cancel(mixedEvent.id);
		expect(getOrder(late, 'buyer-1')?.status).toBe('awaiting_payment');
		settleOrders();
		expect(getOrder(late, 'buyer-1')).toMatchObject({
			status: 'refunded',
			paymentId: expect.any(String),
			refund: { cause: 'event_cancelled' }
		});
		expect(got.map((n) => n.kind)).toEqual(['refunded']);
	});

	it('a free order is refunded at once: no money to wait for', async () => {
		const made = createReferral(
			mixedEvent.id,
			{
				code: 'FREE-ALL',
				label: 'Free',
				discount: { kind: 'percent', percent: 100 },
				maxTickets: null
			},
			BUSINESS_ID
		);
		expect(made.ok).toBe(true);
		const free = order('buyer-1', 'tok_ok', 'FREE-ALL');
		expect(getOrder(free, 'buyer-1')).toMatchObject({ status: 'paid', totalCents: 0 });
		await cancel(mixedEvent.id);
		expect(getOrder(free, 'buyer-1')).toMatchObject({ status: 'refunded', paymentId: null });
	});

	it('an event with no orders, known or not, counts zero', async () => {
		expect(await refunds(UNKNOWN)).toEqual({ orders: 0, refunded: 0, inProgress: 0 });
	});
});
