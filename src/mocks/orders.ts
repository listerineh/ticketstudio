/**
 * Orders from a hold (C5) in the mocked gateway, with the semantics agreed for ticketmesh's
 * orders: the order takes the buyer's own hold (someone else's or an unknown one is not found;
 * one no longer held is a 409; one already paying is a 409), replays per buyer and key, and
 * settles a moment later by the sample card: approved pays and sells the seats; declined
 * cancels the order and leaves the hold to the buyer, who may try another card; unstable
 * fails on its first attempts, then pays (later). Each outcome reaches the buyer's sockets.
 */
import type { Hold, Notification, Order } from '#lib/api/schemas.js';
import { confirmHold, getHold } from './holds.js';
import { publish } from './notifier.js';

interface MockOrder {
	order: Order;
	buyerId: string;
	key: string;
	request: string;
	paymentToken: string;
	timer?: ReturnType<typeof setTimeout>;
}

const orders = new Map<string, MockOrder>();
/** How long a payment takes; `null` settles only on `settleOrders()` (unit tests). */
let settleMs: number | null = 300;

export function resetOrders(options: { settleMs?: number | null } = {}) {
	for (const o of orders.values()) clearTimeout(o.timer);
	orders.clear();
	settleMs = options.settleMs === undefined ? 300 : options.settleMs;
}

export type OrderResult =
	| { kind: 'created' | 'replayed'; order: Order }
	| { kind: 'hold_not_found' | 'hold_expired' | 'hold_not_active' }
	| { kind: 'order_in_progress' | 'key_reused' };

export function placeOrderFromHold(
	buyerId: string,
	key: string,
	body: { holdId: string; paymentToken: string }
): OrderResult {
	const request = `${body.holdId}|${body.paymentToken}`;
	const previous = [...orders.values()].find((o) => o.buyerId === buyerId && o.key === key);
	if (previous) {
		return previous.request === request
			? { kind: 'replayed', order: previous.order }
			: { kind: 'key_reused' };
	}

	const hold = getHold(body.holdId, buyerId);
	if (!hold) return { kind: 'hold_not_found' };
	if (hold.status === 'expired') return { kind: 'hold_expired' };
	if (hold.status !== 'held') return { kind: 'hold_not_active' };
	const paying = [...orders.values()].some(
		(o) => o.order.holdId === hold.holdId && o.order.status === 'awaiting_payment'
	);
	if (paying) return { kind: 'order_in_progress' };

	const mock: MockOrder = {
		order: orderFor(hold),
		buyerId,
		key,
		request,
		paymentToken: body.paymentToken
	};
	orders.set(mock.order.orderId, mock);
	if (settleMs !== null) {
		const ms = body.paymentToken === 'tok_flaky' ? settleMs * 3 : settleMs;
		mock.timer = setTimeout(() => settle(mock), ms);
	}
	return { kind: 'created', order: mock.order };
}

function orderFor(hold: Hold): Order {
	return {
		orderId: crypto.randomUUID(),
		status: 'awaiting_payment',
		eventId: hold.eventId,
		seatIds: hold.seatIds,
		zones: hold.zones.map(({ zoneId, quantity }) => ({ zoneId, quantity })),
		holdId: hold.holdId,
		totalCents: hold.totalCents,
		currency: hold.currency,
		holdExpiresAt: hold.expiresAt,
		rejectionReason: null,
		unavailableSeats: null,
		paymentId: null,
		cancellationReason: null,
		createdAt: new Date().toISOString()
	};
}

/** A buyer's own order; anyone else's reads as not found. */
export function getOrder(id: string, buyerId: string): Order | null {
	const o = orders.get(id);
	return o && o.buyerId === buyerId ? o.order : null;
}

/**
 * The cursor of `GET /v1/orders`, as ticketmesh will make it (e2): opaque to the client, here
 * the last order's creation time and id, so a page never repeats or skips an order that
 * arrived between pages. Base64url of `[createdAt, orderId]`.
 */
const cursorOf = (o: Order) =>
	Buffer.from(JSON.stringify([o.createdAt, o.orderId])).toString('base64url');

function readCursor(cursor: string): [string, string] | null {
	try {
		const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
		return Array.isArray(value) &&
			value.length === 2 &&
			value.every((v) => typeof v === 'string') &&
			!Number.isNaN(Date.parse(value[0]))
			? [value[0], value[1]]
			: null;
	} catch {
		return null;
	}
}

/** Newest first; orders made in the same millisecond by id, also descending. */
const newerFirst = (a: Order, b: Order) =>
	b.createdAt.localeCompare(a.createdAt) || b.orderId.localeCompare(a.orderId);

/**
 * A buyer's orders, newest first (C6, S7): `limit` of them after the cursor, and the next
 * page's cursor while more are left. Another buyer's never show. A cursor that does not read
 * is `null`, which the handler answers 400.
 */
export function listOrders(
	buyerId: string,
	limit: number,
	cursor: string | null
): { items: Order[]; nextCursor: string | null } | null {
	const after = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !after) return null;
	const mine = [...orders.values()]
		.filter((o) => o.buyerId === buyerId)
		.map((o) => o.order)
		.sort(newerFirst)
		.filter(
			(o) => !after || o.createdAt < after[0] || (o.createdAt === after[0] && o.orderId < after[1])
		);
	const items = mine.slice(0, limit);
	return { items, nextCursor: mine.length > limit ? cursorOf(items[items.length - 1]) : null };
}

/** Settles every payment still pending, now. */
export function settleOrders() {
	for (const o of orders.values()) settle(o);
}

function settle(o: MockOrder) {
	clearTimeout(o.timer);
	const { order } = o;
	if (order.status !== 'awaiting_payment' || !order.holdId) return;
	const approved = o.paymentToken === 'tok_ok' || o.paymentToken === 'tok_flaky';
	let kind: Notification['kind'];
	let reason: Notification['reason'];
	if (!approved) {
		// The hold stays the buyer's: another card may still pay for it.
		kind = 'cancelled';
		reason = o.paymentToken === 'tok_declined' ? 'declined' : 'invalid_token';
		o.order = { ...order, status: 'cancelled', cancellationReason: reason };
	} else if (confirmHold(order.holdId, o.buyerId)) {
		kind = 'paid';
		o.order = { ...order, status: 'paid', paymentId: crypto.randomUUID() };
	} else {
		// The hold lapsed while the card was being charged.
		kind = 'expired';
		o.order = { ...order, status: 'expired' };
	}
	publish(o.buyerId, {
		id: crypto.randomUUID(),
		orderId: order.orderId,
		kind,
		at: new Date().toISOString(),
		eventId: order.eventId,
		seatIds: order.seatIds,
		totalCents: order.totalCents ?? 0,
		currency: order.currency ?? 'USD',
		...(o.order.paymentId ? { paymentId: o.order.paymentId } : {}),
		...(reason ? { reason } : {})
	});
}
