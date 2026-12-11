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
 * The owning business stays inside the mock, as it stays inside catalog: no answer shows it.
 */
import {
	CatalogEvent,
	type DraftPart,
	type DraftSeatMap,
	EventDraft,
	type EventDraftCreate,
	type EventDraftPatch
} from '#lib/api/schemas.js';
import { sample } from './fixtures.js';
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

/** The seeded events: the box office's three, published, and one draft, all the sample business's. */
export function resetCatalog() {
	store.clear();
	for (const event of [sample.event, mixedEvent, largeEvent, sampleDraft])
		store.set(event.id, { event: { ...event, version: 1 }, businessId: sample.business.id });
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
