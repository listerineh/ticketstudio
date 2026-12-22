// What both the event's admin page and its unpublish page read: the event (C21 by id) and the name
// of its business (C20's ids). A failed name only leaves it unnamed; a failed event is a 503.
import { error, redirect } from '@sveltejs/kit';
import type { EventStatus } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { UUID } from '../filters.js';
import type { RefundCounts } from './refunds.js';

/** One event as its admin page shows it. */
export type AdminEventFacts = {
	id: string;
	slug: string;
	name: string;
	status: EventStatus;
	startsAt: string;
	venue: { name: string; city: string } | null;
	capacity: number;
	businessId: string;
	business: string | null;
	updatedAt: string;
	/** Only a cancelled event has one (C23). */
	cancellation: { at: string; reason: string } | null;
};

/** One line of the event's history (C24), as the page shows it. */
export type HistoryRow = { id: string; at: string; actor: string; action: string; reason: string };

/** The history shown on the page: the latest admin actions on this event (/admin/audit pages the rest). */
const HISTORY = 50;

type Ctx = {
	params: { id: string };
	locals: App.Locals;
	url: URL;
	fetch: typeof fetch;
	cookies: import('@sveltejs/kit').Cookies;
};

/** The admin's token, or to log in and back here. */
export function sessionOf(event: Pick<Ctx, 'locals' | 'url'>) {
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	return { token: event.locals.session.token, here };
}

export async function readEvent(event: Ctx): Promise<AdminEventFacts> {
	const { token, here } = sessionOf(event);
	const id = event.params.id;
	if (!UUID.test(id)) error(404, 'not_found');
	const gateway = gatewayFor(event.fetch);
	const read = await gateway.adminEvent(token, id);
	if (!read.ok) {
		if (read.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (read.error.kind === 'not_found') error(404, 'not_found');
		console.error(`admin event unavailable (${read.error.code}, ${read.error.requestId})`);
		error(503, 'unavailable');
	}
	const e = read.value;
	const named = await gateway.businessesByIds(token, [e.businessId]);
	if (!named.ok)
		console.error(`business name unavailable (${named.error.code}, ${named.error.requestId})`);
	return {
		id: e.id,
		slug: e.slug,
		name: e.name,
		status: e.status,
		startsAt: e.startsAt,
		venue: e.venue ? { name: e.venue.name, city: e.venue.city } : null,
		capacity: e.capacity,
		businessId: e.businessId,
		business: named.ok ? (named.value.items[0]?.name ?? null) : null,
		updatedAt: e.updatedAt,
		cancellation: e.cancellation ?? null
	};
}

/** What admins did to the event, newest first; null when the audit log cannot be read. */
export async function readHistory(event: Ctx, id: string): Promise<HistoryRow[] | null> {
	const { token } = sessionOf(event);
	const log = await gatewayFor(event.fetch).audit(token, { event: id, limit: HISTORY });
	if (!log.ok) {
		console.error(`audit unavailable (${log.error.code}, ${log.error.requestId})`);
		return null;
	}
	return log.value.items.map((a) => ({
		id: a.id,
		at: a.at,
		actor: a.actor.email,
		action: a.action,
		reason: a.reason
	}));
}

/**
 * Whether Cancel is offered (C23): an event on sale, or a draft that once was, which may have paid
 * orders. Without the history a draft is offered it too; catalog refuses one never on sale.
 */
export const canCancel = (status: EventStatus, history: HistoryRow[] | null) =>
	status === 'published' ||
	(status === 'draft' &&
		(history === null || history.some((h) => h.action === 'event.unpublished')));

/** The event's paid orders and how many are refunded (C23); null when orders cannot say. */
export async function readRefunds(
	event: Pick<Ctx, 'locals' | 'url' | 'fetch'>,
	id: string
): Promise<RefundCounts | null> {
	const { token } = sessionOf(event);
	const read = await gatewayFor(event.fetch).eventRefunds(token, id);
	if (!read.ok) {
		console.error(`refunds unavailable (${read.error.code}, ${read.error.requestId})`);
		return null;
	}
	return { orders: read.value.orders, refunded: read.value.refunded };
}
