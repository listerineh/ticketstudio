import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { blocksOf } from '#lib/api/layout.js';
import { pickLabels } from '#lib/components/seat-map/pick-labels.js';
import { layoutBlocks } from '#lib/components/seat-map/seat-model.js';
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

	const event = await gateway.getEvent(o.eventId);
	if (!event.ok) error(event.error.kind === 'not_found' ? 404 : 503, 'unavailable');
	const layout = layoutBlocks(blocksOf(event.value.seatMap));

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
			seats: pickLabels(layout, o.seatIds, o.zones),
			totalCents: o.totalCents,
			currency: o.currency,
			// Frozen when the order was placed (C18, decision 7); absent on older orders.
			subtotalCents: o.subtotalCents ?? o.totalCents,
			discountCents: o.discountCents ?? 0,
			referral: o.referral ? { label: o.referral.label } : null,
			cancellationReason: o.cancellationReason
		},
		event: {
			slug: event.value.slug,
			name: event.value.name,
			venue: event.value.venue,
			startsAt: event.value.startsAt
		},
		retryHoldId
	};
};
