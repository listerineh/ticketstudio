import { error, fail, redirect } from '@sveltejs/kit';
import { z } from 'zod';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { type VenueFailure, invalid, readVenueForm } from '#lib/server/venue-form.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * One venue of the business (T3, C10): its details and layouts in the block editor. Another
 * business's venue, or one that is not there, is the designed 404: catalog never says whose.
 */
export const load: PageServerLoad = async ({
	params,
	locals,
	fetch,
	cookies,
	url,
	setHeaders,
	parent
}) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
	const session = locals.session;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
	const id = z.uuid().safeParse(params.id);
	if (!id.success) error(404, 'not_found');
	const venue = await gatewayFor(fetch).venue(session.token, id.data);
	if (!venue.ok) {
		if (venue.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (venue.error.kind === 'not_found') error(404, 'not_found');
		console.error(`venue unavailable (${venue.error.code}, ${venue.error.requestId})`);
		error(503, 'unavailable');
	}
	return { venue: venue.value };
};

/**
 * Saves the whole venue with the version it was read at (C10). A stale version is 409: someone
 * saved in between, so the page says so and keeps these edits on screen, unsaved.
 */
export const actions: Actions = {
	default: async ({ request, params, locals, fetch, cookies, url }) => {
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
		const id = z.uuid().safeParse(params.id);
		if (!id.success) error(404, 'not_found');
		const form = readVenueForm(await request.formData());
		if (!form.ok) return fail(400, invalid(form.fields, form.values));
		if (form.version === null) return fail(400, invalid(['layouts']));
		const saved = await gatewayFor(fetch).putVenue(locals.session.token, id.data, {
			...form.venue,
			version: form.version
		});
		if (saved.ok) return { saved: true };
		const e = saved.error;
		if (e.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		if (e.kind === 'not_found') error(404, 'not_found');
		if (e.kind === 'conflict' && e.status === 409)
			return fail(409, { failure: 'conflict' } as VenueFailure);
		console.error(`venue not saved (${e.code}, ${e.requestId})`);
		if (e.code === 'validation_failed') return fail(400, invalid(['layouts']));
		return fail(503, { failure: 'unavailable' } as VenueFailure);
	}
};
