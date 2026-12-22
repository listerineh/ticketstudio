import { fail, redirect } from '@sveltejs/kit';
import { type ReportProblem, RetryInput } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import { UUID } from '../events/filters.js';
import { eventNames } from '../names.server.js';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { type RetryFailure, problemsHref } from './retry.js';

/** A problem with its event's name, null when it has none or it did not load. */
export type ProblemRow = ReportProblem & { event: string | null };

/** Problems a page: each has its details and its form, and each event's name is a call. */
const PAGE = 20;

const session = (event: RequestEvent | Parameters<PageServerLoad>[0]) => {
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	return { token: event.locals.session.token, here };
};

/**
 * Problems (F6 slice d, A9): the refunds that did not finish and the messages a service gave up
 * on, newest first, and the payments refused in the last 7 days as counts (C26, decision 7).
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const { token, here } = session(event);
	const cursor = event.url.searchParams.get('cursor') ?? '';
	const retried = event.url.searchParams.has('retried');
	const gateway = gatewayFor(event.fetch);
	const page = await gateway.problems(token, { limit: PAGE, cursor: cursor || undefined });
	if (!page.ok) {
		if (page.error.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (page.error.code === 'invalid_cursor') redirect(303, problemsHref());
		console.error(`problems unavailable (${page.error.code}, ${page.error.requestId})`);
		return { problems: null, failedPayments: null, nextCursor: null, cursor, retried };
	}
	const { items, failedPayments, nextCursor } = page.value;
	const names = await eventNames(
		gateway,
		token,
		items.map((p) => p.eventId)
	);
	const problems: ProblemRow[] = items.map((p) => ({
		...p,
		event: names.get(p.eventId ?? '') ?? null
	}));
	return { problems, failedPayments, nextCursor, cursor, retried };
};

export const actions: Actions = {
	/**
	 * Sends a dead letter again, once, with a reason that `reporting` keeps in its audit rows
	 * (decision 8). Every service applies a message once, so what was already done is not repeated.
	 */
	retry: async (event) => {
		const { token, here } = session(event);
		const form = await event.request.formData();
		const id = form.get('id')?.toString() ?? '';
		const reason = form.get('reason')?.toString() ?? '';
		if (!UUID.test(id)) return fail(404, { failure: 'gone' } satisfies RetryFailure);
		const parsed = RetryInput.safeParse({ reason });
		if (!parsed.success)
			return fail(400, { failure: 'invalid', id, reason } satisfies RetryFailure);
		const done = await gatewayFor(event.fetch).retryProblem(token, id, parsed.data);
		if (done.ok) redirect(303, `${problemsHref()}?retried`);
		const e = done.error;
		if (e.kind === 'unauthorized')
			sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		if (e.code === 'already_retried')
			return fail(409, { failure: 'already_retried' } satisfies RetryFailure);
		if (e.kind === 'not_found' || e.code === 'not_retryable')
			return fail(404, { failure: 'gone' } satisfies RetryFailure);
		console.error(`message not retried (${e.code}, ${e.requestId})`);
		return fail(503, { failure: 'unavailable', id, reason } satisfies RetryFailure);
	}
};
