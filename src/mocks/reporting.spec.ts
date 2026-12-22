import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
	BusinessAuditPage,
	EventSales,
	ProblemPage,
	RetryAuditEntry,
	RetryAuditPage,
	RevenueReport
} from '#lib/api/schemas.js';
import { admin, quietMember, resetAccounts } from './accounts.js';
import { DRAFT_EVENT_ID, resetCatalog } from './catalog.js';
import { BUSINESS_ID, sample } from './fixtures.js';
import { GATEWAY } from './handlers.js';
import { placeHold, resetHolds } from './holds.js';
import { mockGateway } from './node.js';
import { resetNotifier } from './notifier.js';
import { placeOrderFromHold, resetOrders, settleOrders } from './orders.js';
import { createReferral, resetReferrals } from './referrals.js';
import { DEAD_LETTER_ID, POISON_LETTER_ID, addDeadLetter, dayOf } from './reporting.js';
import { background, mixedEvent } from './venues.js';

// Reports in the mock (C24, C26; F6 slice d), by the rules agreed for ticketmesh's `reporting`.
let token: string;
let business: string;
const logIn = async (account: { email: string; password: string }) => {
	const res = await fetch(`${GATEWAY}/v1/auth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(account)
	});
	return ((await res.json()) as { access_token: string }).access_token;
};
beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
	resetOrders({ settleMs: null });
	token = await logIn(admin);
	business = await logIn(sample.organizer);
	vi.useFakeTimers({ toFake: ['Date'] });
	at('2026-12-22T17:00:00Z');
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

const at = (time: string) => vi.setSystemTime(new Date(time));
const get = (path: string, as: string | null = token) =>
	fetch(`${GATEWAY}${path}`, { headers: as ? { authorization: `Bearer ${as}` } : {} });
const read = async <T>(path: string, as = token) => (await (await get(path, as)).json()) as T;
const post = (path: string, body: unknown, as = token) =>
	fetch(`${GATEWAY}${path}`, {
		method: 'POST',
		headers: { authorization: `Bearer ${as}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});
const codeOf = async (res: Response) =>
	((await res.json()) as { error: { code: string } }).error.code;

const zone = mixedEvent.seatMap;
const standing = 'blocks' in zone ? zone.blocks.find((b) => b.kind === 'standing')! : undefined!;
const platea = 'blocks' in zone ? zone.blocks.find((b) => b.id === 'platea')! : undefined!;

let n = 0;
function buy(
	seatIds: string[],
	{ zones = [] as { zoneId: string; quantity: number }[], card = 'tok_ok', code = '' } = {}
) {
	const buyer = `buyer-${++n}`;
	const held = placeHold(
		mixedEvent,
		buyer,
		`hold-${n}`,
		{ eventId: mixedEvent.id, seatIds, ...(zones.length ? { zones } : {}) },
		background
	);
	if (held.kind !== 'created') throw new Error(JSON.stringify(held));
	const placed = placeOrderFromHold(buyer, `order-${n}`, {
		holdId: held.hold.holdId,
		paymentToken: card,
		...(code ? { referralCode: code } : {})
	});
	if (!('order' in placed)) throw new Error(placed.kind);
	return placed.order;
}
const cancelEvent = () =>
	post(`/v1/admin/events/${mixedEvent.id}/cancel`, { reason: 'The artist is ill.' });
const revenueOf = (from: string, to = from, by = 'day') =>
	read<RevenueReport>(`/v1/admin/reports/revenue?from=${from}&to=${to}&by=${by}`);
const sales = () => read<EventSales>(`/v1/business/events/${mixedEvent.id}/sales`, business);
const problems = (query = '') => read<ProblemPage>(`/v1/admin/reports/problems${query}`);

describe('C26 in the mock: revenue', () => {
	it('is empty, and counts from no date, before the first message', async () => {
		expect(await revenueOf('2026-12-22')).toEqual({
			by: 'day',
			from: '2026-12-22',
			to: '2026-12-22',
			timeZone: 'America/Guayaquil',
			countedSince: null,
			currencies: []
		});
	});

	it('a sale counts on its day in Ecuador, and its refund on the day it was made', async () => {
		// 04:59 UTC is still the day before in Ecuador; 05:00 is midnight.
		at('2026-12-22T04:59:59Z');
		const first = buy(['platea-B-2']);
		settleOrders();
		at('2026-12-22T05:00:00Z');
		const second = buy(['platea-B-3', 'platea-B-4']);
		settleOrders();
		at('2026-12-23T15:00:00Z');
		await cancelEvent();
		settleOrders();

		const report = await revenueOf('2026-12-21', '2026-12-23');
		const paidTotal = first.totalCents! + second.totalCents!;
		expect(report.countedSince).toBe('2026-12-22T04:59:59.000Z');
		expect(report.currencies).toHaveLength(1);
		expect(report.currencies[0].rows).toEqual([
			{
				day: '2026-12-21',
				orders: 1,
				tickets: 1,
				paidCents: first.totalCents,
				refundedOrders: 0,
				refundedCents: 0,
				revenueCents: first.totalCents
			},
			{
				day: '2026-12-22',
				orders: 1,
				tickets: 2,
				paidCents: second.totalCents,
				refundedOrders: 0,
				refundedCents: 0,
				revenueCents: second.totalCents
			},
			{
				day: '2026-12-23',
				orders: 0,
				tickets: 0,
				paidCents: 0,
				refundedOrders: 2,
				refundedCents: paidTotal,
				revenueCents: -paidTotal
			}
		]);
		expect(report.currencies[0].total.revenueCents).toBe(0);
		// The range cuts both ends.
		expect((await revenueOf('2026-12-22')).currencies[0].total.paidCents).toBe(second.totalCents);
	});

	it('by business names the owner of the event', async () => {
		const order = buy(['platea-B-2']);
		settleOrders();
		const report = await revenueOf('2026-12-22', '2026-12-22', 'business');
		expect(report.currencies[0].rows).toEqual([
			{ businessId: BUSINESS_ID, ...report.currencies[0].total }
		]);
		expect(report.currencies[0].total.revenueCents).toBe(order.totalCents);
	});

	it('an order charged while its event was cancelled is in neither side', async () => {
		buy(['platea-B-2']);
		await cancelEvent();
		settleOrders();
		const report = await revenueOf('2026-12-22');
		expect(report.currencies).toEqual([]);
		expect(report.countedSince).not.toBeNull();
	});

	it.each([
		['no dates', ''],
		['a date that is not one', '?from=2026-02-30&to=2026-03-01'],
		['the end before the start', '?from=2026-12-22&to=2026-12-21'],
		['367 days', '?from=2026-01-01&to=2027-01-02'],
		['another grouping', '?from=2026-12-22&to=2026-12-22&by=week']
	])('refuses %s', async (_, query) => {
		const res = await get(`/v1/admin/reports/revenue${query}`);
		expect(res.status).toBe(400);
		expect(await codeOf(res)).toBe('validation_failed');
	});

	it('answers 366 days', async () => {
		expect((await get('/v1/admin/reports/revenue?from=2026-01-01&to=2027-01-01')).status).toBe(200);
	});
});

describe("C26 in the mock: an event's sales", () => {
	it('counts seats and places per block; blocks minus discounts are what buyers paid', async () => {
		const made = createReferral(
			mixedEvent.id,
			{
				code: 'SALES-20',
				label: 'Sales',
				discount: { kind: 'percent', percent: 20 },
				maxTickets: null
			},
			BUSINESS_ID
		);
		expect(made.ok).toBe(true);
		const plain = buy(['platea-B-2'], { zones: [{ zoneId: standing.id, quantity: 2 }] });
		const cheaper = buy(['platea-B-3'], { code: 'SALES-20' });
		buy(['platea-B-4'], { card: 'tok_declined' });
		settleOrders();

		const answer = await sales();
		const block = (id: string) => answer.blocks.find((b) => b.id === id)!;
		expect(block('platea')).toMatchObject({ sold: 2, revenueCents: 2 * platea.priceCents });
		expect(block(standing.id)).toMatchObject({
			kind: 'standing',
			sold: 2,
			revenueCents: 2 * standing.priceCents
		});
		expect(answer.total).toMatchObject({
			capacity: mixedEvent.capacity,
			sold: 4,
			grossCents: 2 * platea.priceCents + 2 * standing.priceCents,
			discountCents: cheaper.discountCents,
			revenueCents: plain.totalCents! + cheaper.totalCents!
		});
		expect(cheaper.discountCents).toBeGreaterThan(0);
		expect(answer.refunded).toEqual({ tickets: 0, amountCents: 0 });
	});

	it('a refunded ticket leaves the numbers, and a cancelled event still answers', async () => {
		const order = buy(['platea-B-2', 'platea-B-3']);
		settleOrders();
		await cancelEvent();
		settleOrders();
		const answer = await sales();
		expect(answer.total).toMatchObject({
			sold: 0,
			grossCents: 0,
			discountCents: 0,
			revenueCents: 0
		});
		expect(answer.refunded).toEqual({ tickets: 2, amountCents: order.totalCents });
	});

	it("is 404 for another business, a draft and an unknown event; 403 for who isn't one", async () => {
		const path = (id: string) => `/v1/business/events/${id}/sales`;
		expect((await get(path(mixedEvent.id), await logIn(quietMember))).status).toBe(404);
		expect((await get(path(DRAFT_EVENT_ID), business)).status).toBe(404);
		expect((await get(path('e0000000-0000-4000-8000-0000000000ff'), business)).status).toBe(404);
		expect((await get(path(mixedEvent.id))).status).toBe(403);
		expect((await get(path(mixedEvent.id), null)).status).toBe(401);
		await post(`/v1/admin/events/${mixedEvent.id}/unpublish`, { reason: 'Wrong date.' });
		expect((await get(path(mixedEvent.id), business)).status).toBe(200);
	});
});

describe('C26 in the mock: problems and the retry', () => {
	it('counts the failed payments of 7 days by day and reason', async () => {
		at('2026-12-15T15:00:00Z');
		buy(['platea-B-2'], { card: 'tok_declined' });
		settleOrders();
		at('2026-12-16T15:00:00Z');
		buy(['platea-B-3'], { card: 'tok_declined' });
		settleOrders();
		at('2026-12-22T17:00:00Z');
		buy(['platea-B-4'], { card: 'tok_declined' });
		buy(['platea-B-5'], { card: 'tok_declined' });
		buy(['platea-B-6'], { card: 'tok_nope' });
		settleOrders();
		expect((await problems()).failedPayments).toEqual({
			from: '2026-12-16',
			to: '2026-12-22',
			rows: [
				{ day: '2026-12-22', reason: 'declined', count: 2 },
				{ day: '2026-12-22', reason: 'invalid_token', count: 1 },
				{ day: '2026-12-16', reason: 'declined', count: 1 }
			]
		});
	});

	it('lists a refund once it takes 10 minutes, until it finishes; it cannot be retried', async () => {
		const order = buy(['platea-B-2']);
		settleOrders();
		await cancelEvent();
		const refunds = async () =>
			(await problems()).items.filter((p) => p.kind === 'refund_unfinished');
		at('2026-12-22T17:09:59Z');
		expect(await refunds()).toEqual([]);
		at('2026-12-22T17:10:00Z');
		expect(await refunds()).toEqual([
			{
				kind: 'refund_unfinished',
				id: order.orderId,
				at: '2026-12-22T17:00:00.000Z',
				orderId: order.orderId,
				eventId: mixedEvent.id,
				eventName: mixedEvent.name,
				amountCents: order.totalCents,
				currency: 'USD',
				cause: 'event_cancelled'
			}
		]);
		const retry = await post(`/v1/admin/reports/problems/${order.orderId}/retry`, { reason: 'x' });
		expect(retry.status).toBe(409);
		expect(await codeOf(retry)).toBe('not_retryable');
		settleOrders();
		expect(await refunds()).toEqual([]);
	});

	it('pages the problems, newest first, and refuses a cursor that is not ours', async () => {
		const first = await problems('?limit=1');
		expect(first.items.map((p) => p.id)).toEqual([DEAD_LETTER_ID]);
		const second = await problems(`?limit=1&cursor=${first.nextCursor}`);
		expect(second.items.map((p) => p.id)).toEqual([POISON_LETTER_ID]);
		expect(second.nextCursor).toBeNull();
		expect((await get('/v1/admin/reports/problems?cursor=nope')).status).toBe(400);
		expect((await get('/v1/admin/reports/problems?limit=101')).status).toBe(400);
	});

	it('a retry takes the letter off the list, with its audit row; a second one is refused', async () => {
		const path = `/v1/admin/reports/problems/${DEAD_LETTER_ID}/retry`;
		expect((await post(path, { reason: '   ' })).status).toBe(400);
		const res = await post(path, { reason: ' The provider is back. ' });
		expect(res.status).toBe(200);
		const row = (await res.json()) as RetryAuditEntry;
		expect(row).toMatchObject({
			actor: { email: admin.email },
			action: 'message.retried',
			target: { id: DEAD_LETTER_ID, subject: 'orders.refund.requested' },
			reason: 'The provider is back.'
		});
		expect((await problems()).items.map((p) => p.id)).not.toContain(DEAD_LETTER_ID);
		expect((await read<RetryAuditPage>('/v1/admin/audit/retries')).items).toEqual([row]);

		const again = await post(path, { reason: 'Again.' });
		expect(again.status).toBe(409);
		expect(await codeOf(again)).toBe('already_retried');
		expect((await read<RetryAuditPage>('/v1/admin/audit/retries')).items).toHaveLength(1);
	});

	it('a message that fails again comes back as a new problem, tried once more', async () => {
		await post(`/v1/admin/reports/problems/${POISON_LETTER_ID}/retry`, { reason: 'Try it.' });
		const back = (await problems()).items.find((p) => p.kind === 'dead_letter' && p.retries === 1);
		expect(back).toMatchObject({ subject: 'orders.order.paid', at: '2026-12-22T17:00:00.000Z' });
		expect(back!.id).not.toBe(POISON_LETTER_ID);
	});

	it('names the event of a letter only when it is known', async () => {
		addDeadLetter({
			id: 'f0000000-0000-4000-8000-0000000000f3',
			at: '2026-12-22T16:00:00Z',
			subject: 'catalog.event.published',
			consumer: 'inventory',
			error: 'boom',
			orderId: null,
			eventId: 'e0000000-0000-4000-8000-0000000000ff'
		});
		const names = (await problems()).items.map((p) => p.eventName);
		expect(names).toEqual([null, mixedEvent.name, null]);
	});

	it('an unknown problem is 404, and only admins read or retry', async () => {
		const unknown = '/v1/admin/reports/problems/f0000000-0000-4000-8000-0000000000ff/retry';
		expect((await post(unknown, { reason: 'x' })).status).toBe(404);
		expect((await post(unknown, { reason: 'x' }, business)).status).toBe(403);
		for (const path of [
			'/v1/admin/reports/problems',
			'/v1/admin/reports/revenue?from=2026-12-22&to=2026-12-22',
			'/v1/admin/audit/businesses',
			'/v1/admin/audit/retries'
		]) {
			expect((await get(path, business)).status, path).toBe(403);
			expect((await get(path, null)).status, path).toBe(401);
		}
	});
});

describe('C24 in the mock: the businesses admins created', () => {
	it('keeps a row with the business, and none for a refused one', async () => {
		const create = (name: string) =>
			post('/v1/admin/businesses', {
				name,
				member: { email: 'hall@sample.test', password: 'sample-password-1' }
			});
		const made = (await (await create('New hall')).json()) as { id: string };
		expect((await create('Same email')).status).toBe(409);
		const { items } = await read<BusinessAuditPage>('/v1/admin/audit/businesses');
		expect(items).toHaveLength(1);
		expect(items[0]).toMatchObject({
			actor: { email: admin.email },
			action: 'business.created',
			target: { kind: 'business', id: made.id, name: 'New hall' }
		});
	});
});

it('a day starts at midnight in Ecuador', () => {
	expect(dayOf('2026-12-22T04:59:59Z')).toBe('2026-12-21');
	expect(dayOf('2026-12-22T05:00:00Z')).toBe('2026-12-22');
});
