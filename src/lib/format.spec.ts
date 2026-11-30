import { describe, expect, it } from 'vitest';
import { eventDate, money } from './format.js';

describe('money', () => {
	it('drops cents only when there are none', () => {
		expect(money(1500, 'USD', 'en')).toBe('$15');
		expect(money(1550, 'USD', 'en')).toBe('$15.50');
	});

	it('writes dollars the way Ecuador does in Spanish', () => {
		expect(money(2500, 'USD', 'es')).toBe('$25');
		expect(money(1550, 'USD', 'es')).toBe('$15,50');
	});
});

describe('eventDate', () => {
	// 2027-03-07T01:30Z is 20:30 on 6 March in Ecuador (UTC-5).
	const iso = '2027-03-07T01:30:00.000Z';

	it('shows the event in its time zone, not the server’s', () => {
		expect(eventDate(iso, 'en')).toMatch(/Mar 6/);
		expect(eventDate(iso, 'en')).toMatch(/20:30/);
	});

	it('speaks Spanish in Spanish', () => {
		expect(eventDate(iso, 'es')).toMatch(/sáb/);
		expect(eventDate(iso, 'es')).toMatch(/mar/);
	});
});
