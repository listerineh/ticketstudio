/**
 * The HTTP and WebSocket contract TicketStudio reads from ticketmesh, as JSON Schema (slice g).
 *
 * Consumer-driven: the zod schemas in `src/lib/api/schemas.ts` say what the BFF and the browser
 * parse, and this list turns each one into a JSON Schema file with an example. The files are
 * committed in `contracts/http/` here and copied to ticketmesh's `contracts/http/`, whose services
 * prove they send them. `npm run contracts:export` writes them; `contracts.spec.ts` fails when
 * the committed files differ from what the schemas say.
 *
 * Schemas are exported as zod's input: what the raw JSON must look like before parsing. Objects
 * allow fields TicketStudio does not read, so ticketmesh may add optional fields to a v1 file;
 * anything else is a v2 served beside v1 (ticketmesh's event rules).
 */
import { z } from 'zod';
import {
	AccessToken,
	ActiveHolds,
	AdminEvent,
	AdminEventPage,
	AuditPage,
	AuditPageV1,
	BusinessAuditPage,
	CancelInput,
	EventSales,
	ProblemPage,
	RetryAuditEntry,
	RetryAuditPage,
	RetryInput,
	RevenueReport,
	EventRefunds,
	UnpublishInput,
	Business,
	BusinessPage,
	BusinessEventPage,
	BusinessEventPageV1,
	Availability,
	CatalogEvent,
	CityList,
	EventDraft,
	EventIncomplete,
	ErrorEnvelope,
	EventChannelMessage,
	EventNearPage,
	EventPage,
	Hold,
	LimitExceeded,
	NotificationList,
	Order,
	OrderFromHold,
	OrderInProgress,
	OrderQuote,
	OrderQuoteInput,
	OrderChannelMessage,
	OrderPage,
	Referral,
	ReferralPage,
	ReferralResults,
	ReferralVisit,
	ReferralVisitInput,
	Registered,
	SeatSummary,
	SeatsUnavailable,
	Venue,
	VenuePage,
	WsTicket,
	ZoneUnavailable
} from '#lib/api/schemas.js';
import { sample } from '../mocks/fixtures.js';
import { availabilityFor, mixedEvent } from '../mocks/venues.js';
import { sampleDraft } from '../mocks/catalog.js';
import { sampleVenue } from '../mocks/venue-library.js';
import { plainReferral, sampleReferral } from '../mocks/referrals.js';

export interface HttpContract {
	/** File name stem: `<name>.v<version>.schema.json` and `examples/<name>.v<version>.json`. */
	name: string;
	/** 1 unless a change a v1 file may not take made a v2 beside it. */
	version?: number;
	/** The storefront contract it belongs to (SPEC-storefront.md), or `platform`. */
	contract: string;
	/** Where ticketmesh sends it: method and path, or the socket. */
	sentBy: string[];
	description: string;
	schema: z.ZodType;
	example: unknown;
}

// The sample event's first read, with one seat of each section held by another buyer, as the
// mock's simulated buyer shows (src/mocks/venues.ts); named here, as that buyer follows the clock.
const firstRead = availabilityFor(mixedEvent, { buyer: false });
const availability = {
	...firstRead,
	seats: { ...firstRead.seats, 'platea-E-6': 'held', 'balcon-B-10': 'held' },
	seq: 41
};
/** The sample hold (2 × 25.00) with RADIO-K7Q's 20% off (C18). */
const quote = {
	holdId: sample.hold.holdId,
	subtotalCents: 5000,
	discountCents: 1000,
	totalCents: 4000,
	currency: 'USD',
	referral: { code: sampleReferral.code, label: sampleReferral.label, capReached: false }
};
/** One audit row (C24), as catalog writes it with the unpublish. */
const auditRow = {
	id: 'a0000000-0000-4000-8000-000000000001',
	at: '2026-12-21T15:00:00Z',
	actor: { id: 'b0000000-0000-4000-8000-000000000003', email: 'admin@sample.test' },
	action: 'event.unpublished',
	target: {
		kind: 'event',
		id: sample.event.id,
		name: sample.event.name,
		businessId: sample.business.id
	},
	reason: 'The venue cancelled the date; the business asked us to take it down.'
};
const cancelReason = 'The artist is ill and the date cannot be moved. Every ticket is refunded.';
/** One retry (C24, C26), as reporting writes it with the message it sends again. */
const retryRow = {
	id: 'a0000000-0000-4000-8000-000000000004',
	at: '2026-12-22T16:00:00Z',
	actor: auditRow.actor,
	action: 'message.retried',
	target: {
		kind: 'message',
		id: 'f0000000-0000-4000-8000-000000000001',
		subject: 'orders.refund.requested',
		consumer: 'payments-refunds',
		orderId: 'd0000000-0000-4000-8000-000000000001',
		eventId: sample.event.id
	},
	reason: 'The payment provider is back; finish the refund.'
};
const revenueTotal = {
	orders: 3,
	tickets: 7,
	paidCents: 17500,
	refundedOrders: 1,
	refundedCents: 5000,
	revenueCents: 12500
};
const [firstSeat] = Object.keys(availability.seats);
const [firstZone] = Object.keys(availability.zones);

export const HTTP_CONTRACTS: HttpContract[] = [
	{
		name: 'auth.registered',
		contract: 'platform',
		sentBy: ['POST /v1/auth/register → 201'],
		description: 'A new account.',
		schema: Registered,
		example: sample.registered
	},
	{
		name: 'auth.token',
		contract: 'platform, C9',
		sentBy: ['POST /v1/auth/token → 200', 'POST /v1/auth/refresh → 200'],
		description:
			'An access token for a user, RS256-signed by auth, and (from ticketmesh B11) a refresh token that rotates on every use.',
		schema: AccessToken,
		example: sample.token
	},
	{
		name: 'admin.business',
		contract: 'C8',
		sentBy: ['POST /v1/admin/businesses → 201'],
		description:
			'A business an admin created, with its first member: that account logs in with role business and a business_id claim.',
		schema: Business,
		example: sample.business
	},
	{
		name: 'admin.business-page',
		contract: 'C20',
		sentBy: ['GET /v1/admin/businesses → 200'],
		description:
			'Every business on the platform, newest first: a page of businesses, each with its first member and when it was made, and the opaque cursor of the next page or null. `limit` is 1 to 100, 20 by default; a cursor that is not one of ours is 400 `invalid_cursor`. With `ids=` (1 to 100 business ids, comma-separated; F6 slice b) it answers those businesses instead, unknown ids left out, `nextCursor` null; more than 100 or a malformed id is 400 `validation_failed`. Admins only (403 `insufficient_role`).',
		schema: BusinessPage,
		example: {
			items: [{ ...sample.business, createdAt: '2026-12-01T12:00:00Z' }],
			nextCursor:
				'WyIyMDI2LTEyLTAxVDEyOjAwOjAwWiIsImMwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwMSJd'
		}
	},
	{
		name: 'admin.event',
		contract: 'C21',
		sentBy: ['GET /v1/admin/events/{id} → 200'],
		description:
			'One event as the admin console reads it, in any status: catalog.event-draft plus `businessId`, the business that owns it. An unknown id is 404 `not_found`. Admins only (403 `insufficient_role`).',
		schema: AdminEvent,
		example: { ...sampleDraft, businessId: sample.business.id }
	},
	{
		name: 'admin.event-page',
		contract: 'C21',
		sentBy: ['GET /v1/admin/events → 200'],
		description:
			'Every event on the platform, in any status, by its date, latest first (ties by id): a page of admin.event documents and the opaque cursor of the next page or null. `status` (draft, published or cancelled) and `business` (an id) filter; `q` (1 to 80 characters) matches the name, case and accents ignored, as plain text. An empty `status`, `business` or `q` is no filter (a form left blank). `limit` is 1 to 100, 20 by default. A bad filter is 400 `validation_failed`; a cursor that is not one of ours is 400 `invalid_cursor`. Admins only (403 `insufficient_role`).',
		schema: AdminEventPage,
		example: {
			items: [{ ...sampleDraft, businessId: sample.business.id }],
			nextCursor:
				'WyIyMDI3LTAyLTE0VDAxOjAwOjAwWiIsImUwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwNCJd'
		}
	},
	{
		name: 'admin.unpublish',
		contract: 'C22',
		sentBy: ['POST /v1/admin/events/{id}/unpublish (request body)'],
		description:
			'Takes a published event off sale: it goes back to `draft` (its version up by one), an audit row (C24) and the message `catalog.event.unpublished` are written in the same transaction, and inventory refuses new holds and releases the open ones; sold seats stay sold. Answers 200 with admin.event. `reason` is 1 to 500 characters after trimming (otherwise 400 `validation_failed`). An event that is not published is 409 `event_not_published`; an unknown id is 404. Admins only (403 `insufficient_role`).',
		schema: UnpublishInput,
		example: { reason: 'The venue cancelled the date; the business asked us to take it down.' }
	},
	{
		name: 'admin.cancel',
		contract: 'C23',
		sentBy: ['POST /v1/admin/events/{id}/cancel (request body)'],
		description:
			'Cancels an event for good: `cancelled`, with `cancellation` (when and why), an audit row (C24) and the message `catalog.event.cancelled` written in the same transaction. Inventory refuses new holds and releases the open ones; orders refunds every paid order once. Answers 200 with admin.event; cancelling it again answers the same event and keeps the first reason. `reason` is 1 to 500 characters after trimming (otherwise 400 `validation_failed`), and buyers read it. A published event can be cancelled, and so can one that was unpublished; a draft never published is 409 `event_not_cancellable`; an unknown id is 404. Admins only (403 `insufficient_role`).',
		schema: CancelInput,
		example: { reason: cancelReason }
	},
	{
		name: 'admin.event-refunds',
		contract: 'C23',
		sentBy: ['GET /v1/admin/events/{id}/refunds → 200'],
		description:
			"An event's paid orders and their refunds, answered by orders. `orders` counts the paid ones, those already refunded because of the cancellation included; `refunded` the finished ones; `inProgress` those asked for and not finished. Before a cancel it is how many would be refunded, with both others 0. A cancellation is done when `refunded` reaches `orders`: right after it, orders may not have asked for every refund yet. Orders does not know the catalog, so an unknown id is all zeros. Admins only (403 `insufficient_role`).",
		schema: EventRefunds,
		example: { orders: 42, refunded: 40, inProgress: 2 }
	},
	{
		name: 'admin.audit-page',
		contract: 'C24',
		sentBy: ['superseded: GET /v1/admin/audit answers admin.audit-page v2 from F6 slice (c)'],
		description:
			'Superseded by v2, which adds the action `event.cancelled`. What admins did, newest first: a page of audit rows and the opaque cursor of the next page or null. Admins only.',
		schema: AuditPageV1,
		example: { items: [auditRow], nextCursor: null }
	},
	{
		name: 'admin.audit-page',
		version: 2,
		contract: 'C24',
		sentBy: ['GET /v1/admin/audit → 200'],
		description:
			'What admins did, newest first: a page of audit rows, each with when, who (`actor` id and email, from the token), the action (`event.unpublished` or `event.cancelled`), its target (an event, with its name and business as they were) and the reason, and the opaque cursor of the next page or null. Append-only: a row is written in the same transaction as its action and never changes. `event` and `business` (ids) filter; `limit` is 1 to 100, 50 by default; a cursor that is not one of ours is 400 `invalid_cursor`. Admins only (403 `insufficient_role`).',
		schema: AuditPage,
		example: {
			items: [
				{
					...auditRow,
					id: 'a0000000-0000-4000-8000-000000000002',
					at: '2026-12-22T15:00:00Z',
					action: 'event.cancelled',
					reason: cancelReason
				},
				auditRow
			],
			nextCursor: null
		}
	},
	{
		name: 'admin.audit-business-page',
		contract: 'C24',
		sentBy: ['GET /v1/admin/audit/businesses → 200'],
		description:
			'The businesses admins created, newest first, answered by auth: a page of audit rows (when, who, the action `business.created`, the business with its name as it was) and the opaque cursor of the next page or null. Append-only: a row is written in the same transaction as the business. No reason: C8 asks for none. `limit` is 1 to 100, 50 by default; a cursor that is not one of ours is 400 `invalid_cursor`. Admins only (403 `insufficient_role`).',
		schema: BusinessAuditPage,
		example: {
			items: [
				{
					id: 'a0000000-0000-4000-8000-000000000003',
					at: '2026-12-22T14:00:00Z',
					actor: auditRow.actor,
					action: 'business.created',
					target: { kind: 'business', id: sample.business.id, name: sample.business.name }
				}
			],
			nextCursor: null
		}
	},
	{
		name: 'admin.audit-retry',
		contract: 'C24, C26',
		sentBy: ['POST /v1/admin/reports/problems/{id}/retry → 200'],
		description:
			'The audit row of a dead letter an admin sent again, written in the same transaction as the retry: when, who, the message (its problem id, subject, the consumer that had given up, and its order and event when known) and the reason. Append-only.',
		schema: RetryAuditEntry,
		example: retryRow
	},
	{
		name: 'admin.audit-retry-page',
		contract: 'C24',
		sentBy: ['GET /v1/admin/audit/retries → 200'],
		description:
			'The dead letters admins sent again, newest first, answered by reporting: a page of admin.audit-retry rows and the opaque cursor of the next page or null. `limit` is 1 to 100, 50 by default; a cursor that is not one of ours is 400 `invalid_cursor`. Admins only (403 `insufficient_role`).',
		schema: RetryAuditPage,
		example: { items: [retryRow], nextCursor: null }
	},
	{
		name: 'admin.revenue',
		contract: 'C26',
		sentBy: ['GET /v1/admin/reports/revenue → 200'],
		description:
			'What buyers paid minus what was refunded, answered by reporting from the messages of orders. `from` and `to` are dates (YYYY-MM-DD), both included and both required, at most 366 days, in `America/Guayaquil`; `by` is `day` (the default) or `business`. A sale counts on the day it was paid and a refund on the day it was made, so `revenueCents` may be below 0. A refund counts only when its sale does: an order charged as its event was cancelled, and paid back without ever being paid, is in neither. One entry per currency, by its code; none when nothing was sold or refunded. Rows by day hold only the days with a sale or a refund, the first day first; rows by business, the highest revenue first (ties by id), `businessId` null for an event whose publication reporting never read. `countedSince` is when its oldest message was sent: earlier sales are not counted. A bad date, range or `by` is 400 `validation_failed`. Admins only (403 `insufficient_role`).',
		schema: RevenueReport,
		example: {
			by: 'day',
			from: '2026-12-01',
			to: '2026-12-31',
			timeZone: 'America/Guayaquil',
			countedSince: '2026-12-15T15:00:00Z',
			currencies: [
				{
					currency: 'USD',
					total: revenueTotal,
					rows: [
						{
							day: '2026-12-21',
							...revenueTotal,
							refundedOrders: 0,
							refundedCents: 0,
							revenueCents: 17500
						},
						{
							day: '2026-12-22',
							orders: 0,
							tickets: 0,
							paidCents: 0,
							refundedOrders: 1,
							refundedCents: 5000,
							revenueCents: -5000
						}
					]
				}
			]
		}
	},
	{
		name: 'admin.problem-page',
		contract: 'C26',
		sentBy: ['GET /v1/admin/reports/problems → 200'],
		description:
			"What went wrong, answered by reporting. `failedPayments` counts the payments refused over the last 7 days, each attempt on the provider's page included, today too (`America/Guayaquil`), by day and reason, the latest day first; it is the same on every page. `items` are what an admin can act on, newest first, a page at a time: `refund_unfinished`, a refund asked for more than 10 minutes ago and not finished, or one that failed, listed at once and until it is made again at the payment provider (its id is the order's), and `dead_letter`, a message a consumer gave up on. The event is its id, as reporting's messages carry no names, and null when unknown. A dead letter leaves the list when it is retried; one that fails again comes back as a new item with `retries` one higher. `limit` is 1 to 100, 50 by default; a cursor that is not one of ours is 400 `invalid_cursor`. Admins only (403 `insufficient_role`).",
		schema: ProblemPage,
		example: {
			failedPayments: {
				from: '2026-12-16',
				to: '2026-12-22',
				rows: [{ day: '2026-12-22', reason: 'declined', count: 4 }]
			},
			items: [
				{
					kind: 'dead_letter',
					id: retryRow.target.id,
					at: '2026-12-22T15:45:00Z',
					subject: retryRow.target.subject,
					consumer: retryRow.target.consumer,
					error: 'provider unavailable',
					orderId: retryRow.target.orderId,
					eventId: sample.event.id,
					retries: 0
				},
				{
					kind: 'refund_unfinished',
					id: retryRow.target.orderId,
					at: '2026-12-22T15:30:00Z',
					orderId: retryRow.target.orderId,
					eventId: sample.event.id,
					amountCents: 5000,
					currency: 'USD',
					cause: 'event_cancelled'
				}
			],
			nextCursor: null
		}
	},
	{
		name: 'admin.problem-retry',
		contract: 'C26',
		sentBy: ['POST /v1/admin/reports/problems/{id}/retry (request body)'],
		description:
			'Sends a dead letter again to its own subject. Every consumer applies a message once by its id, and payments refunds a payment once, so a retry never repeats what was already done. Answers 200 with admin.audit-retry. `reason` is 1 to 500 characters after trimming (otherwise 400 `validation_failed`). A dead letter already retried is 409 `already_retried`; an unfinished refund has no message to send and is 409 `not_retryable`; an unknown id is 404. Admins only (403 `insufficient_role`).',
		schema: RetryInput,
		example: { reason: retryRow.reason }
	},
	{
		name: 'reporting.event-sales',
		contract: 'C26',
		sentBy: ['GET /v1/business/events/{id}/sales → 200'],
		description:
			"How one of the business's events sells, answered by reporting: per block (by its id, in the layout's order; its name is catalog's, as reporting's messages carry none) its price, capacity, tickets sold and their value at that price; in total, the blocks added up, minus the discounts, equal to what buyers paid. A refunded ticket is in neither `sold` nor the money, and is counted in `refunded`. An event that was unpublished or cancelled still answers. `countedSince` is when reporting's oldest message was sent: earlier sales are not counted. Another business's event, one never published and an unknown id are 404 `not_found`. Business members only (403 `insufficient_role`).",
		schema: EventSales,
		example: {
			eventId: sample.event.id,
			currency: 'USD',
			countedSince: '2026-12-15T15:00:00Z',
			blocks: [
				{
					id: 'floor',
					kind: 'seated',
					priceCents: 2500,
					capacity: 20,
					sold: 5,
					revenueCents: 12500
				}
			],
			total: {
				capacity: 20,
				sold: 5,
				grossCents: 12500,
				discountCents: 500,
				revenueCents: 12000
			},
			refunded: { tickets: 2, amountCents: 5000 }
		}
	},
	{
		name: 'catalog.event',
		contract: 'C1, C7',
		sentBy: [
			'GET /v1/events/{id} → 200',
			'GET /v1/events/slug/{slug} → 200',
			'POST /v1/events/{id}/publish → 200'
		],
		description:
			"One event with its layout: v2 blocks (seated sections and standing zones, C1), or v1 sections. By id or by slug (C7), the same document. `description` is optional plain text (slice d). `venue.coordinates` is optional (C15): its venue's pin, copied when the event is made from the venue library, set on a draft and locked once published. A cancelled event (C23) is still answered here, with `cancellation`: when, and the reason buyers read; it leaves every list.",
		schema: CatalogEvent,
		example: {
			...mixedEvent,
			venue: { ...mixedEvent.venue, coordinates: { lat: -0.21289, lng: -78.49428 } }
		}
	},
	{
		name: 'catalog.event-page',
		contract: 'C12',
		sentBy: ['GET /v1/events → 200'],
		description:
			"Published events, a page at a time, and the cursor of the next page or null (C12). Only events that start at `from` or later are listed, now minus 3 hours by default, soonest first; `city` lists one city by its key (accents removed, lower case, spaces collapsed), whatever the spelling. `limit` is 1 to 100, 20 by default. A bad query or a cursor that is not catalog's is 400.",
		schema: EventPage,
		example: { items: [sample.event], nextCursor: null }
	},
	{
		name: 'catalog.city-list',
		contract: 'C13',
		sentBy: ['GET /v1/events/cities → 200'],
		description:
			"Each city with upcoming published events (from now minus 3 hours): its key, which `GET /v1/events?city=` takes; its name as its soonest event writes it; and how many such events it has; `center` is the mean of those events' pins, absent when none has one (C15). Most events first, then by key. Public.",
		schema: CityList,
		example: {
			items: [
				{ key: 'quito', name: 'Quito', events: 2, center: { lat: -0.20317, lng: -78.49134 } },
				{ key: 'cuenca', name: 'Cuenca', events: 1 }
			]
		}
	},
	{
		name: 'catalog.event-near-page',
		contract: 'C14',
		sentBy: ['GET /v1/events/near → 200'],
		description:
			'Published events with a pin (C15) within `radiusKm` of a point, nearest first, each the C12 card plus `distanceMetres` (whole metres, on a sphere of radius 6,378,100 m, as `$geoNear` measures). Like C12, only events from now minus 3 hours. `lat` -90 to 90 and `lng` -180 to 180 are required; `radiusKm` is 1 to 100, 25 by default; pages of 20 by `offset` (0 to 99) over the 100 nearest at most, and `nextOffset` is absent on the last page, since a distance order has no stable cursor. Events without a pin are not listed. A bad query is 400 `validation_failed`. Public; TicketStudio rounds the point to about 1 km before asking (F4 slice c).',
		schema: EventNearPage,
		example: { items: [{ ...sample.event, distanceMetres: 1240 }] }
	},
	{
		name: 'catalog.event-draft',
		contract: 'C11',
		sentBy: [
			'POST /v1/events → 201',
			'GET /v1/business/events/{id} → 200',
			'PATCH /v1/events/{id} → 200'
		],
		description:
			"One of the caller's business's events as the Studio reads it, in any status. A draft may lack its venue, layout (`seatMap`, whose blocks may lack `priceCents`), `venueRef` (the venue layout it was copied from) and `limits`; only the details, slug and currency are always there. `version` goes up by one on every change. PATCH is a JSON merge patch of the top-level fields with the `version` it was read at: stale is 409 `version_conflict`, a published event 409 `event_not_draft`; `description: null` removes it. Another business's event is 404. Business members only.",
		schema: EventDraft,
		example: {
			id: 'e0000000-0000-4000-8000-000000000005',
			slug: 'noche-de-cumbia-4k2p',
			name: 'Noche de cumbia',
			startsAt: '2027-02-14T01:00:00Z',
			currency: 'USD',
			description: 'Two bands, one long night.',
			status: 'draft',
			version: 2,
			capacity: 0,
			createdBy: 'member-1',
			createdAt: '2026-12-10T15:00:00Z',
			updatedAt: '2026-12-10T15:02:00Z'
		}
	},
	{
		name: 'catalog.business-event-page',
		contract: 'C11',
		sentBy: [
			'no longer sent: GET /v1/business/events answers catalog.business-event-page v2 since F3 slice (d)'
		],
		description:
			"Superseded by v2. The caller's business's events in every status, newest first: a page of whole catalog.event documents and the opaque cursor of the next page or null. Business members only.",
		schema: BusinessEventPageV1,
		example: { items: [mixedEvent], nextCursor: null }
	},
	{
		name: 'catalog.business-event-page',
		version: 2,
		contract: 'C11',
		sentBy: ['GET /v1/business/events → 200'],
		description:
			"The caller's business's events in every status, drafts included, newest first: a page of catalog.event-draft documents (a draft may be partial) and the opaque cursor of the next page or null. Business members only.",
		schema: BusinessEventPage,
		example: {
			items: [sampleDraft],
			nextCursor:
				'WyIyMDI2LTEyLTAxVDEyOjAwOjAwWiIsImUwMDAwMDAwLTAwMDAtNDAwMC04MDAwLTAwMDAwMDAwMDAwNCJd'
		}
	},
	{
		name: 'catalog.venue',
		contract: 'C10',
		sentBy: [
			'POST /v1/business/venues → 201',
			'GET /v1/business/venues/{id} → 200',
			'PUT /v1/business/venues/{id} → 200'
		],
		description:
			"A venue of the caller's business and its saved layouts: layout v2 blocks without prices (prices belong to an event). `version` goes up by one on every save; a PUT that carries an older one is 409. Another business's venue is 404. Business members only.",
		schema: Venue,
		example: sampleVenue
	},
	{
		name: 'catalog.venue-page',
		contract: 'C10',
		sentBy: ['GET /v1/business/venues → 200'],
		description:
			"The caller's business's venues, the last changed first: a page of C10 venues and the opaque cursor of the next page or null. Business members only.",
		schema: VenuePage,
		example: { items: [sampleVenue], nextCursor: null }
	},
	{
		name: 'promotions.referral',
		contract: 'C16',
		sentBy: [
			'POST /v1/business/events/{id}/referrals → 201',
			'PATCH /v1/business/events/{id}/referrals/{code} → 200'
		],
		description:
			"A referral code for one of the caller's business's published events. `code` is unique across the platform (409 `code_taken`), so `/r/{code}` names one event; an event holds at most 100 codes (409 `too_many_codes`). `discount` is null, a fixed amount off each ticket in the event's currency, or a percentage of the whole order (1 to 100). `maxTickets` caps the discounted tickets, or is null. PATCH is a JSON merge patch of `label`, `discount`, `maxTickets` and `active`; a new discount on a code an order used (`used`) is 409 `referral_used`. A draft or another business's event is 404. Business members only.",
		schema: Referral,
		example: sampleReferral
	},
	{
		name: 'promotions.referral-page',
		contract: 'C16',
		sentBy: ['GET /v1/business/events/{id}/referrals → 200'],
		description:
			"An event's referral codes, the newest first: a page of C16 codes and the opaque cursor of the next page or null. Business members only.",
		schema: ReferralPage,
		example: { items: [sampleReferral, plainReferral], nextCursor: null }
	},
	{
		name: 'promotions.referral-results',
		contract: 'C19',
		sentBy: ['GET /v1/business/events/{id}/referrals/results → 200'],
		description:
			"Results per referral code of one of the caller's business's published events: every code, on and off, the newest first, with its visits (C17's, one per visitor and UTC day), its paid orders, their tickets and the discount they were given, and a total row. Not paged: an event holds at most 100 codes (the 101st create is 409 `too_many_codes`). Counted from `orders.order.paid`, each order once, so a payment shows a few seconds later. A draft or another business's event is 404. Business members only.",
		schema: ReferralResults,
		example: {
			eventId: sampleReferral.eventId,
			currency: 'USD',
			items: [
				{
					code: sampleReferral.code,
					label: sampleReferral.label,
					active: true,
					visits: 42,
					paidOrders: 5,
					tickets: 9,
					discountCents: 6300
				},
				{
					code: plainReferral.code,
					label: plainReferral.label,
					active: false,
					visits: 7,
					paidOrders: 1,
					tickets: 2,
					discountCents: 0
				}
			],
			total: { visits: 49, paidOrders: 6, tickets: 11, discountCents: 6300 }
		}
	},
	{
		name: 'promotions.visit',
		contract: 'C17',
		sentBy: ['POST /v1/referrals/{code}/visits (request body)'],
		description:
			"A referral link opened, sent by TicketStudio's BFF from `/r/{code}`. `visitorHash` is the SHA-256, in hex, of a random visitor id the BFF keeps in a cookie: never an IP. Public, rate-limited.",
		schema: ReferralVisitInput,
		example: { visitorHash: 'a'.repeat(64) }
	},
	{
		name: 'promotions.visit-result',
		contract: 'C17',
		sentBy: ['POST /v1/referrals/{code}/visits → 200'],
		description:
			"Where a referral code leads: its event's id and slug, so the BFF can send the visitor to the event's own address, and its label. `code` is matched in upper case. `counted` is true when the visit counted: once per code, visitor and UTC day, never for a code that is off (`active` false), whose link still opens the event. An unknown code, or one whose event is no longer on sale, is 404.",
		schema: ReferralVisit,
		example: {
			code: sampleReferral.code,
			label: sampleReferral.label,
			active: true,
			eventId: sampleReferral.eventId,
			eventSlug: sample.event.slug,
			counted: true
		}
	},
	{
		name: 'inventory.seats',
		contract: 'platform',
		sentBy: ['GET /v1/inventory/events/{id}/seats → 200'],
		description: "An event's seat counts.",
		schema: SeatSummary,
		example: sample.seats
	},
	{
		name: 'inventory.availability',
		contract: 'C2',
		sentBy: ['GET /v1/inventory/events/{id}/availability → 200'],
		description:
			"Every seat's state and every standing zone's free places, with the seq of the last change this state includes (C3 applies the changes after it).",
		schema: Availability,
		example: availability
	},
	{
		name: 'inventory.hold',
		contract: 'C4',
		sentBy: ['POST /v1/inventory/holds → 201', 'GET /v1/inventory/holds/{id} → 200'],
		description: 'A hold on seats and standing places, with its prices and when it lapses.',
		schema: Hold,
		example: sample.hold
	},
	{
		name: 'inventory.active-holds',
		contract: 'C6',
		sentBy: ['GET /v1/inventory/holds?status=held → 200'],
		description: "The caller's active holds: what a reload or a new tab resumes.",
		schema: ActiveHolds,
		example: { items: [sample.hold] }
	},
	{
		name: 'orders.order',
		contract: 'C5, C18, C27',
		sentBy: ['POST /v1/orders → 201 or 200', 'GET /v1/orders/{id} → 200'],
		description:
			"An order, placed from a hold (C5) or for seats; 200 when the same Idempotency-Key placed it before. From slice c of F5 (C18) an order from a hold also carries its price frozen at placement: `subtotalCents`, `discountCents` and `referral` (the code that brought it, discounted or not, or null); `totalCents` stays the amount to pay. A free order (total 0) is `paid` at once with `paymentId` null. From F6 b5a an order also carries `event`, its event as it was when placed (name, date, venue and city), so an unpublished event is still named; null when catalog did not answer in time and on orders placed before it. From F6 slice (c) an order `refunding` or `refunded` says why in `refund`: `event_cancelled`, with the reason the admin gave as `message`, or `hold_lapsed`, with none. From F7 slice (a) an order waiting for its buyer on the provider's page carries `payment`, the page and until when (C27), read by its buyer alone; null otherwise, and in the 201, since the link comes a moment later.",
		schema: Order,
		example: {
			...sample.order,
			totalCents: quote.totalCents,
			subtotalCents: quote.subtotalCents,
			discountCents: quote.discountCents,
			referral: { code: sampleReferral.code, label: sampleReferral.label },
			event: {
				name: sample.event.name,
				startsAt: sample.event.startsAt,
				venue: { name: sample.event.venue.name, city: sample.event.venue.city }
			}
		}
	},
	{
		name: 'orders.order-from-hold',
		contract: 'C5, C18, C27',
		sentBy: ['POST /v1/orders (request body, with an Idempotency-Key header)'],
		description:
			"An order that pays the buyer's own hold. `paymentToken` may be left out only when the total is 0 (otherwise 422 `payment_required`), or with `checkout` (C27) in its place: the buyer then pays on the provider's page, the order waits with a link in `payment`, and both fields together are a 400. `checkout.returnUrl` is where that page sends the buyer back, with `{orderId}` where the id goes and an origin on `payments`' own list; a finished payment comes back with `?payment=done` added, a hint and never a proof. A total of 1 to 49 cents is 422 `amount_too_small`; a free order ignores `checkout`. `referralCode` is the code TicketStudio remembered for the hold's event: unknown, off or another event's is ignored, never an error. `expectedTotalCents` is the total the buyer was shown: when ticketmesh's price differs, the order is refused with 409 `price_changed` and the new quote (error.price-changed).",
		schema: OrderFromHold,
		example: {
			holdId: sample.hold.holdId,
			checkout: { returnUrl: 'http://localhost:4173/es/orders/{orderId}', locale: 'es' },
			referralCode: sampleReferral.code,
			expectedTotalCents: quote.totalCents
		}
	},
	{
		name: 'orders.quote-request',
		contract: 'C18',
		sentBy: ['POST /v1/orders/quote (request body)'],
		description:
			"What an order from the buyer's own hold would cost with this referral code. Reserves nothing; the hold's errors are the order's (404 `not_found`, 409 `hold_expired`, 409 `hold_not_active`).",
		schema: OrderQuoteInput,
		example: { holdId: sample.hold.holdId, referralCode: sampleReferral.code }
	},
	{
		name: 'orders.quote',
		contract: 'C18',
		sentBy: ['POST /v1/orders/quote → 200'],
		description:
			"A price from ticketmesh, by the same rules as the order: a fixed discount comes off each ticket and never below 0; a percentage comes off the subtotal, rounded to the nearest cent, half up; `totalCents` = `subtotalCents` − `discountCents`. `referral` is null when no code applies; `capReached` is true when the order's tickets do not all fit under what is left of the code's cap, and then the discount is 0 (all or nothing).",
		schema: OrderQuote,
		example: quote
	},
	{
		name: 'orders.order-page',
		contract: 'C6, C27',
		sentBy: ['GET /v1/orders → 200'],
		description:
			"The caller's orders, newest first, and the cursor of the next page or null. `payable` (C27) is true on an order whose payment the buyer can still finish; the link itself is only on GET /v1/orders/{id}.",
		schema: OrderPage,
		example: { items: [{ ...sample.order, payable: false }], nextCursor: null }
	},
	{
		name: 'notifications.list',
		contract: 'platform',
		sentBy: ['GET /v1/notifications → 200'],
		description: "The caller's notifications, newest first.",
		schema: NotificationList,
		example: { items: [sample.notification] }
	},
	{
		name: 'notifications.ws-ticket',
		contract: 'platform',
		sentBy: ['POST /v1/notifications/ws-ticket → 201'],
		description: 'A single-use ticket that opens the order socket.',
		schema: WsTicket,
		example: sample.wsTicket
	},
	{
		name: 'notifications.order-channel-message',
		contract: 'platform',
		sentBy: ['WebSocket /v1/notifications/ws?ticket=…'],
		description:
			"One message on an order's socket: ready once it listens, then each outcome. A `refunded` one says why in `refund` (C25), as orders.order does.",
		schema: OrderChannelMessage,
		example: { type: 'notification', notification: sample.notification }
	},
	{
		name: 'notifications.event-channel-message',
		contract: 'C3',
		sentBy: ['WebSocket /v1/notifications/events/{eventId}/ws'],
		description:
			"One message on an event's public channel: ready once it listens, then each numbered change to its seats and zones, as absolute states.",
		schema: EventChannelMessage,
		example: {
			type: 'availability',
			availability: {
				eventId: mixedEvent.id,
				seq: 42,
				seats: { [firstSeat]: 'held' },
				zones: { [firstZone]: { available: 199 } }
			}
		}
	},
	{
		name: 'error',
		contract: 'platform',
		sentBy: ['every 4xx and 5xx'],
		description:
			'The error body. `details` depends on `code`: see error.seats-unavailable, error.zone-unavailable, error.limit-exceeded, error.price-changed, error.order-in-progress and error.event-incomplete.',
		schema: ErrorEnvelope,
		example: {
			error: {
				code: 'seats_unavailable',
				message: 'some seats are not available',
				request_id: 'req-0001',
				details: { unavailable: ['floor-A-1'] }
			}
		}
	},
	{
		name: 'error.seats-unavailable',
		contract: 'C4',
		sentBy: ['POST /v1/inventory/holds → 409 seats_unavailable, as error.details'],
		description: 'The seats someone else holds or bought.',
		schema: SeatsUnavailable,
		example: { unavailable: ['floor-A-1'] }
	},
	{
		name: 'error.zone-unavailable',
		contract: 'C4',
		sentBy: ['POST /v1/inventory/holds → 409 zone_unavailable, as error.details'],
		description: 'The standing zones short of places, and what each has left.',
		schema: ZoneUnavailable,
		example: { zones: [{ zoneId: firstZone, available: 1 }] }
	},
	{
		name: 'error.limit-exceeded',
		contract: 'C4',
		sentBy: ['POST /v1/inventory/holds → 422 limit_exceeded, as error.details'],
		description: "The event's purchase limit the hold went over.",
		schema: LimitExceeded,
		example: { limit: { maxPerOrder: 6 } }
	},
	{
		name: 'error.price-changed',
		contract: 'C18',
		sentBy: ['POST /v1/orders → 409 price_changed, as error.details'],
		description:
			'The new quote when the price is not the `expectedTotalCents` the order carried: the code was turned off, its cap ran out, or promotions did not answer in time.',
		schema: OrderQuote,
		example: { ...quote, discountCents: 0, totalCents: 5000, referral: null }
	},
	{
		name: 'error.order-in-progress',
		contract: 'C27',
		sentBy: ['POST /v1/orders → 409 order_in_progress, as error.details'],
		description:
			"The order that is already paying this hold, so checkout can send its buyer there. The hold's buyer is always the order's.",
		schema: OrderInProgress,
		example: { orderId: sample.order.orderId }
	},
	{
		name: 'error.event-incomplete',
		contract: 'C11',
		sentBy: ['POST /v1/events/{id}/publish → 422 event_incomplete, as error.details'],
		description:
			'What a draft still needs before it is published: its venue, a layout (`seatMap`), a price for every block (`prices`) or the purchase limit (`limits`).',
		schema: EventIncomplete,
		example: { missing: ['prices', 'limits'] }
	}
];

/**
 * How a check names a contract: `name` for v1, `name.vN` for a later one. A version that a
 * newer one supersedes is never sent, so no check has to meet it.
 */
export const contractKey = (c: HttpContract) =>
	(c.version ?? 1) > 1 ? `${c.name}.v${c.version}` : c.name;
export const currentContracts = () =>
	HTTP_CONTRACTS.filter(
		(c) => !HTTP_CONTRACTS.some((n) => n.name === c.name && (n.version ?? 1) > (c.version ?? 1))
	);

const ID_BASE = 'https://github.com/listerineh/ticketmesh/contracts/http/';

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** Every file `contracts/http/` should hold, by its path there, with its exact text. */
export function exportHttpContracts(): Map<string, string> {
	const files = new Map<string, string>();
	for (const c of HTTP_CONTRACTS) {
		const stem = `${c.name}.v${c.version ?? 1}`;
		const file = `${stem}.schema.json`;
		const { $schema, ...body } = z.toJSONSchema(c.schema, {
			target: 'draft-2020-12',
			io: 'input',
			unrepresentable: 'any'
		});
		files.set(
			file,
			json({
				$schema,
				$id: `${ID_BASE}${file}`,
				title: `${c.name} v${c.version ?? 1}`,
				description: `${c.description} Contract: ${c.contract}. Sent by ticketmesh: ${c.sentBy.join('; ')}. Read by TicketStudio; exported from its zod schemas (src/contracts/http.ts).`,
				...body
			})
		);
		files.set(`examples/${stem}.json`, json(c.example));
	}
	return files;
}
