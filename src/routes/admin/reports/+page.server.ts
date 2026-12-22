import { redirect } from '@sveltejs/kit';
import { localizeHref } from '#lib/paraglide/runtime.js';
import { loginRedirect, sessionRejected } from '#lib/server/session.js';
import type { PageServerLoad } from './$types';
import { PRESETS, firstOf, reportQueryOf } from './range.js';
import { readRevenue, today } from './report.server.js';

/**
 * Reports (F6 slice d, A8): what buyers paid minus what was refunded (C26), by day or by business,
 * over the days the URL asks for. A range that cannot be asked is said on the form, with what was
 * typed. Read on each load and never cached.
 */
export const load: PageServerLoad = async (event) => {
	event.setHeaders({ 'cache-control': 'private, no-store' });
	await event.parent();
	const here = event.url.pathname + event.url.search;
	if (!event.locals.session) redirect(303, loginRedirect(localizeHref('/auth/login'), here));
	const to = today();
	const { query, problem } = reportQueryOf(event.url, to);
	const base = {
		query,
		problem,
		presets: PRESETS.map((days) => ({ days, from: firstOf(to, days), to }))
	};
	if (problem) return { ...base, report: null };
	const report = await readRevenue(event, event.locals.session.token, query);
	if (!report.ok) {
		if (report.unauthorized) sessionRejected(event.cookies, localizeHref('/auth/login'), here);
		return { ...base, report: null };
	}
	return { ...base, report: report.value };
};
