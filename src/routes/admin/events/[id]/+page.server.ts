import type { PageServerLoad } from './$types';
import { canCancel, readEvent, readHistory, readRefunds } from './event.server.js';
import { RECENT_MS } from './refunds.js';

/**
 * An event's admin page (F6 slices b and c, A3 to A5): its facts, its business, its history from
 * the audit log, Unpublish while it is on sale and Cancel while it can be; once cancelled, why
 * and how its refunds go. The admin layout already refused anyone else.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const facts = await readEvent(event);
	const [history, refunds] = await Promise.all([
		readHistory(event, facts.id),
		facts.cancellation ? readRefunds(event, facts.id) : null
	]);
	return {
		event: facts,
		history,
		cancellable: canCancel(facts.status, history),
		refunds,
		/** Cancelled moments ago: a payment on its way may still turn up to be refunded. */
		recent:
			facts.cancellation !== null && Date.now() - Date.parse(facts.cancellation.at) < RECENT_MS,
		// Set by each action's redirect, so the page can say it was done.
		unpublished: event.url.searchParams.has('unpublished'),
		cancelled: event.url.searchParams.has('cancelled')
	};
};
