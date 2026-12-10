import type { Availability } from '#lib/api/schemas.js';

/**
 * Tickets still on sale for an event, from inventory's availability (C2): the seats that are
 * available plus the places left in each standing zone. Held seats are not counted: a hold may
 * still lapse, but until it does nobody else can buy them.
 */
export function ticketsLeft(availability: Pick<Availability, 'seats' | 'zones'>): number {
	let left = 0;
	for (const state of Object.values(availability.seats)) if (state === 'available') left++;
	for (const zone of Object.values(availability.zones)) left += zone.available;
	return left;
}
