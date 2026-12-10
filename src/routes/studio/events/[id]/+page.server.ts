import { error, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { firstUnfinished } from '#lib/studio/wizard.js';
import type { PageServerLoad } from './$types';

/**
 * Where a draft resumes (T5, d4): the Studio's list, a reload or another device opens
 * `/studio/events/{id}` and lands on the first step the draft has not finished, read from what
 * was saved. Another business's draft is the designed 404; an event that is no longer a draft
 * goes back to the list until its own Studio page arrives (slice e).
 */
export const load: PageServerLoad = async ({ params, locals, fetch, cookies, url, parent }) => {
	await parent();
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success) error(404, 'not_found');
	const draft = await gatewayFor(fetch).getDraft(session.token, id.data);
	if (!draft.ok) {
		if (draft.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (draft.error.kind === 'not_found') error(404, 'not_found');
		console.error(`draft unavailable (${draft.error.code}, ${draft.error.requestId})`);
		error(503, 'unavailable');
	}
	if (draft.value.status !== 'draft') redirect(303, localizeHref('/studio'));
	redirect(
		303,
		localizeHref(`/studio/events/${draft.value.id}/edit/${firstUnfinished(draft.value)}`)
	);
};
