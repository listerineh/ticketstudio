/**
 * The event channel's changes in the mocked gateway (C3, slice f), as inventory will publish
 * them (task f2): each change to an event's seats or standing zones gets the event's next
 * `seq` and goes to everyone listening on that event, carrying only what changed. C2 answers
 * the same state with the `seq` it includes, so a page that reads C2 and then applies the
 * deltas after it never misses or repeats one.
 */
import type { Availability, AvailabilityDelta, CatalogEvent } from '#lib/api/schemas.js';

type Listener = (delta: AvailabilityDelta) => void;

const seqs = new Map<string, number>();
const shown = new Map<string, Availability>();
const listeners = new Map<string, Set<Listener>>();

export function resetAvailabilityFeed() {
	seqs.clear();
	shown.clear();
	listeners.clear();
}

/** Hears an event's changes until the returned function is called. */
export function subscribeAvailability(eventId: string, listener: Listener): () => void {
	const mine = listeners.get(eventId) ?? new Set<Listener>();
	mine.add(listener);
	listeners.set(eventId, mine);
	return () => mine.delete(listener);
}

/** What differs from the last state published, or null when nothing does. */
function diff(before: Availability | undefined, now: Availability) {
	const seats = Object.fromEntries(
		Object.entries(now.seats).filter(([id, state]) => before?.seats[id] !== state)
	);
	const zones = Object.fromEntries(
		Object.entries(now.zones).filter(([id, z]) => before?.zones[id]?.available !== z.available)
	);
	return Object.keys(seats).length || Object.keys(zones).length ? { seats, zones } : null;
}

/**
 * The event's state now, from `read` (venues.ts), with its `seq`. A change since the last
 * state published gets the next `seq` and goes to the event's listeners first.
 */
export function publishAvailability(
	event: CatalogEvent,
	read: (event: CatalogEvent) => Availability
): Availability {
	const now = read(event);
	const changes = diff(shown.get(event.id), now);
	let seq = seqs.get(event.id) ?? 0;
	if (changes) {
		seq += 1;
		seqs.set(event.id, seq);
		shown.set(event.id, now);
		const delta: AvailabilityDelta = { eventId: event.id, seq, ...changes };
		listeners.get(event.id)?.forEach((listener) => listener(delta));
	}
	return { ...now, seq };
}
