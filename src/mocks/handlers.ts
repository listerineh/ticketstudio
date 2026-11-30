/**
 * The mocked ticketmesh gateway (MSW). Happy paths answer with the schema-checked fixtures;
 * tests override a route with `errorResponse` to exercise each error. Bearer routes check
 * only that a token is present, the way the sidecars reject a missing one.
 */
import { http, HttpResponse } from 'msw';
import { sample } from './fixtures.js';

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

const signedIn = (request: Request) =>
	request.headers.get('authorization')?.startsWith('Bearer ')
		? null
		: errorResponse(401, 'unauthorized', 'missing bearer token');

export const handlers = [
	http.post(`${GATEWAY}/v1/auth/register`, () =>
		HttpResponse.json(sample.registered, { status: 201 })
	),
	http.post(`${GATEWAY}/v1/auth/token`, async ({ request }) => {
		const body = (await request.json()) as { email?: string; password?: string };
		return body.email === sample.credentials.email && body.password === sample.credentials.password
			? HttpResponse.json(sample.token)
			: errorResponse(401, 'invalid_credentials', 'email or password is incorrect');
	}),

	http.get(`${GATEWAY}/v1/events`, () =>
		HttpResponse.json({ items: [sample.event], nextCursor: null })
	),
	http.get(`${GATEWAY}/v1/events/:id`, ({ params }) =>
		params.id === sample.event.id
			? HttpResponse.json(sample.event)
			: errorResponse(404, 'not_found', `event ${params.id} not found`)
	),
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
	http.post(
		`${GATEWAY}/v1/inventory/holds`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.hold, { status: 201 })
	),
	http.get(
		`${GATEWAY}/v1/inventory/holds/:id`,
		({ request }) => signedIn(request) ?? HttpResponse.json(sample.hold)
	),
	http.delete(
		`${GATEWAY}/v1/inventory/holds/:id`,
		({ request }) => signedIn(request) ?? new HttpResponse(null, { status: 204 })
	),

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
