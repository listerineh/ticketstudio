import { describe, expect, it } from 'vitest';
import type { SeatState } from '#lib/api/schemas.js';
import { parseSeats, pruneTaken, selectionLimit, serializeSeats, toggleSeat } from './selection.js';

const states = new Map<string, SeatState>([
	['p-A-1', 'available'],
	['p-A-2', 'available'],
	['p-A-3', 'held'],
	['p-A-4', 'sold'],
	['p-A-5', 'available']
]);

describe('selectionLimit', () => {
	it('follows the event, capped at one hold (10 seats)', () => {
		expect(selectionLimit(undefined)).toBe(10);
		expect(selectionLimit({ maxPerOrder: 6 })).toBe(6);
		expect(selectionLimit({ maxPerOrder: 40 })).toBe(10);
		expect(selectionLimit({ onePerAccount: true })).toBe(1);
	});
});

describe('parseSeats / serializeSeats', () => {
	it('round-trips through the URL', () => {
		expect(parseSeats(serializeSeats(['p-A-1', 'p-A-2']))).toEqual(['p-A-1', 'p-A-2']);
	});

	it('drops bad ids and duplicates, and keeps at most 10', () => {
		expect(parseSeats('p-A-1,<script>,p-A-1,,p-A-2')).toEqual(['p-A-1', 'p-A-2']);
		expect(parseSeats(Array.from({ length: 15 }, (_, i) => `p-A-${i}`).join(','))).toHaveLength(10);
		expect(parseSeats(null)).toEqual([]);
	});
});

describe('toggleSeat', () => {
	it('adds a free seat and removes it again', () => {
		const added = toggleSeat([], 'p-A-1', states, 2);
		expect(added).toEqual({ seats: ['p-A-1'] });
		expect(toggleSeat(added.seats, 'p-A-1', states, 2)).toEqual({ seats: [] });
	});

	it('refuses a seat someone else has, or before availability is known', () => {
		expect(toggleSeat([], 'p-A-3', states, 2)).toEqual({ seats: [], refused: 'unavailable' });
		expect(toggleSeat([], 'p-A-4', states, 2).refused).toBe('unavailable');
		expect(toggleSeat([], 'p-A-1', null, 2).refused).toBe('unavailable');
	});

	it('stops at the limit and says so', () => {
		expect(toggleSeat(['p-A-1', 'p-A-2'], 'p-A-5', states, 2)).toEqual({
			seats: ['p-A-1', 'p-A-2'],
			refused: 'limit'
		});
	});
});

describe('pruneTaken', () => {
	it('drops the picked seats that were taken since, and names them', () => {
		expect(pruneTaken(['p-A-1', 'p-A-3', 'p-A-4'], states)).toEqual({
			seats: ['p-A-1'],
			taken: ['p-A-3', 'p-A-4']
		});
	});

	it('keeps everything while availability is unknown', () => {
		expect(pruneTaken(['p-A-1'], null)).toEqual({ seats: ['p-A-1'], taken: [] });
	});
});
