import { redirect } from '@sveltejs/kit';
import { STUDIO_PAGE_SIZE } from '$app/env/private';
import type { EventStatus } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { ticketsLeft } from '#lib/studio/tickets-left.js';
import type { PageServerLoad } from './$types';

/** A row of the list. `left` is null for a draft (not on sale) and when inventory did not answer. */
export type StudioEventRow = {
	id: string;
	slug: string;
	name: string;
	/** Null while a draft has no venue yet. */
	venue: string | null;
	city: string | null;
	startsAt: string;
	status: EventStatus;
	capacity: number;
	left: number | null;
};

/**
 * The Studio's list (T2): the business's events in every status, newest first, a page at a time
 * by catalog's cursor (C11). "Show more" is a plain link with the next cursor, so it works
 * without JavaScript. Tickets left come from inventory (C2), read in parallel for the published
 * events on the page only: a draft has no inventory yet. The layout already refused anyone
 * who is not a business member or an admin.
 */
export const load: PageServerLoad = async ({ locals, fetch, cookies, url, setHeaders, parent }) => {
	setHeaders({ 'cache-control': 'private, no-store' });
	// SvelteKit runs this alongside the layout's load: wait for its access check, so a buyer's
	// 403 never reaches the gateway with their token.
	await parent();
	const session = locals.session;
	const here = url.pathname + url.search;
	if (!session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const cursor = url.searchParams.get('cursor') || undefined;

	const gateway = gatewayFor(fetch);
	const page = await gateway.businessEvents(session.token, { limit: STUDIO_PAGE_SIZE, cursor });
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(cookies, localizeHref('/auth/login'), here);
		// A cursor from an old link or typed by hand: start again from the newest.
		if (page.error.code === 'invalid_cursor') redirect(303, localizeHref('/studio'));
		console.error(`studio events unavailable (${page.error.code}, ${page.error.requestId})`);
		return { events: null, nextCursor: null, more: Boolean(cursor) };
	}

	const events: StudioEventRow[] = await Promise.all(
		page.value.items.map(async (e) => {
			let left: number | null = null;
			if (e.status === 'published') {
				const availability = await gateway.availability(e.id);
				if (availability.ok) left = ticketsLeft(availability.value);
				// The row still shows; its count says it is unknown, and the log says why.
				else
					console.error(
						`availability unavailable for ${e.id} (${availability.error.code}, ${availability.error.requestId})`
					);
			}
			return {
				id: e.id,
				slug: e.slug,
				name: e.name,
				// A draft may not have its venue yet (slice d).
				venue: e.venue?.name ?? null,
				city: e.venue?.city ?? null,
				startsAt: e.startsAt,
				status: e.status,
				capacity: e.capacity,
				left
			};
		})
	);
	return { events, nextCursor: page.value.nextCursor, more: Boolean(cursor) };
};
