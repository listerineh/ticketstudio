import { read } from '$app/server';
import antonWoff from '@fontsource/anton/files/anton-latin-400-normal.woff';
import { eventDate } from '#lib/format.js';
import { getLocale } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { drawable, renderPoster } from '#lib/server/og-image.js';
import type { RequestHandler } from './$types';

/**
 * An event's share image (D4; F4 slice d, decision 1): the event page's `og:image`, drawn on
 * request in the page's language. Its URL carries the event's last change (`?v=`), so the edge
 * keeps it for a day and a changed event gets a new URL instead of a stale image (decision 4).
 * A draft, an unknown slug, a gateway that does not answer, or a name Anton cannot draw get the
 * default image.
 */
const CACHE_DRAWN = 'public, max-age=0, s-maxage=86400, stale-while-revalidate=604800';

let anton: Promise<ArrayBuffer> | null = null;
const font = () => (anton ??= read(antonWoff).arrayBuffer());

export const GET: RequestHandler = async ({ params, fetch }) => {
	const fallback = async (status: number, cacheControl: string) =>
		new Response(await (await fetch('/og-default.png')).arrayBuffer(), {
			status,
			headers: { 'content-type': 'image/png', 'cache-control': cacheControl }
		});

	const result = await gatewayFor(fetch).getEventBySlug(params.slug);
	if (!result.ok) {
		if (result.error.kind === 'not_found') return fallback(404, 'public, max-age=0, s-maxage=60');
		return fallback(503, 'no-store');
	}
	const event = result.value;
	if (event.status !== 'published') return fallback(404, 'public, max-age=0, s-maxage=60');

	const parts = {
		name: event.name,
		date: eventDate(event.startsAt, getLocale()),
		city: event.venue.city
	};
	if (!Object.values(parts).every(drawable)) return fallback(200, CACHE_DRAWN);

	const png = await renderPoster(parts, await font());
	return new Response(png, {
		headers: { 'content-type': 'image/png', 'cache-control': CACHE_DRAWN }
	});
};
