import { fromPriceCents } from '#lib/api/layout.js';
import type { CatalogEvent, City } from '#lib/api/schemas.js';
import type { EventSummary } from '#lib/components/event-card/index.js';
import {
	ALL_CITIES,
	CITY_COOKIE,
	cityChoice,
	homeCacheControl,
	resolveCity
} from '#lib/discovery/city.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { PageServerLoad } from './$types';

const PAGE = 24;
/** How many other cities an empty city offers (D7). */
const SUGGESTED = 3;

// Only the fields a card shows reach the page: no layouts, ids or creators.
const summary = (e: CatalogEvent): EventSummary => ({
	slug: e.slug,
	name: e.name,
	venue: e.venue.name,
	city: e.venue.city,
	startsAt: e.startsAt,
	currency: e.currency,
	fromCents: fromPriceCents(e.seatMap)
});

/**
 * What is on sale, soonest first, in one city or all of them (D1, D2, D7; F4 slice a). catalog
 * leaves out events that started more than 3 hours ago (C12). The city comes from the URL, the
 * buyer's last choice, or their IP address's city when it has events (`resolveCity`).
 */
export const load: PageServerLoad = async ({
	fetch,
	url,
	cookies,
	request,
	locals,
	setHeaders
}) => {
	const gateway = gatewayFor(fetch);
	const list = (city: string | null, cursor?: string) =>
		gateway.listEvents({ status: 'published', limit: PAGE, city: city ?? undefined, cursor });
	const cursor = url.searchParams.get('cursor') ?? undefined;
	const sources = {
		url: url.searchParams.get('city'),
		cookie: cookies.get(CITY_COOKIE),
		ip: request.headers.get('x-vercel-ip-city')
	};
	// The URL or the cookie names the city before the cities are known: both calls at once. Only
	// a city from the IP address waits for the cities, since it counts only when it has events.
	const early = cityChoice(sources.url) ?? cityChoice(sources.cookie);
	const earlyCity = early && early !== ALL_CITIES ? early : null;
	const [citiesResult, earlyList] = await Promise.all([gateway.cities(), list(earlyCity, cursor)]);
	const cities: City[] = citiesResult.ok ? citiesResult.value.items : [];
	const city = resolveCity({ ...sources, cities });
	const result = city.key === earlyCity ? earlyList : await list(city.key, cursor);

	setHeaders({
		'cache-control': homeCacheControl({ session: locals.session !== null, source: city.source })
	});

	const more = (next: string) => {
		const params = new URLSearchParams({ city: city.key ?? ALL_CITIES, cursor: next });
		return `?${params}`;
	};
	return {
		city: { key: city.key, name: city.name },
		cities,
		/** Other cities with events, for an empty city (D7). */
		suggestions: cities.filter((c) => c.key !== city.key).slice(0, SUGGESTED),
		events: result.ok ? result.value.items.map(summary) : null,
		more: result.ok && result.value.nextCursor ? more(result.value.nextCursor) : null,
		paged: cursor !== undefined
	};
};
