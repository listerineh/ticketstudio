import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { eventNames } from '../names.server.js';
import type { PageServerLoad } from './$types';
import { auditFiltersOf, auditHref } from './filters.js';

/**
 * One row of any of the three lists (C24). An event's name is the one it had then; the business of
 * an event is C20's and the event of a retry is C21's, null when they do not load.
 */
export type AuditRow = {
	id: string;
	at: string;
	actor: string;
	action: string;
	/** Creating a business asks for none. */
	reason: string | null;
	/** What was sent again, and to which service. */
	message: string | null;
	eventId: string | null;
	event: string | null;
	businessId: string | null;
	business: string | null;
};

/** Rows a page: a screenful or two, each with its reason. */
const PAGE = 20;

/**
 * The audit log (F6 slices b and d, A7): what admins did, newest first (C24), from the service
 * that keeps each list. Events filter by event or business when a link brings one. "Show more" is
 * a plain link with the service's cursor.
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
	const nobody = { event: null as string | null, business: null as string | null };

	const read = {
		events: async () => {
			const log = await gateway.audit(token, {
				event: filters.event || undefined,
				business: filters.business || undefined,
				limit: PAGE,
				cursor
			});
			if (!log.ok) return log;
			// The businesses' names, in one call, and the filtered event's when no row carries it.
			// Without them the rows still show.
			const items = log.value.items;
			const ids = new Set(items.map((a) => a.target.businessId));
			if (filters.business) ids.add(filters.business);
			const [named, found] = await Promise.all([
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
				message: null,
				eventId: a.target.id,
				event: a.target.name,
				businessId: a.target.businessId,
				business: names.get(a.target.businessId) ?? null
			}));
			/** The names of what the filters chose, for the page to say it. */
			const only = {
				event: filters.event ? (rows[0]?.event ?? (found?.ok ? found.value.name : null)) : null,
				business: names.get(filters.business) ?? null
			};
			return { ok: true as const, rows, only, nextCursor: log.value.nextCursor };
		},
		businesses: async () => {
			const log = await gateway.auditBusinesses(token, { limit: PAGE, cursor });
			if (!log.ok) return log;
			const rows: AuditRow[] = log.value.items.map((a) => ({
				id: a.id,
				at: a.at,
				actor: a.actor.email,
				action: a.action,
				reason: null,
				message: null,
				eventId: null,
				event: null,
				businessId: a.target.id,
				business: a.target.name
			}));
			return { ok: true as const, rows, only: nobody, nextCursor: log.value.nextCursor };
		},
		retries: async () => {
			const log = await gateway.auditRetries(token, { limit: PAGE, cursor });
			if (!log.ok) return log;
			const items = log.value.items;
			const names = await eventNames(
				gateway,
				token,
				items.map((a) => a.target.eventId)
			);
			const rows: AuditRow[] = items.map((a) => ({
				id: a.id,
				at: a.at,
				actor: a.actor.email,
				action: a.action,
				reason: a.reason,
				message: `${a.target.subject} → ${a.target.consumer}`,
				eventId: a.target.eventId,
				event: names.get(a.target.eventId ?? '') ?? null,
				businessId: null,
				business: null
			}));
			return { ok: true as const, rows, only: nobody, nextCursor: log.value.nextCursor };
		}
	}[filters.list];

	const log = await read();
	if (!log.ok) {
		if (log.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (log.error.code === 'invalid_cursor') redirect(303, auditHref(filters));
		console.error(`audit unavailable (${log.error.code}, ${log.error.requestId})`);
		return { filters, only: nobody, rows: null, nextCursor: null, more };
	}
	return { filters, only: log.only, rows: log.rows, nextCursor: log.nextCursor, more };
};
