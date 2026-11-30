import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../mocks/handlers.js';
import { EVENT_ID, HOLD_ID, sample } from '../../mocks/fixtures.js';
import { mockGateway } from '../../mocks/node.js';
import { ContractError, createGateway } from './gateway.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => mockGateway.resetHandlers());
afterAll(() => mockGateway.close());

const gateway = (options: Partial<Parameters<typeof createGateway>[0]> = {}) =>
	createGateway({ baseUrl: GATEWAY, requestId: () => 'req-00000001', ...options });

describe('gateway client: happy paths against the mock', () => {
	it('exchanges credentials for a token', async () => {
		const result = await gateway().token(sample.credentials);
		expect(result.ok && result.value).toMatchObject({ token_type: 'Bearer', expires_in: 900 });
	});

	it('lists, reads and checks seats of events', async () => {
		const gw = gateway();
		const page = await gw.listEvents({ status: 'published', limit: 10 });
		expect(page.ok && page.value.items[0].id).toBe(EVENT_ID);
		expect((await gw.getEvent(EVENT_ID)).ok).toBe(true);
		const seats = await gw.seats(EVENT_ID);
		expect(seats.ok && seats.value.available).toBe(18);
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
		expect(await gateway().releaseHold('t', HOLD_ID)).toEqual({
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
