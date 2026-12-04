import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { Hold } from '#lib/api/schemas.js';
import { parseSeats, selectionLimit, serializeSeats } from '#lib/components/seat-map/selection.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { holdKey, parseAttempt, parsePageNonce } from '#lib/server/hold-key.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

/** A section of this event's room; any other name is the designed 404. */
export const load: PageServerLoad = async ({ params, parent }) => {
	const { event } = await parent();
	if (!event.layout.some((block) => block.id === params.section)) error(404, 'not_found');
	// Goes into each hold's Idempotency-Key (hold-key.ts): a reload is a new page, so seats
	// released earlier can be held again. A cached copy shares it, harmlessly: the key also
	// carries the buyer.
	return { holdPage: crypto.randomUUID() };
};

export type HoldFailure =
	'empty' | 'limit' | 'taken' | 'busy' | 'unavailable' | 'release' | 'active';

/**
 * Holds the buyer's pick (S4). Works as a plain form post, so without JavaScript too. The
 * Idempotency-Key is derived from the buyer, event, seats, page and attempt (hold-key.ts): a double
 * submit replays one hold. A 409 names the seats someone else took and keeps the rest (S5).
 * One hold per buyer and event: inventory does not refuse a second one, so this does, or the
 * page would show one hold while the other kept its seats, and two holds would pass the limit.
 */
export const actions: Actions = {
	hold: async ({ request, locals, params, url, fetch, cookies }) => {
		const form = await request.formData();
		const seats = parseSeats(form.get('seats')?.toString() ?? null);
		const here = () => {
			const back = new URL(url.pathname, url);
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
		const held = await gateway.activeHolds(token);
		if (!held.ok) {
			// Unknown, not refused: holding stays possible while C6 is down.
			if (held.error.kind === 'unauthorized')
				sessionRejected(cookies, localizeHref('/auth/login'), here());
			console.error(`active holds unavailable (${held.error.code}, ${held.error.requestId})`);
		} else if (held.value.items.some((h) => h.eventId === event.value.id && h.status === 'held')) {
			return fail(409, { failure: 'active' as HoldFailure, seats });
		}

		const holdPage = parsePageNonce(form.get('page'));
		let attempt = parseAttempt(form.get('attempt'));
		for (let tries = 0; tries < 3; tries++, attempt++) {
			const result = await gateway.placeHold(
				token,
				{ eventId: event.value.id, seatIds: seats },
				holdKey(userId, event.value.id, seats, holdPage, attempt)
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
	},

	/**
	 * Releases the buyer's hold (S4) and gives the seats back to the pick, in this section. A
	 * hold already released or lapsed frees the same seats, so it answers the same way.
	 */
	release: async ({ request, locals, url, fetch, cookies }) => {
		const form = await request.formData();
		const holdId = z.uuid().safeParse(form.get('holdId')?.toString());
		const seats = parseSeats(form.get('seats')?.toString() ?? null);
		const back = () => {
			const to = new URL(url.pathname, url);
			if (seats.length) to.searchParams.set('seats', serializeSeats(seats));
			return to.pathname + to.search;
		};
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), back()));
		if (!holdId.success) return fail(400, { failure: 'release' as HoldFailure });

		const result = await gatewayFor(fetch).releaseHold(locals.session.token, holdId.data);
		if (!result.ok) {
			const e = result.error;
			if (e.kind === 'unauthorized') sessionRejected(cookies, localizeHref('/auth/login'), back());
			if (e.kind !== 'not_found' && e.code !== 'hold_not_active')
				return fail(e.kind === 'unavailable' ? 503 : 400, { failure: 'release' as HoldFailure });
		}
		redirect(303, back());
	}
};
