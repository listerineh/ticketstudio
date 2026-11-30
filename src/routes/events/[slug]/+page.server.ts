import { error } from '@sveltejs/kit';
import { blocksOf, fromPriceCents, seatsOf } from '#lib/api/layout.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { PageServerLoad } from './$types';

/**
 * The public event page. Shared links land here, so it renders on the server and, for an
 * anonymous visit, may be cached at the edge: the same for everyone, while seat states come
 * from a separate request (a7). A signed-in visit carries a personal header, so it is private.
 */
export const load: PageServerLoad = async ({ params, fetch, locals, setHeaders }) => {
	const result = await gatewayFor(fetch).getEventBySlug(params.slug);
	if (!result.ok) {
		if (result.error.kind === 'not_found') error(404, 'not_found');
		error(503, 'unavailable');
	}
	const event = result.value;
	// Drafts and cancelled events are not public pages.
	if (event.status !== 'published') error(404, 'not_found');

	setHeaders({
		'cache-control': locals.session
			? 'private, no-store'
			: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
	});

	return {
		event: {
			id: event.id,
			slug: event.slug,
			name: event.name,
			venue: event.venue,
			startsAt: event.startsAt,
			currency: event.currency,
			limits: event.limits ?? null,
			fromCents: fromPriceCents(event.seatMap),
			/** The layout, for the seat map; availability comes separately and is never cached. */
			layout: blocksOf(event.seatMap),
			blocks: blocksOf(event.seatMap).map((b) => ({
				id: b.id,
				name: b.name,
				kind: b.kind,
				priceCents: b.priceCents,
				places: b.kind === 'standing' ? b.capacity : seatsOf(b).length
			}))
		}
	};
};
