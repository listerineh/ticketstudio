/**
 * Sample events with layout v2 for the mocked gateway: a mixed venue, and a 2,000-seat hall
 * to measure the seat map. Synthetic and labelled: no real venue, artist or price.
 */
import { seatsOf } from '#lib/api/layout.js';
import { Availability, CatalogEvent, type SeatState } from '#lib/api/schemas.js';
import { type Background, confirmedSeats, heldSeats, placesTaken } from './holds.js';
import { largeEventData, mixedEventData } from './sample-events.js';

export { LARGE_EVENT_ID, MIXED_EVENT_ID } from './sample-events.js';

export const mixedEvent = CatalogEvent.parse(mixedEventData);
export const largeEvent = CatalogEvent.parse(largeEventData);

/**
 * Availability that moves like a real on-sale: a fixed share of seats is sold or held, and
 * every read advances `version` and shows one more seat held, as if another buyer had acted.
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

/** Places other (simulated) buyers already took in every standing zone: a fixed 30. */
export const BACKGROUND_PLACES = 30;

/** What a new hold cannot take besides the buyers' holds (holds.ts). */
export const background: Background = {
	seats: takenSeats,
	places: (event, zoneId) => {
		const blocks = 'blocks' in event.seatMap ? event.seatMap.blocks : [];
		const zone = blocks.find((b) => b.kind === 'standing' && b.id === zoneId);
		return zone && zone.kind === 'standing' ? Math.min(BACKGROUND_PLACES, zone.capacity) : 0;
	}
};

/**
 * The event's availability now. `buyer: false` leaves the simulated buyer out, for a state that
 * does not depend on the clock (the contract's example, src/contracts/http.ts).
 */
export function availabilityFor(event: CatalogEvent, { buyer = true } = {}): Availability {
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
			// A counter, as in inventory: what the background and the buyers' holds left.
			const taken = background.places(event, block.id) + placesTaken(event.id, block.id);
			zones[block.id] = { available: Math.max(0, block.capacity - taken) };
			continue;
		}
		const free: string[] = [];
		for (const seat of seatsOf(block)) {
			seats[seat.id] =
				sold.has(seat.id) || paid.has(seat.id)
					? 'sold'
					: held.has(seat.id) || holds.has(seat.id)
						? 'held'
						: 'available';
			if (seats[seat.id] === 'available') free.push(seat.id);
		}
		// One more seat of each section looks held on every read, as if another buyer acted (the
		// map's polling has something to show). It is display only: a hold on it still succeeds.
		// The simulated buyer only takes seats in the back half of a section, past the first free
		// seats, so tests that pick those never race it; a picked seat it takes would leave the
		// pick, as on the real stack. Per section, so a section's map changes however the run has filled the
		// room. The seat follows the clock, one step a second along the back half's seats in
		// layout order, not the number of reads: a map's two reads 5 s apart then show different
		// seats however many other tests read the event in between (a7 failed when the reads in
		// between brought a read-counted pick back to the same seat).
		// Never the last two free seats: f4's tests watch those, one buyer holding as another looks.
		// Nor any seat of an event off sale (unpublished or cancelled): inventory has closed it.
		if (!buyer || event.status !== 'published') continue;
		const ids = seatsOf(block).map((seat) => seat.id);
		const backHalf = ids.slice(Math.floor(ids.length / 2));
		// Nor the first 13 free seats: tests pick the first free ones outside b3 (7 seats), at
		// most an order's 6, and once a run has taken the front half those are in the back half.
		const spare = new Set(free.slice(13, -2));
		const step = Math.floor(Date.now() / 1000) % (backHalf.length || 1);
		for (let k = 0; k < backHalf.length; k++) {
			const id = backHalf[(step + k) % backHalf.length];
			if (spare.has(id)) {
				seats[id] = 'held';
				break;
			}
		}
	}
	return Availability.parse({ eventId: event.id, version, seats, zones });
}
