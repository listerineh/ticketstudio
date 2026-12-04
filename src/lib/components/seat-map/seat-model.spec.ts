import { describe, expect, it } from 'vitest';
import { blocksOf } from '#lib/api/layout.js';
import type { Block } from '#lib/api/schemas.js';
import { mixedEvent } from '../../../mocks/venues.js';
import {
	AISLE,
	GAP,
	ROW_LABEL,
	SEAT,
	type SeatedLayout,
	firstSeat,
	layoutBlocks,
	nextSeat,
	seatLabel,
	sectionOf,
	stateOf
} from './seat-model.js';

const blocks: Block[] = [
	{
		kind: 'seated',
		id: 'platea',
		name: 'Platea',
		priceCents: 3500,
		rows: [
			{ label: 'A', seats: 6, gaps: [3], removed: [1] },
			{ label: 'B', seats: 6, gaps: [3] }
		]
	},
	{ kind: 'standing', id: 'pista', name: 'Pista', priceCents: 1500, capacity: 120 }
];
const [platea, pista] = layoutBlocks(blocks);
const seated = platea as SeatedLayout;
const x = (n: number, aisles = 0) => ROW_LABEL + (n - 1) * (SEAT + GAP) + aisles * AISLE;

describe('layoutBlocks', () => {
	it('places seats by number: a removed seat leaves its hole, an aisle widens the gap', () => {
		const a = seated.rows[0].seats;
		expect(a.map((s) => s.id)).toEqual([
			'platea-A-2',
			'platea-A-3',
			'platea-A-4',
			'platea-A-5',
			'platea-A-6'
		]);
		expect(a[0].x).toBe(x(2));
		expect(a.find((s) => s.number === 4)?.x).toBe(x(4, 1));
		expect(seated.width).toBe(x(6, 1) + SEAT);
	});

	it('keeps standing zones as a capacity', () => {
		expect(pista).toEqual({
			kind: 'standing',
			id: 'pista',
			name: 'Pista',
			priceCents: 1500,
			capacity: 120
		});
	});
});

describe('stateOf', () => {
	it('is unknown until availability arrives, and for seats it does not list', () => {
		expect(stateOf(null, 'platea-A-2')).toBe('unknown');
		expect(stateOf(new Map([['platea-A-2', 'sold']]), 'platea-A-3')).toBe('unknown');
		expect(stateOf(new Map([['platea-A-2', 'sold']]), 'platea-A-2')).toBe('sold');
	});
});

describe('nextSeat', () => {
	it('walks the row and stops at its ends', () => {
		expect(nextSeat(seated, 'platea-A-2', 'ArrowRight')).toBe('platea-A-3');
		expect(nextSeat(seated, 'platea-A-2', 'ArrowLeft')).toBe('platea-A-2');
		expect(nextSeat(seated, 'platea-A-4', 'Home')).toBe('platea-A-2');
		expect(nextSeat(seated, 'platea-A-4', 'End')).toBe('platea-A-6');
	});

	it('goes up and down to the nearest seat by position', () => {
		expect(nextSeat(seated, 'platea-A-4', 'ArrowDown')).toBe('platea-B-4');
		// B-1 sits under A-1's hole; the nearest seat above it is A-2.
		expect(nextSeat(seated, 'platea-B-1', 'ArrowUp')).toBe('platea-A-2');
		expect(nextSeat(seated, 'platea-A-2', 'ArrowUp')).toBe('platea-A-2');
	});
});

describe('firstSeat', () => {
	it('starts on the first available seat', () => {
		const states = new Map([
			['platea-A-2', 'sold'],
			['platea-A-3', 'available']
		] as const);
		expect(firstSeat(seated, states)).toBe('platea-A-3');
		expect(firstSeat(seated, null)).toBe('platea-A-2');
	});
});

describe('seatLabel and sectionOf', () => {
	const rooms = layoutBlocks(blocksOf(mixedEvent.seatMap));
	it('names a seat by section, row and number, and finds its section', () => {
		expect(seatLabel(rooms, 'platea-B-4')).toBe('Platea B-4');
		expect(sectionOf(rooms, 'balcon-A-2')).toBe('balcon');
	});
	it('leaves an unknown seat as its id, with no section', () => {
		expect(seatLabel(rooms, 'nope-Z-9')).toBe('nope-Z-9');
		expect(sectionOf(rooms, 'nope-Z-9')).toBeNull();
	});
});
