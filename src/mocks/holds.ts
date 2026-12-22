/**
 * Holds in the mocked gateway, with the semantics ticketmesh's inventory has (api.go, holds.go):
 * all or nothing, a 409 naming the unavailable seats, idempotent replays per buyer and key, a
 * key reused for another request is a 422, someone else's hold reads as not found, and a hold
 * past its expiry is no longer active. A hold an order paid for is confirmed: its seats are
 * sold. Availability (venues.ts) reads the active and confirmed holds here.
 *
 * Slice (d), as agreed for ticketmesh: a hold also takes places in standing zones (C4), from
 * a counter that never goes below zero (a 409 `zone_unavailable` says what is left), and the
 * event's purchase limit is checked on every hold: at most `maxPerOrder` tickets (422
 * `limit_exceeded`), or for one per account a hold of 1 and no second one while the first is
 * held or paid (409 `one_per_account`).
 */
import { seatsOf } from '#lib/api/layout.js';
import { type CatalogEvent, type Hold, HoldInput, ticketsIn } from '#lib/api/schemas.js';

interface MockHold {
	hold: Hold;
	buyerId: string;
	key: string;
	request: string;
	released: boolean;
}

const holds = new Map<string, MockHold>();
let ttlMs = 10 * 60 * 1000;

/**
 * Who hears that an event's seats or places changed: a hold placed, released, paid or run
 * out (the event channel, availability-feed.ts). A lapse is heard when it happens, where
 * ticketmesh's sweeper hears it within 15 s.
 */
const changeListeners = new Set<(eventId: string) => void>();
const lapses = new Set<ReturnType<typeof setTimeout>>();

export function onHoldsChange(listener: (eventId: string) => void): () => void {
	changeListeners.add(listener);
	return () => changeListeners.delete(listener);
}

const changed = (eventId: string) => changeListeners.forEach((listener) => listener(eventId));

export function resetHolds(options: { ttlMs?: number } = {}) {
	holds.clear();
	lapses.forEach(clearTimeout);
	lapses.clear();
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

/** Places taken in a standing zone by the buyers' active and paid holds. */
export function placesTaken(eventId: string, zoneId: string): number {
	let taken = 0;
	for (const h of holds.values())
		if (h.hold.eventId === eventId && (isActive(h) || h.hold.status === 'confirmed'))
			taken += h.hold.zones.find((z) => z.zoneId === zoneId)?.quantity ?? 0;
	return taken;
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
	changed(h.hold.eventId);
	return true;
}

export type PlaceResult =
	| { kind: 'created' | 'replayed'; hold: Hold }
	| { kind: 'unavailable'; seats: string[] }
	| { kind: 'zone_unavailable'; zones: { zoneId: string; available: number }[] }
	| { kind: 'limit_exceeded'; limit: NonNullable<CatalogEvent['limits']> }
	| { kind: 'one_per_account' }
	| { kind: 'invalid'; message: string }
	| { kind: 'key_reused' }
	| { kind: 'not_found' };

/** What other (simulated) buyers already took: seats, and places in each standing zone. */
export interface Background {
	seats: (event: CatalogEvent) => Set<string>;
	places: (event: CatalogEvent, zoneId: string) => number;
}

export function placeHold(
	event: CatalogEvent | undefined,
	buyerId: string,
	key: string,
	body: unknown,
	background: Background
): PlaceResult {
	const input = HoldInput.safeParse(body);
	if (!input.success)
		return { kind: 'invalid', message: input.error.issues.map((i) => i.message).join('; ') };
	const { eventId, seatIds = [], zones = [] } = input.data;
	if (new Set(seatIds).size !== seatIds.length)
		return { kind: 'invalid', message: 'seatIds: duplicates' };

	const request = [
		eventId,
		[...seatIds].sort().join(','),
		[...zones]
			.sort((a, b) => a.zoneId.localeCompare(b.zoneId))
			.map((z) => `${z.zoneId}:${z.quantity}`)
			.join(',')
	].join('|');
	const previous = [...holds.values()].find((h) => h.buyerId === buyerId && h.key === key);
	if (previous) {
		return previous.request === request
			? { kind: 'replayed', hold: view(previous) }
			: { kind: 'key_reused' };
	}
	if (!event || event.status !== 'published') return { kind: 'not_found' };

	// The event's purchase limit, before anything is taken (none means up to 10, the hold's cap).
	const tickets = ticketsIn(input.data);
	const limit = event.limits;
	if (limit && 'onePerAccount' in limit) {
		if (tickets > 1) return { kind: 'limit_exceeded', limit };
		const already = [...holds.values()].some(
			(h) =>
				h.buyerId === buyerId &&
				h.hold.eventId === event.id &&
				(isActive(h) || h.hold.status === 'confirmed')
		);
		if (already) return { kind: 'one_per_account' };
	} else if (limit && tickets > limit.maxPerOrder) {
		return { kind: 'limit_exceeded', limit };
	}

	const blocks = 'blocks' in event.seatMap ? event.seatMap.blocks : [];
	const layout = new Map(
		blocks.flatMap((b) => (b.kind === 'seated' ? seatsOf(b) : [])).map((s) => [s.id, s])
	);
	const held = heldSeats(event.id);
	const sold = new Set([...background.seats(event), ...confirmedSeats(event.id)]);
	const unavailable = seatIds.filter((id) => !layout.has(id) || held.has(id) || sold.has(id));
	if (unavailable.length) return { kind: 'unavailable', seats: unavailable };

	// Each zone's counter: capacity less what the background and the buyers' holds took.
	const standing = new Map(blocks.flatMap((b) => (b.kind === 'standing' ? [[b.id, b]] : [])));
	const left = (zoneId: string) => {
		const block = standing.get(zoneId);
		if (!block) return 0;
		const taken = background.places(event, zoneId) + placesTaken(event.id, zoneId);
		return Math.max(0, block.capacity - taken);
	};
	const short = zones
		.filter((z) => z.quantity > left(z.zoneId))
		.map((z) => ({ zoneId: z.zoneId, available: left(z.zoneId) }));
	if (short.length) return { kind: 'zone_unavailable', zones: short };

	const seats = seatIds.map((id) => ({ seatId: id, priceCents: layout.get(id)!.priceCents }));
	const places = zones.map((z) => ({ ...z, priceCents: standing.get(z.zoneId)!.priceCents }));
	const hold: Hold = {
		holdId: crypto.randomUUID(),
		eventId: event.id,
		seatIds,
		status: 'held',
		expiresAt: new Date(Date.now() + ttlMs).toISOString(),
		seats,
		zones: places,
		currency: event.currency,
		totalCents:
			seats.reduce((sum, s) => sum + s.priceCents, 0) +
			places.reduce((sum, z) => sum + z.priceCents * z.quantity, 0)
	};
	holds.set(hold.holdId, { hold, buyerId, key, request, released: false });
	const lapse = setTimeout(() => {
		lapses.delete(lapse);
		if (holds.get(hold.holdId)?.hold.status === 'held') changed(hold.eventId);
	}, ttlMs + 1);
	lapse.unref?.();
	lapses.add(lapse);
	changed(hold.eventId);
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
	changed(h.hold.eventId);
	return 'released';
}

/**
 * Inventory's handling of `catalog.event.unpublished` (F6 slice b, decision 4) and of
 * `catalog.event.cancelled` (slice c): every open hold
 * of the event is released and its seats heard as free; paid seats stay sold. How many it freed.
 */
export function releaseEventHolds(eventId: string, now = Date.now()): number {
	let released = 0;
	for (const h of holds.values())
		if (h.hold.eventId === eventId && isActive(h, now)) {
			h.released = true;
			released++;
		}
	if (released) changed(eventId);
	return released;
}

/** The caller's active holds, newest first (contract C6). */
export function activeHolds(buyerId: string): Hold[] {
	return [...holds.values()]
		.filter((h) => h.buyerId === buyerId && isActive(h))
		.map((h) => h.hold)
		.reverse();
}
