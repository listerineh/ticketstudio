import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { PageServerLoad } from './$types';
import { readEvent, sessionOf } from './event.server.js';

/** One line of the event's history (C24), as the page shows it. */
export type HistoryRow = { id: string; at: string; actor: string; action: string; reason: string };

/** The history shown on the page: the latest admin actions on this event (/admin/audit pages the rest). */
const HISTORY = 50;

/**
 * An event's admin page (F6 slice b, A3 and A4): its facts, its business, its history from the
 * audit log, and Unpublish while it is on sale. The admin layout already refused anyone else.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const facts = await readEvent(event);
	const { token } = sessionOf(event);
	const log = await gatewayFor(event.fetch).audit(token, { event: facts.id, limit: HISTORY });
	if (!log.ok) console.error(`audit unavailable (${log.error.code}, ${log.error.requestId})`);
	const history: HistoryRow[] | null = log.ok
		? log.value.items.map((a) => ({
				id: a.id,
				at: a.at,
				actor: a.actor.email,
				action: a.action,
				reason: a.reason
			}))
		: null;
	return {
		event: facts,
		history,
		// Set by the unpublish action's redirect, so the page can say it was done.
		unpublished: event.url.searchParams.has('unpublished')
	};
};
