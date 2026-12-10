/**
 * The mock's catalog (ticketmesh catalog: C1, C7, C11): events and the business that owns each.
 * - Public reads see published events only: a draft is 404 to them (owner, 2026-12-09).
 * - A business member creates drafts for its business and publishes its business's events;
 *   another business gets 403, as catalog answers since ticketmesh B11.
 * - `GET /v1/business/events` lists the caller's business's events in every status, newest
 *   first, by an opaque cursor.
 * The owning business stays inside the mock, as it stays inside catalog: no answer shows it.
 */
import { CatalogEvent, type EventInput, type SeatMap } from '#lib/api/schemas.js';
import { sample } from './fixtures.js';
import { largeEvent, mixedEvent } from './venues.js';

/** Who calls: the token's subject and, for a business member, its business (C8). */
export interface Caller {
	userId: string;
	businessId?: string;
}

interface Stored {
	event: CatalogEvent;
	businessId?: string;
}

const store = new Map<string, Stored>();

/** A draft of the sample business, so its list shows every status. */
export const DRAFT_EVENT_ID = 'e0000000-0000-4000-8000-000000000004';
export const sampleDraft = CatalogEvent.parse({
	...sample.event,
	id: DRAFT_EVENT_ID,
	slug: 'sample-draft-night',
	name: 'Sample draft night (sample data)',
	status: 'draft',
	createdAt: '2026-12-01T12:00:00Z',
	updatedAt: '2026-12-01T12:00:00Z'
});

/** The seeded events: the box office's three, published, and one draft, all the sample business's. */
export function resetCatalog() {
	store.clear();
	for (const event of [sample.event, mixedEvent, largeEvent, sampleDraft])
		store.set(event.id, { event, businessId: sample.business.id });
}
resetCatalog();

/** Any event, whatever its status: for the mock's own use (holds, the live channel). */
export const eventById = (id: string) => store.get(id)?.event;

const published = (s: Stored | undefined) =>
	s && s.event.status === 'published' ? s.event : undefined;

/** `GET /v1/events`: published events only, whatever `status` asks for. */
export const publicEvents = () =>
	[...store.values()].map((s) => published(s)).filter((e): e is CatalogEvent => !!e);

export const publicEvent = (id: string) => published(store.get(id));

export const publicEventBySlug = (slug: string) =>
	published([...store.values()].find((s) => s.event.slug === slug));

/** Places on sale: seats that exist plus standing capacity (catalog's `capacityOf`). */
function capacityOf(seatMap: SeatMap): number {
	const rows = (r: { seats: number; removed?: number[] }) => r.seats - (r.removed?.length ?? 0);
	if ('sections' in seatMap)
		return seatMap.sections.reduce((n, s) => n + s.rows.reduce((m, r) => m + rows(r), 0), 0);
	return seatMap.blocks.reduce(
		(n, b) => n + (b.kind === 'standing' ? b.capacity : b.rows.reduce((m, r) => m + rows(r), 0)),
		0
	);
}

export type CreateResult =
	{ ok: true; event: CatalogEvent } | { ok: false; status: 403 | 409; message: string };

/** `POST /v1/events`: a draft owned by the caller's business. */
export function createEvent(input: EventInput, caller: Caller, now = new Date()): CreateResult {
	if (!caller.businessId)
		return { ok: false, status: 403, message: 'events are created by a business member' };
	if ([...store.values()].some((s) => s.event.slug === input.slug))
		return { ok: false, status: 409, message: `slug "${input.slug}" already exists` };
	const at = now.toISOString();
	const event = CatalogEvent.parse({
		...input,
		id: crypto.randomUUID(),
		status: 'draft',
		capacity: capacityOf(input.seatMap),
		createdBy: caller.userId,
		createdAt: at,
		updatedAt: at
	});
	store.set(event.id, { event, businessId: caller.businessId });
	return { ok: true, event };
}

export type PublishResult =
	{ ok: true; event: CatalogEvent } | { ok: false; status: 403 | 404 | 409; message: string };

/** `POST /v1/events/{id}/publish`: by a member of the owning business only. */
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
	stored.event = { ...stored.event, status: 'published', updatedAt: now.toISOString() };
	return { ok: true, event: stored.event };
}

/**
 * The cursor of `GET /v1/business/events`, as catalog makes it: opaque to the client, here the
 * last event's creation time and id, so an event created between pages never repeats or skips.
 */
const cursorOf = (e: CatalogEvent) =>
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
const newerFirst = (a: CatalogEvent, b: CatalogEvent) =>
	Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id);

const after = (e: CatalogEvent, [at, id]: [string, string]) =>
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
): { items: CatalogEvent[]; nextCursor: string | null } | null {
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
