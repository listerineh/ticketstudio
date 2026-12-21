import { redirect } from '@sveltejs/kit';
import type { EventStatus } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';
import { filtersOf, listHref } from './filters.js';

/** One event as the console lists it (C21), with its business's name from C20 (null if unknown). */
export type AdminEventRow = {
	id: string;
	name: string;
	status: EventStatus;
	startsAt: string;
	businessId: string;
	business: string | null;
};

/**
 * Events (F6 slice b, A3): every event of every business, by its date, latest first (C21), each
 * named with its business (C20's `ids=`, one call a page). Filtered by status and name, and by a
 * business when a link brings one; "Show more" is a plain link with catalog's cursor.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const token = event.locals.session.token;
	const filters = filtersOf(event.url);
	const cursor = event.url.searchParams.get('cursor') || undefined;
	const gateway = gatewayFor(event.fetch);

	const page = await gateway.adminEvents(token, {
		status: filters.status || undefined,
		q: filters.q || undefined,
		business: filters.business || undefined,
		cursor
	});
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (page.error.code === 'invalid_cursor') redirect(303, listHref(filters));
		console.error(`admin events unavailable (${page.error.code}, ${page.error.requestId})`);
		return { filters, events: null, nextCursor: null, more: Boolean(cursor) };
	}

	// The names of this page's businesses, in one call; without them the rows still show.
	const ids = [...new Set(page.value.items.map((e) => e.businessId))];
	const names = new Map<string, string>();
	if (ids.length) {
		const named = await gateway.businessesByIds(token, ids);
		if (named.ok) for (const b of named.value.items) names.set(b.id, b.name);
		else
			console.error(`business names unavailable (${named.error.code}, ${named.error.requestId})`);
	}
	const events: AdminEventRow[] = page.value.items.map((e) => ({
		id: e.id,
		name: e.name,
		status: e.status,
		startsAt: e.startsAt,
		businessId: e.businessId,
		business: names.get(e.businessId) ?? null
	}));
	return { filters, events, nextCursor: page.value.nextCursor, more: Boolean(cursor) };
};
