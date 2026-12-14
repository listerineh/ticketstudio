import { fail, redirect } from '@sveltejs/kit';
import { m } from '#lib/paraglide/messages.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { type VenueFailure, firstLayout, invalid, readVenueForm } from '#lib/server/venue-form.js';
import type { Actions, PageServerLoad } from './$types';

/** A new venue starts with one seated section, so the form is complete before any editing. */
export const load: PageServerLoad = async ({ setHeaders, parent }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
	return { layouts: [firstLayout(m.venue_layout_default(), m.be_new_seated())] };
};

/** Creates the venue (C10) and opens it; every refusal stays on the page with what was typed. */
export const actions: Actions = {
	default: async ({ request, locals, fetch, cookies, url }) => {
		if (!locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), url.pathname));
		const form = readVenueForm(await request.formData());
		if (!form.ok) return fail(400, invalid(form.fields, form.values));
		const created = await gatewayFor(fetch).createVenue(locals.session.token, form.venue);
		if (created.ok) redirect(303, localizeHref(`/studio/venues/${created.value.id}`));
		const e = created.error;
		if (e.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), url.pathname);
		const { name, address, city, coordinates: c } = form.venue;
		console.error(`venue not created (${e.code}, ${e.requestId})`);
		if (e.code === 'validation_failed')
			return fail(
				400,
				invalid(['layouts'], {
					name,
					address,
					city,
					lat: c ? String(c.lat) : '',
					lng: c ? String(c.lng) : ''
				})
			);
		return fail(503, { failure: 'unavailable' } as VenueFailure);
	}
};
