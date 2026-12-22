import { error } from '@sveltejs/kit';
import { revenueCsv } from '../csv.js';
import { reportQueryOf } from '../range.js';
import { readRevenue, today } from '../report.server.js';
import type { RequestHandler } from './$types';

/**
 * The revenue report as a CSV file (F6 slice d, decision 10): the page's rows for the same range.
 * The admin layout does not cover an endpoint, so it checks the role itself.
 */
export const GET: RequestHandler = async (event) => {
	const { session } = event.locals;
	if (!session) error(401, 'unauthorized');
	if (!session.roles.includes('admin')) error(403, 'forbidden');
	const { query, problem } = reportQueryOf(event.url, today());
	if (problem) error(400, 'invalid_range');
	const report = await readRevenue(event, session.token, query);
	if (!report.ok) error(report.unauthorized ? 401 : 503, 'unavailable');
	const name = `revenue-by-${query.by}-${query.from}-to-${query.to}.csv`;
	return new Response(revenueCsv(query.by, report.value), {
		headers: {
			'content-type': 'text/csv; charset=utf-8',
			'content-disposition': `attachment; filename="${name}"`,
			'cache-control': 'private, no-store'
		}
	});
};
