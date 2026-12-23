/**
 * The mocked ticketmesh gateway (MSW). Happy paths answer with the schema-checked fixtures;
 * tests override a route with `errorResponse` to exercise each error. Bearer routes check
 * only that a token is present, the way the sidecars reject a missing one.
 */
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { sample } from './fixtures.js';
import {
	addUser,
	businessAuditLog,
	createBusiness,
	findUser,
	issueTokens,
	businessesByIds,
	listBusinesses,
	refresh
} from './accounts.js';
import { z } from 'zod';
import {
	ADMIN_EVENT_PAGE,
	ADMIN_EVENT_QUERY,
	AUDIT_PAGE,
	BUSINESS_IDS_MAX,
	EventStatus,
	CancelInput,
	UnpublishInput,
	EVENT_PAGE,
	NEAR,
	PROBLEM_PAGE,
	REVENUE_DAYS_MAX,
	RetryInput,
	RevenueBy,
	Timestamp,
	EventDraftCreate,
	EventDraftPatch,
	ORDER_PAGE,
	OrderFromHold,
	OrderQuoteInput,
	VENUE_PAGE,
	BUSINESS_PAGE,
	VenueInput,
	VenueUpdate,
	REFERRAL_PAGE,
	ReferralInput,
	ReferralPatch,
	ReferralVisitInput
} from '#lib/api/schemas.js';
import { createVenue, listVenues, putVenue, venueOf } from './venue-library.js';
import {
	createReferral,
	listReferrals,
	patchReferral,
	recordVisit,
	referralResults
} from './referrals.js';
import { mockSearch } from './geocoder.js';
import { NOMINATIM_SEARCH } from '#lib/server/geocode.js';
import { publishAvailability } from './availability-feed.js';
import {
	activeHolds,
	getHold,
	onHoldsChange,
	placeHold,
	releaseEventHolds,
	releaseHold
} from './holds.js';
import { issueTicket } from './notifier.js';
import {
	eventRefunds,
	getOrder,
	listOrders,
	placeOrderFromHold,
	quoteOrder,
	refundEvent
} from './orders.js';
import { eventSales, problems, retryLog, retryProblem, revenue } from './reporting.js';
import { availabilityFor, background } from './venues.js';
import {
	type Caller,
	adminEvent,
	adminEvents,
	auditLog,
	businessEvents,
	cancelEvent,
	citiesOnSale,
	createEvent,
	draftOf,
	eventById,
	eventsNear,
	publicEvent,
	publicRead,
	patchDraft,
	publishEvent,
	unpublishEvent,
	upcomingEvents
} from './catalog.js';

// A hold placed, released, paid or run out reaches the event's channel (C3) at once.
onHoldsChange((eventId) => {
	const event = eventById(eventId);
	if (event) publishAvailability(event, availabilityFor);
});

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

/**
 * The buyer a request acts for, as the sidecar would set X-User-Id: the token's subject. A
 * token that is not a JWT (unit tests pass plain strings) stands for itself.
 */
/** The token's claims, or null when there is none or it is not a JWT. */
function claimsOf(
	request: Request
): { sub?: string; roles?: string[]; business_id?: string; email?: string } | null {
	const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
	try {
		return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString());
	} catch {
		return null;
	}
}

function buyerOf(request: Request): string {
	const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
	try {
		return JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString()).sub ?? token;
	} catch {
		return token;
	}
}

/** The caller as catalog's sidecar describes it: X-User-Id and, for a member, X-Business-Id. */
function callerOf(request: Request): Caller | null {
	const claims = claimsOf(request);
	if (!claims?.sub) return null;
	return { userId: claims.sub, businessId: claims.business_id };
}

/** An admin, as the sidecar's `role:admin` policy checks it: 401 without a token, 403 otherwise. */
function adminOf(request: Request): { id: string; email: string } | Response {
	const claims = claimsOf(request);
	if (!claims?.sub) return errorResponse(401, 'unauthorized', 'missing bearer token');
	if (!claims.roles?.includes('admin'))
		return errorResponse(403, 'insufficient_role', 'admin only');
	return { id: claims.sub, email: claims.email ?? '' };
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A page size from the query, or a 400 naming its bounds. */
function limitOf(
	query: URLSearchParams,
	bounds: { min: number; max: number; default: number }
): number | Response {
	const limit = Number(query.get('limit') ?? bounds.default);
	return Number.isInteger(limit) && limit >= bounds.min && limit <= bounds.max
		? limit
		: errorResponse(400, 'validation_failed', `limit: ${bounds.min} to ${bounds.max}`);
}

/** An optional id filter: absent or empty is none; anything else must be a uuid. */
function idFilter(query: URLSearchParams, name: string): string | undefined | Response {
	const value = query.get(name) || undefined;
	return value === undefined || uuidPattern.test(value)
		? value
		: errorResponse(400, 'validation_failed', `${name}: an id`);
}

const badCursor = () => errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');

/** A page only admins read, by `limit` and `cursor`. */
function adminPage(
	request: Request,
	bounds: { min: number; max: number; default: number },
	read: (limit: number, cursor: string | null) => JsonBodyType | null
): Response {
	const admin = adminOf(request);
	if (admin instanceof Response) return admin;
	const query = new URL(request.url).searchParams;
	const limit = limitOf(query, bounds);
	if (limit instanceof Response) return limit;
	const page = read(limit, query.get('cursor'));
	return page ? HttpResponse.json(page) : badCursor();
}

/**
 * A business member's business, as the sidecar's `role:business` policy and catalog check it:
 * 401 without a token, 403 for anyone else. Otherwise the business id.
 */
function businessMember(request: Request): string | Response {
	const claims = claimsOf(request);
	if (!claims?.sub) return errorResponse(401, 'unauthorized', 'missing bearer token');
	if (!claims.roles?.includes('business') || !claims.business_id)
		return errorResponse(403, 'insufficient_role', 'business members only');
	return claims.business_id;
}

/** 400 as catalog answers a body it refuses: each wrong field's path and message as details. */
const invalid = (error: z.ZodError) =>
	errorResponse(400, 'validation_failed', 'request is invalid', {
		details: error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
	});

const signedIn = (request: Request) =>
	request.headers.get('authorization')?.startsWith('Bearer ')
		? null
		: errorResponse(401, 'unauthorized', 'missing bearer token');

export const handlers = [
	http.post(`${GATEWAY}/v1/auth/register`, async ({ request }) => {
		const { email, password } = (await request.json()) as { email: string; password: string };
		const id = crypto.randomUUID();
		if (!addUser(email, { id, password, roles: ['buyer'] }))
			return errorResponse(409, 'email_taken', 'email already registered');
		return HttpResponse.json({ id, email, roles: ['buyer'] }, { status: 201 });
	}),
	http.post(`${GATEWAY}/v1/auth/token`, async ({ request }) => {
		const { email, password } = (await request.json()) as { email: string; password: string };
		const user = findUser(email);
		if (!user || user.password !== password)
			return errorResponse(401, 'invalid_credentials', 'email or password is incorrect');
		return HttpResponse.json(issueTokens(email), { headers: { 'cache-control': 'no-store' } });
	}),
	http.post(`${GATEWAY}/v1/auth/refresh`, async ({ request }) => {
		const { refresh_token } = (await request.json()) as { refresh_token?: string };
		const next = refresh_token ? refresh(refresh_token) : null;
		if (!next) return errorResponse(401, 'invalid_refresh', 'refresh token is not valid');
		return HttpResponse.json(next, { headers: { 'cache-control': 'no-store' } });
	}),
	http.post(`${GATEWAY}/v1/admin/businesses`, async ({ request }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const body = (await request.json()) as {
			name: string;
			member: { email: string; password: string };
		};
		const business = createBusiness(body.name.trim(), body.member, admin);
		if (!business) return errorResponse(409, 'email_taken', 'email already registered');
		return HttpResponse.json(business, { status: 201 });
	}),
	// C20: every business, the newest first, for admins.
	http.get(`${GATEWAY}/v1/admin/businesses`, ({ request }) => {
		const roles = claimsOf(request)?.roles ?? [];
		if (!roles.length) return errorResponse(401, 'unauthorized', 'missing bearer token');
		if (!roles.includes('admin')) return errorResponse(403, 'insufficient_role', 'admin only');
		const query = new URL(request.url).searchParams;
		const ids = query.get('ids');
		if (ids !== null) {
			const list = ids.split(',');
			if (list.length > BUSINESS_IDS_MAX || !list.every((id) => uuidPattern.test(id)))
				return errorResponse(400, 'validation_failed', `ids: 1 to ${BUSINESS_IDS_MAX} ids`);
			return HttpResponse.json({ items: businessesByIds(list), nextCursor: null });
		}
		const limit = Number(query.get('limit') ?? BUSINESS_PAGE.default);
		if (!Number.isInteger(limit) || limit < BUSINESS_PAGE.min || limit > BUSINESS_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${BUSINESS_PAGE.min} to ${BUSINESS_PAGE.max}`
			);
		const page = listBusinesses(limit, query.get('cursor'));
		return page
			? HttpResponse.json(page)
			: errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
	}),

	// C21: every event, in any status, by its date, latest first; and one by id.
	http.get(`${GATEWAY}/v1/admin/events`, ({ request }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const query = new URL(request.url).searchParams;
		const limit = limitOf(query, ADMIN_EVENT_PAGE);
		if (limit instanceof Response) return limit;
		const business = idFilter(query, 'business');
		if (business instanceof Response) return business;
		const status = query.get('status') || undefined;
		if (status !== undefined && !EventStatus.safeParse(status).success)
			return errorResponse(400, 'validation_failed', 'status: draft, published or cancelled');
		const q = query.get('q')?.trim() || undefined;
		if (q !== undefined && q.length > ADMIN_EVENT_QUERY.max)
			return errorResponse(
				400,
				'validation_failed',
				`q: at most ${ADMIN_EVENT_QUERY.max} characters`
			);
		const page = adminEvents({
			status: status as EventStatus | undefined,
			business,
			q,
			limit,
			cursor: query.get('cursor')
		});
		return page ? HttpResponse.json(page) : badCursor();
	}),
	http.get(`${GATEWAY}/v1/admin/events/:id`, ({ request, params }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const event = adminEvent(String(params.id));
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.id} not found`);
	}),
	// C22: back to draft with a reason; the audit row with it; inventory frees the open holds.
	http.post(`${GATEWAY}/v1/admin/events/:id/unpublish`, async ({ request, params }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const body = UnpublishInput.safeParse(await request.json().catch(() => null));
		if (!body.success)
			return errorResponse(400, 'validation_failed', 'reason: 1 to 500 characters');
		const result = unpublishEvent(String(params.id), admin, body.data.reason);
		if (!result.ok)
			return result.status === 404
				? errorResponse(404, 'not_found', result.message)
				: errorResponse(409, 'event_not_published', result.message);
		releaseEventHolds(result.event.id);
		return HttpResponse.json(result.event);
	}),
	// C23: cancelled for good; inventory frees the open holds, orders refunds the paid orders.
	http.post(`${GATEWAY}/v1/admin/events/:id/cancel`, async ({ request, params }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const body = CancelInput.safeParse(await request.json().catch(() => null));
		if (!body.success)
			return errorResponse(400, 'validation_failed', 'reason: 1 to 500 characters');
		const result = cancelEvent(String(params.id), admin, body.data.reason);
		if (!result.ok)
			return result.status === 404
				? errorResponse(404, 'not_found', result.message)
				: errorResponse(409, 'event_not_cancellable', result.message);
		releaseEventHolds(result.event.id);
		refundEvent(result.event.id);
		return HttpResponse.json(result.event);
	}),
	// C23: how many paid orders, and how many the cancellation has refunded.
	http.get(`${GATEWAY}/v1/admin/events/:id/refunds`, ({ request, params }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const id = String(params.id);
		return uuidPattern.test(id)
			? HttpResponse.json(eventRefunds(id))
			: errorResponse(400, 'validation_failed', 'id: a UUID');
	}),
	// C24: the audit log, newest first.
	http.get(`${GATEWAY}/v1/admin/audit`, ({ request }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const query = new URL(request.url).searchParams;
		const limit = limitOf(query, AUDIT_PAGE);
		if (limit instanceof Response) return limit;
		const event = idFilter(query, 'event');
		if (event instanceof Response) return event;
		const business = idFilter(query, 'business');
		if (business instanceof Response) return business;
		const page = auditLog({ event, business, limit, cursor: query.get('cursor') });
		return page ? HttpResponse.json(page) : badCursor();
	}),
	// C24, the rows other services keep (F6 slice d): auth's businesses and reporting's retries.
	http.get(`${GATEWAY}/v1/admin/audit/businesses`, ({ request }) =>
		adminPage(request, AUDIT_PAGE, businessAuditLog)
	),
	http.get(`${GATEWAY}/v1/admin/audit/retries`, ({ request }) =>
		adminPage(request, AUDIT_PAGE, retryLog)
	),

	// C26: what came in, what went wrong, and a dead letter sent again.
	http.get(`${GATEWAY}/v1/admin/reports/revenue`, ({ request }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const query = new URL(request.url).searchParams;
		const range = z
			.object({ from: z.iso.date(), to: z.iso.date(), by: RevenueBy.default('day') })
			.safeParse({
				from: query.get('from'),
				to: query.get('to'),
				by: query.get('by') || undefined
			});
		if (!range.success) return invalid(range.error);
		const { from, to, by } = range.data;
		const days = (Date.parse(to) - Date.parse(from)) / (24 * 3600_000) + 1;
		if (days < 1 || days > REVENUE_DAYS_MAX)
			return errorResponse(400, 'validation_failed', `to: 1 to ${REVENUE_DAYS_MAX} days from from`);
		return HttpResponse.json(revenue(from, to, by));
	}),
	http.get(`${GATEWAY}/v1/admin/reports/problems`, ({ request }) =>
		adminPage(request, PROBLEM_PAGE, problems)
	),
	http.post(`${GATEWAY}/v1/admin/reports/problems/:id/retry`, async ({ request, params }) => {
		const admin = adminOf(request);
		if (admin instanceof Response) return admin;
		const body = RetryInput.safeParse(await request.json().catch(() => null));
		if (!body.success)
			return errorResponse(400, 'validation_failed', 'reason: 1 to 500 characters');
		const result = retryProblem(String(params.id), admin, body.data.reason);
		return result.ok
			? HttpResponse.json(result.entry)
			: errorResponse(result.code === 'not_found' ? 404 : 409, result.code);
	}),
	// C26: how one of the business's events sells.
	http.get(`${GATEWAY}/v1/business/events/:id/sales`, ({ request, params }) => {
		const business = businessMember(request);
		if (business instanceof Response) return business;
		const sales = eventSales(String(params.id), business);
		return sales
			? HttpResponse.json(sales)
			: errorResponse(404, 'not_found', `event ${params.id} not found`);
	}),

	// Public reads: published events only; a draft is not found (C1, owner 2026-12-09).
	// C12: upcoming ones (from now minus 3 hours, or `from`), of one city if asked, soonest first.
	http.get(`${GATEWAY}/v1/events`, ({ request }) => {
		const query = new URL(request.url).searchParams;
		const status = query.get('status');
		const limit = Number(query.get('limit') ?? EVENT_PAGE.default);
		if (!Number.isInteger(limit) || limit < EVENT_PAGE.min || limit > EVENT_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${EVENT_PAGE.min} to ${EVENT_PAGE.max}`
			);
		const from = query.get('from');
		if (from !== null && !Timestamp.safeParse(from).success)
			return errorResponse(400, 'validation_failed', 'from: an ISO 8601 date and time');
		const city = query.get('city')?.trim();
		if (city !== undefined && (city.length < 1 || city.length > 100))
			return errorResponse(400, 'validation_failed', 'city: 1 to 100 characters');
		if (status && status !== 'published') return HttpResponse.json({ items: [], nextCursor: null });
		const page = upcomingEvents({
			city,
			from: from === null ? undefined : new Date(from),
			limit,
			cursor: query.get('cursor') ?? undefined
		});
		return page
			? HttpResponse.json(page)
			: errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
	}),
	// C13: the cities with upcoming published events. Before `/v1/events/:id`, as in catalog.
	http.get(`${GATEWAY}/v1/events/cities`, () => HttpResponse.json(citiesOnSale())),
	// C14: published events with a pin near a point, nearest first. Before `/v1/events/:id` too.
	http.get(`${GATEWAY}/v1/events/near`, ({ request }) => {
		const query = new URL(request.url).searchParams;
		const number = (name: string) => {
			const raw = query.get(name);
			return raw === null || raw.trim() === '' ? undefined : Number(raw);
		};
		const lat = number('lat');
		const lng = number('lng');
		if (lat === undefined || !Number.isFinite(lat) || lat < -90 || lat > 90)
			return errorResponse(400, 'validation_failed', 'lat: -90 to 90');
		if (lng === undefined || !Number.isFinite(lng) || lng < -180 || lng > 180)
			return errorResponse(400, 'validation_failed', 'lng: -180 to 180');
		const radiusKm = number('radiusKm') ?? NEAR.radiusKm.default;
		if (!Number.isFinite(radiusKm) || radiusKm < NEAR.radiusKm.min || radiusKm > NEAR.radiusKm.max)
			return errorResponse(
				400,
				'validation_failed',
				`radiusKm: ${NEAR.radiusKm.min} to ${NEAR.radiusKm.max}`
			);
		const offset = number('offset') ?? 0;
		if (!Number.isInteger(offset) || offset < 0 || offset >= NEAR.results)
			return errorResponse(400, 'validation_failed', `offset: 0 to ${NEAR.results - 1}`);
		return HttpResponse.json(eventsNear({ point: { lat, lng }, radiusKm, offset }));
	}),
	http.get(`${GATEWAY}/v1/events/slug/:slug`, ({ params }) => {
		const event = publicRead({ slug: String(params.slug) });
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.slug} not found`);
	}),
	http.get(`${GATEWAY}/v1/events/:id`, ({ params }) => {
		const event = publicRead({ id: String(params.id) });
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.id} not found`);
	}),
	// Writes: the sidecar lets role business through; catalog checks the business.
	http.post(`${GATEWAY}/v1/events`, async ({ request }) => {
		const caller = callerOf(request);
		if (!caller) return errorResponse(401, 'unauthorized', 'missing bearer token');
		const input = EventDraftCreate.safeParse(await request.json().catch(() => null));
		if (!input.success) return errorResponse(400, 'validation_failed', input.error.message);
		const result = createEvent(input.data, caller);
		if (!result.ok)
			return errorResponse(
				result.status,
				result.status === 403 ? 'forbidden' : 'conflict',
				result.message
			);
		return HttpResponse.json(result.event, {
			status: 201,
			headers: { location: `/v1/events/${result.event.id}` }
		});
	}),
	http.post(`${GATEWAY}/v1/events/:id/publish`, ({ request, params }) => {
		const caller = callerOf(request);
		if (!caller) return errorResponse(401, 'unauthorized', 'missing bearer token');
		const result = publishEvent(String(params.id), caller);
		if (result.ok) return HttpResponse.json(result.event);
		if (result.status === 422)
			return errorResponse(422, 'event_incomplete', result.message, {
				details: { missing: result.missing }
			});
		const code = { 403: 'forbidden', 404: 'not_found', 409: 'conflict' }[result.status];
		return errorResponse(result.status, code, result.message);
	}),
	// C11, slice d: a draft of the caller's business changes at the version it was read at.
	http.patch(`${GATEWAY}/v1/events/:id`, async ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const patch = EventDraftPatch.safeParse(await request.json().catch(() => null));
		if (!patch.success) return invalid(patch.error);
		const result = patchDraft(String(params.id), patch.data, member);
		if (result.ok) return HttpResponse.json(result.event);
		return result.status === 404
			? errorResponse(404, 'not_found', result.message)
			: errorResponse(409, result.code, result.message);
	}),
	// C11: the caller's business's events, every status, newest first.
	http.get(`${GATEWAY}/v1/business/events`, ({ request }) => {
		const claims = claimsOf(request);
		if (!claims?.sub) return errorResponse(401, 'unauthorized', 'missing bearer token');
		if (!claims.roles?.includes('business') || !claims.business_id)
			return errorResponse(403, 'insufficient_role', 'business members only');
		const query = new URL(request.url).searchParams;
		const limit = Number(query.get('limit') ?? EVENT_PAGE.default);
		if (!Number.isInteger(limit) || limit < EVENT_PAGE.min || limit > EVENT_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${EVENT_PAGE.min} to ${EVENT_PAGE.max}`
			);
		const page = businessEvents(claims.business_id, limit, query.get('cursor'));
		return page
			? HttpResponse.json(page)
			: errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
	}),

	http.get(`${GATEWAY}/v1/business/events/:id`, ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const event = draftOf(String(params.id), member);
		return event
			? HttpResponse.json(event)
			: errorResponse(404, 'not_found', `event ${params.id} not found`);
	}),

	// C10: the caller's business's venues and their saved layouts.
	http.get(`${GATEWAY}/v1/business/venues`, ({ request }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const query = new URL(request.url).searchParams;
		const limit = Number(query.get('limit') ?? VENUE_PAGE.default);
		if (!Number.isInteger(limit) || limit < VENUE_PAGE.min || limit > VENUE_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${VENUE_PAGE.min} to ${VENUE_PAGE.max}`
			);
		const page = listVenues(member, limit, query.get('cursor'));
		return page
			? HttpResponse.json(page)
			: errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
	}),
	http.post(`${GATEWAY}/v1/business/venues`, async ({ request }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const input = VenueInput.safeParse(await request.json().catch(() => null));
		if (!input.success) return invalid(input.error);
		const venue = createVenue(input.data, member);
		return HttpResponse.json(venue, {
			status: 201,
			headers: { location: `/v1/business/venues/${venue.id}` }
		});
	}),
	http.get(`${GATEWAY}/v1/business/venues/:id`, ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const venue = venueOf(String(params.id), member);
		return venue
			? HttpResponse.json(venue)
			: errorResponse(404, 'not_found', `venue ${params.id} not found`);
	}),
	http.put(`${GATEWAY}/v1/business/venues/:id`, async ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const update = VenueUpdate.safeParse(await request.json().catch(() => null));
		if (!update.success) return invalid(update.error);
		const result = putVenue(String(params.id), update.data, member);
		if (result.ok) return HttpResponse.json(result.venue);
		return errorResponse(
			result.status,
			result.status === 404 ? 'not_found' : 'conflict',
			result.message
		);
	}),

	// C16: referral codes on the caller's business's published events (promotions, F5 slice a).
	http.get(`${GATEWAY}/v1/business/events/:id/referrals`, ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const query = new URL(request.url).searchParams;
		const limit = Number(query.get('limit') ?? REFERRAL_PAGE.default);
		if (!Number.isInteger(limit) || limit < REFERRAL_PAGE.min || limit > REFERRAL_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${REFERRAL_PAGE.min} to ${REFERRAL_PAGE.max}`
			);
		const page = listReferrals(String(params.id), member, limit, query.get('cursor'));
		if (page === 'not_found')
			return errorResponse(404, 'not_found', `event ${params.id} not found`);
		if (page === 'invalid_cursor')
			return errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
		return HttpResponse.json(page);
	}),
	// C19: results per code (promotions, F5 slice d), every code of the event, not paged.
	http.get(`${GATEWAY}/v1/business/events/:id/referrals/results`, ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const results = referralResults(String(params.id), member);
		if (!results) return errorResponse(404, 'not_found', `event ${params.id} not found`);
		return HttpResponse.json(results);
	}),
	http.post(`${GATEWAY}/v1/business/events/:id/referrals`, async ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const input = ReferralInput.safeParse(await request.json().catch(() => null));
		if (!input.success) return invalid(input.error);
		const result = createReferral(String(params.id), input.data, member);
		if (!result.ok)
			return result.status === 404
				? errorResponse(404, 'not_found', result.message)
				: errorResponse(409, result.code, result.message);
		return HttpResponse.json(result.referral, {
			status: 201,
			headers: {
				location: `/v1/business/events/${params.id}/referrals/${result.referral.code}`
			}
		});
	}),
	http.patch(`${GATEWAY}/v1/business/events/:id/referrals/:code`, async ({ request, params }) => {
		const member = businessMember(request);
		if (member instanceof Response) return member;
		const patch = ReferralPatch.safeParse(await request.json().catch(() => null));
		if (!patch.success) return invalid(patch.error);
		const result = patchReferral(String(params.id), String(params.code), patch.data, member);
		if (result.ok) return HttpResponse.json(result.referral);
		return result.status === 404
			? errorResponse(404, 'not_found', result.message)
			: errorResponse(409, result.code, result.message);
	}),
	// C17: a referral link opened (public; promotions, F5 slice b).
	http.post(`${GATEWAY}/v1/referrals/:code/visits`, async ({ request, params }) => {
		const input = ReferralVisitInput.safeParse(await request.json().catch(() => null));
		if (!input.success) return invalid(input.error);
		const visit = recordVisit(String(params.code), input.data.visitorHash);
		return visit
			? HttpResponse.json(visit)
			: errorResponse(404, 'not_found', `referral ${params.code} not found`);
	}),

	http.get(`${GATEWAY}/v1/inventory/events/:id/seats`, () => HttpResponse.json(sample.seats)),
	http.get(`${GATEWAY}/v1/inventory/events/:id/availability`, ({ params }) => {
		const event = publicEvent(String(params.id));
		return event
			? HttpResponse.json(publishAvailability(event, availabilityFor))
			: errorResponse(404, 'not_found', `no inventory for event ${params.id}`);
	}),
	http.post(`${GATEWAY}/v1/inventory/holds`, async ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const key = request.headers.get('idempotency-key') ?? '';
		if (!/^[A-Za-z0-9._-]{8,128}$/.test(key))
			return errorResponse(400, 'idempotency_key_required', 'send an Idempotency-Key header');
		const body = (await request.json()) as { eventId?: unknown };
		const event = typeof body.eventId === 'string' ? publicEvent(body.eventId) : undefined;
		const result = placeHold(event, buyerOf(request), key, body, background);
		switch (result.kind) {
			case 'created':
				return HttpResponse.json(result.hold, { status: 201 });
			case 'replayed':
				return HttpResponse.json(result.hold, { headers: { 'idempotent-replayed': 'true' } });
			case 'unavailable':
				return errorResponse(409, 'seats_unavailable', 'some seats are not available', {
					details: { unavailable: result.seats }
				});
			case 'zone_unavailable':
				return errorResponse(409, 'zone_unavailable', 'not enough places left', {
					details: { zones: result.zones }
				});
			case 'limit_exceeded':
				return errorResponse(422, 'limit_exceeded', "over this event's purchase limit", {
					details: { limit: result.limit }
				});
			case 'one_per_account':
				return errorResponse(
					409,
					'one_per_account',
					'this account already holds or bought its ticket for this event'
				);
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

	// C18: what an order from a hold would cost, with a referral code (F5 slice c).
	http.post(`${GATEWAY}/v1/orders/quote`, async ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const input = OrderQuoteInput.safeParse(await request.json().catch(() => null));
		if (!input.success) return errorResponse(400, 'validation_failed', input.error.message);
		const result = quoteOrder(buyerOf(request), input.data);
		switch (result.kind) {
			case 'quote':
				return HttpResponse.json(result.quote);
			case 'hold_not_found':
				return errorResponse(404, 'not_found', 'hold not found');
			case 'hold_expired':
				return errorResponse(409, 'hold_expired', 'the hold lapsed');
			case 'hold_not_active':
				return errorResponse(409, 'hold_not_active', 'the hold is released or already paid');
		}
	}),
	http.post(`${GATEWAY}/v1/orders`, async ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const body: unknown = await request.json();
		// An order for seats (the original saga) answers with the sample order.
		if (!(body && typeof body === 'object' && 'holdId' in body))
			return HttpResponse.json(sample.order, { status: 201 });
		const fromHold = OrderFromHold.safeParse(body);
		if (!fromHold.success) return errorResponse(400, 'validation_failed', fromHold.error.message);
		const key = request.headers.get('idempotency-key') ?? '';
		if (!/^[A-Za-z0-9._-]{8,128}$/.test(key))
			return errorResponse(400, 'idempotency_key_required', 'send an Idempotency-Key header');
		const result = placeOrderFromHold(buyerOf(request), key, fromHold.data);
		switch (result.kind) {
			case 'created':
				return HttpResponse.json(result.order, {
					status: 201,
					headers: { location: `/v1/orders/${result.order.orderId}` }
				});
			case 'replayed':
				return HttpResponse.json(result.order, { headers: { 'idempotent-replayed': 'true' } });
			case 'hold_not_found':
				return errorResponse(404, 'not_found', 'hold not found');
			case 'hold_expired':
				return errorResponse(409, 'hold_expired', 'the hold lapsed');
			case 'hold_not_active':
				return errorResponse(409, 'hold_not_active', 'the hold is released or already paid');
			case 'order_in_progress':
				return errorResponse(409, 'order_in_progress', 'an order is already paying this hold', {
					details: { orderId: result.orderId }
				});
			case 'price_changed':
				return errorResponse(409, 'price_changed', 'the price is not the one shown', {
					details: result.quote
				});
			case 'payment_required':
				return errorResponse(422, 'payment_required', 'an order with a total above 0 needs a card');
			case 'amount_too_small':
				return errorResponse(422, 'amount_too_small', 'a card is charged 0.50 at least');
			case 'key_reused':
				return errorResponse(
					422,
					'idempotency_key_reused',
					'this Idempotency-Key was used for a different order'
				);
		}
	}),
	http.get(`${GATEWAY}/v1/orders`, ({ request }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const query = new URL(request.url).searchParams;
		const limit = Number(query.get('limit') ?? ORDER_PAGE.default);
		if (!Number.isInteger(limit) || limit < ORDER_PAGE.min || limit > ORDER_PAGE.max)
			return errorResponse(
				400,
				'validation_failed',
				`limit: ${ORDER_PAGE.min} to ${ORDER_PAGE.max}`
			);
		const page = listOrders(buyerOf(request), limit, query.get('cursor'));
		return page
			? HttpResponse.json(page)
			: errorResponse(400, 'invalid_cursor', 'this cursor is not one of ours');
	}),
	http.get(`${GATEWAY}/v1/orders/:id`, ({ request, params }) => {
		const denied = signedIn(request);
		if (denied) return denied;
		const order = getOrder(String(params.id), buyerOf(request));
		if (order) return HttpResponse.json(order);
		return params.id === sample.order.orderId
			? HttpResponse.json(sample.order)
			: errorResponse(404, 'not_found', 'order not found');
	}),

	http.get(
		`${GATEWAY}/v1/notifications`,
		({ request }) => signedIn(request) ?? HttpResponse.json({ items: [sample.notification] })
	),
	http.post(
		`${GATEWAY}/v1/notifications/ws-ticket`,
		({ request }) =>
			signedIn(request) ??
			HttpResponse.json(issueTicket(buyerOf(request)), {
				status: 201,
				headers: { 'cache-control': 'no-store' }
			})
	),
	// Not the gateway: Nominatim, which the BFF's address search calls (F4 b5).
	http.get(NOMINATIM_SEARCH, ({ request }) => {
		const found = mockSearch(new URL(request.url).searchParams.get('q') ?? '');
		return found.status === 200
			? HttpResponse.json(found.body)
			: new HttpResponse(found.body, { status: found.status });
	})
];
