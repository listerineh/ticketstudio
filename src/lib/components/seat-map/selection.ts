/**
 * The buyer's seat selection, apart from any rendering: it lives in the URL (`?seats=`), so it
 * survives a reload and the round trip through logging in. Pure functions, unit-tested.
 */
import type { Limits } from '#lib/api/schemas.js';
import type { SeatStates } from './seat-model.js';

/** inventory's maximum of seats per hold. */
export const MAX_SEATS_PER_HOLD = 10;
const SEAT_ID = /^[A-Za-z0-9-]{1,64}$/;

/** How many seats one buyer may pick: the event's limit, capped by what one hold can take. */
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

export type ToggleResult =
	{ seats: string[]; refused?: undefined } | { seats: string[]; refused: 'limit' | 'unavailable' };

/** Adds or removes one seat. Only a free seat can be added, and never past the limit. */
export function toggleSeat(
	seats: readonly string[],
	id: string,
	states: SeatStates | null,
	limit: number
): ToggleResult {
	if (seats.includes(id)) return { seats: seats.filter((s) => s !== id) };
	if (states?.get(id) !== 'available') return { seats: [...seats], refused: 'unavailable' };
	if (seats.length >= limit) return { seats: [...seats], refused: 'limit' };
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
