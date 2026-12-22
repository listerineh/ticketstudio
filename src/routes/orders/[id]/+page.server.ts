import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { blocksOf } from '#lib/api/layout.js';
import { pickLabels } from '#lib/components/seat-map/pick-labels.js';
import { layoutBlocks } from '#lib/components/seat-map/seat-model.js';
import { calledOff } from '#lib/orders/called-off.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';

/**
 * The order (S6), read from the server on every load, so a reload mid-payment shows where it
 * is; the page then follows it live (follow.ts) and loads again when it changes. Someone
 * else's order is the designed 404, like an unknown one. A declined card whose hold is still
 * the buyer's leads back to checkout with it (c2: the hold is kept).
 */
export const load: PageServerLoad = async ({ params, locals, fetch, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success) error(404, 'not_found');

	const gateway = gatewayFor(fetch);
	const order = await gateway.getOrder(session.token, id.data);
	if (!order.ok) {
		if (order.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		error(
			order.error.kind === 'not_found' ? 404 : 503,
			order.error.kind === 'not_found' ? 'not_found' : 'unavailable'
		);
	}
	const o = order.value;

	// The event as it is now, for its link and the seats' labels. An unpublished one answers 404:
	// the order then names it from its own snapshot (F6 b5a), with the seats' ids and no link.
	const read = await gateway.getEvent(o.eventId);
	if (!read.ok && read.error.kind !== 'not_found') error(503, 'unavailable');
	const live = read.ok ? read.value : null;
	const event = live
		? {
				slug: live.slug as string | null,
				name: live.name,
				venue: { name: live.venue.name, city: live.venue.city },
				startsAt: live.startsAt
			}
		: o.event
			? { slug: null, ...o.event }
			: null;
	const seats = live
		? pickLabels(layoutBlocks(blocksOf(live.seatMap)), o.seatIds, o.zones)
		: [...o.seatIds, ...o.zones.map((z) => z.zoneId)];

	// A card that failed on a hold the buyer still has: they may try another (c3 checkout).
	let retryHoldId: string | null = null;
	if (o.status === 'cancelled' && o.holdId) {
		const hold = await gateway.getHold(session.token, o.holdId);
		if (hold.ok && hold.value.status === 'held') retryHoldId = hold.value.holdId;
	}

	return {
		order: {
			orderId: o.orderId,
			status: o.status,
			seats,
			totalCents: o.totalCents,
			currency: o.currency,
			// Frozen when the order was placed (C18, decision 7); absent on older orders.
			subtotalCents: o.subtotalCents ?? o.totalCents,
			discountCents: o.discountCents ?? 0,
			referral: o.referral ? { label: o.referral.label } : null,
			cancellationReason: o.cancellationReason
		},
		/** Its event was cancelled (C25): why, as the admin wrote it. */
		calledOff: calledOff(o.refund, live?.cancellation),
		event,
		retryHoldId
	};
};
