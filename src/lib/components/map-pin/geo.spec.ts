import { describe, expect, it } from 'vitest';
import { moved, readPin, round5 } from './geo.js';

describe('readPin', () => {
	it('both empty is no pin', () => expect(readPin(' ', '')).toEqual({ ok: true, pin: null }));
	it('keeps 5 decimals, about 1 m', () =>
		expect(readPin('-0.2128949', '-78.494284')).toEqual({
			ok: true,
			pin: { lat: -0.21289, lng: -78.49428 }
		}));
	it('takes a comma as the decimal mark', () =>
		expect(readPin('-0,5', '78,25')).toEqual({ ok: true, pin: { lat: -0.5, lng: 78.25 } }));
	it.each([
		['-0.2', ''],
		['', '-78.5'],
		['north', '-78.5'],
		['91', '0'],
		['0', '-180.5'],
		['1e3', '0'],
		['0x10', '0']
	])('refuses %j, %j', (lat, lng) => expect(readPin(lat, lng)).toEqual({ ok: false }));
});

describe('moved', () => {
	it('moves about 10 m north: 0.00009 degrees of latitude', () =>
		expect(moved({ lat: -0.2, lng: -78.5 }, 10, 0)).toEqual({ lat: -0.19991, lng: -78.5 }));
	it('moves east by more degrees away from the equator', () => {
		const atEquator = moved({ lat: 0, lng: 0 }, 0, 100).lng;
		const at60 = moved({ lat: 60, lng: 0 }, 0, 100).lng;
		expect(atEquator).toBeCloseTo(0.0009, 4);
		expect(at60).toBeCloseTo(atEquator * 2, 4);
	});
	it('stops at a pole and wraps at the antimeridian', () => {
		expect(moved({ lat: 89.99999, lng: 0 }, 100, 0).lat).toBe(90);
		expect(moved({ lat: 0, lng: 179.9999 }, 0, 100).lng).toBe(round5(-179.9992));
	});
});
