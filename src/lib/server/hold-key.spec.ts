import { describe, expect, it } from 'vitest';
import { holdKey, orderKey, parseAttempt, parsePageNonce } from './hold-key.js';

const EVENT = 'e0000000-0000-4000-8000-000000000002';
const PAGE = '6f1c2a9e-1b2c-4d3e-8f40-123456789abc';

describe('holdKey', () => {
	it('is the same for the same buyer, event, seats, page and attempt, in any seat order', () => {
		expect(holdKey('b1', EVENT, ['p-A-2', 'p-A-3'], PAGE, 0)).toBe(
			holdKey('b1', EVENT, ['p-A-3', 'p-A-2'], PAGE, 0)
		);
	});

	it('changes with the seats, the page, the attempt, the buyer or the event', () => {
		const key = holdKey('b1', EVENT, ['p-A-2'], PAGE, 0);
		expect(holdKey('b1', EVENT, ['p-A-3'], PAGE, 0)).not.toBe(key);
		expect(holdKey('b1', EVENT, ['p-A-2'], PAGE, 1)).not.toBe(key);
		// A reload is a new page: holding the same seats again after a release is a new key.
		expect(holdKey('b1', EVENT, ['p-A-2'], 'a0000000-0000-4000-8000-000000000001', 0)).not.toBe(
			key
		);
		expect(holdKey('b2', EVENT, ['p-A-2'], PAGE, 0)).not.toBe(key);
		expect(holdKey('b1', 'e0000000-0000-4000-8000-000000000003', ['p-A-2'], PAGE, 0)).not.toBe(key);
	});

	it('fits inventory’s key format (8–128 of A-Z a-z 0-9 . _ -)', () => {
		expect(holdKey('b1', EVENT, ['p-A-2'], PAGE, 0)).toMatch(/^[A-Za-z0-9._-]{8,128}$/);
	});
});

describe('parseAttempt', () => {
	it('accepts a small non-negative integer and nothing else', () => {
		expect(parseAttempt('3')).toBe(3);
		for (const bad of [null, '', '-1', '1.5', 'x', '100000']) expect(parseAttempt(bad)).toBe(0);
	});
});

describe('parsePageNonce', () => {
	it('accepts a UUID and nothing else', () => {
		expect(parsePageNonce(PAGE)).toBe(PAGE);
		for (const bad of [null, '', 'x', `${PAGE}x`, 'a|b']) expect(parsePageNonce(bad)).toBe('');
	});
});

describe('orderKey', () => {
	const HOLD = 'a1000000-0000-4000-8000-000000000001';

	it('is the same for the same buyer, hold, way to pay, page and attempt', () => {
		expect(orderKey('b1', HOLD, 'hosted', PAGE, 0)).toBe(orderKey('b1', HOLD, 'hosted', PAGE, 0));
	});

	it('changes with the way to pay, the attempt, the page, the hold or the buyer', () => {
		const key = orderKey('b1', HOLD, 'hosted', PAGE, 0);
		expect(orderKey('b1', HOLD, 'free', PAGE, 0)).not.toBe(key);
		expect(orderKey('b1', HOLD, 'hosted', PAGE, 1)).not.toBe(key);
		expect(orderKey('b1', HOLD, 'hosted', 'a0000000-0000-4000-8000-000000000001', 0)).not.toBe(key);
		expect(orderKey('b1', 'a1000000-0000-4000-8000-000000000002', 'hosted', PAGE, 0)).not.toBe(key);
		expect(orderKey('b2', HOLD, 'hosted', PAGE, 0)).not.toBe(key);
	});

	it('fits orders’ key format (8–128 of A-Z a-z 0-9 . _ -)', () => {
		const key = orderKey('b1', HOLD, 'hosted', PAGE, 0);
		expect(key).toMatch(/^[A-Za-z0-9._-]{8,128}$/);
		expect(key.startsWith('order-')).toBe(true);
	});
});
