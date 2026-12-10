import { fail, redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { type WizardFailure, readDetails } from '#lib/server/event-form.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
};

/**
 * The wizard's first step (T5): the details make the draft (C11; the slug and USD are the
 * BFF's), then the wizard goes on to the layout. A refusal stays here with what was typed.
 */
export const actions: Actions = {
	default: async ({ request, locals, fetch, cookies, url }) => {
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
		const read = readDetails(await request.formData());
		if (!read.ok)
			return fail(400, {
				failure: 'invalid',
				issues: read.issues,
				values: read.values
			} satisfies WizardFailure);
		const created = await gatewayFor(fetch).createDraft(locals.session.token, read.details);
		if (created.ok) redirect(303, localizeHref(`/studio/events/${created.value.id}/edit/layout`));
		const e = created.error;
		if (e.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		console.error(`draft not created (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable', values: read.values } satisfies WizardFailure);
	}
};
