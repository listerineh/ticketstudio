import { m } from '#lib/paraglide/messages.js';
import { type BlockLayout, seatLabel } from './seat-model.js';

/** A standing zone's name by the room's layout; the id itself if the room lacks it. */
export function zoneName(layout: readonly BlockLayout[], zoneId: string): string {
	return layout.find((b) => b.id === zoneId)?.name ?? zoneId;
}

/**
 * What a pick, a hold or an order holds, named for people: each seat ("Platea A-2"), then
 * each zone's places ("Pista × 2").
 */
export function pickLabels(
	layout: readonly BlockLayout[],
	seatIds: readonly string[],
	zones: readonly { zoneId: string; quantity: number }[]
): string[] {
	return [
		...seatIds.map((id) => seatLabel(layout, id)),
		...zones.map((z) => m.pick_zone_line({ zone: zoneName(layout, z.zoneId), count: z.quantity }))
	];
}
