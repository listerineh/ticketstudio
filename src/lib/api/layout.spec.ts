import { describe, expect, it } from 'vitest';
import { blocksOf, capacityOf, fromPriceCents, seatId, seatsOf } from './layout.js';
import type { SeatMap, SeatedBlock } from './schemas.js';

const v1: SeatMap = {
	sections: [{ id: 'floor', name: 'Floor', priceCents: 2500, rows: [{ label: 'A', seats: 3 }] }]
};
const platea: SeatedBlock = {
	kind: 'seated',
	id: 'platea',
	name: 'Platea',
	priceCents: 3000,
	rows: [
		{ label: 'A', seats: 8, gaps: [4], removed: [1] },
		{ label: 'B', seats: 8, gaps: [4] }
	]
};
const v2: SeatMap = {
	blocks: [
		platea,
		{ kind: 'standing', id: 'pista', name: 'Pista', priceCents: 1500, capacity: 120 }
	]
};

describe('layout', () => {
	it('uses inventory seat ids', () => {
		expect(seatId('floor', 'A', 1)).toBe('floor-A-1');
	});

	it('reads v1 sections as seated blocks', () => {
		expect(blocksOf(v1)).toEqual([
			{
				kind: 'seated',
				id: 'floor',
				name: 'Floor',
				priceCents: 2500,
				rows: [{ label: 'A', seats: 3 }]
			}
		]);
	});

	it('skips removed seats without renumbering, and marks aisles', () => {
		const seats = seatsOf(platea);
		expect(seats).toHaveLength(15);
		expect(seats[0].id).toBe('platea-A-2');
		expect(seats.find((s) => s.id === 'platea-A-4')?.aisleAfter).toBe(true);
		expect(seats.find((s) => s.id === 'platea-A-5')?.aisleAfter).toBe(false);
	});

	it('counts seats and standing places as capacity', () => {
		expect(capacityOf(v1)).toBe(3);
		expect(capacityOf(v2)).toBe(15 + 120);
	});

	it('finds the cheapest price across blocks', () => {
		expect(fromPriceCents(v2)).toBe(1500);
	});
});
