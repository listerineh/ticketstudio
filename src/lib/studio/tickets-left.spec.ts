import { describe, expect, it } from 'vitest';
import { ticketsLeft } from './tickets-left.js';

describe('ticketsLeft', () => {
	it('counts available seats and the places left in each standing zone', () => {
		expect(
			ticketsLeft({
				seats: { 'a-1': 'available', 'a-2': 'held', 'a-3': 'sold', 'a-4': 'available' },
				zones: { pista: { available: 40 }, balcon: { available: 0 } }
			})
		).toBe(42);
	});

	it('is 0 when everything is gone, and for an event with no seats or zones', () => {
		expect(ticketsLeft({ seats: { 'a-1': 'sold' }, zones: { pista: { available: 0 } } })).toBe(0);
		expect(ticketsLeft({ seats: {}, zones: {} })).toBe(0);
	});
});
