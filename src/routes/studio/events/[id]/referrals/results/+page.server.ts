import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import type { ReferralResults } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';

/**
 * Results per referral code of an event in the Studio (F5 slice d, decision 5): every code, on
 * and off, the newest first, with its visits, paid orders, tickets and discount, and a total row
 * (C19). Read on each load and never cached (decision 4): ticketmesh counts a payment a few
 * seconds after it. A draft or a cancelled event goes back to its own page; another business's
 * event is the designed 404. When the counts do not load, the page says so and offers a retry.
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

	const draft = await gateway.getDraft(token, id.data);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`event unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	const e = draft.value;
	if (e.status !== 'published') redirect(303, localizeHref(`/studio/events/${e.id}`));
	const eventPart = { id: e.id, name: e.name, currency: e.currency };

	const results = await gateway.referralResults(token, id.data);
	if (!results.ok) {
		if (results.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		console.error(
			`referral results unavailable (${results.error.code}, ${results.error.requestId})`
		);
		return { event: eventPart, results: null };
	}
	const { items, total, currency }: ReferralResults = results.value;
	return { event: eventPart, results: { items, total, currency } };
};
