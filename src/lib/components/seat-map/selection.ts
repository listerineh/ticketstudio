/**
 * The buyer's pick, apart from any rendering: seats (`?seats=`) and places in standing zones
 * (`?zones=pista:2`), across the event's sections. It lives in the URL, so it survives a reload,
 * a move to another section and the round trip through logging in. Pure functions, unit-tested.
 */
import type { Limits } from '#lib/api/schemas.js';
import type { SeatStates } from './seat-model.js';

/** inventory's maximum of tickets (seats and places) per hold. */
export const MAX_SEATS_PER_HOLD = 10;
const SEAT_ID = /^[A-Za-z0-9-]{1,64}$/;
const ZONE_ID = /^[a-z0-9-]{1,32}$/;

/** Places picked in one standing zone. */
export type ZonePick = { zoneId: string; quantity: number };

/** How many tickets one buyer may pick: the event's limit, capped by what one hold can take. */
export function selectionLimit(limits: Limits | null | undefined): number {
	if (!limits) return MAX_SEATS_PER_HOLD;
	if ('onePerAccount' in limits) return 1;
	return Math.min(limits.maxPerOrder, MAX_SEATS_PER_HOLD);
}

/** Reads `?seats=` leniently: bad ids and duplicates dropped, never more than one hold's worth. */
export function parseSeats(param: string | null): string[] {
	if (!param) return [];
	const ids = param.split(',').filter((id) => SEAT_ID.test(id));
	return [...new Set(ids)].slice(0, MAX_SEATS_PER_HOLD);
}

export const serializeSeats = (seats: readonly string[]) => seats.join(',');

/** Reads `?zones=pista:2,vip:1` leniently: bad entries dropped, each zone once, 1 to 10 places. */
export function parseZones(param: string | null): ZonePick[] {
	const out: ZonePick[] = [];
	for (const part of param ? param.split(',') : []) {
		const [zoneId = '', count] = part.split(':');
		const quantity = Number(count);
		if (
			ZONE_ID.test(zoneId) &&
			Number.isInteger(quantity) &&
			quantity >= 1 &&
			quantity <= MAX_SEATS_PER_HOLD &&
			!out.some((z) => z.zoneId === zoneId)
		)
			out.push({ zoneId, quantity });
	}
	return out;
}

export const serializeZones = (zones: readonly ZonePick[]) =>
	zones.map((z) => `${z.zoneId}:${z.quantity}`).join(',');

/**
 * A pick as a query string, `seats=a,b&zones=pista:2`, each part only when it has some. Ids pass
 * `parseSeats`/`parseZones`, so nothing in it needs escaping.
 */
export function pickQuery(seats: readonly string[], zones: readonly ZonePick[]): string {
	return [
		seats.length ? `seats=${serializeSeats(seats)}` : '',
		zones.length ? `zones=${serializeZones(zones)}` : ''
	]
		.filter(Boolean)
		.join('&');
}

/** Tickets in a pick: each seat, and each place in every zone. */
export const ticketsIn = (seats: readonly string[], zones: readonly ZonePick[]) =>
	zones.reduce((sum, z) => sum + z.quantity, seats.length);

/** The pick with one zone at `quantity` places: 0 takes the zone out. */
export function setZone(zones: readonly ZonePick[], zoneId: string, quantity: number): ZonePick[] {
	const rest = zones.filter((z) => z.zoneId !== zoneId);
	return quantity > 0 ? [...rest, { zoneId, quantity }] : rest;
}

/**
 * The most places of one zone this pick may take: the limit, less every other ticket in it,
 * and never more than the zone has left (when known).
 */
export function zoneMax(
	seats: readonly string[],
	zones: readonly ZonePick[],
	zoneId: string,
	limit: number,
	available?: number
): number {
	const others = ticketsIn(seats, setZone(zones, zoneId, 0));
	return Math.max(0, Math.min(limit - others, available ?? limit));
}

export type ToggleResult =
	{ seats: string[]; refused?: undefined } | { seats: string[]; refused: 'limit' | 'unavailable' };

/**
 * Adds or removes one seat. Only a free seat can be added, and never past the limit, which the
 * pick's standing places (`places`) count against too.
 */
export function toggleSeat(
	seats: readonly string[],
	id: string,
	states: SeatStates | null,
	limit: number,
	places = 0
): ToggleResult {
	if (seats.includes(id)) return { seats: seats.filter((s) => s !== id) };
	if (states?.get(id) !== 'available') return { seats: [...seats], refused: 'unavailable' };
	if (seats.length + places >= limit) return { seats: [...seats], refused: 'limit' };
	return { seats: [...seats, id] };
}

/**
 * Drops the seats someone else took since they were picked (held or sold by polling), and says
 * which, so the page can tell the buyer instead of failing later at the hold.
 */
export function pruneTaken(
	seats: readonly string[],
	states: SeatStates | null
): { seats: string[]; taken: string[] } {
	if (!states) return { seats: [...seats], taken: [] };
	const taken = seats.filter((id) => {
		const state = states.get(id);
		return state !== undefined && state !== 'available';
	});
	return { seats: seats.filter((id) => !taken.includes(id)), taken };
}
