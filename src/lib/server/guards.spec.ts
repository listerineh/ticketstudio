import { describe, expect, it } from 'vitest';
import { access, areaFor } from './guards.js';

describe('access', () => {
	it('leaves public pages alone, signed in or not', () => {
		expect(access('/', null)).toBe('public');
		expect(access('/auth/login', ['buyer'])).toBe('public');
		// A prefix match is a whole segment: /studios is not the studio.
		expect(access('/studios', null)).toBe('public');
	});

	it('sends anonymous visitors to log in', () => {
		expect(access('/studio', null)).toBe('login');
		expect(access('/studio/events/new', null)).toBe('login');
		expect(access('/admin', null)).toBe('login');
	});

	it('opens the studio to business members only, an admin without a business too', () => {
		expect(access('/studio', ['buyer'])).toBe('forbidden');
		expect(access('/studio/x', ['business'])).toBe('allowed');
		expect(access('/studio', ['admin'])).toBe('forbidden');
		expect(access('/studio', ['admin', 'business'])).toBe('allowed');
	});

	it('opens the admin area to admins only', () => {
		expect(access('/admin', ['business'])).toBe('forbidden');
		expect(access('/admin/businesses', ['admin'])).toBe('allowed');
	});

	it('opens checkout and orders to signed-in buyers only', () => {
		expect(access('/checkout/h1', null)).toBe('login');
		expect(access('/checkout/h1', ['buyer'])).toBe('allowed');
		expect(access('/checkout/h1', ['business'])).toBe('forbidden');
		expect(access('/orders/o1', null)).toBe('login');
		expect(access('/orders/o1', ['buyer'])).toBe('allowed');
	});

	it('finds the area by whole path segments', () => {
		expect(areaFor('/studio')?.prefix).toBe('/studio');
		expect(areaFor('/studio-tour')).toBeUndefined();
	});
});
