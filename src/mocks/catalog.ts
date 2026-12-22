/**
 * The mock's catalog (ticketmesh catalog: C1, C7, C11): events and the business that owns each.
 * - Public reads see published events only: a draft is 404 to them (owner, 2026-12-09).
 * - A business member creates drafts for its business and publishes its business's events;
 *   another business gets 403, as catalog answers since ticketmesh B11.
 * - A draft may be partial (F3 slice d): only its details are required. `PATCH` changes a draft
 *   of the caller's business at the version it was read at; publishing refuses (422) while the
 *   venue, layout, a price or the limit is missing. Once published, only its name, startsAt and
 *   description change (F3 slice e). Every change bumps `version`.
 * - `GET /v1/business/events` lists the caller's business's events in every status, newest
 *   first, by an opaque cursor.
 * - An admin cancels an event for good (C23, F6 slice c): it leaves every list, and its public
 *   read answers `cancelled` with the reason.
 * The owning business stays inside the mock, as it stays inside catalog: no answer shows it.
 */
import {
	type AdminEvent,
	type AdminEventPage,
	type AuditEntry,
	type AuditPage,
	CatalogEvent,
	type City,
	type Coordinates,
	type DraftPart,
	type DraftSeatMap,
	EventDraft,
	type EventDraftCreate,
	type EventDraftPatch,
	type EventNearPage,
	type EventStatus,
	LISTED_AFTER_START_HOURS,
	NEAR
} from '#lib/api/schemas.js';
import { cityKey } from '#lib/discovery/city-key.js';
import { BUSINESS_ID, sample } from './fixtures.js';
import { largeEvent, mixedEvent } from './venues.js';

/** Who calls: the token's subject and, for a business member, its business (C8). */
export interface Caller {
	userId: string;
	businessId?: string;
}

interface Stored {
	event: EventDraft;
	businessId?: string;
}

const store = new Map<string, Stored>();
/** C24: what admins did, oldest first as written; append-only. */
const audit: AuditEntry[] = [];

/** A draft of the sample business, so its list shows every status. */
export const DRAFT_EVENT_ID = 'e0000000-0000-4000-8000-000000000004';
export const sampleDraft = EventDraft.parse({
	...sample.event,
	version: 1,
	id: DRAFT_EVENT_ID,
	slug: 'sample-draft-night',
	name: 'Sample draft night (sample data)',
	status: 'draft',
	createdAt: '2026-12-01T12:00:00Z',
	updatedAt: '2026-12-01T12:00:00Z'
});

/**
 * A published event that is over, so the public lists show they leave it out (C12). It belongs to
 * a business of its own, so the sample business's Studio list stays as it was.
 */
export const PAST_EVENT_ID = 'e0000000-0000-4000-8000-000000000006';
const PAST_BUSINESS_ID = 'c0000000-0000-4000-8000-000000000005';
const pastEvent = EventDraft.parse({
	...sample.event,
	version: 1,
	id: PAST_EVENT_ID,
	slug: 'sample-past-show',
	name: 'Sample past show (sample data)',
	startsAt: '2026-06-05T20:00:00-05:00',
	createdAt: '2026-05-01T12:00:00Z',
	updatedAt: '2026-05-01T12:00:00Z'
});

/**
 * The seeded events: the box office's three, published, and one draft, all the sample
 * business's; and one past event of another business.
 */
export function resetCatalog() {
	store.clear();
	audit.length = 0;
	for (const event of [sample.event, mixedEvent, largeEvent, sampleDraft])
		store.set(event.id, { event: { ...event, version: 1 }, businessId: BUSINESS_ID });
	store.set(PAST_EVENT_ID, { event: pastEvent, businessId: PAST_BUSINESS_ID });
}
resetCatalog();

/** What publishing still needs: the venue, a layout, every block's price, the limit. */
export function missingParts(event: EventDraft): DraftPart[] {
	const missing: DraftPart[] = [];
	if (!event.venue) missing.push('venue');
	if (!event.seatMap) missing.push('seatMap');
	else if (
		'blocks' in event.seatMap &&
		event.seatMap.blocks.some((b) => b.priceCents === undefined)
	)
		missing.push('prices');
	if (!event.limits) missing.push('limits');
	return missing;
}

/**
 * C1's event, without the Studio's fields: one with its venue and a priced layout (every
 * published event has them; one published before slice d may have no limit, which C1 allows).
 */
function boxOffice(event: EventDraft | undefined): CatalogEvent | undefined {
	if (!event || missingParts(event).some((part) => part !== 'limits')) return undefined;
	const { version: _version, venueRef: _ref, ...rest } = event;
	return rest as CatalogEvent;
}

/** Any complete event, whatever its status: for the mock's own use (holds, the live channel). */
export const eventById = (id: string) => boxOffice(store.get(id)?.event);

const published = (s: Stored | undefined) =>
	s && s.event.status === 'published' ? boxOffice(s.event) : undefined;

/** `GET /v1/events`: published events only, whatever `status` asks for. */
export const publicEvents = () =>
	[...store.values()].map((s) => published(s)).filter((e): e is CatalogEvent => !!e);

export const publicEvent = (id: string) => published(store.get(id));

export const publicEventBySlug = (slug: string) =>
	published([...store.values()].find((s) => s.event.slug === slug));

/**
 * `GET /v1/events/{id}` and `/slug/{slug}`: an event on sale, or a cancelled one, which says so
 * (C23). A draft is not found. Everything that sells reads `publicEvent` instead.
 */
export function publicRead(by: { id: string } | { slug: string }): CatalogEvent | undefined {
	const stored =
		'id' in by ? store.get(by.id) : [...store.values()].find((s) => s.event.slug === by.slug);
	return stored && stored.event.status !== 'draft' ? boxOffice(stored.event) : undefined;
}

/** Places on sale: seats that exist plus standing capacity (catalog's `capacityOf`). */
function capacityOf(seatMap: DraftSeatMap | undefined): number {
	if (!seatMap) return 0;
	const rows = (r: { seats: number; removed?: number[] }) => r.seats - (r.removed?.length ?? 0);
	if ('sections' in seatMap)
		return seatMap.sections.reduce((n, s) => n + s.rows.reduce((m, r) => m + rows(r), 0), 0);
	return seatMap.blocks.reduce(
		(n, b) => n + (b.kind === 'standing' ? b.capacity : b.rows.reduce((m, r) => m + rows(r), 0)),
		0
	);
}

export type CreateResult =
	{ ok: true; event: EventDraft } | { ok: false; status: 403 | 409; message: string };

/** `POST /v1/events`: a draft owned by the caller's business, partial or whole. */
export function createEvent(
	input: EventDraftCreate,
	caller: Caller,
	now = new Date()
): CreateResult {
	if (!caller.businessId)
		return { ok: false, status: 403, message: 'events are created by a business member' };
	if ([...store.values()].some((s) => s.event.slug === input.slug))
		return { ok: false, status: 409, message: `slug "${input.slug}" already exists` };
	const at = now.toISOString();
	const event = EventDraft.parse({
		...input,
		id: crypto.randomUUID(),
		status: 'draft',
		version: 1,
		capacity: capacityOf(input.seatMap),
		createdBy: caller.userId,
		createdAt: at,
		updatedAt: at
	});
	store.set(event.id, { event, businessId: caller.businessId });
	return { ok: true, event };
}

/** `GET /v1/business/events/{id}`: one of the business's events, any status; else undefined (404). */
export function draftOf(id: string, businessId: string): EventDraft | undefined {
	const stored = store.get(id);
	return stored && stored.businessId === businessId ? stored.event : undefined;
}

export type PatchResult =
	| { ok: true; event: EventDraft }
	| { ok: false; status: 404; message: string }
	| { ok: false; status: 409; code: 'version_conflict' | 'event_not_draft'; message: string };

/**
 * `PATCH /v1/events/{id}`: a merge patch of an event of the caller's business, at the version it
 * was read at. `null` removes a field (the description); anything absent stays. A draft takes
 * any field; a published event only its details (EDITABLE_AFTER_PUBLISH).
 */
export function patchDraft(
	id: string,
	patch: EventDraftPatch,
	businessId: string,
	now = new Date()
): PatchResult {
	const stored = store.get(id);
	if (!stored || stored.businessId !== businessId)
		return { ok: false, status: 404, message: `event ${id} not found` };
	const event = stored.event;
	if (!patchAllowed(event.status, patch))
		return {
			ok: false,
			status: 409,
			code: 'event_not_draft',
			message:
				event.status === 'published'
					? 'event is published; only its name, startsAt and description change'
					: `event is ${event.status}; nothing changes`
		};
	if (patch.version !== event.version)
		return {
			ok: false,
			status: 409,
			code: 'version_conflict',
			message: `event is at version ${event.version}, not ${patch.version}`
		};
	const { version: _read, ...fields } = patch;
	const next: Record<string, unknown> = { ...event };
	for (const [key, value] of Object.entries(fields)) {
		if (value === null) delete next[key];
		else if (value !== undefined) next[key] = value;
	}
	stored.event = EventDraft.parse({
		...next,
		capacity: capacityOf(next.seatMap as DraftSeatMap | undefined),
		version: event.version + 1,
		updatedAt: now.toISOString()
	});
	return { ok: true, event: stored.event };
}

/**
 * What a published event still lets its business change (ticketmesh catalog, F3 slice e, e1):
 * its details. The layout, prices and limits made its inventory; a cancelled event changes nothing.
 */
export const EDITABLE_AFTER_PUBLISH = ['name', 'startsAt', 'description'] as const;

function patchAllowed(status: EventDraft['status'], patch: EventDraftPatch): boolean {
	if (status === 'draft') return true;
	if (status !== 'published') return false;
	return Object.entries(patch)
		.filter(([k, v]) => k !== 'version' && v !== undefined)
		.every(([k]) => (EDITABLE_AFTER_PUBLISH as readonly string[]).includes(k));
}

export type PublishResult =
	| { ok: true; event: CatalogEvent }
	| { ok: false; status: 403 | 404 | 409; message: string }
	| { ok: false; status: 422; message: string; missing: DraftPart[] };

/** `POST /v1/events/{id}/publish`: by a member of the owning business, once nothing is missing. */
export function publishEvent(id: string, caller: Caller, now = new Date()): PublishResult {
	const stored = store.get(id);
	if (!stored) return { ok: false, status: 404, message: `event ${id} not found` };
	if (!stored.businessId || stored.businessId !== caller.businessId)
		return {
			ok: false,
			status: 403,
			message: 'only a member of the business that owns the event can publish it'
		};
	if (stored.event.status !== 'draft')
		return { ok: false, status: 409, message: `event is ${stored.event.status}, not draft` };
	const missing = missingParts(stored.event);
	if (missing.length)
		return { ok: false, status: 422, message: `missing: ${missing.join(', ')}`, missing };
	stored.event = {
		...stored.event,
		status: 'published',
		version: stored.event.version + 1,
		updatedAt: now.toISOString()
	};
	return { ok: true, event: boxOffice(stored.event)! };
}

/**
 * The cursor of `GET /v1/business/events`, as catalog makes it: opaque to the client, here the
 * last event's creation time and id, so an event created between pages never repeats or skips.
 */
const cursorOf = (e: EventDraft) =>
	Buffer.from(JSON.stringify([e.createdAt, e.id])).toString('base64url');

function readCursor(cursor: string): [string, string] | null {
	try {
		const value: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString());
		return Array.isArray(value) &&
			value.length === 2 &&
			value.every((v) => typeof v === 'string') &&
			!Number.isNaN(Date.parse(value[0]))
			? [value[0], value[1]]
			: null;
	} catch {
		return null;
	}
}

/** Newest first; events created in the same millisecond by id, also descending. */
const newerFirst = (a: EventDraft, b: EventDraft) =>
	Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);

const after = (e: EventDraft, [at, id]: [string, string]) =>
	Date.parse(e.createdAt) < Date.parse(at) || (e.createdAt === at && e.id < id);

/**
 * A business's events in every status, newest first (C11): `limit` of them after the cursor,
 * and the next page's cursor while more are left. A cursor that does not read is `null`, which
 * the handler answers 400.
 */
export function businessEvents(
	businessId: string,
	limit: number,
	cursor: string | null
): { items: EventDraft[]; nextCursor: string | null } | null {
	const from = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !from) return null;
	const mine = [...store.values()]
		.filter((s) => s.businessId === businessId)
		.map((s) => s.event)
		.sort(newerFirst)
		.filter((e) => !from || after(e, from));
	const items = mine.slice(0, limit);
	return { items, nextCursor: mine.length > limit ? cursorOf(items[items.length - 1]) : null };
}

/** The start of the public lists' window: an event stays listed 3 hours after it starts. */
const windowStart = (now: Date) => new Date(now.getTime() - LISTED_AFTER_START_HOURS * 3_600_000);

const soonerFirst = (a: CatalogEvent, b: CatalogEvent) =>
	Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id);

/** Published events that start at `from` or later, soonest first: what C12 and C13 read. */
function upcoming(from: Date): CatalogEvent[] {
	return publicEvents()
		.filter((e) => Date.parse(e.startsAt) >= from.getTime())
		.sort(soonerFirst);
}

const startCursor = (e: CatalogEvent) =>
	Buffer.from(JSON.stringify([e.startsAt, e.id])).toString('base64url');

export interface UpcomingQuery {
	/** A city as typed; it is compared by its key. */
	city?: string;
	/** Instead of now minus 3 hours. */
	from?: Date;
	limit: number;
	cursor?: string;
}

/**
 * `GET /v1/events` (C12): published events from `from` (now minus 3 hours by default), of one
 * city when `city` is given, soonest first, `limit` of them after the cursor. A cursor that does
 * not read is `null`, which the handler answers 400.
 */
export function upcomingEvents(
	q: UpcomingQuery,
	now = new Date()
): { items: CatalogEvent[]; nextCursor: string | null } | null {
	const after = q.cursor === undefined ? null : readCursor(q.cursor);
	if (q.cursor !== undefined && !after) return null;
	const key = q.city === undefined ? undefined : cityKey(q.city);
	const left = upcoming(q.from ?? windowStart(now))
		.filter((e) => key === undefined || cityKey(e.venue.city) === key)
		.filter(
			(e) =>
				!after ||
				Date.parse(e.startsAt) > Date.parse(after[0]) ||
				(Date.parse(e.startsAt) === Date.parse(after[0]) && e.id > after[1])
		);
	const items = left.slice(0, q.limit);
	return { items, nextCursor: left.length > q.limit ? startCursor(items[items.length - 1]) : null };
}

/**
 * `GET /v1/events/cities` (C13): each city with upcoming published events, by its key, named as
 * its soonest event writes it, with how many it has; most events first, then by key. `center` is
 * the mean of the pins those events have (F4 slice b), to 5 decimals; absent when none has one.
 */
export function citiesOnSale(now = new Date()): { items: City[] } {
	const cities = new Map<string, City & { pins: Coordinates[] }>();
	for (const e of upcoming(windowStart(now))) {
		const key = cityKey(e.venue.city);
		const city = cities.get(key) ?? { key, name: e.venue.city.trim(), events: 0, pins: [] };
		city.events += 1;
		if (e.venue.coordinates) city.pins.push(e.venue.coordinates);
		cities.set(key, city);
	}
	return {
		items: [...cities.values()]
			.sort((a, b) => b.events - a.events || a.key.localeCompare(b.key))
			.map(({ pins, ...city }) => (pins.length ? { ...city, center: meanOf(pins) } : city))
	};
}

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** The plain mean of the pins: a city's events lie within a few kilometres of each other. */
function meanOf(pins: Coordinates[]): Coordinates {
	const sum = pins.reduce((s, p) => ({ lat: s.lat + p.lat, lng: s.lng + p.lng }), {
		lat: 0,
		lng: 0
	});
	return { lat: round5(sum.lat / pins.length), lng: round5(sum.lng / pins.length) };
}

/** The Earth's radius MongoDB's `$geoNear` uses on a `2dsphere` index, so the mock's metres match. */
const EARTH_RADIUS_METRES = 6_378_100;

/** The great-circle distance between two points, in whole metres (haversine). */
export function metresBetween(a: Coordinates, b: Coordinates): number {
	const rad = (deg: number) => (deg * Math.PI) / 180;
	const dLat = rad(b.lat - a.lat);
	const dLng = rad(b.lng - a.lng);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
	return Math.round(2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h))));
}

export interface NearQuery {
	point: Coordinates;
	radiusKm: number;
	offset: number;
}

/**
 * `GET /v1/events/near` (C14): published events with a pin, from now minus 3 hours, within
 * `radiusKm` of the point, nearest first (then soonest, then by id), 20 from `offset`, over the
 * 100 nearest at most; `nextOffset` is absent on the last page.
 */
export function eventsNear(q: NearQuery, now = new Date()): EventNearPage {
	const near = upcoming(windowStart(now))
		.flatMap((e) =>
			e.venue.coordinates
				? [{ ...e, distanceMetres: metresBetween(q.point, e.venue.coordinates) }]
				: []
		)
		.filter((e) => e.distanceMetres <= q.radiusKm * 1000)
		.sort((a, b) => a.distanceMetres - b.distanceMetres || soonerFirst(a, b))
		.slice(0, NEAR.results);
	const items = near.slice(q.offset, q.offset + NEAR.page);
	const next = q.offset + NEAR.page;
	return next < near.length ? { items, nextOffset: next } : { items };
}

// The admin console (F6 slice b): every event, unpublish, the audit log.

/** C21's row: the event in any status, with the business that owns it. */
const adminRow = (s: Stored): AdminEvent | undefined =>
	s.businessId ? { ...s.event, businessId: s.businessId } : undefined;

/** C21's `q` and the names it matches: case and accents ignored. */
const folded = (text: string) =>
	text
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLocaleLowerCase('en');

const pairCursor = (at: string, id: string) =>
	Buffer.from(JSON.stringify([at, id])).toString('base64url');

/** Latest first by `at`; the same instant by id, also descending. */
const latestFirst = (a: [string, string], b: [string, string]) =>
	Date.parse(b[0]) - Date.parse(a[0]) || b[1].localeCompare(a[1]);
const isAfter = ([at, id]: [string, string], from: [string, string]) =>
	Date.parse(at) < Date.parse(from[0]) || (Date.parse(at) === Date.parse(from[0]) && id < from[1]);

/** A page of `all`, latest first by `key`; `null` for a cursor that does not read. */
export function paged<T>(
	all: T[],
	key: (item: T) => [string, string],
	limit: number,
	cursor: string | null
): { items: T[]; nextCursor: string | null } | null {
	const from = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !from) return null;
	const rest = all
		.sort((a, b) => latestFirst(key(a), key(b)))
		.filter((item) => !from || isAfter(key(item), from));
	const items = rest.slice(0, limit);
	const last = items[items.length - 1];
	return { items, nextCursor: rest.length > limit ? pairCursor(...key(last)) : null };
}

export interface AdminEventQuery {
	status?: EventStatus;
	business?: string;
	q?: string;
	limit: number;
	cursor: string | null;
}

/**
 * C21, `GET /v1/admin/events`: every event, by its date, latest first (ties by id), filtered by
 * status, business and name; `null` for a cursor that does not read (400).
 */
export function adminEvents(query: AdminEventQuery): AdminEventPage | null {
	const q = query.q ? folded(query.q) : null;
	const rows = [...store.values()]
		.map(adminRow)
		.filter((e): e is AdminEvent => !!e)
		.filter((e) => !query.status || e.status === query.status)
		.filter((e) => !query.business || e.businessId === query.business)
		.filter((e) => !q || folded(e.name).includes(q));
	return paged(rows, (e) => [e.startsAt, e.id], query.limit, query.cursor);
}

/** C21, `GET /v1/admin/events/{id}`. */
export function adminEvent(id: string): AdminEvent | undefined {
	const stored = store.get(id);
	return stored && adminRow(stored);
}

export type UnpublishResult =
	{ ok: true; event: AdminEvent } | { ok: false; status: 404 | 409; message: string };

/**
 * C22, `POST /v1/admin/events/{id}/unpublish`: a published event goes back to draft and its audit
 * row is written with it, as catalog does in one transaction. The caller then tells inventory
 * (`releaseEventHolds`), as `catalog.event.unpublished` does.
 */
export function unpublishEvent(
	id: string,
	actor: { id: string; email: string },
	reason: string,
	now = new Date()
): UnpublishResult {
	const stored = store.get(id);
	if (!stored?.businessId) return { ok: false, status: 404, message: `event ${id} not found` };
	if (stored.event.status !== 'published')
		return { ok: false, status: 409, message: `event is ${stored.event.status}, not published` };
	const at = now.toISOString();
	stored.event = {
		...stored.event,
		status: 'draft',
		version: stored.event.version + 1,
		updatedAt: at
	};
	audit.push({
		id: crypto.randomUUID(),
		at,
		actor,
		action: 'event.unpublished',
		target: { kind: 'event', id, name: stored.event.name, businessId: stored.businessId },
		reason
	});
	return { ok: true, event: adminRow(stored)! };
}

/** On sale now or once: a draft was if an admin unpublished it (the audit log says so). */
export function wasPublished(id: string): boolean {
	const status = store.get(id)?.event.status;
	return (
		status === 'published' ||
		status === 'cancelled' ||
		audit.some((a) => a.target.id === id && a.action === 'event.unpublished')
	);
}

export type CancelResult =
	{ ok: true; event: AdminEvent } | { ok: false; status: 404 | 409; message: string };

/**
 * C23, `POST /v1/admin/events/{id}/cancel`: for good, with its audit row. A published event, or
 * one that was unpublished (the audit log says so): it may have paid orders. Cancelling again
 * answers the same event. The caller then tells inventory and orders, as
 * `catalog.event.cancelled` does.
 */
export function cancelEvent(
	id: string,
	actor: { id: string; email: string },
	reason: string,
	now = new Date()
): CancelResult {
	const stored = store.get(id);
	if (!stored?.businessId) return { ok: false, status: 404, message: `event ${id} not found` };
	if (stored.event.status === 'cancelled') return { ok: true, event: adminRow(stored)! };
	if (!wasPublished(id))
		return { ok: false, status: 409, message: 'event is a draft that was never published' };
	const at = now.toISOString();
	stored.event = {
		...stored.event,
		status: 'cancelled',
		cancellation: { at, reason },
		version: stored.event.version + 1,
		updatedAt: at
	};
	audit.push({
		id: crypto.randomUUID(),
		at,
		actor,
		action: 'event.cancelled',
		target: { kind: 'event', id, name: stored.event.name, businessId: stored.businessId },
		reason
	});
	return { ok: true, event: adminRow(stored)! };
}

/** The reason an event was cancelled, or undefined while it is not. */
export const cancellationOf = (id: string) => store.get(id)?.event.cancellation?.reason;

export interface AuditQuery {
	event?: string;
	business?: string;
	limit: number;
	cursor: string | null;
}

/** C24, `GET /v1/admin/audit`: newest first, by event or business; `null` for a bad cursor. */
export function auditLog(query: AuditQuery): AuditPage | null {
	const rows = audit
		.filter((a) => !query.event || a.target.id === query.event)
		.filter((a) => !query.business || a.target.businessId === query.business);
	return paged([...rows], (a) => [a.at, a.id], query.limit, query.cursor);
}
