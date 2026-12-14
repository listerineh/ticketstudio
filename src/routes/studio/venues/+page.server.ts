import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';

export type VenueRow = {
	id: string;
	name: string;
	city: string;
	layouts: number;
	/** Whether it has a pin (F4 b3); one without says so, with a link to add it. */
	located: boolean;
	updatedAt: string;
};

/**
 * The venue library (T3, C10): the business's venues, the last changed first, a page at a time
 * by catalog's cursor. "Show more" is a plain link, so it works without JavaScript. The Studio
 * layout already refused anyone who is not a business member or an admin.
 */
export const load: PageServerLoad = async ({ locals, fetch, cookies, url, setHeaders, parent }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	await parent();
	const session = locals.session;
	const here = url.pathname + url.search;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const cursor = url.searchParams.get('cursor') || undefined;

	const page = await gatewayFor(fetch).venues(session.token, { cursor });
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), here);
		if (page.error.code === 'invalid_cursor') redirect(303, localizeHref('/studio/venues'));
		console.error(`venues unavailable (${page.error.code}, ${page.error.requestId})`);
		return { venues: null, nextCursor: null, more: Boolean(cursor) };
	}
	const venues: VenueRow[] = page.value.items.map((v) => ({
		id: v.id,
		name: v.name,
		city: v.city,
		layouts: v.layouts.length,
		located: Boolean(v.coordinates),
		updatedAt: v.updatedAt
	}));
	return { venues, nextCursor: page.value.nextCursor, more: Boolean(cursor) };
};
