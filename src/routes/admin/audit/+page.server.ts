import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';
import { auditFiltersOf, auditHref } from './filters.js';

/** One row of the log (C24); the event's name is the one it had then, the business's is C20's. */
export type AuditRow = {
	id: string;
	at: string;
	actor: string;
	action: string;
	reason: string;
	eventId: string;
	event: string;
	businessId: string;
	business: string | null;
};

/** Rows a page: a screenful or two, each with its reason. */
const PAGE = 20;

/**
 * The audit log (F6 slice b, A7): what admins did, newest first (C24), by event or business when
 * a link brings one. "Show more" is a plain link with catalog's cursor.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const token = event.locals.session.token;
	const filters = auditFiltersOf(event.url);
	const cursor = event.url.searchParams.get('cursor') || undefined;
	const gateway = gatewayFor(event.fetch);
	const more = Boolean(cursor);

	const log = await gateway.audit(token, {
		event: filters.event || undefined,
		business: filters.business || undefined,
		limit: PAGE,
		cursor
	});
	if (!log.ok) {
		if (log.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (log.error.code === 'invalid_cursor') redirect(303, auditHref(filters));
		console.error(`audit unavailable (${log.error.code}, ${log.error.requestId})`);
		return { filters, only: { event: null, business: null }, rows: null, nextCursor: null, more };
	}

	// The businesses' names, in one call, and the filtered event's when no row carries it. Without
	// them the rows still show.
	const items = log.value.items;
	const ids = new Set(items.map((a) => a.target.businessId));
	if (filters.business) ids.add(filters.business);
	const [named, read] = await Promise.all([
		ids.size ? gateway.businessesByIds(token, [...ids]) : null,
		filters.event && !items.length ? gateway.adminEvent(token, filters.event) : null
	]);
	const names = new Map<string, string>();
	if (named?.ok) for (const b of named.value.items) names.set(b.id, b.name);
	else if (named)
		console.error(`business names unavailable (${named.error.code}, ${named.error.requestId})`);

	const rows: AuditRow[] = items.map((a) => ({
		id: a.id,
		at: a.at,
		actor: a.actor.email,
		action: a.action,
		reason: a.reason,
		eventId: a.target.id,
		event: a.target.name,
		businessId: a.target.businessId,
		business: names.get(a.target.businessId) ?? null
	}));
	return {
		filters,
		/** The names of what the filters chose, for the page to say it. */
		only: {
			event: filters.event ? (rows[0]?.event ?? (read?.ok ? read.value.name : null)) : null,
			business: names.get(filters.business) ?? null
		},
		rows,
		nextCursor: log.value.nextCursor,
		more
	};
};
