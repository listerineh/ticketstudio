import { redirect } from '@sveltejs/kit';
import { ORDERS_PAGE_SIZE } from '$app/env/private';
import { blocksOf } from '#lib/api/layout.js';
import type { CatalogEvent, Order } from '#lib/api/schemas.js';
import { pickLabels } from '#lib/components/seat-map/pick-labels.js';
import { layoutBlocks } from '#lib/components/seat-map/seat-model.js';
import { calledOff } from '#lib/orders/called-off.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';

/** What a line of the list shows of an event; null when catalog cannot say (the line still shows). */
type EventLine = {
	slug: string | null;
	name: string;
	venue: string;
	city: string;
	startsAt: string;
};

/**
 * My tickets (S7): the buyer's orders, newest first, a page at a time by ticketmesh's cursor
 * (C6). "Older orders" is a plain link with the next cursor, so it works without JavaScript.
 * The first page leads with the buyer's running holds (they are not orders yet): time left
 * and Pay. Each line names its event and what it holds, so the events are read once each.
 */
export const load: PageServerLoad = async ({ locals, fetch, cookies, url, setHeaders }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	const session = locals.session;
	const here = url.pathname + url.search;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const cursor = url.searchParams.get('cursor') || undefined;

	const gateway = gatewayFor(fetch);
	const [page, held] = await Promise.all([
		gateway.myOrders(session.token, { limit: ORDERS_PAGE_SIZE, cursor }),
		cursor ? null : gateway.activeHolds(session.token)
	]);
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), here);
		// A cursor from an old link or typed by hand: start again from the newest.
		if (page.error.code === 'invalid_cursor') redirect(303, localizeHref('/orders'));
		console.error(`my orders unavailable (${page.error.code}, ${page.error.requestId})`);
		return { orders: null, nextCursor: null, older: Boolean(cursor), holds: [], serverNow: 0 };
	}
	// Without its holds the list still works; the log says the holds went missing.
	if (held && !held.ok)
		console.error(`active holds unavailable (${held.error.code}, ${held.error.requestId})`);
	const holds = held?.ok ? held.value.items.filter((h) => h.status === 'held') : [];

	const ids = [...new Set([...page.value.items, ...holds].map((x) => x.eventId))];
	const read = await Promise.all(ids.map((id) => gateway.getEvent(id)));
	const events = new Map<string, CatalogEvent>();
	read.forEach((r) => r.ok && events.set(r.value.id, r.value));

	const describe = (x: {
		eventId: string;
		seatIds: string[];
		zones: { zoneId: string; quantity: number }[];
		event?: Order['event'];
	}): { event: EventLine | null; lines: string[] } => {
		const e = events.get(x.eventId);
		if (!e) {
			// Off sale (F6 b5a): an order names its event from its snapshot; a hold has none.
			const snap = x.event;
			return {
				event: snap
					? {
							slug: null,
							name: snap.name,
							venue: snap.venue.name,
							city: snap.venue.city,
							startsAt: snap.startsAt
						}
					: null,
				lines: [...x.seatIds, ...x.zones.map((z) => z.zoneId)]
			};
		}
		return {
			event: {
				slug: e.slug,
				name: e.name,
				venue: e.venue.name,
				city: e.venue.city,
				startsAt: e.startsAt
			},
			lines: pickLabels(layoutBlocks(blocksOf(e.seatMap)), x.seatIds, x.zones)
		};
	};

	const paying = new Map(
		page.value.items
			.filter((o) => o.status === 'awaiting_payment')
			.map((o) => [o.holdId, o.orderId])
	);
	return {
		orders: page.value.items.map((o) => ({
			orderId: o.orderId,
			status: o.status,
			/** It waits for its buyer on the provider's page (C27); the order has the way there. */
			payable: o.payable ?? false,
			totalCents: o.totalCents,
			currency: o.currency,
			/** Its event was cancelled (C25): the order's page says why. */
			calledOff: calledOff(o.refund, events.get(o.eventId)?.cancellation) !== null,
			...describe(o)
		})),
		nextCursor: page.value.nextCursor,
		older: Boolean(cursor),
		holds: holds.map((h) => ({
			holdId: h.holdId,
			expiresAt: h.expiresAt,
			totalCents: h.totalCents,
			currency: h.currency,
			...describe(h),
			/** The order already paying it, if there is one: Pay goes on there. */
			orderId: paying.get(h.holdId) ?? null
		})),
		serverNow: Date.now()
	};
};
