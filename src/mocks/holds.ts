/**
 * Holds in the mocked gateway, with the semantics ticketmesh's inventory has (api.go, holds.go):
 * all or nothing, a 409 naming the unavailable seats, idempotent replays per buyer and key, a
 * key reused for another request is a 422, someone else's hold reads as not found, and a hold
 * past its expiry is no longer active. A hold an order paid for is confirmed: its seats are
 * sold. Availability (venues.ts) reads the active and confirmed holds here.
 */
import { seatsOf } from '#lib/api/layout.js';
import type { CatalogEvent, Hold } from '#lib/api/schemas.js';

/** inventory's maximum of seats per hold. */
export const MAX_SEATS_PER_HOLD = 10;

interface MockHold {
	hold: Hold;
	buyerId: string;
	key: string;
	request: string;
	released: boolean;
}

const holds = new Map<string, MockHold>();
let ttlMs = 10 * 60 * 1000;

export function resetHolds(options: { ttlMs?: number } = {}) {
	holds.clear();
	ttlMs = options.ttlMs ?? 10 * 60 * 1000;
}

const isActive = (h: MockHold, now = Date.now()) =>
	!h.released && h.hold.status === 'held' && Date.parse(h.hold.expiresAt) > now;

/** The hold as it reads now: a lapsed one reports "expired" before any sweeper. */
function view(h: MockHold): Hold {
	if (h.released) return { ...h.hold, status: 'released' };
	if (h.hold.status === 'confirmed') return h.hold;
	return isActive(h) ? h.hold : { ...h.hold, status: 'expired' };
}

/** Seats under an active hold, by anyone. */
export function heldSeats(eventId: string): Set<string> {
	const seats = new Set<string>();
	for (const h of holds.values())
		if (h.hold.eventId === eventId && isActive(h)) h.hold.seatIds.forEach((s) => seats.add(s));
	return seats;
}

/** Seats sold through the buyers' paid orders. */
export function confirmedSeats(eventId: string): Set<string> {
	const seats = new Set<string>();
	for (const h of holds.values())
		if (h.hold.eventId === eventId && h.hold.status === 'confirmed')
			h.hold.seatIds.forEach((s) => seats.add(s));
	return seats;
}

/** A paid order takes its hold's seats for good; a hold no longer active cannot be. */
export function confirmHold(id: string, buyerId: string): boolean {
	const h = holds.get(id);
	if (!h || h.buyerId !== buyerId || !isActive(h)) return false;
	h.hold = { ...h.hold, status: 'confirmed' };
	return true;
}

export type PlaceResult =
	| { kind: 'created' | 'replayed'; hold: Hold }
	| { kind: 'unavailable'; seats: string[] }
	| { kind: 'invalid'; message: string }
	| { kind: 'key_reused' }
	| { kind: 'not_found' };

export function placeHold(
	event: CatalogEvent | undefined,
	buyerId: string,
	key: string,
	body: { eventId?: string; seatIds?: string[] },
	soldSeats: (event: CatalogEvent) => Set<string>
): PlaceResult {
	const seatIds = body.seatIds ?? [];
	if (seatIds.length === 0 || seatIds.length > MAX_SEATS_PER_HOLD)
		return { kind: 'invalid', message: 'seatIds: 1 to 10 seats' };
	if (new Set(seatIds).size !== seatIds.length)
		return { kind: 'invalid', message: 'seatIds: duplicates' };

	const request = `${body.eventId}|${[...seatIds].sort().join(',')}`;
	const previous = [...holds.values()].find((h) => h.buyerId === buyerId && h.key === key);
	if (previous) {
		return previous.request === request
			? { kind: 'replayed', hold: view(previous) }
			: { kind: 'key_reused' };
	}
	if (!event || event.status !== 'published') return { kind: 'not_found' };

	const layout = new Map(
		('blocks' in event.seatMap ? event.seatMap.blocks : [])
			.flatMap((b) => (b.kind === 'seated' ? seatsOf(b) : []))
			.map((s) => [s.id, s])
	);
	const held = heldSeats(event.id);
	const sold = new Set([...soldSeats(event), ...confirmedSeats(event.id)]);
	const unavailable = seatIds.filter((id) => !layout.has(id) || held.has(id) || sold.has(id));
	if (unavailable.length) return { kind: 'unavailable', seats: unavailable };

	const seats = seatIds.map((id) => ({ seatId: id, priceCents: layout.get(id)!.priceCents }));
	const hold: Hold = {
		holdId: crypto.randomUUID(),
		eventId: event.id,
		seatIds,
		status: 'held',
		expiresAt: new Date(Date.now() + ttlMs).toISOString(),
		seats,
		currency: event.currency,
		totalCents: seats.reduce((sum, s) => sum + s.priceCents, 0)
	};
	holds.set(hold.holdId, { hold, buyerId, key, request, released: false });
	return { kind: 'created', hold };
}

/** A buyer's own hold; anyone else's reads as not found, so ids cannot be probed. */
export function getHold(id: string, buyerId: string): Hold | null {
	const h = holds.get(id);
	return h && h.buyerId === buyerId ? view(h) : null;
}

export function releaseHold(id: string, buyerId: string): 'released' | 'not_found' | 'not_active' {
	const h = holds.get(id);
	if (!h || h.buyerId !== buyerId) return 'not_found';
	if (!isActive(h)) return 'not_active';
	h.released = true;
	return 'released';
}

/** The caller's active holds, newest first (contract C6). */
export function activeHolds(buyerId: string): Hold[] {
	return [...holds.values()]
		.filter((h) => h.buyerId === buyerId && isActive(h))
		.map((h) => h.hold)
		.reverse();
}
