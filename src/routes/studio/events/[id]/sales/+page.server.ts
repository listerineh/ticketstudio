import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';

/**
 * How an event sells (A10, F6 slice d, decision 6): per block and in total, from `reporting`
 * (C26), with the blocks' names from the event's layout, as reporting's messages carry none. Read
 * on each load and never cached: a payment counts a moment after it is made. An event taken off
 * sale or cancelled keeps its numbers; a draft never published goes back to its own page, and
 * another business's event is the designed 404. When the numbers do not load, the page says so
 * and offers a retry; when `reporting` does not know a published event yet, it says that.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const id = z.uuid().safeParse(event.params.id);
	if (!id.success) error(404, 'not_found');
	const token = event.locals.session.token;
	const gateway = gatewayFor(event.fetch);

	const [draft, sales] = await Promise.all([
		gateway.getDraft(token, id.data),
		gateway.eventSales(token, id.data)
	]);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`event unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	const e = draft.value;
	const base = { event: { id: e.id, name: e.name }, readAt: new Date().toISOString() };

	if (!sales.ok) {
		if (sales.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (sales.error.kind === 'not_found') {
			if (e.status === 'draft') redirect(303, localizeHref(`/studio/events/${e.id}`));
			return { ...base, sales: null, missing: 'not_counted' as const };
		}
		console.error(`sales unavailable (${sales.error.code}, ${sales.error.requestId})`);
		return { ...base, sales: null, missing: 'unavailable' as const };
	}
	const { currency, countedSince, blocks, total, refunded } = sales.value;
	const layout = e.seatMap ? ('blocks' in e.seatMap ? e.seatMap.blocks : e.seatMap.sections) : [];
	const names = new Map(layout.map((b) => [b.id, b.name]));
	return {
		...base,
		missing: null,
		sales: {
			currency,
			countedSince,
			// A block taken out of the layout since it sold keeps its row, under its id.
			blocks: blocks.map((b) => ({ ...b, name: names.get(b.id) ?? b.id })),
			total,
			refunded
		}
	};
};
