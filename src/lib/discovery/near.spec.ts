import { describe, expect, it } from 'vitest';
import {
	NEAR_RADIUS_KM,
	WIDER_RADIUS_KM,
	distanceLabel,
	metresBetween,
	nearestCities,
	failureOf,
	nearParam,
	parseNear,
	parseOffset,
	parseRadius,
	roundPoint
} from './near.js';

describe('the point leaves the page rounded to 2 decimals (decision 3)', () => {
	it.each([
		[{ lat: -0.180123, lng: -78.484567 }, '-0.18,-78.48'],
		[{ lat: -0.185, lng: -78.4851 }, '-0.18,-78.49'],
		[{ lat: 0.001, lng: -0.004 }, '0,0'],
		[{ lat: 89.999, lng: 179.996 }, '90,180']
	])('%o → %s', (point, param) => {
		expect(nearParam(point)).toBe(param);
		expect(parseNear(param)).toEqual(roundPoint(point));
	});
});

describe('parseNear: the BFF reads only the rounded form', () => {
	it('no parameter is no near mode', () => expect(parseNear(null)).toBeUndefined());
	it.each([
		['-0.18,-78.48', { lat: -0.18, lng: -78.48 }],
		['0,0', { lat: 0, lng: 0 }],
		['-0,-0', { lat: 0, lng: 0 }],
		['90,-180', { lat: 90, lng: -180 }],
		['-2.9,-79', { lat: -2.9, lng: -79 }]
	])('%s is a point', (raw, point) => expect(parseNear(raw)).toEqual(point));
	it.each([
		'',
		'-0.18',
		'-0.18,-78.48,1',
		'-0.181,-78.48',
		'-0.18,-78.4812',
		'91,0',
		'0,180.01',
		'0,181',
		'a,b',
		'1e1,0',
		' 1,2',
		'+1,2',
		'1.,2'
	])('%j is refused', (raw) => expect(parseNear(raw)).toBeNull());
});

describe('parseRadius and parseOffset', () => {
	it('25 km unless widened to 100', () => {
		expect(parseRadius(null)).toBe(NEAR_RADIUS_KM);
		expect(parseRadius('100')).toBe(WIDER_RADIUS_KM);
		for (const raw of ['25', '50', '', '100.0', '1000']) expect(parseRadius(raw)).toBeNull();
	});
	it('an offset from 0 to 99', () => {
		expect(parseOffset(null)).toBe(0);
		expect(parseOffset('20')).toBe(20);
		expect(parseOffset('99')).toBe(99);
		for (const raw of ['100', '-1', '2.5', '', 'x']) expect(parseOffset(raw)).toBeNull();
	});
});

describe('distanceLabel: as people say it (decision 4)', () => {
	it.each([
		[0, '100 m', '100 m'],
		[40, '100 m', '100 m'],
		[849, '800 m', '800 m'],
		[949, '900 m', '900 m'],
		[951, '1.0 km', '1,0 km'],
		[3240, '3.2 km', '3,2 km'],
		[9949, '9.9 km', '9,9 km'],
		[9951, '10 km', '10 km'],
		[14_499, '14 km', '14 km'],
		[90_745, '91 km', '91 km']
	])('%i m → %s / %s', (metres, en, es) => {
		expect(distanceLabel(metres, 'en')).toBe(en);
		expect(distanceLabel(metres, 'es')).toBe(es);
	});
});

it('a refused position is "denied"; the rest are "unavailable"', () => {
	expect(failureOf(1)).toBe('denied');
	expect(failureOf(2)).toBe('unavailable');
	expect(failureOf(3)).toBe('unavailable');
});

describe('nearestCities: what nothing within 100 km offers (decision 6)', () => {
	const city = (key: string, center?: { lat: number; lng: number }) => ({ key, center });
	// Galápagos: Guayaquil, then Cuenca, then Quito.
	const from = { lat: -0.74, lng: -90.31 };
	const cities = [
		city('busy-unpinned'),
		city('quito', { lat: -0.17, lng: -78.46 }),
		city('guayaquil', { lat: -2.19, lng: -79.89 }),
		city('cuenca', { lat: -2.9, lng: -79.0 })
	];

	it('nearest first by centre, each with its distance; unpinned after', () => {
		const offered = nearestCities(cities, from, 4);
		expect(offered.map((c) => c.key)).toEqual(['guayaquil', 'cuenca', 'quito', 'busy-unpinned']);
		expect(offered[0].distanceMetres).toBeGreaterThan(1_100_000);
		expect(offered[3].distanceMetres).toBeUndefined();
	});
	it('cut to the count asked', () => {
		expect(nearestCities(cities, from, 2).map((c) => c.key)).toEqual(['guayaquil', 'cuenca']);
	});
	it('no centre anywhere keeps C13’s order', () => {
		expect(nearestCities([city('a'), city('b')], from, 3).map((c) => c.key)).toEqual(['a', 'b']);
	});
	it('one degree of latitude is 111,319 m on MongoDB’s sphere', () => {
		expect(metresBetween({ lat: 0, lng: 0 }, { lat: 1, lng: 0 })).toBe(111_319);
	});
});
