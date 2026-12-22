import { error } from '@sveltejs/kit';
import { blocksOf, fromPriceCents } from '#lib/api/layout.js';
import { eventDate } from '#lib/format.js';
import { m } from '#lib/paraglide/messages.js';
import { getLocale, localizeHref } from '#lib/paraglide/runtime.js';
import type { Hold } from '#lib/api/schemas.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { notifierOriginFor } from '#lib/server/notifier-instance.js';
import { eventChannelUrl } from '#lib/server/notifier-url.js';
import type { LayoutServerLoad } from './$types';

/**
 * The event, for its page and for each section's seat picker. Shared links land here, so it
 * renders on the server and, for an anonymous visit, may be cached at the edge: the same for
 * everyone, while seat states come from a separate request (a7). A signed-in visit carries a
 * personal header and the buyer's hold, so it is private.
 */
export const load: LayoutServerLoad = async ({ params, url, fetch, locals, setHeaders }) => {
	const result = await gatewayFor(fetch).getEventBySlug(params.slug);
	if (!result.ok) {
		if (result.error.kind === 'not_found') error(404, 'not_found');
		error(503, 'unavailable');
	}
	const event = result.value;
	// A draft is not a public page. A cancelled event is (C23): it says so and why, and sells nothing.
	if (event.status === 'draft') error(404, 'not_found');

	setHeaders({
		'cache-control': locals.session
			? 'private, no-store'
			: 'public, max-age=0, s-maxage=60, stale-while-revalidate=300'
	});

	// Signed in: the buyer's active hold for this event (C6), so a reload or a new tab finds it
	// again. The server's time goes with it, to correct the countdown for the browser's clock.
	let hold: (Hold & { serverNow: number }) | null = null;
	if (locals.session && !event.cancellation) {
		const holds = await gatewayFor(fetch).activeHolds(locals.session.token);
		// The page still works without it, but the buyer's hold goes missing: say so in the log.
		if (!holds.ok)
			console.error(`active holds unavailable (${holds.error.code}, ${holds.error.requestId})`);
		const mine = holds.ok
			? holds.value.items.find((h) => h.eventId === event.id && h.status === 'held')
			: undefined;
		if (mine) hold = { ...mine, serverNow: Date.now() };
	}

	return {
		hold,
		/**
		 * What a cancelled event's page says instead of its room. In words from here, not from the
		 * page's own messages: every visit to an event on sale would download them (decision 11).
		 */
		cancelled: event.cancellation
			? {
					title: m.event_cancelled_title(),
					body: m.event_cancelled_body(),
					why: m.order_called_off_reason(),
					reason: event.cancellation.reason,
					home: m.checkout_home(),
					tickets: m.orders_title()
				}
			: null,
		/**
		 * The event's share image (F4 d4), in this language. `v` is its last change: a new URL
		 * whenever the event changes, so the edge may keep each one for a day (decision 4). A
		 * cancelled event previews with the default one.
		 */
		ogImage: event.cancellation
			? undefined
			: {
					url: `${localizeHref(`/events/${event.slug}/og.png`)}?v=${Date.parse(event.updatedAt).toString(36)}`,
					alt: m.og_event_alt({
						name: event.name,
						date: eventDate(event.startsAt, getLocale()),
						city: event.venue.city
					})
				},
		/** The event's live channel (C3): public and the same for everyone, so it may be cached. */
		channel: eventChannelUrl(notifierOriginFor(url), event.id),
		event: {
			id: event.id,
			slug: event.slug,
			name: event.name,
			venue: event.venue,
			startsAt: event.startsAt,
			/** What the business wrote about it; optional, and editable after publishing (C11). */
			description: event.description ?? null,
			currency: event.currency,
			limits: event.limits ?? null,
			fromCents: fromPriceCents(event.seatMap),
			/** The layout, for the plan and the map; availability comes separately, never cached. */
			layout: blocksOf(event.seatMap)
		}
	};
};
