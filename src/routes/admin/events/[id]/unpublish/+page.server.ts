import { error, fail, redirect } from '@sveltejs/kit';
import { UnpublishInput } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';
import { readEvent, sessionOf } from '../event.server.js';
import type { UnpublishFailure } from '../reason.js';

/**
 * Unpublish on its own page (F6 slice b, decision 6): the form the dialog shows, for a visitor
 * without JavaScript. An event that is not on sale has nothing to unpublish: back to its page.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const facts = await readEvent(event);
	if (facts.status !== 'published') redirect(303, localizeHref(`/admin/events/${facts.id}`));
	return { event: facts };
};

export const actions: Actions = {
	/**
	 * C22: back to draft with the reason. Catalog writes the audit row with it and inventory frees
	 * the open holds; the event's page then says it was done and shows the row.
	 */
	default: async (event) => {
		const { token, here } = sessionOf(event);
		const id = event.params.id;
		const form = await event.request.formData();
		const reason = form.get('reason')?.toString() ?? '';
		const parsed = UnpublishInput.safeParse({ reason });
		if (!parsed.success)
			return fail(400, { failure: 'invalid', reason } satisfies UnpublishFailure);
		const done = await gatewayFor(event.fetch).unpublish(token, id, parsed.data);
		if (done.ok) redirect(303, `${localizeHref(`/admin/events/${id}`)}?unpublished`);
		const e = done.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (e.kind === 'not_found') error(404, 'not_found');
		if (e.code === 'event_not_published')
			return fail(409, { failure: 'not_published', reason } satisfies UnpublishFailure);
		if (e.kind === 'invalid')
			return fail(400, { failure: 'invalid', reason } satisfies UnpublishFailure);
		console.error(`event not unpublished (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable', reason } satisfies UnpublishFailure);
	}
};
