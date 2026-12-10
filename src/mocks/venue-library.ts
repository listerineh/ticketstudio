/**
 * The mock's venue library (ticketmesh catalog, C10): each business's venues and their saved
 * layouts, as `/v1/business/venues` serves them.
 * - A business sees and changes only its own venues; another business's venue is 404, so one
 *   business cannot learn that another's exists.
 * - `PUT` replaces the whole venue and must carry the version it was read at: a stale version
 *   is 409, and a saved venue's version goes up by one.
 * - The list is the last changed first, by an opaque cursor over `updatedAt` and id.
 * The owning business stays inside the mock, as it stays inside catalog: no answer shows it.
 */
import { Venue, type VenueInput, type VenueLayout, type VenueUpdate } from '#lib/api/schemas.js';
import { BUSINESS_ID } from './fixtures.js';
import { mixedEventData } from './sample-events.js';

export const SAMPLE_VENUE_ID = 'f0000000-0000-4000-8000-000000000001';

/** The sample theatre's room, as the mixed event uses it, without its prices. */
const theatreLayout: VenueLayout = {
	id: 'concert',
	name: 'Concert',
	blocks: mixedEventData.seatMap.blocks.map(({ priceCents: _price, ...block }) => block)
} as VenueLayout;

export const sampleVenue = Venue.parse({
	id: SAMPLE_VENUE_ID,
	name: 'Sample theatre',
	address: 'Sample street 1-23',
	city: 'Cuenca',
	coordinates: { lat: -2.9, lng: -79.0 },
	layouts: [theatreLayout],
	version: 1,
	createdAt: '2026-11-15T12:00:00Z',
	updatedAt: '2026-11-15T12:00:00Z'
});

const store = new Map<string, { venue: Venue; businessId: string }>();

/** The seeded library: the sample business's theatre; every other business starts empty. */
export function resetVenues() {
	store.clear();
	store.set(sampleVenue.id, { venue: sampleVenue, businessId: BUSINESS_ID });
}
resetVenues();

const mine = (id: string, businessId: string) => {
	const stored = store.get(id);
	return stored && stored.businessId === businessId ? stored : undefined;
};

/** `GET /v1/business/venues/{id}`: the venue, or undefined (404) when it is not the caller's. */
export const venueOf = (id: string, businessId: string) => mine(id, businessId)?.venue;

/** `POST /v1/business/venues`: version 1 of a new venue of the caller's business. */
export function createVenue(input: VenueInput, businessId: string, now = new Date()): Venue {
	const at = now.toISOString();
	const venue = Venue.parse({
		...input,
		id: crypto.randomUUID(),
		version: 1,
		createdAt: at,
		updatedAt: at
	});
	store.set(venue.id, { venue, businessId });
	return venue;
}

export type PutResult =
	{ ok: true; venue: Venue } | { ok: false; status: 404 | 409; message: string };

/** `PUT /v1/business/venues/{id}`: the whole venue, if `version` is still the venue's. */
export function putVenue(
	id: string,
	update: VenueUpdate,
	businessId: string,
	now = new Date()
): PutResult {
	const stored = mine(id, businessId);
	if (!stored) return { ok: false, status: 404, message: `venue ${id} not found` };
	if (update.version !== stored.venue.version)
		return {
			ok: false,
			status: 409,
			message: `venue is at version ${stored.venue.version}, not ${update.version}`
		};
	const { version: _read, ...fields } = update;
	stored.venue = Venue.parse({
		...fields,
		id,
		version: stored.venue.version + 1,
		createdAt: stored.venue.createdAt,
		updatedAt: now.toISOString()
	});
	return { ok: true, venue: stored.venue };
}

const cursorOf = (v: Venue) =>
	Buffer.from(JSON.stringify([v.updatedAt, v.id])).toString('base64url');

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

const changedLaterFirst = (a: Venue, b: Venue) =>
	Date.parse(b.updatedAt) - Date.parse(a.updatedAt) || b.id.localeCompare(a.id);

const after = (v: Venue, [at, id]: [string, string]) =>
	Date.parse(v.updatedAt) < Date.parse(at) || (v.updatedAt === at && v.id < id);

/**
 * `GET /v1/business/venues`: `limit` venues after the cursor, the last changed first, and the
 * next page's cursor while more are left; `null` for a cursor that does not read (400). A venue
 * saved between two pages moves to the top, as it does in catalog.
 */
export function listVenues(
	businessId: string,
	limit: number,
	cursor: string | null
): { items: Venue[]; nextCursor: string | null } | null {
	const from = cursor === null ? null : readCursor(cursor);
	if (cursor !== null && !from) return null;
	const venues = [...store.values()]
		.filter((s) => s.businessId === businessId)
		.map((s) => s.venue)
		.sort(changedLaterFirst)
		.filter((v) => !from || after(v, from));
	const items = venues.slice(0, limit);
	return { items, nextCursor: venues.length > limit ? cursorOf(items[items.length - 1]) : null };
}
