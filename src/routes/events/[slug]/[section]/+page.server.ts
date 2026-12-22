import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { type Hold, SeatsUnavailable, ZoneUnavailable } from '#lib/api/schemas.js';
import {
	type ZonePick,
	parseSeats,
	parseZones,
	selectionLimit,
	serializeSeats,
	serializeZones,
	ticketsIn
} from '#lib/components/seat-map/selection.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { holdKey, parseAttempt, parsePageNonce } from '#lib/server/hold-key.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

/** A cancelled event sells nothing: its page says why (C23). */
const toCancelled = (slug: string) => redirect(303, localizeHref(`/events/${slug}`));

/** A section of this event's room; any other name is the designed 404. */
export const load: PageServerLoad = async ({ params, parent }) => {
	const { event, cancelled } = await parent();
	if (cancelled) toCancelled(event.slug);
	if (!event.layout.some((block) => block.id === params.section)) error(404, 'not_found');
	// Goes into each hold's Idempotency-Key (hold-key.ts): a reload is a new page, so seats
	// released earlier can be held again. A cached copy shares it, harmlessly: the key also
	// carries the buyer.
	return { holdPage: crypto.randomUUID() };
};

export type HoldFailure =
	'empty' | 'limit' | 'one' | 'taken' | 'short' | 'busy' | 'unavailable' | 'release' | 'active';

/** The page's address with this pick: `?seats=` and `?zones=`, each only when it has some. */
function withPick(url: URL, seats: readonly string[], zones: readonly ZonePick[]): string {
	const to = new URL(url.pathname, url);
	if (seats.length) to.searchParams.set('seats', serializeSeats(seats));
	if (zones.length) to.searchParams.set('zones', serializeZones(zones));
	return to.pathname + to.search;
}

/**
 * Holds the buyer's pick (S4): seats and standing places, from every section, in one hold.
 * Works as a plain form post, so without JavaScript too. The Idempotency-Key is derived from the
 * buyer, event, pick, page and attempt (hold-key.ts): a double submit replays one hold. A 409
 * names the seats someone else took, or the zones short of places, and keeps the rest (S5).
 * One hold per buyer and event: inventory does not refuse a second one, so this does, or the
 * page would show one hold while the other kept its seats, and two holds would pass the limit.
 */
export const actions: Actions = {
	hold: async ({ request, locals, params, url, fetch, cookies }) => {
		const form = await request.formData();
		const seats = parseSeats(form.get('seats')?.toString() ?? null);
		const zones = parseZones(form.get('zones')?.toString() ?? null);
		const here = () => withPick(url, seats, zones);
		// Every answer has the same shape, so the page reads `taken` and `short` without guards.
		const failed = <T extends object>(status: number, failure: HoldFailure, more?: T) =>
			fail(status, {
				failure,
				seats,
				zones,
				taken: [] as string[],
				short: [] as string[],
				attempt: undefined as number | undefined,
				...more
			});
		// Anonymous: log in or register, then back to the same section with the same pick.
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here()));
		const tickets = ticketsIn(seats, zones);
		if (tickets === 0) return failed(400, 'empty');

		const gateway = gatewayFor(fetch);
		const event = await gateway.getEventBySlug(params.slug);
		// Cancelled while the buyer was picking: the event's page says so and why.
		if (event.ok && event.value.status === 'cancelled') toCancelled(params.slug);
		if (!event.ok || event.value.status !== 'published') error(404, 'not_found');
		// The limit is checked here too: the page enforces it, but a form can be posted by hand.
		if (tickets > selectionLimit(event.value.limits)) return failed(400, 'limit');

		const { token, userId } = locals.session;
		const held = await gateway.activeHolds(token);
		if (!held.ok) {
			// Unknown, not refused: holding stays possible while C6 is down.
			if (held.error.kind === 'unauthorized')
				sessionRejected(cookies, localizeHref('/auth/login'), here());
			console.error(`active holds unavailable (${held.error.code}, ${held.error.requestId})`);
		} else if (held.value.items.some((h) => h.eventId === event.value.id && h.status === 'held')) {
			return failed(409, 'active');
		}

		const holdPage = parsePageNonce(form.get('page'));
		let attempt = parseAttempt(form.get('attempt'));
		for (let tries = 0; tries < 3; tries++, attempt++) {
			const result = await gateway.placeHold(
				token,
				{
					eventId: event.value.id,
					...(seats.length ? { seatIds: seats } : {}),
					...(zones.length ? { zones } : {})
				},
				// A zone's places as `pista:2`: never a seat id, which has no colon.
				holdKey(
					userId,
					event.value.id,
					[...seats, ...serializeZones(zones).split(',')].filter(Boolean),
					holdPage,
					attempt
				)
			);
			if (result.ok) {
				// A replay of a hold that was released or lapsed since: same seats, next attempt.
				if (result.value.status !== 'held') continue;
				return { held: result.value as Hold, attempt: attempt + 1 };
			}
			const e = result.error;
			if (e.kind === 'unauthorized') sessionRejected(cookies, localizeHref('/auth/login'), here());
			if (e.code === 'seats_unavailable') {
				const taken = SeatsUnavailable.safeParse(e.details);
				const gone = taken.success ? taken.data.unavailable : [];
				return failed(409, 'taken', {
					taken: gone,
					seats: seats.filter((s) => !gone.includes(s)),
					attempt: attempt + 1
				});
			}
			if (e.code === 'zone_unavailable') {
				// Each zone short of places keeps what it has left: the pick still holds in one tap.
				const short = ZoneUnavailable.safeParse(e.details);
				const left = new Map(
					short.success ? short.data.zones.map((p) => [p.zoneId, p.available]) : []
				);
				return failed(409, 'short', {
					short: [...left.keys()],
					zones: zones
						.map((p) => ({
							...p,
							quantity: Math.min(p.quantity, left.get(p.zoneId) ?? p.quantity)
						}))
						.filter((p) => p.quantity > 0),
					attempt: attempt + 1
				});
			}
			if (e.code === 'limit_exceeded') return failed(422, 'limit');
			if (e.code === 'one_per_account') return failed(409, 'one');
			if (e.kind === 'rate_limited') return failed(429, 'busy');
			return failed(e.kind === 'unavailable' ? 503 : 400, 'unavailable');
		}
		return failed(503, 'unavailable');
	},

	/**
	 * Releases the buyer's hold (S4) and gives its seats and places back to the pick, in this
	 * section. A hold already released or lapsed frees the same, so it answers the same way.
	 */
	release: async ({ request, locals, url, fetch, cookies }) => {
		const form = await request.formData();
		const holdId = z.uuid().safeParse(form.get('holdId')?.toString());
		const seats = parseSeats(form.get('seats')?.toString() ?? null);
		const zones = parseZones(form.get('zones')?.toString() ?? null);
		const back = () => withPick(url, seats, zones);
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
