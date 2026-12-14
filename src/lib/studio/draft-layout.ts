/**
 * The wizard's layout and prices steps (T4, T5, F3 d3b), as pure data: a venue's layout copied
 * into the event (R9: a copy, so editing the event never changes the venue), a layout built or
 * edited here, and a price per block. A block keeps its price across a new copy or an edit when
 * its id and kind are the same, so going back to the layout step does not lose the prices.
 */
import type {
	Coordinates,
	DraftBlock,
	DraftSeatMap,
	Venue,
	VenueBlock,
	VenueLayout
} from '#lib/api/schemas.js';
import { placesOf } from './layout.js';

/** What the event's patch sets for its layout (C11). */
export type LayoutPatch = {
	/** The whole venue: a patch without `coordinates` leaves the event without a pin. */
	venue: { name: string; city: string; coordinates?: Coordinates };
	venueRef?: { venueId: string; layoutId: string };
	seatMap: { blocks: DraftBlock[] };
};

/** One priced thing on the prices step: a v2 block or a v1 section. */
export type PriceItem = { id: string; name: string; places: number; priceCents?: number };

const priceOf = (previous: DraftSeatMap | undefined, block: VenueBlock): number | undefined => {
	if (!previous || !('blocks' in previous)) return undefined;
	const same = previous.blocks.find((b) => b.id === block.id && b.kind === block.kind);
	return same?.priceCents;
};

/** Venue blocks as the event's blocks, each with the price it had before, if any. */
export function priced(blocks: VenueBlock[], previous: DraftSeatMap | undefined): DraftBlock[] {
	return blocks.map((block) => {
		const priceCents = priceOf(previous, block);
		return priceCents === undefined ? { ...block } : { ...block, priceCents };
	});
}

/**
 * A venue's saved layout copied into the event, with the venue's pin if it has one (C15, F4 b4);
 * null if the venue has no such layout. A copy from a venue without a pin drops an earlier one.
 */
export function copyLayout(
	venue: Venue,
	layoutId: string,
	previous: DraftSeatMap | undefined
): LayoutPatch | null {
	const layout = venue.layouts.find((l) => l.id === layoutId);
	if (!layout) return null;
	return {
		venue: {
			name: venue.name,
			city: venue.city,
			...(venue.coordinates ? { coordinates: venue.coordinates } : {})
		},
		venueRef: { venueId: venue.id, layoutId: layout.id },
		seatMap: { blocks: priced(layout.blocks, previous) }
	};
}

/**
 * Where the event is, as the layout built or edited in the wizard says: its name and city, with
 * the pin it already had while those stay the same (edit a copied layout, keep the venue's pin).
 * A venue renamed or moved to another city here has no pin: the pin is the library venue's.
 */
export function venueOf(
	typed: { name: string; city: string },
	saved: LayoutPatch['venue'] | undefined
): LayoutPatch['venue'] {
	const same = saved && saved.name === typed.name && saved.city === typed.city;
	return same && saved.coordinates ? { ...typed, coordinates: saved.coordinates } : typed;
}

/** The event's own layout as the block editor edits it: its blocks without prices. */
export function editableLayout(
	seatMap: DraftSeatMap | undefined,
	name: string
): VenueLayout | null {
	if (!seatMap || !('blocks' in seatMap)) return null;
	return {
		id: 'event',
		name,
		blocks: seatMap.blocks.map((b): VenueBlock => {
			const { priceCents, ...block } = b;
			return block;
		})
	};
}

/** What the prices step lists, in the layout's order. */
export function priceItems(seatMap: DraftSeatMap | undefined): PriceItem[] {
	if (!seatMap) return [];
	if ('blocks' in seatMap)
		return seatMap.blocks.map((b) => ({
			id: b.id,
			name: b.name,
			places: placesOf(b),
			priceCents: b.priceCents
		}));
	return seatMap.sections.map((s) => ({
		id: s.id,
		name: s.name,
		places: s.rows.reduce((n, r) => n + r.seats, 0),
		priceCents: s.priceCents
	}));
}

/**
 * The layout with these prices. A block left out keeps no price (a draft may lack one); a v1
 * section keeps its price, which its contract requires.
 */
export function withPrices(seatMap: DraftSeatMap, prices: Record<string, number>): DraftSeatMap {
	if ('blocks' in seatMap)
		return {
			blocks: seatMap.blocks.map((b) => {
				const { priceCents, ...block } = b;
				return b.id in prices ? { ...block, priceCents: prices[b.id] } : block;
			})
		};
	return {
		sections: seatMap.sections.map((s) => (s.id in prices ? { ...s, priceCents: prices[s.id] } : s))
	};
}

/** The most a ticket costs on the Studio's form, in cents ($100,000). */
export const PRICE_MAX_CENTS = 10_000_000;

/**
 * A price as a business types it, in dollars: "15", "15.5", "15.50", "$15", or "15,50" (the
 * decimal comma Ecuador also writes). No thousands separators. "0" is a free ticket. Returns
 * cents, or null for anything else.
 */
export function centsFrom(text: string): number | null {
	const match = /^\$?\s*(\d{1,6})(?:[.,](\d{1,2}))?$/.exec(text.trim());
	if (!match) return null;
	const cents = Number(match[1]) * 100 + Number((match[2] ?? '0').padEnd(2, '0'));
	return cents <= PRICE_MAX_CENTS ? cents : null;
}

/** Cents as the price field shows them: "15.00". */
export const dollarsOf = (cents: number | undefined): string =>
	cents === undefined ? '' : (cents / 100).toFixed(2);
