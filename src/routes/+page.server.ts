import { fromPriceCents } from '#lib/api/layout.js';
import type { EventSummary } from '#lib/components/event-card/index.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { PageServerLoad } from './$types';

// What is on sale, soonest first (catalog sorts by startsAt). Only the fields a card shows
// reach the page: no layouts, ids or creators.
export const load: PageServerLoad = async ({ fetch }) => {
	const result = await gatewayFor(fetch).listEvents({ status: 'published', limit: 24 });
	if (!result.ok) return { events: null };
	const events: EventSummary[] = result.value.items.map((e) => ({
		slug: e.slug,
		name: e.name,
		venue: e.venue.name,
		city: e.venue.city,
		startsAt: e.startsAt,
		currency: e.currency,
		fromCents: fromPriceCents(e.seatMap)
	}));
	return { events };
};
