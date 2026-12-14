/**
 * Which city the home page lists (D1, D2; F4 slice a, decision 5): the one in the URL, then the
 * buyer's last choice (a cookie), then the city of their IP address when it has events (Vercel's
 * `x-vercel-ip-city`), else every city. Pure, so the page and the tests share it.
 */
import type { City } from '#lib/api/schemas.js';
import { returnPath } from '#lib/design/theme.js';
import { cityKey } from './city-key.js';

/** The buyer's last choice: a city key, or `all`. httpOnly: only the BFF reads it. */
export const CITY_COOKIE = 'ts_city';
export const CITY_MAX_AGE = 60 * 60 * 24 * 365;
/** The choice of every city, in the URL (`?city=all`) and the cookie. */
export const ALL_CITIES = 'all';

const CITY_MAX = 100;

/** A city key, `all`, or nothing usable. */
export function cityChoice(raw: string | null | undefined): string | undefined {
	if (raw == null) return undefined;
	const key = cityKey(raw);
	if (!key || key.length > CITY_MAX) return undefined;
	return key === ALL_CITIES ? ALL_CITIES : key;
}

export type CitySource = 'url' | 'cookie' | 'ip' | 'none';

export interface ResolvedCity {
	/** The city key to list, or null for every city. */
	key: string | null;
	/** As its soonest event writes it, or the key when no event does. */
	name: string | null;
	source: CitySource;
}

function decoded(value: string): string | undefined {
	try {
		return decodeURIComponent(value);
	} catch {
		return undefined;
	}
}

export function resolveCity(input: {
	url?: string | null;
	cookie?: string | null;
	ip?: string | null;
	cities: City[];
}): ResolvedCity {
	const named = (key: string, source: CitySource): ResolvedCity =>
		key === ALL_CITIES
			? { key: null, name: null, source }
			: { key, name: input.cities.find((c) => c.key === key)?.name ?? key, source };
	const fromUrl = cityChoice(input.url);
	if (fromUrl) return named(fromUrl, 'url');
	const fromCookie = cityChoice(input.cookie);
	if (fromCookie) return named(fromCookie, 'cookie');
	const ip = input.ip ? cityChoice(decoded(input.ip)) : undefined;
	if (ip && ip !== ALL_CITIES && input.cities.some((c) => c.key === ip)) return named(ip, 'ip');
	return { key: null, name: null, source: 'none' };
}

/**
 * The edge may keep the home page only when the city is in its URL and nobody is signed in: a
 * page chosen by a cookie or an IP address belongs to one buyer, and the edge does not key on
 * either.
 */
export function homeCacheControl(input: { session: boolean; source: CitySource }): string {
	return !input.session && input.source === 'url'
		? 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
		: 'private, no-store';
}

/**
 * Where `POST /city` sends the buyer: back to the list they came from, on its first page, with
 * the choice in the URL so the page can be shared and cached. Only a path on this site.
 */
export function cityReturn(returnTo: string | null | undefined, choice: string): string {
	const url = new URL(returnPath(returnTo), 'http://local');
	url.searchParams.delete('cursor');
	url.searchParams.set('city', choice);
	return `${url.pathname}${url.search}`;
}
