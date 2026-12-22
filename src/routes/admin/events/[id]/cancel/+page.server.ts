import { error, fail, redirect } from '@sveltejs/kit';
import { CancelInput } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { sessionRejected } from '#lib/server/session.js';
import type { Actions, PageServerLoad } from './$types';
import { canCancel, readEvent, readHistory, readRefunds, sessionOf } from '../event.server.js';
import { type CancelFailure, sameName } from './reason.js';

/**
 * Cancel on its own page (F6 slice c, decision 9), with and without JavaScript: how many paid
 * orders will be refunded, the reason and the event's name typed in. An event that cannot be
 * cancelled, or already is, goes back to its page.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const facts = await readEvent(event);
	const back = localizeHref(`/admin/events/${facts.id}`);
	if (facts.status === 'cancelled') redirect(303, back);
	if (facts.status === 'draft' && !canCancel('draft', await readHistory(event, facts.id)))
		redirect(303, back);
	const refunds = await readRefunds(event, facts.id);
	return { event: facts, orders: refunds?.orders ?? null };
};

export const actions: Actions = {
	/**
	 * C23: cancelled for good. The name is checked here, against the event as it is now, so the
	 * check holds without JavaScript too. The event's page then follows the refunds.
	 */
	default: async (event) => {
		const { token, here } = sessionOf(event);
		const id = event.params.id;
		const form = await event.request.formData();
		const typed = {
			reason: form.get('reason')?.toString() ?? '',
			name: form.get('name')?.toString() ?? ''
		};
		const refuse = (
			status: number,
			failure: CancelFailure['failure'],
			fields: CancelFailure['fields'] = []
		) => fail(status, { failure, fields, ...typed } satisfies CancelFailure);

		const facts = await readEvent(event);
		const parsed = CancelInput.safeParse({ reason: typed.reason });
		const fields: CancelFailure['fields'] = [];
		if (!parsed.success) fields.push('reason');
		if (!sameName(typed.name, facts.name)) fields.push('name');
		if (!parsed.success || fields.length > 0) return refuse(400, 'invalid', fields);

		const done = await gatewayFor(event.fetch).cancelEvent(token, id, parsed.data);
		if (done.ok) redirect(303, `${localizeHref(`/admin/events/${id}`)}?cancelled`);
		const e = done.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (e.kind === 'not_found') error(404, 'not_found');
		if (e.code === 'event_not_cancellable') return refuse(409, 'not_cancellable');
		if (e.kind === 'invalid') return refuse(400, 'invalid', ['reason']);
		console.error(`event not cancelled (${e.code}, ${e.requestId})`);
		return refuse(503, 'unavailable');
	}
};
