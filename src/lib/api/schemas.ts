/**
 * The ticketmesh gateway's wire format, as Zod schemas. Read from the services' own code
 * (catalog domain.ts, identity authapi.go, inventory api.go + store, orders api.py, notifier
 * events.ts) and kept as the one contract the BFF, the mocks and the tests share.
 *
 * Objects strip unknown keys (Zod's default), so a field the backend adds later does not break
 * the frontend; a field that disappears or changes type does, loudly.
 */
import { z } from 'zod';
import { EVENT_DESCRIPTION_MAX } from './event-limits.js';

export { EVENT_DESCRIPTION_MAX } from './event-limits.js';

const id = z.string().min(1).max(128);
const uuid = z.uuid();
const seatId = z.string().regex(/^[A-Za-z0-9-]{1,64}$/);
const currency = z.string().regex(/^[A-Z]{3}$/);
const timestamp = z.iso.datetime({ offset: true });
/** An ISO 8601 date and time with its offset, as ticketmesh sends and takes them. */
export const Timestamp = timestamp;
const cents = z.number().int().min(0);

/** Every error from the gateway, the sidecars and the services (except OAuth form errors). */
export const ErrorEnvelope = z.object({
	error: z.object({
		code: z.string(),
		message: z.string(),
		request_id: z.string().optional(),
		details: z.unknown().optional()
	})
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;

// ── identity: /v1/auth ────────────────────────────────────────────────────────────────────

export const Credentials = z.object({
	email: z.email().max(254),
	password: z.string().min(12).max(128)
});
export type Credentials = z.infer<typeof Credentials>;

// ticketmesh retired `organizer` in B11 (ADR 0010); a token that still carries an unknown role
// keeps its other roles (session.ts drops the ones it does not know).
export const Role = z.enum(['buyer', 'business', 'admin']);
export type Role = z.infer<typeof Role>;

export const Registered = z.object({ id, email: z.string(), roles: z.array(z.string()) });
export type Registered = z.infer<typeof Registered>;

/**
 * `POST /v1/auth/token` and (C9) `POST /v1/auth/refresh`. The refresh token comes with ticketmesh
 * B11 (task a3); before it the answer has none, and the session ends with the access token.
 * Each refresh rotates it: the answer carries the next one, and the one sent is spent.
 */
export const AccessToken = z
	.object({
		access_token: z.string().min(1),
		token_type: z.literal('Bearer'),
		expires_in: z.number().int().positive(),
		refresh_token: z.string().min(1).optional(),
		refresh_expires_in: z.number().int().positive().optional()
	})
	.refine((t) => (t.refresh_token === undefined) === (t.refresh_expires_in === undefined), {
		message: 'refresh_token and refresh_expires_in come together'
	});
export type AccessToken = z.infer<typeof AccessToken>;

/** C9: `POST /v1/auth/refresh`. 401 `invalid_refresh` when spent, revoked or expired. */
export const RefreshInput = z.object({ refresh_token: z.string().min(1) });
export type RefreshInput = z.infer<typeof RefreshInput>;

/**
 * C8: `POST /v1/admin/businesses` (role `admin`) creates a business and its first member, who
 * logs in with role `business` and a `business_id` claim. 409 `email_taken` when the member's
 * email has an account.
 */
export const BusinessInput = z.object({
	name: z.string().trim().min(1).max(120),
	member: Credentials
});
export type BusinessInput = z.infer<typeof BusinessInput>;

export const Business = z.object({
	id,
	name: z.string().min(1),
	member: z.object({ id, email: z.string() })
});
export type Business = z.infer<typeof Business>;

/** C20: a business as the admin's list shows it, with its first member and when it was made. */
export const BusinessSummary = Business.extend({ createdAt: timestamp });
export type BusinessSummary = z.infer<typeof BusinessSummary>;
export const BusinessPage = z.object({
	items: z.array(BusinessSummary),
	nextCursor: z.string().min(1).nullable()
});
export type BusinessPage = z.infer<typeof BusinessPage>;
export const BUSINESS_PAGE = { min: 1, max: 100, default: 20 } as const;
/** C20's `ids=`: the businesses of one page of C21, by id (F6 slice b, decision 2). */
export const BUSINESS_IDS_MAX = 100;

// ── catalog: /v1/events ───────────────────────────────────────────────────────────────────

// Layout v1 (today's seeded events): sections of rows × seats.
export const Row = z.object({ label: z.string().min(1).max(8), seats: z.number().int().min(1) });
export const Section = z.object({
	id: z.string().regex(/^[a-z0-9-]{1,32}$/),
	name: z.string().min(1),
	priceCents: cents,
	rows: z.array(Row).min(1)
});
export const SeatMapV1 = z.object({ sections: z.array(Section).min(1) });

// Layout v2 (B12, contract C1): blocks, seated or standing, in one venue.
const blockId = z.string().regex(/^[a-z0-9-]{1,32}$/);
const seatNumber = z.number().int().min(1);
export const SeatedRow = Row.extend({
	/** An aisle after these seat numbers (an aisle after seat 6 splits 1–6 from 7–…). */
	gaps: z.array(seatNumber).optional(),
	/** Seats that do not exist (a pillar, a sound desk). Numbering does not change. */
	removed: z.array(seatNumber).optional()
});
export const SeatedBlock = z.object({
	kind: z.literal('seated'),
	id: blockId,
	name: z.string().min(1),
	priceCents: cents,
	rows: z.array(SeatedRow).min(1)
});
export const StandingBlock = z.object({
	kind: z.literal('standing'),
	id: blockId,
	name: z.string().min(1),
	priceCents: cents,
	capacity: z.number().int().min(1)
});
export const Block = z.discriminatedUnion('kind', [SeatedBlock, StandingBlock]);
export type Block = z.infer<typeof Block>;
export type SeatedBlock = z.infer<typeof SeatedBlock>;
export type StandingBlock = z.infer<typeof StandingBlock>;
export const SeatMapV2 = z.object({ blocks: z.array(Block).min(1) });

export const SeatMap = z.union([SeatMapV2, SeatMapV1]);
export type SeatMap = z.infer<typeof SeatMap>;

/** Purchase limit per event (R2): a maximum per order, or one purchase per buyer account. */
export const Limits = z.union([
	z.object({ maxPerOrder: z.number().int().min(1).max(50) }),
	z.object({ onePerAccount: z.literal(true) })
]);
export type Limits = z.infer<typeof Limits>;

export const EventStatus = z.enum(['draft', 'published', 'cancelled']);
export type EventStatus = z.infer<typeof EventStatus>;

/**
 * A point on the map (WGS 84 degrees): a venue's pin (C10) and, copied from it, its events' (C15,
 * F4 slice b). The BFF rounds it to 5 decimals, about 1 m, before saving.
 */
export const Coordinates = z.object({
	lat: z.number().min(-90).max(90),
	lng: z.number().min(-180).max(180)
});
export type Coordinates = z.infer<typeof Coordinates>;

export const EventInput = z.object({
	slug: z
		.string()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
		.max(80),
	name: z.string().trim().min(1).max(200),
	venue: z.object({
		name: z.string().trim().min(1).max(200),
		city: z.string().trim().min(1).max(100),
		/** Its venue's pin (C15): optional; set on a draft, then locked once published. */
		coordinates: Coordinates.optional()
	}),
	startsAt: timestamp,
	currency,
	seatMap: SeatMap,
	limits: Limits.optional()
});
export type EventInput = z.infer<typeof EventInput>;

const description = z.string().trim().max(EVENT_DESCRIPTION_MAX);

/** Why an admin does something to an event: C22's and C23's `reason`, kept by the audit log. */
const adminReason = z.string().trim().min(1).max(500);

/**
 * A cancelled event's cancellation (C23, F6 slice c): when, and the admin's reason, which buyers
 * read. Only a cancelled event has one.
 */
export const EventCancellation = z.object({ at: timestamp, reason: z.string().min(1).max(500) });
export type EventCancellation = z.infer<typeof EventCancellation>;

export const CatalogEvent = EventInput.extend({
	description: description.optional(),
	id: uuid,
	status: EventStatus,
	cancellation: EventCancellation.optional(),
	capacity: z.number().int().min(0),
	createdBy: id,
	createdAt: timestamp,
	updatedAt: timestamp
});
export type CatalogEvent = z.infer<typeof CatalogEvent>;

export const EventPage = z.object({
	items: z.array(CatalogEvent),
	nextCursor: z.string().nullable()
});
export type EventPage = z.infer<typeof EventPage>;

/** How many hours after it starts an event stays in the public lists (C12, C13). */
export const LISTED_AFTER_START_HOURS = 3;

/** A city with upcoming published events, for the city picker (C13). */
export const City = z.object({
	/** The city key (`cityKey`): what `?city=` takes. */
	key: z.string().min(1).max(100),
	/** As its soonest upcoming event writes it. */
	name: z.string().min(1).max(100),
	/** Upcoming published events in the city, at least one. */
	events: z.number().int().min(1),
	/** The mean of those events' pins (C13, F4 slice b); absent when none has one. */
	center: Coordinates.optional()
});
export type City = z.infer<typeof City>;

export const CityList = z.object({ items: z.array(City) });
export type CityList = z.infer<typeof CityList>;

/**
 * C14's limits (F4 slice c): the radius in km, 1 to 100, 25 by default; pages of 20 by offset,
 * over the 100 nearest at most, since a distance order has no stable cursor.
 */
export const NEAR = {
	radiusKm: { min: 1, max: 100, default: 25 },
	page: 20,
	results: 100
} as const;

/** A published event with a pin, and how far it is from the asked point, in metres (C14). */
export const NearEvent = CatalogEvent.extend({
	distanceMetres: z.number().int().min(0)
});
export type NearEvent = z.infer<typeof NearEvent>;

/** The events near a point, nearest first; `nextOffset` is absent on the last page (C14). */
export const EventNearPage = z.object({
	items: z.array(NearEvent).max(NEAR.page),
	nextOffset: z
		.number()
		.int()
		.min(NEAR.page)
		.max(NEAR.results - 1)
		.optional()
});
export type EventNearPage = z.infer<typeof EventNearPage>;

/** How many events a page of `GET /v1/business/events` holds: `limit` is 1 to 100, 20 by default. */
export const EVENT_PAGE = { min: 1, max: 100, default: 20 } as const;

// ── catalog: drafts (C11, F3 slice d) ─────────────────────────────────────────────────────

/**
 * A draft's layout: layout v2's blocks, each priced at the wizard's prices step, so a price may
 * still be missing. Publishing asks for every one (`event_incomplete`).
 */
export const DraftSeatedBlock = SeatedBlock.extend({ priceCents: cents.optional() });
export const DraftStandingBlock = StandingBlock.extend({ priceCents: cents.optional() });
export const DraftBlock = z.discriminatedUnion('kind', [DraftSeatedBlock, DraftStandingBlock]);
export type DraftBlock = z.infer<typeof DraftBlock>;
export const DraftSeatMap = z.union([z.object({ blocks: z.array(DraftBlock).min(1) }), SeatMapV1]);
export type DraftSeatMap = z.infer<typeof DraftSeatMap>;

/** Which of the business's venue layouts a draft's layout was copied from (R9), for the record. */
export const VenueRef = z.object({ venueId: uuid, layoutId: blockId });
export type VenueRef = z.infer<typeof VenueRef>;

/** The fields a draft fills in step by step; the details come first and are always there. */
const draftSteps = {
	description: description.optional(),
	venue: EventInput.shape.venue.optional(),
	venueRef: VenueRef.optional(),
	seatMap: DraftSeatMap.optional(),
	limits: Limits.optional()
};

/**
 * `POST /v1/events`: a draft of the caller's business. Only the details are required; the slug
 * (name plus a random suffix) and the currency (USD in v1) are the BFF's. A whole event, as
 * C1's `EventInput`, is a draft too.
 */
export const EventDraftCreate = z.object({
	slug: EventInput.shape.slug,
	name: EventInput.shape.name,
	startsAt: timestamp,
	currency,
	...draftSteps
});
export type EventDraftCreate = z.infer<typeof EventDraftCreate>;

/**
 * `PATCH /v1/events/{id}`: a JSON merge patch of a draft's top-level fields, with the version it
 * was read at. A stale version is 409 `version_conflict`; a published event is 409
 * `event_not_draft`; another business's event is 404. `description: null` removes it.
 */
export const EventDraftPatch = z.object({
	version: z.number().int().min(1),
	name: EventInput.shape.name.optional(),
	startsAt: timestamp.optional(),
	description: description.nullable().optional(),
	venue: draftSteps.venue,
	venueRef: draftSteps.venueRef,
	seatMap: draftSteps.seatMap,
	limits: draftSteps.limits
});
export type EventDraftPatch = z.infer<typeof EventDraftPatch>;

/**
 * One of the caller's business's events as the Studio reads it (C11), in any status: a draft
 * may lack its venue, layout, prices or limit; `version` goes up by one on every change.
 */
export const EventDraft = EventDraftCreate.extend({
	id: uuid,
	status: EventStatus,
	cancellation: EventCancellation.optional(),
	version: z.number().int().min(1),
	capacity: z.number().int().min(0),
	createdBy: id,
	createdAt: timestamp,
	updatedAt: timestamp
});
export type EventDraft = z.infer<typeof EventDraft>;

/** What publishing still needs, as 422 `event_incomplete` names it in `error.details.missing`. */
export const DraftPart = z.enum(['venue', 'seatMap', 'prices', 'limits']);
export type DraftPart = z.infer<typeof DraftPart>;
export const EventIncomplete = z.object({ missing: z.array(DraftPart).min(1) });
export type EventIncomplete = z.infer<typeof EventIncomplete>;

/**
 * The caller's business's events in every status, newest first (C11, T2): a page, and the
 * cursor of the next one or null. Each item is the Studio's view of an event (`EventDraft`): a draft may be partial.
 */
export const BusinessEventPage = z.object({
	items: z.array(EventDraft),
	nextCursor: z.string().min(1).nullable()
});
export type BusinessEventPage = z.infer<typeof BusinessEventPage>;

/**
 * C21, an event as the admin console reads it (F6 slice b): C11's row, in any status, plus the
 * business that owns it. `GET /v1/admin/events` pages them by the event's date, latest first;
 * `GET /v1/admin/events/{id}` is one. Admins only.
 */
export const AdminEvent = EventDraft.extend({ businessId: uuid });
export type AdminEvent = z.infer<typeof AdminEvent>;
export const AdminEventPage = z.object({
	items: z.array(AdminEvent),
	nextCursor: z.string().min(1).nullable()
});
export type AdminEventPage = z.infer<typeof AdminEventPage>;
export const ADMIN_EVENT_PAGE = { min: 1, max: 100, default: 20 } as const;
/** C21's `q`: the name, case and accents ignored. */
export const ADMIN_EVENT_QUERY = { min: 1, max: 80 } as const;

/** C22, `POST /v1/admin/events/{id}/unpublish`: why, in 1 to 500 characters. */
export const UnpublishInput = z.object({ reason: adminReason });
export type UnpublishInput = z.infer<typeof UnpublishInput>;

/** C23, `POST /v1/admin/events/{id}/cancel`: why, in 1 to 500 characters. Buyers read it. */
export const CancelInput = z.object({ reason: adminReason });
export type CancelInput = z.infer<typeof CancelInput>;

/**
 * C23, `GET /v1/admin/events/{id}/refunds`, answered by orders: the event's paid orders, and how
 * many of them the cancellation has refunded. Before a cancel it says how many would be.
 */
export const EventRefunds = z.object({
	/** Orders paid, those already refunded because of the cancellation included. */
	orders: z.number().int().min(0),
	refunded: z.number().int().min(0),
	/** Refunds asked for and not finished. */
	inProgress: z.number().int().min(0)
});
export type EventRefunds = z.infer<typeof EventRefunds>;

/** What an admin did (C24). `event.cancelled` made the page a v2 (F6 slice c). */
export const AuditAction = z.enum(['event.unpublished', 'event.cancelled']);
export type AuditAction = z.infer<typeof AuditAction>;
/**
 * C24, one row of the audit log: who, when, what, to which event of which business, and why.
 * Append-only; written in the same transaction as the action.
 */
export const AuditEntry = z.object({
	id: uuid,
	at: timestamp,
	actor: z.object({ id, email: z.string() }),
	action: AuditAction,
	target: z.object({ kind: z.literal('event'), id: uuid, name: z.string(), businessId: uuid }),
	reason: z.string().min(1).max(500)
});
export type AuditEntry = z.infer<typeof AuditEntry>;
export const AuditPage = z.object({
	items: z.array(AuditEntry),
	nextCursor: z.string().min(1).nullable()
});
export type AuditPage = z.infer<typeof AuditPage>;
/**
 * The log as it was before slice (c), when unpublishing was the only action. Kept only to export
 * `admin.audit-page.v1`, which a v1 file never loses.
 */
export const AuditPageV1 = z.object({
	items: z.array(AuditEntry.extend({ action: z.enum(['event.unpublished']) })),
	nextCursor: z.string().min(1).nullable()
});
export const AUDIT_PAGE = { min: 1, max: 100, default: 50 } as const;

/**
 * C24 as auth keeps it (F6 slice d): the businesses admins created, `GET
 * /v1/admin/audit/businesses`. Creating one asks for no reason, so the row has none.
 */
export const BusinessAuditEntry = z.object({
	id: uuid,
	at: timestamp,
	actor: z.object({ id, email: z.string() }),
	action: z.enum(['business.created']),
	target: z.object({ kind: z.literal('business'), id: uuid, name: z.string() })
});
export type BusinessAuditEntry = z.infer<typeof BusinessAuditEntry>;
export const BusinessAuditPage = z.object({
	items: z.array(BusinessAuditEntry),
	nextCursor: z.string().min(1).nullable()
});
export type BusinessAuditPage = z.infer<typeof BusinessAuditPage>;

// ── reporting: /v1/admin/reports, /v1/business/events/{id}/sales (C26, F6 slice d) ─────────

/** Where a day starts and ends in every report. */
export const REPORT_TIME_ZONE = 'America/Guayaquil';
/** The longest range a revenue report answers, both days included. */
export const REVENUE_DAYS_MAX = 366;
const count = z.number().int().min(0);
const day = z.iso.date();
/** When the oldest message `reporting` holds was sent; null before the first. */
const countedSince = timestamp.nullable();

const RevenueAmounts = {
	/** Orders paid in the period, and their tickets. */
	orders: count,
	tickets: count,
	paidCents: cents,
	/** Orders refunded in the period, whenever they were paid. */
	refundedOrders: count,
	refundedCents: cents,
	/** Paid minus refunded: below 0 on a day that refunds more than it sells. */
	revenueCents: z.number().int()
};
export const RevenueDay = z.object({ day, ...RevenueAmounts });
/** `businessId` is null for sales of an event whose publication `reporting` never read. */
export const RevenueBusiness = z.object({ businessId: uuid.nullable(), ...RevenueAmounts });
const revenueReport = <B extends string, R extends z.ZodType>(by: B, row: R) =>
	z.object({
		by: z.literal(by),
		from: day,
		to: day,
		timeZone: z.literal(REPORT_TIME_ZONE),
		countedSince,
		/** One entry per currency: amounts in different currencies are never added. */
		currencies: z.array(z.object({ currency, total: z.object(RevenueAmounts), rows: z.array(row) }))
	});
/** C26, `GET /v1/admin/reports/revenue?from=&to=&by=day|business`. */
export const RevenueReport = z.discriminatedUnion('by', [
	revenueReport('day', RevenueDay),
	revenueReport('business', RevenueBusiness)
]);
export type RevenueReport = z.infer<typeof RevenueReport>;
export const RevenueBy = z.enum(['day', 'business']);
export type RevenueBy = z.infer<typeof RevenueBy>;

/** C26, `GET /v1/business/events/{id}/sales`: how an event sells, per block and in total. */
export const EventSales = z.object({
	eventId: uuid,
	currency,
	countedSince,
	blocks: z.array(
		z.object({
			/** The layout's block; its name is catalog's, and the BFF reads it there. */
			id: blockId,
			kind: z.enum(['seated', 'standing']),
			priceCents: cents,
			capacity: count,
			/** Tickets paid and not refunded. */
			sold: count,
			/** `sold` at the block's price, before discounts. */
			revenueCents: cents
		})
	),
	total: z.object({
		capacity: count,
		sold: count,
		/** What the blocks add up to. */
		grossCents: cents,
		discountCents: cents,
		/** `grossCents` minus `discountCents`: what buyers paid and kept. */
		revenueCents: cents
	}),
	/** Tickets sold and given back, already out of the numbers above. */
	refunded: z.object({ tickets: count, amountCents: cents })
});
export type EventSales = z.infer<typeof EventSales>;

/** How long a refund may take before it is a problem. */
export const REFUND_LATE_MINUTES = 10;
/** How many days, today included, the failed payments are counted over. */
export const FAILED_PAYMENT_DAYS = 7;
/** Its id only: names are catalog's, and the BFF reads them there. */
const problemEvent = { eventId: uuid.nullable() };
export const RefundProblem = z.object({
	kind: z.literal('refund_unfinished'),
	/** The order's id: an order is refunded once. */
	id: uuid,
	/** When orders asked for the refund. */
	at: timestamp,
	orderId: uuid,
	...problemEvent,
	amountCents: cents,
	currency,
	cause: z.enum(['hold_lapsed', 'event_cancelled'])
});
export const DeadLetterProblem = z.object({
	kind: z.literal('dead_letter'),
	id: uuid,
	/** When the consumer gave up on the message. */
	at: timestamp,
	/** The message's type, such as `orders.refund.requested`. */
	subject: z.string().min(1),
	/** The consumer that could not apply it, such as `payments-refunds`. */
	consumer: z.string().min(1),
	error: z.string(),
	orderId: uuid.nullable(),
	...problemEvent,
	/** How many times an admin already sent this message again. */
	retries: count
});
export const ReportProblem = z.discriminatedUnion('kind', [RefundProblem, DeadLetterProblem]);
export type ReportProblem = z.infer<typeof ReportProblem>;
export type DeadLetterProblem = z.infer<typeof DeadLetterProblem>;
/** C26, `GET /v1/admin/reports/problems`: what an admin can act on, and the failed payments. */
export const ProblemPage = z.object({
	failedPayments: z.object({
		from: day,
		to: day,
		rows: z.array(
			z.object({
				day,
				reason: z.enum(['declined', 'invalid_token']),
				count: z.number().int().min(1)
			})
		)
	}),
	items: z.array(ReportProblem),
	nextCursor: z.string().min(1).nullable()
});
export type ProblemPage = z.infer<typeof ProblemPage>;
export const PROBLEM_PAGE = { min: 1, max: 100, default: 50 } as const;

/** C26, `POST /v1/admin/reports/problems/{id}/retry`: why, in 1 to 500 characters. */
export const RetryInput = z.object({ reason: adminReason });
export type RetryInput = z.infer<typeof RetryInput>;

/** C24 as reporting keeps it: one dead letter an admin sent again. The retry answers its row. */
export const RetryAuditEntry = z.object({
	id: uuid,
	at: timestamp,
	actor: z.object({ id, email: z.string() }),
	action: z.enum(['message.retried']),
	target: z.object({
		kind: z.literal('message'),
		/** The problem's id. */
		id: uuid,
		subject: z.string().min(1),
		consumer: z.string().min(1),
		orderId: uuid.nullable(),
		eventId: uuid.nullable()
	}),
	reason: z.string().min(1).max(500)
});
export type RetryAuditEntry = z.infer<typeof RetryAuditEntry>;
/** `GET /v1/admin/audit/retries`. */
export const RetryAuditPage = z.object({
	items: z.array(RetryAuditEntry),
	nextCursor: z.string().min(1).nullable()
});
export type RetryAuditPage = z.infer<typeof RetryAuditPage>;
/**
 * The list as it was before slice (d): every item a whole C1 event. Kept only to export
 * `catalog.business-event-page.v1`, which a v1 file never loses; ticketmesh answers v2 now.
 */
export const BusinessEventPageV1 = z.object({
	items: z.array(CatalogEvent),
	nextCursor: z.string().min(1).nullable()
});

// ── catalog: /v1/business/venues (C10, F3 slice c) ────────────────────────────────────────

/**
 * A venue's saved layout uses layout v2's blocks without prices: prices belong to an event, so
 * the wizard copies a layout into the event and asks for them there (R9). Bounds are catalog's,
 * so a layout saved here is one an event accepts.
 */
const blockName = z.string().trim().min(1).max(80);
export const VenueSeatedRow = z.object({
	label: z.string().trim().min(1).max(8),
	seats: z.number().int().min(1).max(200),
	gaps: z.array(seatNumber).max(50).optional(),
	removed: z.array(seatNumber).max(200).optional()
});
export const VenueSeatedBlock = z.object({
	kind: z.literal('seated'),
	id: blockId,
	name: blockName,
	rows: z.array(VenueSeatedRow).min(1).max(100)
});
export const VenueStandingBlock = z.object({
	kind: z.literal('standing'),
	id: blockId,
	name: blockName,
	capacity: z.number().int().min(1).max(100_000)
});
export const VenueBlock = z.discriminatedUnion('kind', [VenueSeatedBlock, VenueStandingBlock]);
export type VenueBlock = z.infer<typeof VenueBlock>;

export const VenueLayout = z.object({
	id: blockId,
	name: blockName,
	blocks: z.array(VenueBlock).min(1).max(50)
});
export type VenueLayout = z.infer<typeof VenueLayout>;

/** How many layouts one venue keeps. */
export const VENUE_LAYOUTS_MAX = 10;

const venueFields = z.object({
	name: z.string().trim().min(1).max(200),
	address: z.string().trim().min(1).max(200),
	city: z.string().trim().min(1).max(100),
	coordinates: Coordinates.optional(),
	layouts: z.array(VenueLayout).max(VENUE_LAYOUTS_MAX)
});

/**
 * The rules a bound cannot say, as catalog checks them for an event's layout: ids unique (layouts
 * in the venue, blocks in a layout), row labels unique in a block, an aisle before the last seat,
 * removed seats inside the row and at least one seat left.
 */
function layoutRules(venue: { layouts: VenueLayout[] }, ctx: z.RefinementCtx) {
	const issue = (path: (string | number)[], message: string) =>
		ctx.addIssue({ code: 'custom', path, message });
	const layoutIds = new Set<string>();
	venue.layouts.forEach((layout, i) => {
		if (layoutIds.has(layout.id)) issue(['layouts', i, 'id'], 'duplicate layout id');
		layoutIds.add(layout.id);
		const blockIds = new Set<string>();
		layout.blocks.forEach((block, j) => {
			const at = ['layouts', i, 'blocks', j];
			if (blockIds.has(block.id)) issue([...at, 'id'], 'duplicate block id');
			blockIds.add(block.id);
			if (block.kind !== 'seated') return;
			const labels = new Set<string>();
			block.rows.forEach((row, k) => {
				const rowAt = [...at, 'rows', k];
				if (labels.has(row.label)) issue([...rowAt, 'label'], 'duplicate row label');
				labels.add(row.label);
				if ((row.gaps ?? []).some((n) => n >= row.seats))
					issue([...rowAt, 'gaps'], 'an aisle must follow a seat before the last one');
				const removed = new Set(row.removed ?? []);
				if ([...removed].some((n) => n > row.seats))
					issue([...rowAt, 'removed'], 'removed seat beyond the row');
				if (removed.size >= row.seats)
					issue([...rowAt, 'removed'], 'a row needs at least one seat');
			});
		});
	});
}

/** `POST /v1/business/venues`: a venue for the caller's business. */
export const VenueInput = venueFields.superRefine(layoutRules);
export type VenueInput = z.infer<typeof VenueInput>;

/**
 * `PUT /v1/business/venues/{id}`: the whole venue again, with the version it was read at. A
 * version that is no longer the venue's is 409: someone saved it in between.
 */
export const VenueUpdate = venueFields
	.extend({ version: z.number().int().min(1) })
	.superRefine(layoutRules);
export type VenueUpdate = z.infer<typeof VenueUpdate>;

export const Venue = venueFields.extend({
	id: uuid,
	version: z.number().int().min(1),
	createdAt: timestamp,
	updatedAt: timestamp
});
export type Venue = z.infer<typeof Venue>;

/** The caller's business's venues, the last changed first, by an opaque cursor. */
export const VenuePage = z.object({
	items: z.array(Venue),
	nextCursor: z.string().min(1).nullable()
});
export type VenuePage = z.infer<typeof VenuePage>;
/** How many venues a page of `GET /v1/business/venues` holds: `limit` is 1 to 100, 20 by default. */
export const VENUE_PAGE = { min: 1, max: 100, default: 20 } as const;

// ── promotions: /v1/business/events/{id}/referrals (C16, F5 slice a) ─────────────────────

/**
 * A referral code: unique across the platform, so `/r/{code}` names one event (F5 slice a,
 * decision 1). Stored upper case; 4 to 20 of A–Z, 0–9 and `-`.
 */
export const ReferralCode = z.string().regex(/^[A-Z0-9-]{4,20}$/);

/**
 * A code's discount (SPEC-referrals decision 3): a fixed amount off each ticket, in the event's
 * currency, or a percentage of the whole order; no cap, so 100% makes a free ticket.
 */
export const Discount = z.discriminatedUnion('kind', [
	z.object({ kind: z.literal('fixed'), amountCents: z.number().int().min(1) }),
	z.object({ kind: z.literal('percent'), percent: z.number().int().min(1).max(100) })
]);
export type Discount = z.infer<typeof Discount>;

const referralFields = {
	/** Who or where the link is for: a promoter or a channel. */
	label: z.string().trim().min(1).max(80),
	discount: Discount.nullable(),
	/** The most discounted tickets the code gives (decision 5); null means no cap. */
	maxTickets: z.number().int().min(1).nullable()
};

/** `POST /v1/business/events/{id}/referrals`: a code for one of the business's published events. */
export const ReferralInput = z.object({ code: ReferralCode, ...referralFields });
export type ReferralInput = z.infer<typeof ReferralInput>;

/**
 * `PATCH /v1/business/events/{id}/referrals/{code}`: a JSON merge patch. A new discount is
 * refused with 409 `referral_used` once an order used the code (decision 4); the label, the cap
 * and on or off always change, so lowering the cap or turning it off stops a leaked code.
 */
export const ReferralPatch = z
	.object({ ...referralFields, active: z.boolean() })
	.partial()
	.refine((p) => Object.keys(p).length > 0, 'nothing to change');
export type ReferralPatch = z.infer<typeof ReferralPatch>;

export const Referral = z.object({
	code: ReferralCode,
	eventId: uuid,
	...referralFields,
	/** Off: the link still opens the event, with no discount (F2). */
	active: z.boolean(),
	/** True once an order used the code: its discount no longer changes. */
	used: z.boolean(),
	createdAt: timestamp,
	updatedAt: timestamp
});
export type Referral = z.infer<typeof Referral>;

/** An event's codes, the newest first, by an opaque cursor. */
export const ReferralPage = z.object({
	items: z.array(Referral),
	nextCursor: z.string().min(1).nullable()
});
export type ReferralPage = z.infer<typeof ReferralPage>;
/**
 * `POST /v1/referrals/{code}/visits` (C17, F5 slice b): a link opened by a visitor, who is a
 * SHA-256 of the BFF's random visitor id in hex, never an IP (decision 3 of slice b).
 */
export const ReferralVisitInput = z.object({ visitorHash: z.string().regex(/^[0-9a-f]{64}$/) });
export type ReferralVisitInput = z.infer<typeof ReferralVisitInput>;

/**
 * Where a code leads, so the BFF can send the visitor to the event's own address. `counted` is
 * false for a code that is off and for a visitor already counted on the code that UTC day.
 */
export const ReferralVisit = z.object({
	code: ReferralCode,
	label: z.string().min(1).max(80),
	active: z.boolean(),
	eventId: uuid,
	eventSlug: z.string().min(1),
	counted: z.boolean()
});
export type ReferralVisit = z.infer<typeof ReferralVisit>;

/** How many codes a page of `GET …/referrals` holds: `limit` is 1 to 100, 50 by default. */
export const REFERRAL_PAGE = { min: 1, max: 100, default: 50 } as const;
/** The most codes an event holds (F5 slice d, decision 3): the next create is 409 `too_many_codes`. */
export const MAX_CODES_PER_EVENT = 100;

const resultCounts = {
	/** Visits counted on the code's link (C17): one per visitor and UTC day. */
	visits: z.number().int().min(0),
	/** Paid orders that carried the code, each counted once. */
	paidOrders: z.number().int().min(0),
	/** Tickets in those orders, seats and standing places alike. */
	tickets: z.number().int().min(0),
	/** The discount those orders were given, in the event's currency. */
	discountCents: cents
};

/**
 * `GET /v1/business/events/{id}/referrals/results` (C19, F5 slice d): every code of the event,
 * on and off, the newest first, with its counts and a total row. Not paged: an event holds at
 * most 100 codes. Counted by ticketmesh from `orders.order.paid`, a few seconds behind.
 */
export const ReferralResults = z.object({
	eventId: uuid,
	currency,
	items: z
		.array(
			z.object({
				code: ReferralCode,
				label: z.string().min(1).max(80),
				active: z.boolean(),
				...resultCounts
			})
		)
		.max(MAX_CODES_PER_EVENT),
	total: z.object(resultCounts)
});
export type ReferralResults = z.infer<typeof ReferralResults>;

// ── inventory: /v1/inventory ──────────────────────────────────────────────────────────────

const Counts = {
	total: z.number().int().min(0),
	available: z.number().int().min(0),
	held: z.number().int().min(0),
	sold: z.number().int().min(0)
};

/** Availability counts. Per-seat state is not exposed yet (spec gap: seat push). */
export const SeatSummary = z.object({
	eventId: uuid,
	capacity: z.number().int().min(0),
	...Counts,
	sections: z.array(z.object({ section: z.string(), ...Counts }))
});
export type SeatSummary = z.infer<typeof SeatSummary>;

/** Live seat and zone state (contract C2). `version` changes on every hold, release or sale. */
export const SeatState = z.enum(['available', 'held', 'sold']);
export type SeatState = z.infer<typeof SeatState>;
export const Availability = z.object({
	eventId: uuid,
	version: z.number().int().min(0),
	/**
	 * The last change this state includes (C3): the event's channel numbers each change, so a
	 * page reads this once and applies the deltas after it. Inventory sends it since slice (f);
	 * a state without it is still shown, and the page keeps polling.
	 */
	seq: z.number().int().min(0).optional(),
	seats: z.record(seatId, SeatState),
	zones: z.record(blockId, z.object({ available: z.number().int().min(0) }))
});
export type Availability = z.infer<typeof Availability>;

/**
 * One change to an event's seats and standing zones, on the notifier's public channel for
 * that event (C3, `/v1/notifications/events/{eventId}/ws`): only what changed, numbered one
 * after another per event. A page applies `seq` = its last + 1; a gap means it missed one,
 * so it reads C2 again.
 */
export const AvailabilityDelta = z.object({
	eventId: uuid,
	seq: z.number().int().min(1),
	seats: z.record(seatId, SeatState),
	zones: z.record(blockId, z.object({ available: z.number().int().min(0) }))
});
export type AvailabilityDelta = z.infer<typeof AvailabilityDelta>;

/** What the event channel sends: `ready` once it listens, then each change. */
export const EventChannelMessage = z.discriminatedUnion('type', [
	z.object({ type: z.literal('ready') }),
	z.object({ type: z.literal('availability'), availability: AvailabilityDelta })
]);
export type EventChannelMessage = z.infer<typeof EventChannelMessage>;

/** The most tickets one hold takes, seats and standing places together (inventory's cap). */
export const MAX_TICKETS_PER_HOLD = 10;

/** Places asked for in a standing zone (contract C4). */
export const ZonePick = z.object({
	zoneId: blockId,
	quantity: z.number().int().min(1).max(MAX_TICKETS_PER_HOLD)
});
export type ZonePick = z.infer<typeof ZonePick>;

/**
 * A hold (C4): seats, places in standing zones, or both, 1 to 10 tickets in all. ticketmesh
 * checks the event's purchase limit on it (owner, 2026-12-08: enforced at the hold).
 */
export const HoldInput = z
	.object({
		eventId: uuid,
		seatIds: z.array(seatId).min(1).max(MAX_TICKETS_PER_HOLD).optional(),
		zones: z.array(ZonePick).min(1).max(MAX_TICKETS_PER_HOLD).optional()
	})
	.refine((h) => h.seatIds || h.zones, 'a hold takes seats, places or both')
	.refine(
		(h) => new Set(h.zones?.map((z) => z.zoneId)).size === (h.zones?.length ?? 0),
		'each zone once'
	)
	.refine(
		(h) => ticketsIn(h) <= MAX_TICKETS_PER_HOLD,
		`at most ${MAX_TICKETS_PER_HOLD} tickets in one hold`
	);
export type HoldInput = z.infer<typeof HoldInput>;

/** How many tickets a pick or a hold counts: one per seat, one per standing place. */
export const ticketsIn = (h: { seatIds?: string[]; zones?: { quantity: number }[] }) =>
	(h.seatIds?.length ?? 0) + (h.zones ?? []).reduce((sum, z) => sum + z.quantity, 0);

export const HoldStatus = z.enum(['held', 'confirmed', 'released', 'expired']);
export const Hold = z.object({
	holdId: uuid,
	eventId: uuid,
	seatIds: z.array(seatId),
	status: HoldStatus,
	expiresAt: timestamp,
	seats: z.array(z.object({ seatId, priceCents: cents })),
	// Places in standing zones (C4); absent before ticketmesh's d2, so it defaults to none.
	zones: z.array(ZonePick.extend({ priceCents: cents })).default([]),
	currency,
	totalCents: cents
});
export type Hold = z.infer<typeof Hold>;

/** `details` of a 409 `seats_unavailable`: the seats someone else holds or bought. */
export const SeatsUnavailable = z.object({ unavailable: z.array(seatId) });
/** `details` of a 409 `zone_unavailable`: the zones short of places, and what is left. */
export const ZoneUnavailable = z.object({
	zones: z.array(z.object({ zoneId: blockId, available: z.number().int().min(0) }))
});
/** `details` of a 422 `limit_exceeded`: the event's limit the hold went over. */
export const LimitExceeded = z.object({ limit: Limits });
// A 409 `one_per_account` has no details: the buyer already holds or bought this event's one.

/** The caller's active holds (contract C6): what a reload or a new tab resumes. */
export const ActiveHolds = z.object({ items: z.array(Hold) });
export type ActiveHolds = z.infer<typeof ActiveHolds>;

// ── orders: /v1/orders ────────────────────────────────────────────────────────────────────

/** A provider token from client-side tokenisation (simulated: tok_ok, tok_declined…). */
const paymentToken = z.string().regex(/^tok_[a-z0-9_]{1,32}$/);

/**
 * Where the provider's page sends the buyer back, and its language (C27). `{orderId}` stands
 * where the new order's id goes. `payments` only follows the origins on its own list.
 */
export const HostedCheckout = z.strictObject({
	returnUrl: z
		.string()
		.max(300)
		.regex(/^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?\/[^\s{}?#]*\{orderId\}[^\s{}?#]*$/),
	locale: z.enum(['en', 'es'])
});
export type HostedCheckout = z.infer<typeof HostedCheckout>;
/** The least a card is charged, in cents (C27): 1 to 49 is 422 `amount_too_small`. */
export const MIN_CHARGE_CENTS = 50;

/**
 * An order is placed one of two ways, never both (ticketmesh answers 400 to extra fields):
 * from the buyer's own hold, which the checkout pays (C5), or for seats, held by the order
 * itself (the original saga).
 */
export const OrderFromHold = z
	.strictObject({
		holdId: uuid,
		/**
		 * One of these two unless the order's total is 0 (a free order, F5 slice c decision 6):
		 * 422 `payment_required`. Both together is a 400.
		 */
		paymentToken: paymentToken.optional(),
		/** Pay on the provider's page (C27, F7 slice a): the order then waits, with a link to it. */
		checkout: HostedCheckout.optional(),
		/** The referral code remembered for the hold's event (C18); unknown, off or another event's is ignored. */
		referralCode: ReferralCode.optional(),
		/** The total the buyer was shown (C18, decision 2): a different price is 409 `price_changed`. */
		expectedTotalCents: cents.optional()
	})
	.refine((o) => !(o.paymentToken && o.checkout), 'a card token or the checkout, not both');
export type OrderFromHold = z.infer<typeof OrderFromHold>;

/** `POST /v1/orders/quote` (C18): what an order from this hold would cost, reserving nothing. */
export const OrderQuoteInput = z.strictObject({
	holdId: uuid,
	referralCode: ReferralCode.optional()
});
export type OrderQuoteInput = z.infer<typeof OrderQuoteInput>;

/**
 * A price from ticketmesh (C18): the hold's subtotal, the code's discount and the total to pay,
 * never below 0. `referral` is null when no code applies (none sent, unknown, off, or another
 * event's); `capReached` is true when the order's tickets do not all fit under what is left of the
 * code's cap, so it gets no discount (decision 4).
 */
export const OrderQuote = z.object({
	holdId: uuid,
	subtotalCents: cents,
	discountCents: cents,
	totalCents: cents,
	currency,
	referral: z
		.object({ code: ReferralCode, label: z.string().min(1).max(80), capReached: z.boolean() })
		.nullable()
});
export type OrderQuote = z.infer<typeof OrderQuote>;
// The original path places its own hold, of seats only.
export const OrderForSeats = z.strictObject({
	eventId: uuid,
	seatIds: z.array(seatId).min(1).max(MAX_TICKETS_PER_HOLD),
	paymentToken: paymentToken.optional()
});
export const OrderInput = z.union([OrderFromHold, OrderForSeats]);
export type OrderInput = z.infer<typeof OrderInput>;

export const OrderStatus = z.enum([
	'pending',
	'awaiting_payment',
	'rejected',
	'paid',
	'cancelled',
	'expired',
	'refunding',
	'refunded'
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

/**
 * The event as it was when the order was placed (F6 b5a): an unpublished event's public read is
 * 404, so the order names it itself. Null when catalog did not answer in time and on orders placed
 * before ticketmesh's b5a; absent from ticketmesh before b5a.
 */
export const OrderEvent = z.object({
	name: z.string().min(1).max(200),
	startsAt: timestamp,
	venue: z.object({ name: z.string().min(1).max(200), city: z.string().min(1).max(100) })
});
export type OrderEvent = z.infer<typeof OrderEvent>;

/**
 * Why an order's money went back (F6 slice c): its event was cancelled, and `message` is the
 * admin's reason; or its hold had lapsed when the payment arrived, with no message.
 */
export const OrderRefund = z.object({
	cause: z.enum(['event_cancelled', 'hold_lapsed']),
	message: z.string().min(1).max(500).nullable()
});
export type OrderRefund = z.infer<typeof OrderRefund>;

/**
 * The way to pay a waiting order (C27, F7 slice a): the provider's page and until when, which is
 * the hold's expiry. Whoever has the link can pay, so only the order's buyer reads it.
 */
export const OrderPayment = z.object({ url: z.url(), expiresAt: timestamp });
export type OrderPayment = z.infer<typeof OrderPayment>;

export const Order = z.object({
	orderId: uuid,
	status: OrderStatus,
	eventId: uuid,
	seatIds: z.array(seatId),
	// Places in standing zones, copied from the hold (C4); none before ticketmesh's d4.
	zones: z.array(ZonePick).default([]),
	holdId: uuid.nullable(),
	totalCents: cents.nullable(),
	// The price frozen at placement (C18): absent before ticketmesh's slice c.
	subtotalCents: cents.optional(),
	discountCents: cents.optional(),
	referral: z
		.object({ code: ReferralCode, label: z.string().min(1).max(80) })
		.nullable()
		.optional(),
	currency: currency.nullable(),
	holdExpiresAt: timestamp.nullable(),
	rejectionReason: z.string().nullable(),
	unavailableSeats: z.array(seatId).nullable(),
	paymentId: uuid.nullable(),
	cancellationReason: z.string().nullable(),
	createdAt: timestamp,
	event: OrderEvent.nullable().optional(),
	/** On an order `refunding` or `refunded`; absent before F6 slice (c). */
	refund: OrderRefund.nullable().optional(),
	/** While it waits for the buyer on the provider's page (C27); null or absent otherwise. */
	payment: OrderPayment.nullable().optional()
});
export type Order = z.infer<typeof Order>;

/** An order in the list (C6): `payable` when it has a payment to finish (C27), never the link. */
export const OrderListItem = Order.omit({ payment: true }).extend({
	payable: z.boolean().optional()
});
export type OrderListItem = z.infer<typeof OrderListItem>;
/** `details` of a 409 `order_in_progress` (C27): the order that is already paying the hold. */
export const OrderInProgress = z.object({ orderId: uuid });

/** The caller's orders, newest first (C6, S7): a page, and the cursor of the next one or null. */
export const OrderPage = z.object({
	items: z.array(OrderListItem),
	nextCursor: z.string().min(1).nullable()
});
export type OrderPage = z.infer<typeof OrderPage>;
/** How many orders a page of `GET /v1/orders` holds: `limit` is 1 to 50, 20 when left out. */
export const ORDER_PAGE = { min: 1, max: 50, default: 20 } as const;

// ── notifier: /v1/notifications ───────────────────────────────────────────────────────────

export const Notification = z.object({
	id: uuid,
	orderId: uuid,
	kind: z.enum(['paid', 'cancelled', 'expired', 'refunded']),
	at: timestamp,
	eventId: uuid,
	seatIds: z.array(seatId),
	totalCents: cents,
	currency,
	paymentId: uuid.optional(),
	reason: z.enum(['declined', 'invalid_token']).optional(),
	/** With `refunded` (C25, F6 slice c). */
	refund: OrderRefund.optional()
});
export type Notification = z.infer<typeof Notification>;

export const NotificationList = z.object({ items: z.array(Notification) });
/**
 * What an order's socket sends (`/v1/notifications/ws?ticket=…`): `ready` once it listens, then
 * each of the buyer's order outcomes. The page reads only `type` and `notification.orderId`.
 */
export const OrderChannelMessage = z.discriminatedUnion('type', [
	z.object({ type: z.literal('ready') }),
	z.object({ type: z.literal('notification'), notification: Notification })
]);
export type OrderChannelMessage = z.infer<typeof OrderChannelMessage>;
export const WsTicket = z.object({
	ticket: z.string().min(1),
	expiresInMs: z.number().int().positive()
});
export type WsTicket = z.infer<typeof WsTicket>;
