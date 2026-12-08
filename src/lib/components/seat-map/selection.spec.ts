import { describe, expect, it } from 'vitest';
import type { SeatState } from '#lib/api/schemas.js';
import {
	parseSeats,
	parseZones,
	pruneTaken,
	selectionLimit,
	serializeSeats,
	serializeZones,
	pickQuery,
	setZone,
	ticketsIn,
	toggleSeat,
	zoneMax
} from './selection.js';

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

describe('parseZones / serializeZones', () => {
	it('round-trips through the URL', () => {
		const zones = [
			{ zoneId: 'pista', quantity: 2 },
			{ zoneId: 'vip', quantity: 1 }
		];
		expect(parseZones(serializeZones(zones))).toEqual(zones);
		expect(parseZones(null)).toEqual([]);
	});

	it('drops bad ids, bad counts and a zone given twice', () => {
		expect(parseZones('pista:2,Pista:1,vip:0,vip:11,vip:1.5,x,pista:3,box:4')).toEqual([
			{ zoneId: 'pista', quantity: 2 },
			{ zoneId: 'box', quantity: 4 }
		]);
	});
});

describe('the pick across seats and places', () => {
	const zones = [{ zoneId: 'pista', quantity: 3 }];

	it('counts seats and places as tickets', () => {
		expect(ticketsIn(['p-A-1', 'p-A-2'], zones)).toBe(5);
		expect(ticketsIn([], [])).toBe(0);
	});

	it('sets a zone, and 0 takes it out', () => {
		expect(setZone(zones, 'pista', 4)).toEqual([{ zoneId: 'pista', quantity: 4 }]);
		expect(setZone(zones, 'vip', 1)).toEqual([...zones, { zoneId: 'vip', quantity: 1 }]);
		expect(setZone(zones, 'pista', 0)).toEqual([]);
	});

	it('a zone takes what the limit leaves, never more than its places left', () => {
		expect(zoneMax(['p-A-1'], zones, 'pista', 6)).toBe(5);
		expect(zoneMax(['p-A-1'], zones, 'pista', 6, 2)).toBe(2);
		expect(zoneMax(['p-A-1', 'p-A-2'], [...zones, { zoneId: 'vip', quantity: 4 }], 'vip', 6)).toBe(
			1
		);
		expect(zoneMax(['p-A-1'], [], 'pista', 1)).toBe(0);
	});

	it('places count against the limit when a seat is added', () => {
		expect(toggleSeat([], 'p-A-1', states, 3, 3)).toEqual({ seats: [], refused: 'limit' });
		expect(toggleSeat([], 'p-A-1', states, 3, 2)).toEqual({ seats: ['p-A-1'] });
	});
});

describe('pickQuery', () => {
	it('writes each part only when it has some, and reads back the same pick', () => {
		expect(pickQuery([], [])).toBe('');
		expect(pickQuery(['platea-A-1'], [])).toBe('seats=platea-A-1');
		expect(pickQuery([], [{ zoneId: 'pista', quantity: 2 }])).toBe('zones=pista:2');
		const query = new URLSearchParams(
			pickQuery(['platea-A-1', 'platea-A-2'], [{ zoneId: 'pista', quantity: 2 }])
		);
		expect(parseSeats(query.get('seats'))).toEqual(['platea-A-1', 'platea-A-2']);
		expect(parseZones(query.get('zones'))).toEqual([{ zoneId: 'pista', quantity: 2 }]);
	});
});
