/**
 * Sample events with layout v2 for the mocked gateway: a mixed venue, and a 2,000-seat hall
 * to measure the seat map. Synthetic and labelled: no real venue, artist or price.
 */
import { seatsOf } from '#lib/api/layout.js';
import { Availability, CatalogEvent, type SeatState } from '#lib/api/schemas.js';

export const MIXED_EVENT_ID = 'e0000000-0000-4000-8000-000000000002';
export const LARGE_EVENT_ID = 'e0000000-0000-4000-8000-000000000003';

const rows = (labels: string, seats: number, extra: object = {}) =>
	[...labels].map((label) => ({ label, seats, ...extra }));

export const mixedEvent = CatalogEvent.parse({
	id: MIXED_EVENT_ID,
	slug: 'sample-band-live',
	name: 'Sample band live (sample data)',
	venue: { name: 'Sample theatre', city: 'Cuenca' },
	startsAt: '2027-03-06T20:30:00-05:00',
	currency: 'USD',
	seatMap: {
		blocks: [
			{
				kind: 'seated',
				id: 'platea',
				name: 'Platea',
				priceCents: 3500,
				rows: [
					{ label: 'A', seats: 12, gaps: [6], removed: [1, 12] },
					...rows('BCDEF', 12, { gaps: [6] })
				]
			},
			{ kind: 'seated', id: 'balcon', name: 'Balcón', priceCents: 2500, rows: rows('ABC', 10) },
			{ kind: 'standing', id: 'pista', name: 'Pista', priceCents: 1500, capacity: 120 }
		]
	},
	limits: { maxPerOrder: 6 },
	status: 'published',
	capacity: 70 + 30 + 120,
	createdBy: 'o0000000-0000-4000-8000-000000000001',
	createdAt: '2026-11-20T12:00:00Z',
	updatedAt: '2026-11-21T12:00:00Z'
});

/** 40 rows × 50 seats: the size the seat map's INP budget is measured with. */
const rowLabels = Array.from({ length: 40 }, (_, i) =>
	i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + i - 26)}`
);

export const largeEvent = CatalogEvent.parse({
	id: LARGE_EVENT_ID,
	slug: 'sample-large-hall',
	name: 'Sample orchestra (sample data)',
	venue: { name: 'Sample hall', city: 'Guayaquil' },
	startsAt: '2027-04-10T19:00:00-05:00',
	currency: 'USD',
	seatMap: {
		blocks: [
			{
				kind: 'seated',
				id: 'sala',
				name: 'Sala',
				priceCents: 4000,
				rows: rowLabels.map((label) => ({ label, seats: 50, gaps: [25] }))
			}
		]
	},
	limits: { onePerAccount: true },
	status: 'published',
	capacity: 2000,
	createdBy: 'o0000000-0000-4000-8000-000000000001',
	createdAt: '2026-11-20T12:00:00Z',
	updatedAt: '2026-11-21T12:00:00Z'
});

/**
 * Availability that moves like a real on-sale: a fixed share of seats is sold or held, and
 * every read advances `version` and holds one more seat, as if another buyer had acted.
 */
const versions = new Map<string, number>();

export function resetAvailability() {
	versions.clear();
}

export function availabilityFor(event: CatalogEvent): Availability {
	const version = (versions.get(event.id) ?? 0) + 1;
	versions.set(event.id, version);
	const blocks = 'blocks' in event.seatMap ? event.seatMap.blocks : [];
	const seats: Record<string, SeatState> = {};
	const zones: Record<string, { available: number }> = {};
	for (const block of blocks) {
		if (block.kind === 'standing') {
			zones[block.id] = { available: Math.max(0, block.capacity - 30 - version) };
			continue;
		}
		seatsOf(block).forEach((seat, i) => {
			seats[seat.id] = i % 7 === 3 ? 'sold' : i % 11 === 5 ? 'held' : 'available';
		});
	}
	const ids = Object.keys(seats);
	if (ids.length) {
		const moving = ids[(version * 13) % ids.length];
		if (seats[moving] === 'available') seats[moving] = 'held';
	}
	return Availability.parse({ eventId: event.id, version, seats, zones });
}
