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
 * An order may instead be paid on the provider's page (C27, F7 slice a; `payments.ts` serves it):
 * it waits with a link until the buyer approves there, or expires when its hold runs out. A hold
 * the buyer gives back does not end it, as on ticketmesh: an approval that lands after that is
 * refunded, as its saga does (`hold_lapsed`).
 *
 * A refund may wait at the provider or fail after it succeeded (F7 slice c), as the payment page was
 * asked. A failed one changes nothing for the buyer: Problems lists it until it is made again.
 *
 * Every outcome is told to `reporting.ts` (C26, F6 slice d), as ticketmesh's messages do.
 */
import {
	type EventRefunds,
	type Hold,
	type HostedCheckout,
	MIN_CHARGE_CENTS,
	type Notification,
	type Order,
	type OrderFromHold,
	type OrderListItem,
	type OrderQuote,
	type OrderQuoteInput,
	type OrderRefund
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
	refundFailed,
	refundMadeAgain,
	resetReporting
} from './reporting.js';

/** What the provider will do with a refund of this payment, when not simply make it. */
export type RefundCourse = 'waits' | 'fails';
/** How long it takes to do it, as in ticketmesh's `psp-sandbox`. */
const REFUND_COURSE_MS = 3000;

interface MockOrder {
	order: Order;
	buyerId: string;
	key: string;
	request: string;
	paymentToken: string | undefined;
	timer?: ReturnType<typeof setTimeout>;
	/** Paid on the provider's page: the session there, `open` once its link is out. */
	checkout?: HostedCheckout & {
		sessionId: string;
		open: boolean;
		approved: boolean;
		refunds?: RefundCourse;
		lapse?: ReturnType<typeof setTimeout>;
	};
}

const orders = new Map<string, MockOrder>();
/** How long a payment takes; `null` settles only on `settleOrders()` (unit tests). */
let settleMs: number | null = 300;
/** Where the payment page is served; its server says so when it starts. */
let paymentOrigin = 'http://localhost:4179';
export const setPaymentOrigin = (origin: string) => (paymentOrigin = origin);

export function resetOrders(options: { settleMs?: number | null } = {}) {
	for (const o of orders.values()) {
		clearTimeout(o.timer);
		clearTimeout(o.checkout?.lapse);
	}
	orders.clear();
	resetReporting();
	settleMs = options.settleMs === undefined ? 300 : options.settleMs;
}

type HoldProblem = { kind: 'hold_not_found' | 'hold_expired' | 'hold_not_active' };

export type OrderResult =
	| { kind: 'created' | 'replayed'; order: Order }
	| HoldProblem
	| { kind: 'key_reused' | 'payment_required' | 'amount_too_small' }
	| { kind: 'order_in_progress'; orderId: string }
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
		body.expectedTotalCents,
		Boolean(body.checkout)
	]);
	const previous = [...orders.values()].find((o) => o.buyerId === buyerId && o.key === key);
	if (previous) {
		return previous.request === request
			? { kind: 'replayed', order: view(previous) }
			: { kind: 'key_reused' };
	}

	const hold = heldBy(buyerId, body.holdId);
	if ('kind' in hold) return hold;
	const paying = [...orders.values()].find(
		(o) => o.order.holdId === hold.holdId && o.order.status === 'awaiting_payment'
	);
	if (paying) return { kind: 'order_in_progress', orderId: paying.order.orderId };

	const quote = priceOf(hold, body.referralCode);
	if (body.expectedTotalCents !== undefined && body.expectedTotalCents !== quote.totalCents)
		return { kind: 'price_changed', quote };
	if (quote.totalCents > 0 && !body.paymentToken && !body.checkout)
		return { kind: 'payment_required' };
	if (body.checkout && quote.totalCents > 0 && quote.totalCents < MIN_CHARGE_CENTS)
		return { kind: 'amount_too_small' };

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
		return { kind: 'created', order: view(mock) };
	}
	if (body.checkout) {
		// The link comes a moment after the order, as from ticketmesh's `payments`.
		const order = view(mock);
		openSession(mock, body.checkout);
		return { kind: 'created', order };
	}
	if (settleMs !== null) {
		const ms = body.paymentToken === 'tok_flaky' ? settleMs * 3 : settleMs;
		mock.timer = setTimeout(() => settle(mock), ms);
	}
	return { kind: 'created', order: view(mock) };
}

/** The order as its buyer reads it: with the way to pay while it waits for that (C27). */
function view(o: MockOrder): Order {
	const payment =
		o.checkout?.open && o.order.status === 'awaiting_payment' && o.order.holdExpiresAt
			? {
					url: `${paymentOrigin}/pay/${o.checkout.sessionId}`,
					expiresAt: o.order.holdExpiresAt
				}
			: null;
	return { ...o.order, payment };
}

function openSession(o: MockOrder, asked: HostedCheckout) {
	const checkout = { ...asked, sessionId: crypto.randomUUID(), open: false, approved: false };
	o.checkout = checkout;
	if (settleMs === null) {
		checkout.open = true;
		return;
	}
	o.timer = setTimeout(() => (checkout.open = true), settleMs / 3);
	// Its buyer hears that it expired with its hold, as ticketmesh's sweeper tells.
	const left = Date.parse(o.order.holdExpiresAt ?? '') - Date.now();
	o.checkout.lapse = setTimeout(() => lapse(o), left + 50);
	o.checkout.lapse.unref();
}

/**
 * An order waiting on the page ends when its hold runs out or its event leaves the site. Seats the
 * buyer gave back do not end it: ticketmesh's orders only look at the hold's expiry.
 */
function lapse(o: MockOrder) {
	const { order, checkout } = o;
	if (!checkout || checkout.approved || order.status !== 'awaiting_payment' || !order.holdId)
		return;
	if (getHold(order.holdId, o.buyerId)?.status === 'held') return;
	const onSale = publicEvent(order.eventId) && cancellationOf(order.eventId) === undefined;
	if (onSale && Date.parse(order.holdExpiresAt ?? '') > Date.now()) return;
	clearTimeout(checkout.lapse);
	o.order = { ...order, status: 'expired' };
	releaseRedemption(order.orderId);
	tell(o, 'expired');
}

export interface PaymentSession {
	locale: HostedCheckout['locale'];
	/** The order's page, with its id in place. */
	returnUrl: string;
	eventName: string;
	totalCents: number;
	currency: string;
	/** Whether it still takes a payment. */
	open: boolean;
}

const bySession = (id: string) => [...orders.values()].find((o) => o.checkout?.sessionId === id);

/** What the provider's page shows for a session; null for one that does not exist. */
export function paymentSession(id: string): PaymentSession | null {
	const o = bySession(id);
	if (!o?.checkout) return null;
	lapse(o);
	return {
		locale: o.checkout.locale,
		returnUrl: o.checkout.returnUrl.replace('{orderId}', o.order.orderId),
		eventName: o.order.event?.name ?? '',
		totalCents: o.order.totalCents ?? 0,
		currency: o.order.currency ?? 'USD',
		open: !o.checkout.approved && o.order.status === 'awaiting_payment'
	};
}

/** The card was refused on the page, which stays open. False when it is closed. */
export function refusePayment(id: string): boolean {
	if (!paymentSession(id)?.open) return false;
	paymentFailed(crypto.randomUUID(), 'declined');
	return true;
}

/** The refund that failed, made again at the provider. False when there is none to make. */
export function refundAgain(id: string): boolean {
	const o = bySession(id);
	return o !== undefined && refundMadeAgain(o.order.orderId);
}

/** The buyer approved on the page; the order hears it a moment later. False when it is closed. */
export function approvePayment(id: string, refunds?: RefundCourse): boolean {
	const o = bySession(id);
	if (!o?.checkout || !paymentSession(id)?.open) return false;
	o.checkout.approved = true;
	o.checkout.refunds = refunds;
	clearTimeout(o.checkout.lapse);
	if (settleMs !== null) o.timer = setTimeout(() => settle(o), settleMs);
	return true;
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
	if (!o || o.buyerId !== buyerId) return null;
	lapse(o);
	return view(o);
}

/**
 * The cursor of `GET /v1/orders`, as ticketmesh will make it (e2): opaque to the client, here
 * the last order's creation time and id, so a page never repeats or skips an order that
 * arrived between pages. Base64url of `[createdAt, orderId]`.
 */
const cursorOf = (o: OrderListItem) =>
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
const newerFirst = (a: OrderListItem, b: OrderListItem) =>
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
): { items: OrderListItem[]; nextCursor: string | null } | null {
	const after = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !after) return null;
	const mine = [...orders.values()]
		.filter((o) => o.buyerId === buyerId)
		.map((o): OrderListItem => {
			lapse(o);
			// Never the link: whoever has it can pay (C27).
			return { ...o.order, payable: view(o).payment !== null };
		})
		.sort(newerFirst)
		.filter(
			(o) => !after || o.createdAt < after[0] || (o.createdAt === after[0] && o.orderId < after[1])
		);
	const items = mine.slice(0, limit);
	return { items, nextCursor: mine.length > limit ? cursorOf(items[items.length - 1]) : null };
}

/** Settles every payment and every refund still pending, now; a refund's course takes one more. */
export function settleOrders() {
	for (const o of orders.values()) {
		settle(o);
		if (o.order.status === 'refunded') refundComesBack(o);
		else finishRefund(o);
	}
}

/**
 * Orders' handling of `catalog.event.cancelled`: every paid order of the event goes back, and the
 * ones waiting on the payment page end, so nobody pays for it (their holds are released by now).
 */
export function refundEvent(eventId: string) {
	for (const o of orders.values()) {
		if (o.order.eventId !== eventId) continue;
		if (o.order.status === 'paid') startRefund(o);
		else lapse(o);
	}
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

function startRefund(o: MockOrder, cause: OrderRefund['cause'] = 'event_cancelled') {
	const refund = {
		cause,
		message: cause === 'event_cancelled' ? (cancellationOf(o.order.eventId) ?? null) : null
	};
	o.order = { ...o.order, status: 'refunding', refund };
	if (o.order.totalCents === 0) return finishRefund(o);
	refundAsked(o.order, refund.cause);
	if (settleMs !== null) o.timer = setTimeout(() => finishRefund(o), settleMs);
}

function finishRefund(o: MockOrder) {
	clearTimeout(o.timer);
	if (o.order.status !== 'refunding') return;
	if (o.checkout?.refunds === 'waits') {
		o.checkout.refunds = undefined;
		if (settleMs !== null) o.timer = setTimeout(() => finishRefund(o), REFUND_COURSE_MS);
		return;
	}
	o.order = { ...o.order, status: 'refunded' };
	orderRefunded(o.order);
	tell(o, 'refunded');
	if (settleMs !== null) o.timer = setTimeout(() => refundComesBack(o), REFUND_COURSE_MS);
}

/** The bank sends a refund back after it succeeded: the order stays as the buyer was told. */
function refundComesBack(o: MockOrder) {
	clearTimeout(o.timer);
	if (o.checkout?.refunds !== 'fails') return;
	o.checkout.refunds = undefined;
	refundFailed(o.order.orderId);
}

function settle(o: MockOrder) {
	clearTimeout(o.timer);
	const { order } = o;
	if (order.status !== 'awaiting_payment' || !order.holdId) return;
	if (o.checkout && !o.checkout.approved) return; // still on the provider's page
	const free = order.totalCents === 0;
	const approved =
		free || o.checkout || o.paymentToken === 'tok_ok' || o.paymentToken === 'tok_flaky';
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
	} else if (o.checkout) {
		// Paid on the page as the hold ran out: the money goes back.
		o.order = { ...order, paymentId: crypto.randomUUID() };
		releaseRedemption(order.orderId);
		startRefund(o, 'hold_lapsed');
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
