import { json } from '@sveltejs/kit';
import { geocode } from '#lib/server/geocode.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import type { RequestHandler } from './$types';

const STATUS = { short: 400, busy: 429, unavailable: 503 } as const;

/**
 * The pin picker's address search (F4 b5): a business member's query to Nominatim, through
 * `#lib/server/geocode.js` (its rate limit and cache). Only the Studio reaches it: hooks.server.ts
 * sends anyone else to log in or a 403. Never cached by the browser or a CDN.
 */
export const GET: RequestHandler = async ({ url }) => {
	const found = await geocode(url.searchParams.get('q') ?? '', getLocale());
	const headers = { 'cache-control': 'private, no-store' };
	return found.ok
		? json({ places: found.places }, { headers })
		: json({ reason: found.reason }, { status: STATUS[found.reason], headers });
};
