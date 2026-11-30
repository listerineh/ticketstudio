/**
 * One view of a venue layout, whatever version the event was published with. v1 sections
 * become seated blocks, so the storefront only ever renders v2 blocks.
 */
import type { Block, SeatMap, SeatedBlock } from './schemas.js';

/** inventory's seat id: `block-row-number` (Go: `fmt.Sprintf("%s-%s-%d", …)`). Stable when seats are removed. */
export const seatId = (blockId: string, row: string, n: number) => `${blockId}-${row}-${n}`;

export function blocksOf(seatMap: SeatMap): Block[] {
	if ('blocks' in seatMap) return seatMap.blocks;
	return seatMap.sections.map((s) => ({
		kind: 'seated' as const,
		id: s.id,
		name: s.name,
		priceCents: s.priceCents,
		rows: s.rows
	}));
}

export interface LayoutSeat {
	id: string;
	blockId: string;
	row: string;
	number: number;
	priceCents: number;
	/** An aisle follows this seat. */
	aisleAfter: boolean;
}

/** Every seat that exists in a seated block, in row order, removed seats left out. */
export function seatsOf(block: SeatedBlock): LayoutSeat[] {
	return block.rows.flatMap((row) => {
		const removed = new Set(row.removed ?? []);
		const gaps = new Set(row.gaps ?? []);
		return Array.from({ length: row.seats }, (_, i) => i + 1)
			.filter((n) => !removed.has(n))
			.map((n) => ({
				id: seatId(block.id, row.label, n),
				blockId: block.id,
				row: row.label,
				number: n,
				priceCents: block.priceCents,
				aisleAfter: gaps.has(n)
			}));
	});
}

/** Places on sale: existing seats plus standing capacity. Matches catalog's `capacity`. */
export function capacityOf(seatMap: SeatMap): number {
	return blocksOf(seatMap).reduce(
		(sum, b) => sum + (b.kind === 'standing' ? b.capacity : seatsOf(b).length),
		0
	);
}

/** The cheapest price, for "from 15 USD" on a card. */
export function fromPriceCents(seatMap: SeatMap): number {
	return Math.min(...blocksOf(seatMap).map((b) => b.priceCents));
}
