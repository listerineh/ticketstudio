import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { blocksOf, fromPriceCents } from '#lib/api/layout.js';
import type { Hold } from '#lib/api/schemas.js';
import { parseSeats, selectionLimit, serializeSeats } from '#lib/components/seat-map/selection.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { holdKey, parseAttempt } from '#lib/server/hold-key.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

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
			layout: blocksOf(event.seatMap)
		}
	};
};

export type HoldFailure = 'empty' | 'limit' | 'taken' | 'busy' | 'unavailable';

/**
 * Holds the buyer's pick (S4). Works as a plain form post, so without JavaScript too. The
 * Idempotency-Key is derived from the buyer, event, seats and attempt (hold-key.ts): a double
 * submit replays one hold. A 409 names the seats someone else took and keeps the rest (S5).
 */
export const actions: Actions = {
	hold: async ({ request, locals, params, url, fetch, cookies }) => {
		const form = await request.formData();
		const seats = parseSeats(form.get('seats')?.toString() ?? null);
		const section = form.get('section')?.toString() ?? '';
		const here = () => {
			const back = new URL(url.pathname, url);
			if (section) back.searchParams.set('section', section);
			if (seats.length) back.searchParams.set('seats', serializeSeats(seats));
			return back.pathname + back.search;
		};
		// Anonymous: log in or register, then back to the same section with the same pick.
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here()));
		if (seats.length === 0) return fail(400, { failure: 'empty' as HoldFailure, seats });

		const gateway = gatewayFor(fetch);
		const event = await gateway.getEventBySlug(params.slug);
		if (!event.ok || event.value.status !== 'published') error(404, 'not_found');
		// The limit is checked here too: the page enforces it, but a form can be posted by hand.
		if (seats.length > selectionLimit(event.value.limits))
			return fail(400, { failure: 'limit' as HoldFailure, seats });

		const { token, userId } = locals.session;
		let attempt = parseAttempt(form.get('attempt'));
		for (let tries = 0; tries < 3; tries++, attempt++) {
			const result = await gateway.placeHold(
				token,
				{ eventId: event.value.id, seatIds: seats },
				holdKey(userId, event.value.id, seats, attempt)
			);
			if (result.ok) {
				// A replay of a hold that was released or lapsed since: same seats, next attempt.
				if (result.value.status !== 'held') continue;
				return { held: result.value as Hold, attempt: attempt + 1 };
			}
			const e = result.error;
			if (e.kind === 'unauthorized') sessionRejected(cookies, localizeHref('/auth/login'), here());
			if (e.code === 'seats_unavailable') {
				const taken = z.object({ unavailable: z.array(z.string()) }).safeParse(e.details);
				const gone = taken.success ? taken.data.unavailable : [];
				return fail(409, {
					failure: 'taken' as HoldFailure,
					taken: gone,
					seats: seats.filter((s) => !gone.includes(s)),
					attempt: attempt + 1
				});
			}
			if (e.kind === 'rate_limited') return fail(429, { failure: 'busy' as HoldFailure, seats });
			return fail(e.kind === 'unavailable' ? 503 : 400, {
				failure: 'unavailable' as HoldFailure,
				seats
			});
		}
		return fail(503, { failure: 'unavailable' as HoldFailure, seats });
	}
};
