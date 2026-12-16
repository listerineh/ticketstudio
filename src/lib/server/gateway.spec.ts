import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../mocks/handlers.js';
import { EVENT_ID, sample } from '../../mocks/fixtures.js';
import { mockGateway } from '../../mocks/node.js';
import { resetHolds } from '../../mocks/holds.js';
import { admin as mockAdmin, resetAccounts } from '../../mocks/accounts.js';
import { redeemTicket, resetNotifier, subscribe } from '../../mocks/notifier.js';
import { resetOrders, settleOrders } from '../../mocks/orders.js';
import { LARGE_EVENT_ID, MIXED_EVENT_ID } from '../../mocks/venues.js';
import { DRAFT_EVENT_ID, resetCatalog } from '../../mocks/catalog.js';
import { resetVenues } from '../../mocks/venue-library.js';
import {
	markReferralUsed,
	plainReferral,
	resetReferrals,
	sampleReferral
} from '../../mocks/referrals.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../mocks/fixtures.js';
import { HoldInput, OrderInput } from '#lib/api/schemas.js';
import { ContractError, createGateway } from './gateway.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetHolds();
	resetOrders();
	resetNotifier();
	resetAccounts();
	resetCatalog();
	resetVenues();
	resetReferrals();
});
afterAll(() => mockGateway.close());

const gateway = (options: Partial<Parameters<typeof createGateway>[0]> = {}) =>
	createGateway({ baseUrl: GATEWAY, requestId: () => 'req-00000001', ...options });

describe('gateway client: happy paths against the mock', () => {
	it('exchanges credentials for a token', async () => {
		const result = await gateway().token(sample.credentials);
		expect(result.ok && result.value).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
	});

	it('rotates the refresh token; a spent one is a lost answer until its successor is used', async () => {
		const gw = gateway();
		const first = await gw.token(sample.credentials);
		const spent = first.ok ? first.value.refresh_token! : '';
		const next = await gw.refresh(spent);
		expect(next.ok && next.value.refresh_token).not.toBe(spent);
		resetAccounts({ graceMs: 0 });
		const again = await gw.token(sample.credentials);
		const token = again.ok ? again.value.refresh_token! : '';
		const successor = await gw.refresh(token);
		const nextToken = successor.ok ? successor.value.refresh_token! : '';
		await new Promise((r) => setTimeout(r, 5));
		// Past the grace, the successor unused: the same successor again (ADR 0011).
		const lost = await gw.refresh(token);
		expect(lost.ok && lost.value.refresh_token).toBe(nextToken);
		// The successor is used: the spent token is now a copy, and the family goes.
		expect((await gw.refresh(nextToken)).ok).toBe(true);
		const reused = await gw.refresh(token);
		expect(!reused.ok && reused.error).toMatchObject({
			kind: 'unauthorized',
			code: 'invalid_refresh'
		});
	});

	it('lets an admin create a business whose member logs in as business', async () => {
		const gw = gateway();
		const admin = await gw.token(mockAdmin);
		const member = { email: 'owner@biz.test', password: 'sample-password-1' };
		const created = await gw.createBusiness(admin.ok ? admin.value.access_token : '', {
			name: 'Biz',
			member
		});
		expect(created.ok && created.value.member.email).toBe(member.email);
		const login = await gw.token(member);
		const claims = JSON.parse(
			Buffer.from((login.ok ? login.value.access_token : '').split('.')[1], 'base64url').toString()
		);
		expect(claims).toMatchObject({
			roles: ['business'],
			business_id: created.ok && created.value.id
		});
		const buyer = await gw.token(sample.credentials);
		const refused = await gw.createBusiness(buyer.ok ? buyer.value.access_token : '', {
			name: 'Other',
			member: { email: 'x@biz.test', password: 'sample-password-1' }
		});
		expect(!refused.ok && refused.error.kind).toBe('forbidden');
		const taken = await gw.createBusiness(admin.ok ? admin.value.access_token : '', {
			name: 'Again',
			member
		});
		expect(!taken.ok && taken.error.kind).toBe('conflict');
	});

	it('lists, reads and checks seats of events', async () => {
		const gw = gateway();
		const page = await gw.listEvents({ status: 'published', limit: 10 });
		expect(page.ok && page.value.items[0].id).toBe(EVENT_ID);
		expect((await gw.getEvent(EVENT_ID)).ok).toBe(true);
		const seats = await gw.seats(EVENT_ID);
		expect(seats.ok && seats.value.available).toBe(18);
	});

	it('lists the upcoming events of one city, and the cities on sale (C12, C13)', async () => {
		const gw = gateway({ strict: true });
		const all = await gw.listEvents({ status: 'published' });
		expect(all.ok && all.value.items.map((e) => e.slug)).not.toContain('sample-past-show');
		const cuenca = await gw.listEvents({ status: 'published', city: ' CUENCA ' });
		expect(cuenca.ok && cuenca.value.items.map((e) => e.id)).toEqual([MIXED_EVENT_ID]);
		const later = await gw.listEvents({ from: '2027-03-08T00:00:00Z' });
		expect(later.ok && later.value.items.map((e) => e.id)).toEqual([LARGE_EVENT_ID]);

		const one = await gw.listEvents({ limit: 1 });
		const next = one.ok ? one.value.nextCursor : null;
		expect(next).toEqual(expect.any(String));
		const two = await gw.listEvents({ limit: 1, cursor: next ?? '' });
		expect(two.ok && two.value.items[0].id).toBe(MIXED_EVENT_ID);

		const cities = await gw.cities();
		expect(cities.ok && cities.value.items.map((c) => c.key)).toEqual([
			'cuenca',
			'guayaquil',
			'quito'
		]);
	});

	it('lists the pinned events near a point, nearest first, with their distance (C14)', async () => {
		const gw = gateway({ strict: true });
		const quito = await gw.eventsNear({ lat: -0.21, lng: -78.49 });
		expect(quito.ok && quito.value.items.map((e) => e.id)).toEqual([EVENT_ID]);
		expect(quito.ok && quito.value.items[0].distanceMetres).toBeGreaterThan(0);
		expect(quito.ok && quito.value.nextOffset).toBeUndefined();
		const wide = await gw.eventsNear({ lat: -2.7, lng: -79.25, radiusKm: 100 });
		expect(wide.ok && wide.value.items.map((e) => e.id)).toEqual([MIXED_EVENT_ID, LARGE_EVENT_ID]);
		const none = await gw.eventsNear({ lat: 40.4, lng: -3.7 });
		expect(none.ok && none.value.items).toEqual([]);
	});

	it('a point out of range, a bad radius or offset is a validation error (C14)', async () => {
		const gw = gateway();
		for (const q of [
			{ lat: 91, lng: 0 },
			{ lat: 0, lng: -181 },
			{ lat: 0, lng: 0, radiusKm: 0 },
			{ lat: 0, lng: 0, radiusKm: 101 },
			{ lat: 0, lng: 0, offset: 100 },
			{ lat: 0, lng: 0, offset: 2.5 }
		]) {
			const result = await gw.eventsNear(q);
			expect(!result.ok && result.error.status, JSON.stringify(q)).toBe(400);
		}
	});

	it('a bad list query is a validation error, a foreign cursor too', async () => {
		const gw = gateway();
		for (const q of [{ limit: 101 }, { from: 'tomorrow' }, { cursor: 'nope' }]) {
			const result = await gw.listEvents(q);
			expect(!result.ok && result.error.status, JSON.stringify(q)).toBe(400);
		}
	});

	it('sends the token, a request id and the idempotency key', async () => {
		let seen: Headers | undefined;
		mockGateway.use(
			http.post(`${GATEWAY}/v1/inventory/holds`, ({ request }) => {
				seen = request.headers;
				return HttpResponse.json(sample.hold, { status: 201 });
			})
		);
		const result = await gateway().placeHold(
			't0k3n',
			{ eventId: EVENT_ID, seatIds: ['floor-A-1'] },
			'key-12345678'
		);
		expect(result.ok).toBe(true);
		expect(seen?.get('authorization')).toBe('Bearer t0k3n');
		expect(seen?.get('x-request-id')).toBe('req-00000001');
		expect(seen?.get('idempotency-key')).toBe('key-12345678');
		expect(seen?.get('content-type')).toBe('application/json');
	});

	it('treats 204 as success with no value', async () => {
		const gw = gateway();
		const hold = await gw.placeHold(
			't',
			{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2'] },
			'key-204-0001'
		);
		if (!hold.ok) throw new Error('setup: hold failed');
		expect(await gw.releaseHold('t', hold.value.holdId)).toEqual({
			ok: true,
			status: 204,
			value: undefined
		});
	});

	it('returns a rejected order as a value, not an error', async () => {
		const rejected = {
			...sample.order,
			status: 'rejected',
			unavailableSeats: ['floor-A-1'],
			holdId: null
		};
		mockGateway.use(
			http.post(`${GATEWAY}/v1/orders`, () => HttpResponse.json(rejected, { status: 409 }))
		);
		const result = await gateway().placeOrder(
			't',
			{ eventId: EVENT_ID, seatIds: ['floor-A-1'] },
			'key-12345678'
		);
		expect(result.ok && result.value.status).toBe('rejected');
		expect(result.ok && result.status).toBe(409);
	});

	const quote = {
		holdId: sample.order.orderId,
		subtotalCents: 5000,
		discountCents: 1000,
		totalCents: 4000,
		currency: 'USD',
		referral: { code: 'RADIO-K7Q', label: 'Radio K', capReached: false }
	};

	it('asks for a quote with the code (C18)', async () => {
		let sent: unknown;
		mockGateway.use(
			http.post(`${GATEWAY}/v1/orders/quote`, async ({ request }) => {
				sent = await request.json();
				return HttpResponse.json(quote);
			})
		);
		const body = { holdId: quote.holdId, referralCode: 'RADIO-K7Q' };
		const result = await gateway({ strict: true }).quoteOrder('t', body);
		expect(result.ok && result.value).toEqual(quote);
		expect(sent).toEqual(body);
	});

	it('a changed price is an error that carries the new quote', async () => {
		mockGateway.use(
			http.post(`${GATEWAY}/v1/orders`, () =>
				HttpResponse.json(
					{ error: { code: 'price_changed', message: 'm', request_id: 'r', details: quote } },
					{ status: 409 }
				)
			)
		);
		const result = await gateway({ strict: true }).placeOrder(
			't',
			{ holdId: quote.holdId, paymentToken: 'tok_ok', expectedTotalCents: 5000 },
			'key-12345678'
		);
		expect(!result.ok && result.error.code).toBe('price_changed');
		expect(!result.ok && result.error.details).toEqual(quote);
	});
});

describe('gateway client: every error maps to its kind', () => {
	it.each([
		[400, 'validation_failed', 'invalid'],
		[401, 'invalid_credentials', 'unauthorized'],
		[403, 'insufficient_role', 'forbidden'],
		[404, 'not_found', 'not_found'],
		[409, 'seats_unavailable', 'conflict'],
		[413, 'body_too_large', 'invalid'],
		[422, 'idempotency_key_reused', 'conflict'],
		[429, 'rate_limited', 'rate_limited'],
		[500, 'internal', 'unavailable'],
		[503, 'upstream_circuit_open', 'unavailable'],
		[504, 'upstream_timeout', 'unavailable']
	] as const)('%i %s → %s', async (status, code, kind) => {
		mockGateway.use(http.get(`${GATEWAY}/v1/events/:id`, () => errorResponse(status, code)));
		const result = await gateway().getEvent(EVENT_ID);
		expect(result).toEqual({
			ok: false,
			error: { kind, status, code, message: code, requestId: 'mock-request-id' }
		});
	});

	it('keeps the details and the Retry-After seconds', async () => {
		mockGateway.use(
			http.post(`${GATEWAY}/v1/inventory/holds`, () =>
				errorResponse(409, 'seats_unavailable', 'some seats are not available', {
					details: { unavailable: ['floor-A-1'] }
				})
			),
			http.get(`${GATEWAY}/v1/events`, () =>
				errorResponse(429, 'rate_limited', 'slow down', { headers: { 'retry-after': '3' } })
			)
		);
		const hold = await gateway().placeHold(
			't',
			{ eventId: EVENT_ID, seatIds: ['floor-A-1'] },
			'key-12345678'
		);
		expect(!hold.ok && hold.error.details).toEqual({ unavailable: ['floor-A-1'] });
		const list = await gateway().listEvents();
		expect(!list.ok && list.error.retryAfter).toBe(3);
	});

	it('a plain envelope on an accepted order status is an error, not a contract break', async () => {
		mockGateway.use(http.post(`${GATEWAY}/v1/orders`, () => errorResponse(404, 'route_not_found')));
		const result = await gateway({ strict: true }).placeOrder(
			't',
			{ eventId: EVENT_ID, seatIds: ['floor-A-1'] },
			'key-12345678'
		);
		expect(!result.ok && result.error.kind).toBe('not_found');
	});

	it('a missing token is unauthorized, the way the sidecar answers', async () => {
		const result = await gateway().getOrder('', sample.order.orderId);
		expect(!result.ok && result.error.kind).toBe('unauthorized');
	});

	it('an error body that is not an envelope still maps by status', async () => {
		mockGateway.use(
			http.get(`${GATEWAY}/v1/events/:id`, () => new HttpResponse('Bad Gateway', { status: 502 }))
		);
		const result = await gateway().getEvent(EVENT_ID);
		expect(!result.ok && result.error).toMatchObject({
			kind: 'unavailable',
			code: 'http_502',
			requestId: 'req-00000001'
		});
	});
});

describe('gateway client: no answer', () => {
	it('gives up at the deadline', async () => {
		mockGateway.use(
			http.get(`${GATEWAY}/v1/events`, async () => {
				await delay('infinite');
				return HttpResponse.json({});
			})
		);
		const result = await gateway({ deadlineMs: 50 }).listEvents();
		expect(!result.ok && result.error).toMatchObject({
			kind: 'unavailable',
			code: 'timeout',
			status: 0
		});
	});

	it('reports an unreachable gateway', async () => {
		mockGateway.use(http.get(`${GATEWAY}/v1/events`, () => HttpResponse.error()));
		const result = await gateway().listEvents();
		expect(!result.ok && result.error).toMatchObject({ kind: 'unavailable', code: 'network' });
	});
});

describe('gateway client: a response that breaks the contract', () => {
	const broken = () =>
		mockGateway.use(
			http.get(`${GATEWAY}/v1/events/:id`, () =>
				HttpResponse.json({ ...sample.event, capacity: 'twenty' })
			)
		);

	it('throws in development, naming the field', async () => {
		broken();
		await expect(gateway({ strict: true }).getEvent(EVENT_ID)).rejects.toThrow(ContractError);
		await expect(gateway({ strict: true }).getEvent(EVENT_ID)).rejects.toThrow(/capacity/);
	});

	it('is reported and answered as unavailable in production', async () => {
		broken();
		const onContractError = vi.fn();
		const result = await gateway({ onContractError }).getEvent(EVENT_ID);
		expect(!result.ok && result.error).toMatchObject({
			kind: 'unavailable',
			code: 'contract_mismatch'
		});
		expect(onContractError).toHaveBeenCalledWith(
			expect.objectContaining({
				method: 'GET',
				path: `/v1/events/${EVENT_ID}`,
				requestId: 'req-00000001'
			})
		);
		expect(onContractError.mock.calls[0][0].issues[0].path).toBe('capacity');
	});
});

describe('gateway client: storefront contract (C1, C2, C7)', () => {
	it('reads an event by slug, with layout v2 blocks and limits', async () => {
		const result = await gateway().getEventBySlug('sample-band-live');
		expect(result.ok && result.value.id).toBe(MIXED_EVENT_ID);
		expect(
			result.ok &&
				'blocks' in result.value.seatMap &&
				result.value.seatMap.blocks.map((b) => b.kind)
		).toEqual(['seated', 'seated', 'standing']);
		expect(result.ok && result.value.limits).toEqual({ maxPerOrder: 6 });
	});

	it('still reads layout v1 events, the ones ticketmesh seeds today', async () => {
		const result = await gateway().getEvent(EVENT_ID);
		expect(result.ok && 'sections' in result.value.seatMap).toBe(true);
		expect(result.ok && result.value.limits).toBeUndefined();
	});

	it('an unknown slug is not_found', async () => {
		const result = await gateway().getEventBySlug('nothing-here');
		expect(!result.ok && result.error.kind).toBe('not_found');
	});

	it('reads availability whose version moves on every change', async () => {
		const gw = gateway();
		const first = await gw.availability(MIXED_EVENT_ID);
		const second = await gw.availability(MIXED_EVENT_ID);
		expect(first.ok && second.ok).toBe(true);
		if (!first.ok || !second.ok) return;
		expect(second.value.version).toBeGreaterThan(first.value.version);
		expect(Object.values(first.value.seats)).toContain('sold');
		expect(first.value.zones.pista.available).toBeGreaterThan(0);
	});

	it('serves a 2,000-seat event for the map budget', async () => {
		const result = await gateway().availability(LARGE_EVENT_ID);
		expect(result.ok && Object.keys(result.value.seats)).toHaveLength(2000);
	});
});

describe('gateway client: holds against the stateful mock (slice b)', () => {
	const gw = () => gateway();
	const A2 = 'platea-A-2';
	const A3 = 'platea-A-3';
	const SOLD = 'platea-A-5'; // a background sale in the mock

	it('holds seats, lists them as the buyer’s active hold, and reads them back', async () => {
		const placed = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2, A3] },
			'key-b1-0001'
		);
		expect(placed.ok && placed.status).toBe(201);
		if (!placed.ok) return;
		expect(placed.value).toMatchObject({ status: 'held', totalCents: 7000, seatIds: [A2, A3] });
		const left = Date.parse(placed.value.expiresAt) - Date.now();
		expect(left).toBeGreaterThan(9 * 60_000);

		const active = await gw().activeHolds('buyer-1');
		expect(active.ok && active.value.items.map((h) => h.holdId)).toEqual([placed.value.holdId]);
		expect((await gw().getHold('buyer-1', placed.value.holdId)).ok).toBe(true);

		const availability = await gw().availability(MIXED_EVENT_ID);
		expect(availability.ok && availability.value.seats[A2]).toBe('held');
	});

	it('someone else’s hold is not found, and its seats are a 409 naming them', async () => {
		const mine = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2] },
			'key-b1-0002'
		);
		if (!mine.ok) throw new Error('setup');
		expect((await gw().getHold('buyer-2', mine.value.holdId)).ok).toBe(false);
		expect(
			(await gw().activeHolds('buyer-2')).ok && (await gw().activeHolds('buyer-2'))
		).toMatchObject({
			value: { items: [] }
		});

		const theirs = await gw().placeHold(
			'buyer-2',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2, A3] },
			'key-b2-0001'
		);
		expect(!theirs.ok && theirs.error).toMatchObject({
			kind: 'conflict',
			code: 'seats_unavailable',
			details: { unavailable: [A2] }
		});
	});

	it('a sold seat is a 409 too, and more than 10 seats is invalid', async () => {
		const sold = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: [SOLD] },
			'key-b1-0003'
		);
		expect(!sold.ok && sold.error.details).toEqual({ unavailable: [SOLD] });
		const many = Array.from({ length: 11 }, (_, i) => `platea-B-${i + 1}`);
		const tooMany = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: many },
			'key-b1-0004'
		);
		expect(!tooMany.ok && tooMany.error.kind).toBe('invalid');
	});

	it('replays the same key once, and refuses it for another request', async () => {
		const body = { eventId: MIXED_EVENT_ID, seatIds: [A2] };
		const first = await gw().placeHold('buyer-1', body, 'key-b1-0005');
		const again = await gw().placeHold('buyer-1', body, 'key-b1-0005');
		expect(first.ok && again.ok && again.value.holdId === first.value.holdId).toBe(true);
		expect(again.ok && again.status).toBe(200);
		const other = await gw().placeHold('buyer-1', { ...body, seatIds: [A3] }, 'key-b1-0005');
		expect(!other.ok && other.error).toMatchObject({
			kind: 'conflict',
			code: 'idempotency_key_reused'
		});
	});

	it('releases once; a second release says the hold is no longer active', async () => {
		const placed = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2] },
			'key-b1-0006'
		);
		if (!placed.ok) throw new Error('setup');
		expect((await gw().releaseHold('buyer-1', placed.value.holdId)).ok).toBe(true);
		const twice = await gw().releaseHold('buyer-1', placed.value.holdId);
		expect(!twice.ok && twice.error).toMatchObject({ kind: 'conflict', code: 'hold_not_active' });
		const active = await gw().activeHolds('buyer-1');
		expect(active.ok && active.value.items).toEqual([]);
	});

	it('a hold past its expiry is no longer active, and its seats are free again', async () => {
		resetHolds({ ttlMs: 20 });
		const placed = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2] },
			'key-b1-0007'
		);
		if (!placed.ok) throw new Error('setup');
		await new Promise((r) => setTimeout(r, 40));
		const read = await gw().getHold('buyer-1', placed.value.holdId);
		expect(read.ok && read.value.status).toBe('expired');
		const again = await gw().placeHold(
			'buyer-2',
			{ eventId: MIXED_EVENT_ID, seatIds: [A2] },
			'key-b2-0002'
		);
		expect(again.ok).toBe(true);
	});
});

describe('gateway client: orders from a hold against the stateful mock (slice c, C5)', () => {
	const gw = () => gateway();
	const A2 = 'platea-A-2';
	const A3 = 'platea-A-3';
	// Payments settle only when a test says so.
	const manual = () => resetOrders({ settleMs: null });

	async function hold(buyer: string, seatIds: string[], key: string) {
		const placed = await gw().placeHold(buyer, { eventId: MIXED_EVENT_ID, seatIds }, key);
		if (!placed.ok) throw new Error('setup: hold');
		return placed.value;
	}

	it('an approved card: the order takes the hold, then is paid and its seats sold', async () => {
		manual();
		const heard: unknown[] = [];
		subscribe('buyer-1', (message) => heard.push(message));
		const held = await hold('buyer-1', [A2, A3], 'key-c1-0001');
		const placed = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: 'tok_ok' },
			'order-c1-0001'
		);
		expect(placed.ok && placed.status).toBe(201);
		if (!placed.ok) return;
		expect(placed.value).toMatchObject({
			status: 'awaiting_payment',
			holdId: held.holdId,
			seatIds: [A2, A3],
			totalCents: 7000,
			holdExpiresAt: held.expiresAt
		});

		settleOrders();
		const paid = await gw().getOrder('buyer-1', placed.value.orderId);
		expect(paid.ok && paid.value.status).toBe('paid');
		expect(paid.ok && paid.value.paymentId).toMatch(/^[0-9a-f-]{36}$/);
		const read = await gw().getHold('buyer-1', held.holdId);
		expect(read.ok && read.value.status).toBe('confirmed');
		const availability = await gw().availability(MIXED_EVENT_ID);
		expect(availability.ok && availability.value.seats[A2]).toBe('sold');
		expect(heard).toMatchObject([
			{ type: 'notification', notification: { orderId: placed.value.orderId, kind: 'paid' } }
		]);
	});

	it('a declined card cancels the order and keeps the hold; another card then pays', async () => {
		manual();
		const held = await hold('buyer-1', [A2], 'key-c1-0002');
		const declined = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: 'tok_declined' },
			'order-c1-0002'
		);
		if (!declined.ok) throw new Error('setup: order');
		settleOrders();
		const cancelled = await gw().getOrder('buyer-1', declined.value.orderId);
		expect(cancelled.ok && cancelled.value).toMatchObject({
			status: 'cancelled',
			cancellationReason: 'declined'
		});
		const active = await gw().activeHolds('buyer-1');
		expect(active.ok && active.value.items.map((h) => h.holdId)).toEqual([held.holdId]);

		const retried = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: 'tok_ok' },
			'order-c1-0003'
		);
		if (!retried.ok) throw new Error('setup: retry');
		settleOrders();
		const paid = await gw().getOrder('buyer-1', retried.value.orderId);
		expect(paid.ok && paid.value.status).toBe('paid');
	});

	it.each([
		['tok_flaky', 'paid', null],
		['tok_nope', 'cancelled', 'invalid_token']
	] as const)('%s settles as %s', async (token, status, reason) => {
		manual();
		const held = await hold('buyer-1', [A2], `key-c1-${token}`);
		const placed = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: token },
			`order-c1-${token}`
		);
		if (!placed.ok) throw new Error('setup: order');
		settleOrders();
		const read = await gw().getOrder('buyer-1', placed.value.orderId);
		expect(read.ok && read.value).toMatchObject({ status, cancellationReason: reason });
	});

	it('settles on its own after a moment', async () => {
		resetOrders({ settleMs: 10 });
		const held = await hold('buyer-1', [A2], 'key-c1-0004');
		const placed = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: 'tok_ok' },
			'order-c1-0004'
		);
		if (!placed.ok) throw new Error('setup: order');
		await vi.waitFor(async () => {
			const read = await gw().getOrder('buyer-1', placed.value.orderId);
			expect(read.ok && read.value.status).toBe('paid');
		});
	});

	it('someone else’s hold is not found; a lapsed one and a hold already paying are 409', async () => {
		manual();
		const mine = await hold('buyer-1', [A2], 'key-c1-0005');
		const foreign = await gw().placeOrder(
			'buyer-2',
			{ holdId: mine.holdId, paymentToken: 'tok_ok' },
			'order-c1-0005'
		);
		expect(!foreign.ok && foreign.error).toMatchObject({ kind: 'not_found', status: 404 });

		const first = await gw().placeOrder(
			'buyer-1',
			{ holdId: mine.holdId, paymentToken: 'tok_ok' },
			'order-c1-0006'
		);
		expect(first.ok).toBe(true);
		const second = await gw().placeOrder(
			'buyer-1',
			{ holdId: mine.holdId, paymentToken: 'tok_ok' },
			'order-c1-0007'
		);
		expect(!second.ok && second.error).toMatchObject({
			kind: 'conflict',
			code: 'order_in_progress'
		});

		resetHolds({ ttlMs: 20 });
		const brief = await hold('buyer-1', [A3], 'key-c1-0006');
		await new Promise((r) => setTimeout(r, 40));
		const lapsed = await gw().placeOrder(
			'buyer-1',
			{ holdId: brief.holdId, paymentToken: 'tok_ok' },
			'order-c1-0008'
		);
		expect(!lapsed.ok && lapsed.error).toMatchObject({ kind: 'conflict', code: 'hold_expired' });
	});

	it('replays the same key once, and refuses it for another request', async () => {
		manual();
		const held = await hold('buyer-1', [A2], 'key-c1-0007');
		const body = { holdId: held.holdId, paymentToken: 'tok_ok' };
		const first = await gw().placeOrder('buyer-1', body, 'order-c1-0009');
		const again = await gw().placeOrder('buyer-1', body, 'order-c1-0009');
		expect(first.ok && again.ok && again.value.orderId === first.value.orderId).toBe(true);
		expect(again.ok && again.status).toBe(200);
		const other = await gw().placeOrder(
			'buyer-1',
			{ ...body, paymentToken: 'tok_declined' },
			'order-c1-0009'
		);
		expect(!other.ok && other.error).toMatchObject({
			kind: 'conflict',
			code: 'idempotency_key_reused'
		});
	});

	it('another buyer’s order is not found', async () => {
		manual();
		const held = await hold('buyer-1', [A2], 'key-c1-0008');
		const placed = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.holdId, paymentToken: 'tok_ok' },
			'order-c1-0010'
		);
		if (!placed.ok) throw new Error('setup: order');
		const theirs = await gw().getOrder('buyer-2', placed.value.orderId);
		expect(!theirs.ok && theirs.error.kind).toBe('not_found');
	});

	it('a socket ticket is the buyer’s, works once and only until it lapses', async () => {
		const issued = await gw().wsTicket('buyer-1');
		if (!issued.ok) throw new Error('setup: ticket');
		expect(redeemTicket(issued.value.ticket)).toBe('buyer-1');
		expect(redeemTicket(issued.value.ticket)).toBeNull();
		expect(redeemTicket('made-up')).toBeNull();
		resetNotifier({ ticketTtlMs: 5 });
		const lapsed = await gw().wsTicket('buyer-1');
		if (!lapsed.ok) throw new Error('setup: ticket');
		await new Promise((r) => setTimeout(r, 20));
		expect(redeemTicket(lapsed.value.ticket)).toBeNull();
	});
});

describe('order input: one shape or the other (C5, C18)', () => {
	const holdId = sample.hold.holdId;
	it.each([
		[{ holdId, paymentToken: 'tok_ok' }, true],
		[{ eventId: EVENT_ID, seatIds: ['floor-A-1'] }, true],
		[{ eventId: EVENT_ID, seatIds: ['floor-A-1'], paymentToken: 'tok_ok' }, true],
		// No card is a shape a free order may take; ticketmesh answers 422 when the total is not 0.
		[{ holdId }, true],
		[{ holdId, referralCode: 'RADIO-K7Q', expectedTotalCents: 0 }, true],
		[{ holdId, paymentToken: 'tok_ok', referralCode: 'radio k7q' }, false],
		[{ holdId, paymentToken: 'tok_ok', expectedTotalCents: -1 }, false],
		[{ holdId, paymentToken: 'tok_ok', seatIds: ['floor-A-1'] }, false],
		[{ holdId: 'not-a-uuid', paymentToken: 'tok_ok' }, false],
		[{ holdId, paymentToken: '4242 4242 4242 4242' }, false] // never card data
	])('%j → %s', (input, valid) => {
		expect(OrderInput.safeParse(input).success).toBe(valid);
	});
});

describe('gateway client: standing places and purchase limits against the stateful mock (slice d)', () => {
	const gw = () => gateway();
	// The mixed event: Pista holds 120, 30 of them taken by the background; up to 6 per order.
	const PISTA_LEFT = 90;
	const pista = (quantity: number) => [{ zoneId: 'pista', quantity }];
	const placesLeft = async () => {
		const a = await gw().availability(MIXED_EVENT_ID);
		return a.ok ? a.value.zones.pista.available : -1;
	};

	it('holds seats and places at once, prices both, and gives the places back on release', async () => {
		expect(await placesLeft()).toBe(PISTA_LEFT);
		const placed = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2'], zones: pista(3) },
			'key-d1-0001'
		);
		expect(placed.ok && placed.status).toBe(201);
		if (!placed.ok) return;
		expect(placed.value).toMatchObject({
			seatIds: ['platea-A-2'],
			zones: [{ zoneId: 'pista', quantity: 3, priceCents: 1500 }],
			totalCents: 3500 + 3 * 1500
		});
		expect(await placesLeft()).toBe(PISTA_LEFT - 3);

		expect((await gw().releaseHold('buyer-1', placed.value.holdId)).ok).toBe(true);
		expect(await placesLeft()).toBe(PISTA_LEFT);
	});

	it('a zone never goes below zero: the hold that would is a 409 saying what is left', async () => {
		for (let i = 0; i < PISTA_LEFT / 6; i++) {
			const r = await gw().placeHold(
				`buyer-${i}`,
				{ eventId: MIXED_EVENT_ID, zones: pista(6) },
				`key-d1-fill-${i}`
			);
			expect(r.ok).toBe(true);
		}
		expect(await placesLeft()).toBe(0);
		const late = await gw().placeHold(
			'buyer-late',
			{ eventId: MIXED_EVENT_ID, zones: pista(1) },
			'key-d1-late'
		);
		expect(late.ok).toBe(false);
		if (late.ok) return;
		expect(late.error).toMatchObject({
			kind: 'conflict',
			status: 409,
			code: 'zone_unavailable',
			details: { zones: [{ zoneId: 'pista', available: 0 }] }
		});
		expect(await placesLeft()).toBe(0);
	});

	it('over the event’s maximum per order is a 422 naming the limit, seats and places counted together', async () => {
		const over = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2', 'platea-A-3'], zones: pista(5) },
			'key-d1-0002'
		);
		expect(over.ok).toBe(false);
		if (over.ok) return;
		expect(over.error).toMatchObject({
			status: 422,
			code: 'limit_exceeded',
			details: { limit: { maxPerOrder: 6 } }
		});
		expect(await placesLeft()).toBe(PISTA_LEFT);
		const atLimit = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2', 'platea-A-3'], zones: pista(4) },
			'key-d1-0003'
		);
		expect(atLimit.ok).toBe(true);
	});

	it('one per account: a hold of one, no second while it is held or paid, free again once released', async () => {
		const two = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-1', 'sala-A-2'] },
			'key-d1-0004'
		);
		expect(!two.ok && two.error).toMatchObject({
			status: 422,
			code: 'limit_exceeded',
			details: { limit: { onePerAccount: true } }
		});
		const one = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-1'] },
			'key-d1-0005'
		);
		if (!one.ok) throw new Error('setup: one ticket');
		const second = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-2'] },
			'key-d1-0006'
		);
		expect(!second.ok && second.error).toMatchObject({ status: 409, code: 'one_per_account' });
		// Another account is not affected.
		const other = await gw().placeHold(
			'buyer-2',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-2'] },
			'key-d1-0007'
		);
		expect(other.ok).toBe(true);

		await gw().releaseHold('buyer-1', one.value.holdId);
		const again = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-1'] },
			'key-d1-0008'
		);
		expect(again.ok).toBe(true);
	});

	it('one per account counts a paid hold too', async () => {
		resetOrders({ settleMs: null });
		const one = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-1'] },
			'key-d1-0009'
		);
		if (!one.ok) throw new Error('setup: hold');
		const order = await gw().placeOrder(
			'buyer-1',
			{ holdId: one.value.holdId, paymentToken: 'tok_ok' },
			'order-d1-0001'
		);
		if (!order.ok) throw new Error('setup: order');
		settleOrders();
		const after = await gw().placeHold(
			'buyer-1',
			{ eventId: LARGE_EVENT_ID, seatIds: ['sala-A-2'] },
			'key-d1-0010'
		);
		expect(!after.ok && after.error.code).toBe('one_per_account');
	});

	it('an order from a mixed hold carries its places, and paying sells them', async () => {
		resetOrders({ settleMs: null });
		const held = await gw().placeHold(
			'buyer-1',
			{ eventId: MIXED_EVENT_ID, zones: pista(2) },
			'key-d1-0011'
		);
		if (!held.ok) throw new Error('setup: hold');
		const order = await gw().placeOrder(
			'buyer-1',
			{ holdId: held.value.holdId, paymentToken: 'tok_ok' },
			'order-d1-0002'
		);
		expect(order.ok && order.value).toMatchObject({
			seatIds: [],
			zones: [{ zoneId: 'pista', quantity: 2 }],
			totalCents: 3000
		});
		settleOrders();
		// Paid places stay taken.
		expect(await placesLeft()).toBe(PISTA_LEFT - 2);
	});
});

describe('hold input: seats, places or both, 1 to 10 tickets (C4)', () => {
	const eventId = MIXED_EVENT_ID;
	it.each([
		[{ eventId, seatIds: ['platea-A-1'] }, true],
		[{ eventId, zones: [{ zoneId: 'pista', quantity: 10 }] }, true],
		[{ eventId, seatIds: ['platea-A-1'], zones: [{ zoneId: 'pista', quantity: 9 }] }, true],
		[{ eventId }, false], // nothing to hold
		[{ eventId, seatIds: [] }, false],
		[{ eventId, seatIds: ['platea-A-1'], zones: [{ zoneId: 'pista', quantity: 10 }] }, false], // 11
		[{ eventId, zones: [{ zoneId: 'pista', quantity: 0 }] }, false],
		[
			{
				eventId,
				zones: [
					{ zoneId: 'pista', quantity: 1 },
					{ zoneId: 'pista', quantity: 1 }
				]
			},
			false // each zone once
		]
	])('%j → %s', (input, valid) => {
		expect(HoldInput.safeParse(input).success).toBe(valid);
	});
});

describe('gateway client: my orders against the stateful mock (slice e, C6)', () => {
	const gw = () => gateway();
	let clock = 0;

	beforeAll(() => vi.useFakeTimers({ toFake: ['Date'] }));
	afterAll(() => vi.useRealTimers());

	/** One hold for `buyer`, then `cards.length` orders on it, a minute apart, each settled. */
	async function ordersFor(buyer: string, cards: string[]) {
		resetOrders({ settleMs: null });
		// The hold and its orders on one clock: each order a minute after the last.
		vi.setSystemTime((clock = Date.now()));
		const held = await gw().placeHold(
			buyer,
			{ eventId: MIXED_EVENT_ID, seatIds: [`platea-A-${buyer === 'buyer-1' ? 2 : 3}`] },
			`key-e1-${buyer}`
		);
		if (!held.ok) throw new Error('setup: hold');
		const ids: string[] = [];
		for (const [i, card] of cards.entries()) {
			vi.setSystemTime((clock += 60_000));
			const placed = await gw().placeOrder(
				buyer,
				{ holdId: held.value.holdId, paymentToken: card },
				`order-e1-${buyer}-${i}`
			);
			if (!placed.ok) throw new Error(`setup: order ${i}: ${placed.error.code}`);
			settleOrders();
			ids.push(placed.value.orderId);
		}
		return ids;
	}

	it('lists the buyer’s orders newest first, cancelled ones too', async () => {
		const [first, second, third] = await ordersFor('buyer-1', [
			'tok_declined',
			'tok_declined',
			'tok_ok'
		]);
		const page = await gw().myOrders('buyer-1');
		expect(page.ok && page.value.items.map((o) => [o.orderId, o.status])).toEqual([
			[third, 'paid'],
			[second, 'cancelled'],
			[first, 'cancelled']
		]);
		expect(page.ok && page.value.nextCursor).toBeNull();
	});

	it('pages with the cursor, and an order made between pages neither repeats nor skips one', async () => {
		const [first, second, third] = await ordersFor('buyer-1', [
			'tok_declined',
			'tok_declined',
			'tok_declined'
		]);
		const one = await gw().myOrders('buyer-1', { limit: 2 });
		if (!one.ok) throw new Error('page one');
		expect(one.value.items.map((o) => o.orderId)).toEqual([third, second]);
		expect(one.value.nextCursor).toEqual(expect.any(String));

		// A newer order arrives: it belongs to the first page, not the second.
		vi.setSystemTime((clock += 60_000));
		const held = await gw().activeHolds('buyer-1');
		if (!held.ok) throw new Error('setup: active hold');
		await gw().placeOrder(
			'buyer-1',
			{ holdId: held.value.items[0].holdId, paymentToken: 'tok_declined' },
			'order-e1-between'
		);

		const two = await gw().myOrders('buyer-1', { limit: 2, cursor: one.value.nextCursor ?? '' });
		expect(two.ok && two.value.items.map((o) => o.orderId)).toEqual([first]);
		expect(two.ok && two.value.nextCursor).toBeNull();
	});

	it('another buyer’s orders never show, and a buyer with none gets an empty page', async () => {
		await ordersFor('buyer-1', ['tok_ok']);
		const none = await gw().myOrders('buyer-2');
		expect(none.ok && none.value).toEqual({ items: [], nextCursor: null });
	});

	it('a cursor that is not one of ours, or a limit out of range, is a 400', async () => {
		const bad = await gw().myOrders('buyer-1', { cursor: 'not-a-cursor' });
		expect(!bad.ok && [bad.error.status, bad.error.code]).toEqual([400, 'invalid_cursor']);
		const big = await gw().myOrders('buyer-1', { limit: 51 });
		expect(!big.ok && [big.error.status, big.error.code]).toEqual([400, 'validation_failed']);
	});

	it('an order page that breaks the contract is caught', async () => {
		mockGateway.use(
			http.get(`${GATEWAY}/v1/orders`, () => HttpResponse.json({ items: [], nextCursor: '' }))
		);
		await expect(gateway({ strict: true }).myOrders('buyer-1')).rejects.toThrow(ContractError);
	});
});

describe('gateway client: my business’s events (C11)', () => {
	const memberOf = (business: string) =>
		mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

	it('lists my business’s events in every status, newest first, by the cursor', async () => {
		const gw = gateway();
		const one = await gw.businessEvents(memberOf(BUSINESS_ID), { limit: 3 });
		if (!one.ok) throw new Error('page one');
		expect(one.value.items[0]).toMatchObject({ id: DRAFT_EVENT_ID, status: 'draft' });
		const two = await gw.businessEvents(memberOf(BUSINESS_ID), {
			limit: 3,
			cursor: one.value.nextCursor ?? ''
		});
		expect(two.ok && two.value.items).toHaveLength(1);
		expect(two.ok && two.value.nextCursor).toBeNull();
	});

	it('another business sees none; a buyer is refused; a bad cursor is a 400', async () => {
		const gw = gateway();
		const other = await gw.businessEvents(memberOf('c0000000-0000-4000-8000-0000000000ff'));
		expect(other.ok && other.value).toEqual({ items: [], nextCursor: null });
		const buyer = await gw.businessEvents(mockJwt('buyer-1', ['buyer']));
		expect(!buyer.ok && [buyer.error.status, buyer.error.code]).toEqual([403, 'insufficient_role']);
		const bad = await gw.businessEvents(memberOf(BUSINESS_ID), { cursor: 'nope' });
		expect(!bad.ok && [bad.error.status, bad.error.code]).toEqual([400, 'invalid_cursor']);
	});

	it('the public never reads a draft', async () => {
		expect((await gateway().getEvent(DRAFT_EVENT_ID)).ok).toBe(false);
		const list = await gateway().listEvents();
		expect(list.ok && list.value.items.map((e) => e.status)).not.toContain('draft');
	});
});

describe('gateway client: drafts (C11, slice d)', () => {
	const memberOf = (business: string) =>
		mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });
	const token = memberOf(BUSINESS_ID);
	const details = { name: 'Noche de Cumbia', startsAt: '2027-02-14T01:00:00Z' };

	it('creates a draft from its details, with the BFF’s slug and USD', async () => {
		const created = await gateway().createDraft(token, { ...details, description: 'Two bands.' });
		if (!created.ok) throw new Error(created.error.code);
		expect(created.status).toBe(201);
		expect(created.value).toMatchObject({ status: 'draft', version: 1, currency: 'USD' });
		expect(created.value.slug).toMatch(/^noche-de-cumbia-[a-z2-9]{4}$/);
		const read = await gateway().getDraft(token, created.value.id);
		expect(read.ok && read.value).toEqual(created.value);
	});

	it('a taken slug is tried again with a new suffix', async () => {
		let posts = 0;
		mockGateway.use(
			http.post(`${GATEWAY}/v1/events`, () => {
				posts += 1;
				return posts < 3 ? errorResponse(409, 'conflict', 'slug taken') : undefined;
			})
		);
		const created = await gateway().createDraft(token, details);
		expect([posts, created.ok]).toEqual([3, true]);
	});

	it('patches at a version; the stale one, and a published event’s locked part, are conflicts', async () => {
		const gw = gateway();
		const created = await gw.createDraft(token, details);
		if (!created.ok) throw new Error('create');
		const id = created.value.id;
		const patched = await gw.patchDraft(token, id, { version: 1, name: 'Noche de salsa' });
		expect(patched.ok && [patched.value.version, patched.value.name, patched.value.slug]).toEqual([
			2,
			'Noche de salsa',
			created.value.slug
		]);
		const stale = await gw.patchDraft(token, id, { version: 1, name: 'Late' });
		expect(!stale.ok && [stale.error.kind, stale.error.status, stale.error.code]).toEqual([
			'conflict',
			409,
			'version_conflict'
		]);
		// A published event's details still change (F3 slice e); its limits do not.
		const published = await gw.patchDraft(token, MIXED_EVENT_ID, {
			version: 1,
			limits: { maxPerOrder: 2 }
		});
		expect(!published.ok && published.error.code).toBe('event_not_draft');
	});

	it('publishing an incomplete draft is refused, naming what is missing', async () => {
		const gw = gateway();
		const created = await gw.createDraft(token, details);
		if (!created.ok) throw new Error('create');
		const refused = await gw.publishEvent(token, created.value.id);
		expect(
			!refused.ok && [refused.error.status, refused.error.code, refused.error.details]
		).toEqual([422, 'event_incomplete', { missing: ['venue', 'seatMap', 'limits'] }]);
	});

	it('another business gets 404 for my draft, reading or patching; a buyer 403', async () => {
		const gw = gateway();
		const created = await gw.createDraft(token, details);
		if (!created.ok) throw new Error('create');
		const theirs = memberOf('c0000000-0000-4000-8000-0000000000ff');
		const read = await gw.getDraft(theirs, created.value.id);
		const patch = await gw.patchDraft(theirs, created.value.id, { version: 1, name: 'x' });
		expect([!read.ok && read.error.status, !patch.ok && patch.error.status]).toEqual([404, 404]);
		const buyer = await gw.getDraft(mockJwt('buyer-1', ['buyer']), created.value.id);
		expect(!buyer.ok && buyer.error.status).toBe(403);
	});

	it('a description over 2,000 characters is refused before it is stored', async () => {
		const gw = gateway();
		const created = await gw.createDraft(token, details);
		if (!created.ok) throw new Error('create');
		const long = await gw.patchDraft(token, created.value.id, {
			version: 1,
			description: 'x'.repeat(2001)
		});
		expect(!long.ok && long.error.status).toBe(400);
	});
});

describe('gateway client: the venue library (C10)', () => {
	const memberOf = (business: string) =>
		mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });
	const QUIET = 'c0000000-0000-4000-8000-000000000002';
	const input = {
		name: 'Spec hall',
		address: 'Spec avenue 4',
		city: 'Quito',
		coordinates: { lat: -0.18, lng: -78.47 },
		layouts: [
			{
				id: 'standard',
				name: 'Standard',
				blocks: [
					{
						kind: 'seated' as const,
						id: 'platea',
						name: 'Platea',
						rows: [{ label: 'A', seats: 10 }]
					},
					{ kind: 'standing' as const, id: 'pista', name: 'Pista', capacity: 50 }
				]
			}
		]
	};

	it('creates a venue, reads it back, saves it once, and refuses the stale second save', async () => {
		const gw = gateway();
		const token = memberOf(QUIET);
		const created = await gw.createVenue(token, input);
		if (!created.ok) throw new Error('create');
		expect([created.status, created.value.version]).toEqual([201, 1]);
		const read = await gw.venue(token, created.value.id);
		expect(read.ok && read.value).toEqual(created.value);
		const saved = await gw.putVenue(token, created.value.id, {
			...input,
			name: 'Renamed',
			version: 1
		});
		expect(saved.ok && [saved.value.version, saved.value.name]).toEqual([2, 'Renamed']);
		const stale = await gw.putVenue(token, created.value.id, { ...input, version: 1 });
		expect(!stale.ok && [stale.error.kind, stale.error.status]).toEqual(['conflict', 409]);
		const list = await gw.venues(token);
		expect(list.ok && list.value.items.map((v) => v.name)).toEqual(['Renamed']);
	});

	it('another business gets 404 for a venue; a buyer 403; a wrong layout names the field', async () => {
		const gw = gateway();
		const mine = await gw.createVenue(memberOf(QUIET), input);
		if (!mine.ok) throw new Error('create');
		const theirs = await gw.venue(memberOf(BUSINESS_ID), mine.value.id);
		expect(!theirs.ok && theirs.error.kind).toBe('not_found');
		const buyer = await gw.venues(mockJwt('buyer-1', ['buyer']));
		expect(!buyer.ok && [buyer.error.status, buyer.error.code]).toEqual([403, 'insufficient_role']);
		const wrong = await gw.createVenue(memberOf(QUIET), {
			...input,
			layouts: [
				{ ...input.layouts[0], blocks: [input.layouts[0].blocks[0], input.layouts[0].blocks[0]] }
			]
		});
		expect(!wrong.ok && [wrong.error.status, wrong.error.code]).toEqual([400, 'validation_failed']);
		expect(!wrong.ok && wrong.error.details).toEqual([
			{ path: 'layouts.0.blocks.1.id', message: 'duplicate block id' }
		]);
	});
});

describe('gateway client: a referral link opened (C17)', () => {
	const body = { visitorHash: 'a'.repeat(64) };

	it('answers where the code leads, counting a visitor once', async () => {
		const gw = gateway();
		const first = await gw.visitReferral('radio-k7q', body);
		expect(first.ok && first.value).toEqual({
			code: 'RADIO-K7Q',
			label: 'Radio Cuenca',
			active: true,
			eventId: EVENT_ID,
			eventSlug: 'sample-night',
			counted: true
		});
		const again = await gw.visitReferral('RADIO-K7Q', body);
		expect(again.ok && again.value.counted).toBe(false);
		const unknown = await gw.visitReferral('NOPE-1234', body);
		expect(!unknown.ok && unknown.error.kind).toBe('not_found');
	});

	it('gives up at its own deadline, shorter than the client’s', async () => {
		mockGateway.use(
			http.post(`${GATEWAY}/v1/referrals/:code/visits`, async () => {
				await delay(300);
				return HttpResponse.json({});
			})
		);
		const slow = await gateway().visitReferral('RADIO-K7Q', body, 50);
		expect(!slow.ok && [slow.error.kind, slow.error.code, slow.error.message]).toEqual([
			'unavailable',
			'timeout',
			'no answer within 50 ms'
		]);
	});
});

describe('gateway client: referral codes (C16)', () => {
	const owner = () =>
		mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
	const input = { code: 'SPEC-1', label: 'Spec', discount: null, maxTickets: null };

	it('lists an event’s codes newest first, page by page', async () => {
		const gw = gateway();
		const first = await gw.referrals(owner(), EVENT_ID, { limit: 1 });
		if (!first.ok) throw new Error('list');
		expect(first.value.items).toEqual([sampleReferral]);
		expect(first.value.nextCursor).not.toBeNull();
		const second = await gw.referrals(owner(), EVENT_ID, {
			limit: 1,
			cursor: first.value.nextCursor!
		});
		expect(second.ok && second.value).toEqual({ items: [plainReferral], nextCursor: null });
		const bad = await gw.referrals(owner(), EVENT_ID, { cursor: 'not-a-cursor' });
		expect(!bad.ok && [bad.error.status, bad.error.code]).toEqual([400, 'invalid_cursor']);
	});

	it('creates a code, then a taken one is conflict code_taken', async () => {
		const gw = gateway();
		const created = await gw.createReferral(owner(), EVENT_ID, input);
		if (!created.ok) throw new Error('create');
		expect(created.status).toBe(201);
		expect(created.value).toMatchObject({ ...input, eventId: EVENT_ID, active: true, used: false });
		const again = await gw.createReferral(owner(), EVENT_ID, input);
		expect(!again.ok && [again.error.kind, again.error.code]).toEqual(['conflict', 'code_taken']);
	});

	it('reads the results per code, and another business’s are not_found (C19)', async () => {
		const gw = gateway();
		const results = await gw.referralResults(owner(), EVENT_ID);
		if (!results.ok) throw new Error('results');
		expect(results.value.items.map((i) => i.code)).toEqual([
			sampleReferral.code,
			plainReferral.code
		]);
		expect(results.value.total).toEqual({ visits: 0, paidOrders: 0, tickets: 0, discountCents: 0 });
		const theirs = mockJwt('member-2', ['business'], 900, Date.now(), {
			business_id: QUIET_BUSINESS_ID
		});
		const rival = await gw.referralResults(theirs, EVENT_ID);
		expect(!rival.ok && rival.error.kind).toBe('not_found');
	});

	it('a draft or another business’s event is not_found', async () => {
		const gw = gateway();
		const draft = await gw.createReferral(owner(), DRAFT_EVENT_ID, input);
		expect(!draft.ok && draft.error.kind).toBe('not_found');
		const rival = mockJwt('member-2', ['business'], 900, Date.now(), {
			business_id: QUIET_BUSINESS_ID
		});
		const theirs = await gw.referrals(rival, EVENT_ID);
		expect(!theirs.ok && theirs.error.kind).toBe('not_found');
	});

	it('a used code keeps its discount (conflict referral_used) but still turns off', async () => {
		const gw = gateway();
		markReferralUsed(sampleReferral.code);
		const discount = await gw.patchReferral(owner(), EVENT_ID, sampleReferral.code, {
			discount: { kind: 'fixed', amountCents: 500 }
		});
		expect(!discount.ok && [discount.error.kind, discount.error.code]).toEqual([
			'conflict',
			'referral_used'
		]);
		const off = await gw.patchReferral(owner(), EVENT_ID, sampleReferral.code, { active: false });
		expect(off.ok && [off.value.active, off.value.used]).toEqual([false, true]);
	});

	it('a buyer is refused', async () => {
		const buyer = await gateway().referrals(mockJwt('buyer-1', ['buyer']), EVENT_ID);
		expect(!buyer.ok && [buyer.error.status, buyer.error.code]).toEqual([403, 'insufficient_role']);
	});
});
