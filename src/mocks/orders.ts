/**
 * Orders from a hold (C5) in the mocked gateway, with the semantics agreed for ticketmesh's
 * orders: the order takes the buyer's own hold (someone else's or an unknown one is not found;
 * one no longer held is a 409; one already paying is a 409), replays per buyer and key, and
 * settles a moment later by the sample card: approved pays and sells the seats; declined
 * cancels the order and leaves the hold to the buyer, who may try another card; unstable
 * fails on its first attempts, then pays (later). Each outcome reaches the buyer's sockets.
 *
 * Prices (C18, F5 slice c): a referral code remembered for the event discounts the order by
 * `referrals.ts`'s rules; the order is refused with 409 `price_changed` and the new quote when its
 * `expectedTotalCents` differs; a total of 0 needs no card and is paid at once; a cancelled or
 * expired order gives its discounted tickets back to the code's cap.
 *
 * Each order keeps its event as it was when placed (F6 b5a), as ticketmesh's orders read it from
 * catalog: an event unpublished later is still named on its orders.
 *
 * A cancelled event refunds its paid orders (C23, F6 slice c): each goes `refunding`, then
 * `refunded` a moment later, and the buyer hears it once, with the admin's reason. An order paid
 * while the event is being cancelled is refunded too; a free one has no money to wait for.
 *
 * Every outcome is told to `reporting.ts` (C26, F6 slice d), as ticketmesh's messages do.
 */
import type {
	EventRefunds,
	Hold,
	Notification,
	Order,
	OrderFromHold,
	OrderQuote,
	OrderQuoteInput
} from '#lib/api/schemas.js';
import { cancellationOf, publicEvent } from './catalog.js';
import { confirmHold, getHold } from './holds.js';
import { publish } from './notifier.js';
import {
	countPaidOrder,
	discountOn,
	redeemReferral,
	referralTerms,
	releaseRedemption
} from './referrals.js';
import {
	orderPaid,
	orderRefunded,
	paymentFailed,
	refundAsked,
	resetReporting
} from './reporting.js';

interface MockOrder {
	order: Order;
	buyerId: string;
	key: string;
	request: string;
	paymentToken: string | undefined;
	timer?: ReturnType<typeof setTimeout>;
}

const orders = new Map<string, MockOrder>();
/** How long a payment takes; `null` settles only on `settleOrders()` (unit tests). */
let settleMs: number | null = 300;

export function resetOrders(options: { settleMs?: number | null } = {}) {
	for (const o of orders.values()) clearTimeout(o.timer);
	orders.clear();
	resetReporting();
	settleMs = options.settleMs === undefined ? 300 : options.settleMs;
}

type HoldProblem = { kind: 'hold_not_found' | 'hold_expired' | 'hold_not_active' };

export type OrderResult =
	| { kind: 'created' | 'replayed'; order: Order }
	| HoldProblem
	| { kind: 'order_in_progress' | 'key_reused' | 'payment_required' }
	| { kind: 'price_changed'; quote: OrderQuote };

/** The buyer's hold, if it can still be priced and paid. */
function heldBy(buyerId: string, holdId: string): Hold | HoldProblem {
	const hold = getHold(holdId, buyerId);
	if (!hold) return { kind: 'hold_not_found' };
	if (hold.status === 'expired') return { kind: 'hold_expired' };
	if (hold.status !== 'held') return { kind: 'hold_not_active' };
	return hold;
}

/** Each ticket's price in a hold: its seats, then each standing place. */
const ticketPrices = (hold: Hold) => [
	...hold.seats.map((s) => s.priceCents),
	...hold.zones.flatMap((z) => Array<number>(z.quantity).fill(z.priceCents))
];

/** The price of an order from this hold with this code, by the same rules as the order. */
function priceOf(hold: Hold, code: string | undefined): OrderQuote {
	const prices = ticketPrices(hold);
	const terms = referralTerms(code, hold.eventId, prices.length);
	const subtotalCents = prices.reduce((sum, p) => sum + p, 0);
	const discountCents = discountOn(prices, terms?.discount ?? null);
	return {
		holdId: hold.holdId,
		subtotalCents,
		discountCents,
		totalCents: subtotalCents - discountCents,
		currency: hold.currency,
		referral: terms && { code: terms.code, label: terms.label, capReached: terms.capReached }
	};
}

/** `POST /v1/orders/quote` (C18): what an order would cost now, reserving nothing. */
export function quoteOrder(
	buyerId: string,
	body: OrderQuoteInput
): { kind: 'quote'; quote: OrderQuote } | HoldProblem {
	const hold = heldBy(buyerId, body.holdId);
	return 'kind' in hold ? hold : { kind: 'quote', quote: priceOf(hold, body.referralCode) };
}

export function placeOrderFromHold(buyerId: string, key: string, body: OrderFromHold): OrderResult {
	const request = JSON.stringify([
		body.holdId,
		body.paymentToken,
		body.referralCode,
		body.expectedTotalCents
	]);
	const previous = [...orders.values()].find((o) => o.buyerId === buyerId && o.key === key);
	if (previous) {
		return previous.request === request
			? { kind: 'replayed', order: previous.order }
			: { kind: 'key_reused' };
	}

	const hold = heldBy(buyerId, body.holdId);
	if ('kind' in hold) return hold;
	const paying = [...orders.values()].some(
		(o) => o.order.holdId === hold.holdId && o.order.status === 'awaiting_payment'
	);
	if (paying) return { kind: 'order_in_progress' };

	const quote = priceOf(hold, body.referralCode);
	if (body.expectedTotalCents !== undefined && body.expectedTotalCents !== quote.totalCents)
		return { kind: 'price_changed', quote };
	if (quote.totalCents > 0 && !body.paymentToken) return { kind: 'payment_required' };

	const mock: MockOrder = {
		order: orderFor(hold, quote),
		buyerId,
		key,
		request,
		paymentToken: body.paymentToken
	};
	orders.set(mock.order.orderId, mock);
	if (quote.referral && quote.discountCents > 0)
		redeemReferral(mock.order.orderId, quote.referral.code, ticketPrices(hold).length);
	if (quote.totalCents === 0) {
		// A free order skips the card: the hold is confirmed now (decision 6).
		settle(mock);
		return { kind: 'created', order: mock.order };
	}
	if (settleMs !== null) {
		const ms = body.paymentToken === 'tok_flaky' ? settleMs * 3 : settleMs;
		mock.timer = setTimeout(() => settle(mock), ms);
	}
	return { kind: 'created', order: mock.order };
}

function orderFor(hold: Hold, quote: OrderQuote): Order {
	return {
		orderId: crypto.randomUUID(),
		status: 'awaiting_payment',
		eventId: hold.eventId,
		seatIds: hold.seatIds,
		zones: hold.zones.map(({ zoneId, quantity }) => ({ zoneId, quantity })),
		holdId: hold.holdId,
		totalCents: quote.totalCents,
		subtotalCents: quote.subtotalCents,
		discountCents: quote.discountCents,
		// The code that brought the order, discount or not: slice d counts it.
		referral: quote.referral && { code: quote.referral.code, label: quote.referral.label },
		currency: hold.currency,
		holdExpiresAt: hold.expiresAt,
		rejectionReason: null,
		unavailableSeats: null,
		paymentId: null,
		cancellationReason: null,
		createdAt: new Date().toISOString(),
		event: snapshotOf(hold.eventId)
	};
}

/** The event as it is now, frozen on the order (b5a); null when catalog has no public read. */
function snapshotOf(eventId: string): Order['event'] {
	const e = publicEvent(eventId);
	if (!e) return null;
	return {
		name: e.name,
		startsAt: e.startsAt,
		venue: { name: e.venue.name, city: e.venue.city }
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

/** Settles every payment and every refund still pending, now. */
export function settleOrders() {
	for (const o of orders.values()) {
		settle(o);
		finishRefund(o);
	}
}

/** Orders' handling of `catalog.event.cancelled`: every paid order of the event goes back. */
export function refundEvent(eventId: string) {
	for (const o of orders.values())
		if (o.order.eventId === eventId && o.order.status === 'paid') startRefund(o);
}

/** `GET /v1/admin/events/{id}/refunds` (C23). */
export function eventRefunds(eventId: string): EventRefunds {
	const of = [...orders.values()].map((o) => o.order).filter((o) => o.eventId === eventId);
	const cancelled = (status: Order['status']) =>
		of.filter((o) => o.status === status && o.refund?.cause === 'event_cancelled').length;
	const refunded = cancelled('refunded');
	const inProgress = cancelled('refunding');
	const paid = of.filter((o) => o.status === 'paid').length;
	return { orders: paid + refunded + inProgress, refunded, inProgress };
}

function startRefund(o: MockOrder) {
	const refund = {
		cause: 'event_cancelled' as const,
		message: cancellationOf(o.order.eventId) ?? null
	};
	o.order = { ...o.order, status: 'refunding', refund };
	if (o.order.totalCents === 0) return finishRefund(o);
	refundAsked(o.order, refund.cause);
	if (settleMs !== null) o.timer = setTimeout(() => finishRefund(o), settleMs);
}

function finishRefund(o: MockOrder) {
	clearTimeout(o.timer);
	if (o.order.status !== 'refunding') return;
	o.order = { ...o.order, status: 'refunded' };
	orderRefunded(o.order);
	tell(o, 'refunded');
}

function settle(o: MockOrder) {
	clearTimeout(o.timer);
	const { order } = o;
	if (order.status !== 'awaiting_payment' || !order.holdId) return;
	const free = order.totalCents === 0;
	const approved = free || o.paymentToken === 'tok_ok' || o.paymentToken === 'tok_flaky';
	let kind: Notification['kind'];
	let reason: Notification['reason'];
	if (!approved) {
		// The hold stays the buyer's: another card may still pay for it.
		kind = 'cancelled';
		reason = o.paymentToken === 'tok_declined' ? 'declined' : 'invalid_token';
		o.order = { ...order, status: 'cancelled', cancellationReason: reason };
		paymentFailed(order.orderId, reason);
	} else if (confirmHold(order.holdId, o.buyerId)) {
		kind = 'paid';
		// A free order has no payment record.
		o.order = { ...order, status: 'paid', paymentId: free ? null : crypto.randomUUID() };
		orderPaid(o.order);
	} else if (cancellationOf(order.eventId) !== undefined) {
		// The cancel released the hold while the card was being charged: the money goes back.
		o.order = { ...order, paymentId: crypto.randomUUID() };
		releaseRedemption(order.orderId);
		startRefund(o);
		return;
	} else {
		// The hold lapsed while the card was being charged.
		kind = 'expired';
		o.order = { ...order, status: 'expired' };
	}
	if (o.order.status !== 'paid') releaseRedemption(order.orderId);
	// What ticketmesh's orders.order.paid carries for slice d: the code, its tickets, its discount.
	else if (order.referral)
		countPaidOrder(
			order.orderId,
			order.referral.code,
			order.seatIds.length + order.zones.reduce((n, z) => n + z.quantity, 0),
			order.discountCents ?? 0
		);
	tell(o, kind, reason);
}

/** What the notifier sends the buyer when an order reaches an outcome. */
function tell(o: MockOrder, kind: Notification['kind'], reason?: Notification['reason']) {
	const { order } = o;
	publish(o.buyerId, {
		id: crypto.randomUUID(),
		orderId: order.orderId,
		kind,
		at: new Date().toISOString(),
		eventId: order.eventId,
		seatIds: order.seatIds,
		totalCents: order.totalCents ?? 0,
		currency: order.currency ?? 'USD',
		...(order.paymentId ? { paymentId: order.paymentId } : {}),
		...(reason ? { reason } : {}),
		...(order.refund ? { refund: order.refund } : {})
	});
}
