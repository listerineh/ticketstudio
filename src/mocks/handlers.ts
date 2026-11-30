/**
 * The mocked ticketmesh gateway (MSW). Happy paths answer with the schema-checked fixtures;
 * tests override a route with `errorResponse` to exercise each error. Bearer routes check
 * only that a token is present, the way the sidecars reject a missing one.
 */
import { http, HttpResponse } from 'msw';
import { BUYER_ID, ORGANIZER_ID, mockJwt, sample } from './fixtures.js';
import { activeHolds, getHold, placeHold, releaseHold } from './holds.js';
import { availabilityFor, largeEvent, mixedEvent, takenSeats } from './venues.js';

/** Every event the mock knows, layout v1 and v2. */
const events = [sample.event, mixedEvent, largeEvent];

export const GATEWAY = 'http://gateway.mock';

/** The ticketmesh error envelope with a status. */
export function errorResponse(
	status: number,
	code: string,
	message = code,
	init: { details?: unknown; headers?: Record<string, string> } = {}
) {
	const error: Record<string, unknown> = { code, message, request_id: 'mock-request-id' };
	if (init.details !== undefined) error.details = init.details;
	return HttpResponse.json({ error }, { status, headers: init.headers });
}

interface MockUser {
	id: string;
	password: string;
	roles: string[];
}

/** Seeded accounts; registrations add buyers. Reset between tests with `resetMockUsers`. */
const users = new Map<string, MockUser>();
export function resetMockUsers() {
	users.clear();
	users.set(sample.credentials.email, {
		id: BUYER_ID,
		password: sample.credentials.password,
		roles: ['buyer']
	});
	users.set(sample.organizer.email, {
		id: ORGANIZER_ID,
		password: sample.organizer.password,
		roles: ['organizer']
	});
}
resetMockUsers();

/**
 * The buyer a request acts for, as the sidecar would set X-User-Id: the token's subject. A
 * token that is not a JWT (unit tests pass plain strings) stands for itself.
 */
function buyerOf(request: Request): string {
	const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
	try {
		return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()).sub ?? token;
	} catch {
		return token;
	}
}

const signedIn = (request: Request) =>
	request.headers.get('authorization')?.startsWith('Bearer ')
		? null
		: errorResponse(401, 'unauthorized', 'missing bearer token');

export const handlers = [
	http.post(`${GATEWAY}/v1/auth/register`, async ({ request }) => {
		const { email, password } = (await request.json()) as { email: string; password: string };
		if (users.has(email)) return errorResponse(409, 'email_taken', 'email already registered');
		const id = crypto.randomUUID();
		users.set(email, { id, password, roles: ['buyer'] });
		return HttpResponse.json({ id, email, roles: ['buyer'] }, { status: 201 });
	}),
	http.post(`${GATEWAY}/v1/auth/token`, async ({ request }) => {
		const { email, password } = (await request.json()) as { email: string; password: string };
		const user = users.get(email);
		if (!user || user.password !== password)
			return errorResponse(401, 'invalid_credentials', 'email or password is incorrect');
		return HttpResponse.json(
			{ access_token: mockJwt(user.id, user.roles), token_type: 'Bearer', expires_in: 900 },
			{ headers: { 'cache-control': 'no-store' } }
		);
	}),

	http.get(`${GATEWAY}/v1/events`, ({ request }) => {
		const status = new URL(request.url).searchParams.get('status');
		const items = events.filter((e) => !status || e.status === status);
		return HttpResponse.json({ items, nextCursor: null });
	}),
	http.get(`${GATEWAY}/v1/events/slug/:slug`, ({ params }) => {
		const event = events.find((e) => e.slug === params.slug);
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.slug} not found`);
	}),
	http.get(`${GATEWAY}/v1/events/:id`, ({ params }) => {
		const event = events.find((e) => e.id === params.id);
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.id} not found`);
	}),
	http.post(
		`${GATEWAY}/v1/events`,
		({ request }) =>
			signedIn(request) ?? HttpResponse.json({ ...sample.event, status: 'draft' }, { status: 201 })
	),
	http.post(
		`${GATEWAY}/v1/events/:id/publish`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.event)
	),

	http.get(`${GATEWAY}/v1/inventory/events/:id/seats`, () => HttpResponse.json(sample.seats)),
	http.get(`${GATEWAY}/v1/inventory/events/:id/availability`, ({ params }) => {
		const event = events.find((e) => e.id === params.id && e.status === 'published');
		return event
			? HttpResponse.json(availabilityFor(event))
			: errorResponse(404, 'not_found', `no inventory for event ${params.id}`);
	}),
	http.post(`${GATEWAY}/v1/inventory/holds`, async ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const key = request.headers.get('idempotency-key') ?? '';
		if (!/^[A-Za-z0-9._-]{8,128}$/.test(key))
			return errorResponse(400, 'idempotency_key_required', 'send an Idempotency-Key header');
		const body = (await request.json()) as { eventId?: string; seatIds?: string[] };
		const event = events.find((e) => e.id === body.eventId);
		const result = placeHold(event, buyerOf(request), key, body, takenSeats);
		switch (result.kind) {
			case 'created':
				return HttpResponse.json(result.hold, { status: 201 });
			case 'replayed':
				return HttpResponse.json(result.hold, { headers: { 'idempotent-replayed': 'true' } });
			case 'unavailable':
				return errorResponse(409, 'seats_unavailable', 'some seats are not available', {
					details: { unavailable: result.seats }
				});
			case 'invalid':
				return errorResponse(400, 'validation_failed', result.message);
			case 'key_reused':
				return errorResponse(
					422,
					'idempotency_key_reused',
					'this Idempotency-Key was used for a different request'
				);
			case 'not_found':
				return errorResponse(404, 'not_found', `no inventory for event ${body.eventId}`);
		}
	}),
	http.get(`${GATEWAY}/v1/inventory/holds`, ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		return HttpResponse.json({ items: activeHolds(buyerOf(request)) });
	}),
	http.get(`${GATEWAY}/v1/inventory/holds/:id`, ({ request, params }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const hold = getHold(String(params.id), buyerOf(request));
		return hold ? HttpResponse.json(hold) : errorResponse(404, 'not_found', 'hold not found');
	}),
	http.delete(`${GATEWAY}/v1/inventory/holds/:id`, ({ request, params }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		switch (releaseHold(String(params.id), buyerOf(request))) {
			case 'released':
				return new HttpResponse(null, { status: 204 });
			case 'not_active':
				return errorResponse(
					409,
					'hold_not_active',
					'hold is already released, expired or confirmed'
				);
			default:
				return errorResponse(404, 'not_found', 'hold not found');
		}
	}),

	http.post(
		`${GATEWAY}/v1/orders`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.order, { status: 201 })
	),
	http.get(
		`${GATEWAY}/v1/orders/:id`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.order)
	),

	http.get(
		`${GATEWAY}/v1/notifications`,
		({ request }) => signedIn(request) ?? HttpResponse.json({ items: [sample.notification] })
	),
	http.post(
		`${GATEWAY}/v1/notifications/ws-ticket`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.wsTicket, { status: 201 })
	)
];
