import { describe, expect, it } from 'vitest';
import { LAST_MINUTE_MS, clockOffset, formatRemaining, remainingMs } from './countdown.js';

const expiresAt = '2026-12-01T20:10:00.000Z';
const serverNow = Date.parse('2026-12-01T20:00:00.000Z');

describe('hold countdown', () => {
	it('is right when the browser clock is 3 minutes fast or slow', () => {
		for (const skew of [3 * 60_000, -3 * 60_000, 0]) {
			const arrivedAt = serverNow + skew; // what this browser's clock read on arrival
			const offset = clockOffset(serverNow, arrivedAt);
			// 19 s later on this browser's clock: 9:41 left on the server's.
			expect(formatRemaining(remainingMs(expiresAt, offset, arrivedAt + 19_000))).toBe('9:41');
		}
	});

	it('never goes below zero, and rounds up so 0:00 means lapsed', () => {
		expect(remainingMs(expiresAt, 0, Date.parse(expiresAt) + 5000)).toBe(0);
		expect(formatRemaining(0)).toBe('0:00');
		expect(formatRemaining(1)).toBe('0:01');
		expect(formatRemaining(59_001)).toBe('1:00');
		expect(formatRemaining(10 * 60_000)).toBe('10:00');
	});

	it('marks the last minute at 60 s', () => {
		expect(LAST_MINUTE_MS).toBe(60_000);
	});
});
