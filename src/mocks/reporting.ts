/**
 * `reporting` in the mocked gateway (C26, F6 slice d), by the rules agreed for ticketmesh's
 * service: it only listens. orders.ts tells it what ticketmesh's messages say (an order paid, a
 * refund asked for, a refund done, a payment refused) and every number is counted from that log.
 *
 * - A sale counts on the day it was paid and a refund on the day it was made, in Ecuador's time
 *   zone. A refund counts only when its sale does, whichever came first.
 * - A refund is a problem after 10 minutes, or at once when it failed, until it is made again (F7
 *   slice c). Every refused card counts, also those tried again on one order. A dead letter leaves the list when an admin retries
 *   it; one that can never be applied comes back as a new one, tried once more.
 *
 * Two dead letters are seeded, one that a retry fixes and one that it does not, as nothing in the
 * mock can fail that way by itself.
 */
import { blocksOf, seatsOf } from '#lib/api/layout.js';
import {
	type DeadLetterProblem,
	type EventSales,
	FAILED_PAYMENT_DAYS,
	type Order,
	type ProblemPage,
	REFUND_LATE_MINUTES,
	REPORT_TIME_ZONE,
	type ReportProblem,
	type RetryAuditEntry,
	type RetryAuditPage,
	type RevenueBy,
	type RevenueReport
} from '#lib/api/schemas.js';
import { adminEvent, eventById, paged, wasPublished } from './catalog.js';
import { MIXED_EVENT_ID } from './sample-events.js';

type Seen = { order: Order; at: string };
type FailureReason = 'declined' | 'invalid_token';
type RefundCause = 'hold_lapsed' | 'event_cancelled';

/** By order id: each message is applied once, however often it arrives. */
const paid = new Map<string, Seen>();
const refundsAsked = new Map<string, Seen & { cause: RefundCause }>();
const refunded = new Map<string, Seen>();
const failed = new Map<string, { at: string; reason: FailureReason }>();
/** Orders whose refund came back to us and nobody has made again. */
const refundsFailed = new Set<string>();

interface MockLetter {
	problem: DeadLetterProblem;
	/** No retry can apply it. */
	poison: boolean;
	retried: boolean;
}
const letters = new Map<string, MockLetter>();
const retries: RetryAuditEntry[] = [];

export const DEAD_LETTER_ID = 'f0000000-0000-4000-8000-000000000001';
export const POISON_LETTER_ID = 'f0000000-0000-4000-8000-000000000002';

export function resetReporting() {
	for (const log of [paid, refundsAsked, refunded, failed, refundsFailed, letters]) log.clear();
	retries.length = 0;
	addDeadLetter({
		id: DEAD_LETTER_ID,
		at: '2026-12-20T15:00:00Z',
		subject: 'orders.refund.requested',
		consumer: 'payments-refunds',
		error: 'provider unavailable (sample data)',
		orderId: 'd0000000-0000-4000-8000-0000000000d1',
		eventId: MIXED_EVENT_ID
	});
	addDeadLetter(
		{
			id: POISON_LETTER_ID,
			at: '2026-12-19T15:00:00Z',
			subject: 'orders.order.paid',
			consumer: 'notifier',
			error: 'contract violation: data.totalCents is missing (sample data)',
			orderId: null,
			eventId: null
		},
		{ poison: true }
	);
}

/** A message a consumer gave up on, as the `DLQ` stream would show it. */
function addDeadLetter(
	letter: Omit<DeadLetterProblem, 'kind' | 'retries'> & { retries?: number },
	{ poison = false } = {}
) {
	letters.set(letter.id, {
		problem: { retries: 0, ...letter, kind: 'dead_letter' },
		poison,
		retried: false
	});
}

const once = <T>(log: Map<string, T>, id: string, entry: T) => {
	if (!log.has(id)) log.set(id, entry);
};
const now = () => new Date().toISOString();

/** `orders.order.paid`. */
export const orderPaid = (order: Order) => once(paid, order.orderId, { order, at: now() });
/** `orders.refund.requested`. */
export const refundAsked = (order: Order, cause: RefundCause) =>
	once(refundsAsked, order.orderId, { order, at: now(), cause });
/** `orders.order.refunded`. */
export const orderRefunded = (order: Order) => once(refunded, order.orderId, { order, at: now() });
/** `payments.payment.failed`, by its order; `payments.payment.attempt_refused`, by its own id. */
export const paymentFailed = (id: string, reason: FailureReason) =>
	once(failed, id, { at: now(), reason });
/** `payments.payment.refund_failed`. */
export const refundFailed = (orderId: string) => refundsFailed.add(orderId);
/** `payments.payment.refunded` after a failure: true when there was one. */
export const refundMadeAgain = (orderId: string) => refundsFailed.delete(orderId);

const localDay = new Intl.DateTimeFormat('en-CA', {
	timeZone: REPORT_TIME_ZONE,
	year: 'numeric',
	month: '2-digit',
	day: '2-digit'
});
/** The date in Ecuador, YYYY-MM-DD. */
export const dayOf = (at: string | Date) => localDay.format(new Date(at));

/** When the oldest message was sent. */
function countedSince(): string | null {
	const times = [paid, refundsAsked, refunded, failed].flatMap((log) =>
		[...log.values()].map((m) => m.at)
	);
	return times.length ? times.reduce((a, b) => (a < b ? a : b)) : null;
}

const ticketsOf = (o: Order) => o.seatIds.length + o.zones.reduce((n, z) => n + z.quantity, 0);
const totalOf = (o: Order) => o.totalCents ?? 0;
/** Refunds of orders that were paid: the only ones the money counts. */
const refundsOfSales = () => [...refunded.values()].filter((r) => paid.has(r.order.orderId));

const noRevenue = () => ({
	orders: 0,
	tickets: 0,
	paidCents: 0,
	refundedOrders: 0,
	refundedCents: 0,
	revenueCents: 0
});
type Amounts = ReturnType<typeof noRevenue>;

function addSale(to: Amounts, o: Order) {
	to.orders += 1;
	to.tickets += ticketsOf(o);
	to.paidCents += totalOf(o);
	to.revenueCents += totalOf(o);
}
function addRefund(to: Amounts, o: Order) {
	to.refundedOrders += 1;
	to.refundedCents += totalOf(o);
	to.revenueCents -= totalOf(o);
}

/** `GET /v1/admin/reports/revenue`; the caller checked the dates. */
export function revenue(from: string, to: string, by: RevenueBy): RevenueReport {
	const inRange = (m: Seen) => dayOf(m.at) >= from && dayOf(m.at) <= to;
	/** By currency, then by day or business (`''` for an unknown one). */
	const groups = new Map<string, { total: Amounts; rows: Map<string, Amounts> }>();
	const count = (m: Seen, add: typeof addSale) => {
		const currency = m.order.currency ?? 'USD';
		const group = groups.get(currency) ?? { total: noRevenue(), rows: new Map() };
		groups.set(currency, group);
		const key = by === 'day' ? dayOf(m.at) : (adminEvent(m.order.eventId)?.businessId ?? '');
		const row = group.rows.get(key) ?? noRevenue();
		group.rows.set(key, row);
		add(group.total, m.order);
		add(row, m.order);
	};
	for (const m of [...paid.values()].filter(inRange)) count(m, addSale);
	for (const m of refundsOfSales().filter(inRange)) count(m, addRefund);

	const head = { from, to, timeZone: REPORT_TIME_ZONE, countedSince: countedSince() } as const;
	const sorted = [...groups].sort(([a], [b]) => a.localeCompare(b));
	if (by === 'day')
		return {
			by,
			...head,
			currencies: sorted.map(([currency, { total, rows }]) => ({
				currency,
				total,
				rows: [...rows]
					.sort(([a], [b]) => a.localeCompare(b))
					.map(([day, amounts]) => ({ day, ...amounts }))
			}))
		};
	return {
		by,
		...head,
		currencies: sorted.map(([currency, { total, rows }]) => ({
			currency,
			total,
			rows: [...rows]
				.sort(([a, x], [b, y]) => y.revenueCents - x.revenueCents || a.localeCompare(b))
				.map(([id, amounts]) => ({ businessId: id || null, ...amounts }))
		}))
	};
}

/** `GET /v1/business/events/{id}/sales`; undefined is the 404. */
export function eventSales(eventId: string, businessId: string): EventSales | undefined {
	const event = eventById(eventId);
	if (!event || adminEvent(eventId)?.businessId !== businessId || !wasPublished(eventId))
		return undefined;
	const mine = [...paid.values()].map((m) => m.order).filter((o) => o.eventId === eventId);
	const kept = mine.filter((o) => !refunded.has(o.orderId));
	const back = mine.filter((o) => refunded.has(o.orderId));

	const blocks = blocksOf(event.seatMap).map((block) => {
		const seats = block.kind === 'seated' ? new Set(seatsOf(block).map((s) => s.id)) : null;
		const sold = kept.reduce(
			(n, o) =>
				n +
				(seats
					? o.seatIds.filter((id) => seats.has(id)).length
					: o.zones.reduce((k, z) => k + (z.zoneId === block.id ? z.quantity : 0), 0)),
			0
		);
		return {
			id: block.id,
			kind: block.kind,
			priceCents: block.priceCents,
			capacity: block.kind === 'standing' ? block.capacity : seats!.size,
			sold,
			revenueCents: sold * block.priceCents
		};
	});
	const sum = (of: (b: (typeof blocks)[number]) => number) => blocks.reduce((n, b) => n + of(b), 0);
	const grossCents = sum((b) => b.revenueCents);
	const revenueCents = kept.reduce((n, o) => n + totalOf(o), 0);
	return {
		eventId,
		currency: event.currency,
		countedSince: countedSince(),
		blocks,
		total: {
			capacity: sum((b) => b.capacity),
			sold: sum((b) => b.sold),
			grossCents,
			discountCents: grossCents - revenueCents,
			revenueCents
		},
		refunded: {
			tickets: back.reduce((n, o) => n + ticketsOf(o), 0),
			amountCents: back.reduce((n, o) => n + totalOf(o), 0)
		}
	};
}

function failedPayments(): ProblemPage['failedPayments'] {
	const today = Date.now();
	const to = dayOf(new Date(today));
	const from = dayOf(new Date(today - (FAILED_PAYMENT_DAYS - 1) * 24 * 3600_000));
	const counts = new Map<string, { day: string; reason: FailureReason; count: number }>();
	for (const { at, reason } of failed.values()) {
		const day = dayOf(at);
		if (day < from || day > to) continue;
		const row = counts.get(`${day} ${reason}`) ?? { day, reason, count: 0 };
		row.count += 1;
		counts.set(`${day} ${reason}`, row);
	}
	const rows = [...counts.values()].sort(
		(a, b) => b.day.localeCompare(a.day) || a.reason.localeCompare(b.reason)
	);
	return { from, to, rows };
}

/** `GET /v1/admin/reports/problems`; `null` for a cursor that does not read (400). */
export function problems(limit: number, cursor: string | null): ProblemPage | null {
	const late = Date.now() - REFUND_LATE_MINUTES * 60_000;
	const items: ReportProblem[] = [
		...[...refundsAsked.values()]
			.filter(
				({ order: { orderId }, at }) =>
					refundsFailed.has(orderId) || (!refunded.has(orderId) && Date.parse(at) <= late)
			)
			.map(({ order, at, cause }) => ({
				kind: 'refund_unfinished' as const,
				id: order.orderId,
				at,
				orderId: order.orderId,
				eventId: order.eventId,
				amountCents: totalOf(order),
				currency: order.currency ?? 'USD',
				cause
			})),
		...[...letters.values()].filter((l) => !l.retried).map((l) => l.problem)
	];
	const page = paged(items, (p) => [p.at, p.id], limit, cursor);
	return page && { failedPayments: failedPayments(), ...page };
}

export type RetryResult =
	| { ok: true; entry: RetryAuditEntry }
	| { ok: false; code: 'not_found' | 'already_retried' | 'not_retryable' };

/** `POST /v1/admin/reports/problems/{id}/retry`: the message again, and its audit row with it. */
export function retryProblem(
	id: string,
	actor: { id: string; email: string },
	reason: string
): RetryResult {
	const letter = letters.get(id);
	if (!letter) return { ok: false, code: refundsAsked.has(id) ? 'not_retryable' : 'not_found' };
	if (letter.retried) return { ok: false, code: 'already_retried' };
	letter.retried = true;
	const { subject, consumer, orderId, eventId } = letter.problem;
	const entry: RetryAuditEntry = {
		id: crypto.randomUUID(),
		at: now(),
		actor,
		action: 'message.retried',
		target: { kind: 'message', id, subject, consumer, orderId, eventId },
		reason
	};
	retries.push(entry);
	if (letter.poison)
		addDeadLetter(
			{
				...letter.problem,
				id: crypto.randomUUID(),
				at: now(),
				retries: letter.problem.retries + 1
			},
			{ poison: true }
		);
	return { ok: true, entry };
}

/** `GET /v1/admin/audit/retries`. */
export const retryLog = (limit: number, cursor: string | null): RetryAuditPage | null =>
	paged([...retries], (r) => [r.at, r.id], limit, cursor);

resetReporting();
