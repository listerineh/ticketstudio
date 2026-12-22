/**
 * The BFF's only way to ticketmesh. Server-only (src/lib/server): the access token, the
 * gateway URL and every raw response stay on the server; pages get a typed Result.
 *
 * Each call sends a fresh X-Request-Id (the gateway, sidecars and services log it), runs under
 * a deadline, and parses the body with the shared Zod schema. A body that breaks the contract
 * throws in development and is reported and answered as `unavailable` in production.
 */
import type { z } from 'zod';
import {
	AccessToken,
	AdminEvent,
	AdminEventPage,
	AuditPage,
	ActiveHolds,
	Business,
	BusinessAuditPage,
	BusinessPage,
	BusinessEventPage,
	type BusinessInput,
	Availability,
	type CancelInput,
	CatalogEvent,
	CityList,
	EventNearPage,
	EventDraft,
	type EventDraftCreate,
	type EventDraftPatch,
	type Credentials,
	ErrorEnvelope,
	EventPage,
	EventSales,
	EventRefunds,
	type EventStatus,
	Hold,
	type HoldInput,
	Venue,
	type VenueInput,
	VenuePage,
	type VenueUpdate,
	NotificationList,
	Order,
	OrderPage,
	type OrderInput,
	OrderQuote,
	type OrderQuoteInput,
	type UnpublishInput,
	Referral,
	type ReferralInput,
	ReferralPage,
	ReferralResults,
	type ReferralPatch,
	ReferralVisit,
	type ReferralVisitInput,
	ProblemPage,
	Registered,
	RetryAuditEntry,
	RetryAuditPage,
	type RetryInput,
	type RevenueBy,
	RevenueReport,
	SeatSummary,
	WsTicket
} from '#lib/api/schemas.js';
import { type ApiError, type Result, fail, kindFor, ok } from '#lib/api/result.js';
import { eventSlug } from './event-slug.js';

/** The currency of every new event in v1 (Ecuador): the field stays, so another is a later choice. */
export const DRAFT_CURRENCY = 'USD';

/** A list's page as a query, blanks left out. */
const pageQuery = (q: { limit?: number; cursor?: string }) => {
	const params = new URLSearchParams();
	if (q.limit) params.set('limit', String(q.limit));
	if (q.cursor) params.set('cursor', q.cursor);
	return params.size ? `?${params}` : '';
};

export interface GatewayOptions {
	/** e.g. http://localhost:8080 (ticketmesh `make up`). */
	baseUrl: string;
	/** SvelteKit's event.fetch in requests; global fetch elsewhere. */
	fetch?: typeof fetch;
	/** Per-call deadline. The gateway's own is 10 s; we give up sooner and say so. */
	deadlineMs?: number;
	/** Development: a contract break throws, so it is fixed instead of hidden. */
	strict?: boolean;
	/** Production: where contract breaks are reported (logs, later the error tracker). */
	onContractError?: (report: ContractReport) => void;
	/** Request id generator; tests pin it. */
	requestId?: () => string;
}

export interface ContractReport {
	method: string;
	path: string;
	status: number;
	requestId: string;
	issues: { path: string; message: string }[];
}

export class ContractError extends Error {
	constructor(readonly report: ContractReport) {
		super(
			`ticketmesh ${report.method} ${report.path} (${report.status}) broke the contract: ` +
				report.issues.map((i) => `${i.path || '(root)'} ${i.message}`).join('; ')
		);
	}
}

interface Call<S extends z.ZodType> {
	method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path: string;
	schema: S | null; // null: no body expected (204)
	token?: string;
	body?: unknown;
	idempotencyKey?: string;
	/** Error statuses whose body is the success schema (orders answers a rejection with the order). */
	alsoAccept?: number[];
	/** A shorter deadline than the client's, for a call a page must not wait on. */
	deadlineMs?: number;
}

const DEFAULT_DEADLINE_MS = 5000;

export function createGateway(options: GatewayOptions) {
	const base = options.baseUrl.replace(/\/+$/, '');
	const doFetch = options.fetch ?? fetch;
	const deadline = options.deadlineMs ?? DEFAULT_DEADLINE_MS;
	const newId = options.requestId ?? (() => crypto.randomUUID().replaceAll('-', ''));
	const report = options.onContractError ?? ((r) => console.error(new ContractError(r).message));

	async function call<S extends z.ZodType>(c: Call<S>): Promise<Result<z.infer<S>>> {
		const requestId = newId();
		const headers: Record<string, string> = {
			accept: 'application/json',
			'x-request-id': requestId
		};
		if (c.token) headers.authorization = `Bearer ${c.token}`;
		if (c.idempotencyKey) headers['idempotency-key'] = c.idempotencyKey;
		if (c.body !== undefined) headers['content-type'] = 'application/json';

		const limit = c.deadlineMs ?? deadline;
		let response: Response;
		try {
			response = await doFetch(`${base}${c.path}`, {
				method: c.method,
				headers,
				body: c.body === undefined ? undefined : JSON.stringify(c.body),
				signal: AbortSignal.timeout(limit)
			});
		} catch (err) {
			const timedOut = err instanceof DOMException && err.name === 'TimeoutError';
			return fail({
				kind: 'unavailable',
				status: 0,
				code: timedOut ? 'timeout' : 'network',
				message: timedOut ? `no answer within ${limit} ms` : 'the gateway could not be reached',
				requestId
			});
		}

		const status = response.status;
		const success = response.ok || (c.alsoAccept ?? []).includes(status);
		if (success && (c.schema === null || status === 204))
			return ok(undefined as z.infer<S>, status);

		const json: unknown = await response.json().catch(() => undefined);
		if (success && c.schema) {
			const parsed = c.schema.safeParse(json);
			if (parsed.success) return ok(parsed.data, status);
			// An accepted error status may still carry a plain envelope (from the gateway or a
			// sidecar): that is an error, not a broken contract.
			if (response.ok || !ErrorEnvelope.safeParse(json).success)
				return contractBroken(c, status, requestId, parsed.error.issues);
		}

		const envelope = ErrorEnvelope.safeParse(json);
		const error: ApiError = {
			kind: kindFor(status),
			status,
			code: envelope.success ? envelope.data.error.code : `http_${status}`,
			message: envelope.success ? envelope.data.error.message : response.statusText,
			requestId: (envelope.success && envelope.data.error.request_id) || requestId
		};
		if (envelope.success && envelope.data.error.details !== undefined)
			error.details = envelope.data.error.details;
		const retryAfter = Number(response.headers.get('retry-after'));
		if (response.headers.has('retry-after') && Number.isFinite(retryAfter))
			error.retryAfter = retryAfter;
		return fail(error);
	}

	function contractBroken<T>(
		c: Call<z.ZodType>,
		status: number,
		requestId: string,
		issues: z.core.$ZodIssue[]
	): Result<T> {
		const r: ContractReport = {
			method: c.method,
			path: c.path.split('?')[0],
			status,
			requestId,
			issues: issues.map((i) => ({ path: i.path.join('.'), message: i.message }))
		};
		if (options.strict) throw new ContractError(r);
		report(r);
		return fail({
			kind: 'unavailable',
			status,
			code: 'contract_mismatch',
			message: 'the gateway answered in an unexpected shape',
			requestId
		});
	}

	const seg = encodeURIComponent;

	return {
		// identity
		register: (body: Credentials) =>
			call({ method: 'POST', path: '/v1/auth/register', schema: Registered, body }),
		token: (body: Credentials) =>
			call({ method: 'POST', path: '/v1/auth/token', schema: AccessToken, body }),
		/** C9: spends `refreshToken` and returns the next pair. */
		refresh: (refreshToken: string) =>
			call({
				method: 'POST',
				path: '/v1/auth/refresh',
				schema: AccessToken,
				body: { refresh_token: refreshToken }
			}),

		// admin (C8)
		createBusiness: (token: string, body: BusinessInput) =>
			call({ method: 'POST', path: '/v1/admin/businesses', schema: Business, token, body }),
		/** C20: every business, the newest first, a page at a time (admins only). */
		businesses: (token: string, q: { limit?: number; cursor?: string } = {}) => {
			const params = new URLSearchParams();
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({
				method: 'GET',
				path: `/v1/admin/businesses${qs}`,
				schema: BusinessPage,
				token
			});
		},

		/** C20 by id: up to 100 businesses, in the order asked (the business names of a page). */
		businessesByIds: (token: string, ids: string[]) =>
			call({
				method: 'GET',
				path: `/v1/admin/businesses?ids=${ids.map(encodeURIComponent).join(',')}`,
				schema: BusinessPage,
				token
			}),
		/**
		 * C21: every event of every business, any status, by its date, latest first; filtered by
		 * status, business and name (admins only).
		 */
		adminEvents: (
			token: string,
			q: {
				status?: EventStatus;
				business?: string;
				q?: string;
				limit?: number;
				cursor?: string;
			} = {}
		) => {
			const params = new URLSearchParams();
			for (const [key, value] of Object.entries(q))
				if (value !== undefined && value !== '') params.set(key, String(value));
			const qs = params.size ? `?${params}` : '';
			return call({ method: 'GET', path: `/v1/admin/events${qs}`, schema: AdminEventPage, token });
		},
		/** C21 by id: one event of any status, with its business (admins only). */
		adminEvent: (token: string, id: string) =>
			call({
				method: 'GET',
				path: `/v1/admin/events/${encodeURIComponent(id)}`,
				schema: AdminEvent,
				token
			}),
		/**
		 * C22: back to draft with a reason; catalog writes the audit row with it and inventory frees
		 * the event's open holds. 409 `event_not_published` for anything not on sale.
		 */
		unpublish: (token: string, id: string, body: UnpublishInput) =>
			call({
				method: 'POST',
				path: `/v1/admin/events/${encodeURIComponent(id)}/unpublish`,
				schema: AdminEvent,
				token,
				body
			}),
		/**
		 * C23: cancelled for good, with the reason buyers read; orders then refunds every paid order.
		 * A second call answers the same event and keeps the first reason. 409
		 * `event_not_cancellable` for a draft that was never on sale.
		 */
		cancelEvent: (token: string, id: string, body: CancelInput) =>
			call({
				method: 'POST',
				path: `/v1/admin/events/${encodeURIComponent(id)}/cancel`,
				schema: AdminEvent,
				token,
				body
			}),
		/** C23: an event's paid orders and how many the cancellation has refunded, by orders. */
		eventRefunds: (token: string, id: string) =>
			call({
				method: 'GET',
				path: `/v1/admin/events/${encodeURIComponent(id)}/refunds`,
				schema: EventRefunds,
				token
			}),
		/** C24: what admins did, newest first, of one event or one business. */
		audit: (
			token: string,
			q: { event?: string; business?: string; limit?: number; cursor?: string } = {}
		) => {
			const params = new URLSearchParams();
			for (const [key, value] of Object.entries(q))
				if (value !== undefined && value !== '') params.set(key, String(value));
			const qs = params.size ? `?${params}` : '';
			return call({ method: 'GET', path: `/v1/admin/audit${qs}`, schema: AuditPage, token });
		},
		/** C24 as auth keeps it: the businesses admins created, newest first. */
		auditBusinesses: (token: string, q: { limit?: number; cursor?: string } = {}) =>
			call({
				method: 'GET',
				path: `/v1/admin/audit/businesses${pageQuery(q)}`,
				schema: BusinessAuditPage,
				token
			}),
		/** C24 as reporting keeps it: the messages admins sent again, newest first. */
		auditRetries: (token: string, q: { limit?: number; cursor?: string } = {}) =>
			call({
				method: 'GET',
				path: `/v1/admin/audit/retries${pageQuery(q)}`,
				schema: RetryAuditPage,
				token
			}),
		/** C26: what an admin can act on, newest first, and the last 7 days' failed payments. */
		problems: (token: string, q: { limit?: number; cursor?: string } = {}) =>
			call({
				method: 'GET',
				path: `/v1/admin/reports/problems${pageQuery(q)}`,
				schema: ProblemPage,
				token
			}),
		/**
		 * C26: sends a dead letter again, once; answers its audit row. 409 `already_retried`, or
		 * `not_retryable` for an unfinished refund, which has no message to send.
		 */
		retryProblem: (token: string, id: string, body: RetryInput) =>
			call({
				method: 'POST',
				path: `/v1/admin/reports/problems/${seg(id)}/retry`,
				schema: RetryAuditEntry,
				token,
				body
			}),
		/**
		 * C26: paid minus refunded, by day or by business, from `from` to `to` (YYYY-MM-DD, both
		 * included, in Ecuador's days, 366 at most).
		 */
		revenue: (token: string, q: { from: string; to: string; by: RevenueBy }) =>
			call({
				method: 'GET',
				path: `/v1/admin/reports/revenue?${new URLSearchParams(q)}`,
				schema: RevenueReport,
				token
			}),

		// catalog
		/**
		 * Published events from `from` (catalog's default: now minus 3 hours), of one city when
		 * `city` is given (by its key), soonest first (C12).
		 */
		listEvents: (
			q: {
				status?: EventStatus;
				limit?: number;
				cursor?: string;
				city?: string;
				from?: string;
			} = {}
		) => {
			const params = new URLSearchParams();
			if (q.status) params.set('status', q.status);
			if (q.city) params.set('city', q.city);
			if (q.from) params.set('from', q.from);
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({ method: 'GET', path: `/v1/events${qs}`, schema: EventPage });
		},
		/** The cities with upcoming published events, most events first (C13). */
		cities: () => call({ method: 'GET', path: '/v1/events/cities', schema: CityList }),
		/**
		 * Published events with a pin within `radiusKm` of a point (catalog's default: 25 km), nearest
		 * first, 20 a page from `offset` (C14). The caller rounds the point first (F4 slice c).
		 */
		eventsNear: (q: { lat: number; lng: number; radiusKm?: number; offset?: number }) => {
			const params = new URLSearchParams({ lat: String(q.lat), lng: String(q.lng) });
			if (q.radiusKm !== undefined) params.set('radiusKm', String(q.radiusKm));
			if (q.offset) params.set('offset', String(q.offset));
			return call({ method: 'GET', path: `/v1/events/near?${params}`, schema: EventNearPage });
		},
		getEventBySlug: (slug: string) =>
			call({ method: 'GET', path: `/v1/events/slug/${seg(slug)}`, schema: CatalogEvent }),
		getEvent: (id: string) =>
			call({ method: 'GET', path: `/v1/events/${seg(id)}`, schema: CatalogEvent }),
		/** A draft, partial or whole, of the caller's business (C11); see `createDraft`. */
		createEvent: (token: string, body: EventDraftCreate) =>
			call({ method: 'POST', path: '/v1/events', schema: EventDraft, token, body }),
		/**
		 * The wizard's first save: a draft from its details, with the BFF's slug and USD (v1). A
		 * slug someone took in between (409) is tried again with a new suffix, twice at most.
		 */
		createDraft: async (
			token: string,
			details: { name: string; startsAt: string; description?: string }
		) => {
			let result: Result<EventDraft> | undefined;
			for (let attempt = 0; attempt < 3; attempt++) {
				result = await call({
					method: 'POST',
					path: '/v1/events',
					schema: EventDraft,
					token,
					body: { ...details, slug: eventSlug(details.name), currency: DRAFT_CURRENCY }
				});
				if (result.ok || result.error.status !== 409) break;
			}
			return result!;
		},
		/** One of the caller's business's events in any status; another business's is `not_found`. */
		getDraft: (token: string, id: string) =>
			call({ method: 'GET', path: `/v1/business/events/${seg(id)}`, schema: EventDraft, token }),
		/**
		 * A merge patch of a draft at the version it was read at: `conflict` with code
		 * `version_conflict` when it moved on, `event_not_draft` once published.
		 */
		patchDraft: (token: string, id: string, body: EventDraftPatch) =>
			call({ method: 'PATCH', path: `/v1/events/${seg(id)}`, schema: EventDraft, token, body }),
		/** `conflict` with code `event_incomplete` (422) names what is missing in `details`. */
		publishEvent: (token: string, id: string) =>
			call({ method: 'POST', path: `/v1/events/${seg(id)}/publish`, schema: CatalogEvent, token }),
		/** The caller's business's events, every status, newest first (C11): one page and the next cursor. */
		businessEvents: (token: string, q: { limit?: number; cursor?: string } = {}) => {
			const params = new URLSearchParams();
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({
				method: 'GET',
				path: `/v1/business/events${qs}`,
				schema: BusinessEventPage,
				token
			});
		},

		// the venue library (C10)
		/** The caller's business's venues, the last changed first: one page and the next cursor. */
		venues: (token: string, q: { limit?: number; cursor?: string } = {}) => {
			const params = new URLSearchParams();
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({ method: 'GET', path: `/v1/business/venues${qs}`, schema: VenuePage, token });
		},
		/** One of the caller's business's venues; another business's is `not_found` (404). */
		venue: (token: string, id: string) =>
			call({ method: 'GET', path: `/v1/business/venues/${seg(id)}`, schema: Venue, token }),
		createVenue: (token: string, body: VenueInput) =>
			call({ method: 'POST', path: '/v1/business/venues', schema: Venue, token, body }),
		/** The whole venue, with the version it was read at; `conflict` (409) when it moved on. */
		putVenue: (token: string, id: string, body: VenueUpdate) =>
			call({ method: 'PUT', path: `/v1/business/venues/${seg(id)}`, schema: Venue, token, body }),

		// promotions: an event's referral codes (C16)
		/**
		 * One of the caller's business's published events' codes, the newest first: one page and
		 * the next cursor. A draft, another business's event or an unknown one is `not_found`.
		 */
		referrals: (token: string, eventId: string, q: { limit?: number; cursor?: string } = {}) => {
			const params = new URLSearchParams();
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({
				method: 'GET',
				path: `/v1/business/events/${seg(eventId)}/referrals${qs}`,
				schema: ReferralPage,
				token
			});
		},
		/**
		 * Results per code of one of the caller's business's published events (C19): every code,
		 * the newest first, with its counts and a total. A draft, another business's event or an
		 * unknown one is `not_found`.
		 */
		referralResults: (token: string, eventId: string) =>
			call({
				method: 'GET',
				path: `/v1/business/events/${seg(eventId)}/referrals/results`,
				schema: ReferralResults,
				token
			}),
		/**
		 * C26: how one of the business's events sells, per block and in total; an event taken off
		 * sale or cancelled still answers. Another business's event, a draft never published and
		 * one `reporting` has not read yet are `not_found`.
		 */
		eventSales: (token: string, eventId: string) =>
			call({
				method: 'GET',
				path: `/v1/business/events/${seg(eventId)}/sales`,
				schema: EventSales,
				token
			}),
		/**
		 * `conflict` with code `code_taken` (409) when any event on the platform has the code, and
		 * with code `too_many_codes` when the event already holds 100.
		 */
		createReferral: (token: string, eventId: string, body: ReferralInput) =>
			call({
				method: 'POST',
				path: `/v1/business/events/${seg(eventId)}/referrals`,
				schema: Referral,
				token,
				body
			}),
		/**
		 * A merge patch of one code. A new discount on a code an order used is `conflict` with code
		 * `referral_used` (409); the label, the cap and on or off always change.
		 */
		patchReferral: (token: string, eventId: string, code: string, body: ReferralPatch) =>
			call({
				method: 'PATCH',
				path: `/v1/business/events/${seg(eventId)}/referrals/${seg(code)}`,
				schema: Referral,
				token,
				body
			}),

		/**
		 * A referral link opened (C17, public): where the code leads, and whether this visitor's
		 * visit counted. An unknown code is `not_found`. Its own deadline: `/r/{code}` sends the
		 * visitor home rather than keep them waiting (slice b's decision 5).
		 */
		visitReferral: (code: string, body: ReferralVisitInput, deadlineMs?: number) =>
			call({
				method: 'POST',
				path: `/v1/referrals/${seg(code)}/visits`,
				schema: ReferralVisit,
				body,
				deadlineMs
			}),

		// inventory
		seats: (eventId: string) =>
			call({
				method: 'GET',
				path: `/v1/inventory/events/${seg(eventId)}/seats`,
				schema: SeatSummary
			}),
		availability: (eventId: string) =>
			call({
				method: 'GET',
				path: `/v1/inventory/events/${seg(eventId)}/availability`,
				schema: Availability
			}),
		placeHold: (token: string, body: HoldInput, idempotencyKey: string) =>
			call({
				method: 'POST',
				path: '/v1/inventory/holds',
				schema: Hold,
				token,
				body,
				idempotencyKey
			}),
		activeHolds: (token: string) =>
			call({ method: 'GET', path: '/v1/inventory/holds?status=held', schema: ActiveHolds, token }),
		getHold: (token: string, id: string) =>
			call({ method: 'GET', path: `/v1/inventory/holds/${seg(id)}`, schema: Hold, token }),
		releaseHold: (token: string, id: string) =>
			call({ method: 'DELETE', path: `/v1/inventory/holds/${seg(id)}`, schema: null, token }),

		// orders: a rejection (seats gone 409, not on sale 404) still answers with the order
		placeOrder: (token: string, body: OrderInput, idempotencyKey: string) =>
			call({
				method: 'POST',
				path: '/v1/orders',
				schema: Order,
				token,
				body,
				idempotencyKey,
				alsoAccept: [404, 409]
			}),
		/**
		 * What an order from the buyer's own hold would cost with a referral code (C18), reserving
		 * nothing. A code that does not apply is ignored: `referral` is null.
		 */
		quoteOrder: (token: string, body: OrderQuoteInput) =>
			call({ method: 'POST', path: '/v1/orders/quote', schema: OrderQuote, token, body }),
		getOrder: (token: string, id: string) =>
			call({ method: 'GET', path: `/v1/orders/${seg(id)}`, schema: Order, token }),
		/** The caller's orders, newest first (C6): one page, and the next one's cursor. */
		myOrders: (token: string, q: { limit?: number; cursor?: string } = {}) => {
			const params = new URLSearchParams();
			if (q.limit) params.set('limit', String(q.limit));
			if (q.cursor) params.set('cursor', q.cursor);
			const qs = params.size ? `?${params}` : '';
			return call({ method: 'GET', path: `/v1/orders${qs}`, schema: OrderPage, token });
		},

		// notifier
		notifications: (token: string, limit = 50) =>
			call({
				method: 'GET',
				path: `/v1/notifications?limit=${limit}`,
				schema: NotificationList,
				token
			}),
		wsTicket: (token: string) =>
			call({ method: 'POST', path: '/v1/notifications/ws-ticket', schema: WsTicket, token })
	};
}

export type Gateway = ReturnType<typeof createGateway>;
