/**
 * Sample events with layout v2 for the mocked gateway: a mixed venue, and a 2,000-seat hall
 * to measure the seat map. Synthetic and labelled: no real venue, artist or price.
 */
import { seatsOf } from '#lib/api/layout.js';
import { Availability, CatalogEvent, type SeatState } from '#lib/api/schemas.js';
import { largeEventData, mixedEventData } from './sample-events.js';

export { LARGE_EVENT_ID, MIXED_EVENT_ID } from './sample-events.js';

export const mixedEvent = CatalogEvent.parse(mixedEventData);
export const largeEvent = CatalogEvent.parse(largeEventData);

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
