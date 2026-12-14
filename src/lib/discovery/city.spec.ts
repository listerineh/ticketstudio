import { describe, expect, it } from 'vitest';
import type { City } from '#lib/api/schemas.js';
import { ALL_CITIES, cityChoice, cityReturn, homeCacheControl, resolveCity } from './city.js';

const cities: City[] = [
	{ key: 'quito', name: 'Quito', events: 2 },
	{ key: 'cuenca', name: 'Cuenca', events: 1 }
];

describe('cityChoice: a city as the URL or the cookie gives it', () => {
	it.each([
		[undefined, undefined],
		[null, undefined],
		['', undefined],
		['   ', undefined],
		['all', ALL_CITIES],
		[' Quito ', 'quito'],
		['Bogotá', 'bogota'],
		['x'.repeat(101), undefined]
	])('%j is %j', (raw, choice) => expect(cityChoice(raw)).toBe(choice));
});

describe('resolveCity: the URL, then the cookie, then the IP city, then all (slice a decision 5)', () => {
	it('the URL wins, even over a cookie', () => {
		expect(resolveCity({ url: 'cuenca', cookie: 'quito', ip: 'Quito', cities })).toEqual({
			key: 'cuenca',
			name: 'Cuenca',
			source: 'url'
		});
	});

	it('`all` in the URL is every city', () => {
		expect(resolveCity({ url: 'all', cookie: 'quito', cities })).toEqual({
			key: null,
			name: null,
			source: 'url'
		});
	});

	it('then the cookie, a city with no events left included (D7 says so)', () => {
		expect(resolveCity({ cookie: 'quito', ip: 'Cuenca', cities })).toMatchObject({
			key: 'quito',
			source: 'cookie'
		});
		expect(resolveCity({ cookie: 'lima', cities })).toEqual({
			key: 'lima',
			name: 'lima',
			source: 'cookie'
		});
	});

	it('then the IP city, only when it has events, URL-encoded as Vercel sends it', () => {
		expect(resolveCity({ ip: 'Cuenca', cities })).toMatchObject({ key: 'cuenca', source: 'ip' });
		expect(
			resolveCity({
				ip: 'S%C3%A3o%20Paulo',
				cities: [{ key: 'sao paulo', name: 'São Paulo', events: 1 }]
			})
		).toMatchObject({ key: 'sao paulo', name: 'São Paulo', source: 'ip' });
		expect(resolveCity({ ip: 'Lima', cities })).toEqual({ key: null, name: null, source: 'none' });
		expect(resolveCity({ ip: '%E0%A4%A', cities })).toMatchObject({ source: 'none' });
	});

	it('else every city', () => {
		expect(resolveCity({ cities: [] })).toEqual({ key: null, name: null, source: 'none' });
	});
});

describe('homeCacheControl: only a city in the URL is the same for everyone', () => {
	it.each([
		[false, 'url', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'],
		[true, 'url', 'private, no-store'],
		[false, 'cookie', 'private, no-store'],
		[false, 'ip', 'private, no-store'],
		[false, 'none', 'private, no-store']
	] as const)('session %s, city from %s: %s', (session, source, header) => {
		expect(homeCacheControl({ session, source })).toBe(header);
	});
});

describe('cityReturn: back to the first page of the list, the city in its URL', () => {
	it.each([
		['/', 'quito', '/?city=quito'],
		['/es/?city=lima&cursor=abc', 'cuenca', '/es/?city=cuenca'],
		['/?city=quito', 'all', '/?city=all'],
		['https://evil.example/', 'quito', '/?city=quito'],
		['//evil.example/', 'quito', '/?city=quito'],
		[null, 'sao paulo', '/?city=sao+paulo']
	])('%j with %j is %j', (from, choice, to) => expect(cityReturn(from, choice)).toBe(to));
});
