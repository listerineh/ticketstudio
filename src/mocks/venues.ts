/**
 * Sample events with layout v2 for the mocked gateway: a mixed venue, and a 2,000-seat hall
 * to measure the seat map. Synthetic and labelled: no real venue, artist or price.
 */
import { seatsOf } from '#lib/api/layout.js';
import { Availability, CatalogEvent, type SeatState } from '#lib/api/schemas.js';
import { confirmedSeats, heldSeats } from './holds.js';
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

/**
 * Seats other (simulated) buyers already took: a fixed share sold and a fixed share held. A
 * hold on any of them is a 409, as on the real stack.
 */
export function backgroundSeats(event: CatalogEvent): { sold: Set<string>; held: Set<string> } {
	const sold = new Set<string>();
	const held = new Set<string>();
	for (const block of 'blocks' in event.seatMap ? event.seatMap.blocks : []) {
		if (block.kind !== 'seated') continue;
		seatsOf(block).forEach((seat, i) => {
			if (i % 7 === 3) sold.add(seat.id);
			else if (i % 11 === 5) held.add(seat.id);
		});
	}
	return { sold, held };
}

/** Seats a new hold cannot take besides active holds: the background's sold and held ones. */
export const takenSeats = (event: CatalogEvent) => {
	const { sold, held } = backgroundSeats(event);
	return new Set([...sold, ...held]);
};

export function availabilityFor(event: CatalogEvent): Availability {
	const version = (versions.get(event.id) ?? 0) + 1;
	versions.set(event.id, version);
	const blocks = 'blocks' in event.seatMap ? event.seatMap.blocks : [];
	const { sold, held } = backgroundSeats(event);
	const holds = heldSeats(event.id);
	const paid = confirmedSeats(event.id);
	const seats: Record<string, SeatState> = {};
	const zones: Record<string, { available: number }> = {};
	for (const block of blocks) {
		if (block.kind === 'standing') {
			zones[block.id] = { available: Math.max(0, block.capacity - 30 - (version % 20)) };
			continue;
		}
		for (const seat of seatsOf(block)) {
			seats[seat.id] =
				sold.has(seat.id) || paid.has(seat.id)
					? 'sold'
					: held.has(seat.id) || holds.has(seat.id)
						? 'held'
						: 'available';
		}
	}
	// One more seat looks held on every read, as if another buyer acted (the map's polling has
	// something to show). It is display only: a hold on it still succeeds. The simulated buyer
	// only takes seats in the back half of the room, so tests that pick the first free seats
	// never race it; a picked seat it takes would leave the pick, as on the real stack.
	const free = Object.keys(seats).filter((id) => seats[id] === 'available');
	const back = free.slice(Math.floor(free.length / 2));
	if (back.length) seats[back[(version * 13) % back.length]] = 'held';
	return Availability.parse({ eventId: event.id, version, seats, zones });
}
