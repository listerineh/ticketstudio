import type { RequestEvent } from '@sveltejs/kit';
import { REPORT_TIME_ZONE, type RevenueReport } from '#lib/api/schemas.js';
import { gatewayFor } from '#lib/server/gateway-instance.js';
import type { ReportQuery } from './range.js';

type Amounts = RevenueReport['currencies'][number]['total'];
/** A day, or a business with its name (null when unknown), and its amounts. */
export type RevenueRow = Amounts & {
	day: string | null;
	businessId: string | null;
	business: string | null;
};
export type Revenue = {
	countedSince: string | null;
	currencies: { currency: string; total: Amounts; rows: RevenueRow[] }[];
};

/** C20's `ids` takes this many at a time. */
const NAMES_A_CALL = 100;

/** Today in Ecuador, as YYYY-MM-DD. */
export const today = (now = new Date()) =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone: REPORT_TIME_ZONE,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);

/**
 * Revenue (C26) with the businesses' names, which reporting does not have (C20), for the page and
 * its CSV. Names that do not load leave their rows without one: the amounts still show.
 */
export async function readRevenue(
	event: Pick<RequestEvent, 'fetch'>,
	token: string,
	query: ReportQuery
): Promise<{ ok: true; value: Revenue } | { ok: false; unauthorized: boolean }> {
	const gateway = gatewayFor(event.fetch);
	const report = await gateway.revenue(token, query);
	if (!report.ok) {
		const { kind, code, requestId } = report.error;
		console.error(`revenue unavailable (${code}, ${requestId})`);
		return { ok: false, unauthorized: kind === 'unauthorized' };
	}
	const r = report.value;
	const names = new Map<string, string>();
	if (r.by === 'business') {
		const ids = [
			...new Set(r.currencies.flatMap((c) => c.rows.flatMap((row) => row.businessId ?? [])))
		];
		const calls = [];
		for (let i = 0; i < ids.length; i += NAMES_A_CALL)
			calls.push(gateway.businessesByIds(token, ids.slice(i, i + NAMES_A_CALL)));
		for (const page of await Promise.all(calls)) {
			if (page.ok) for (const b of page.value.items) names.set(b.id, b.name);
			else
				console.error(`business names unavailable (${page.error.code}, ${page.error.requestId})`);
		}
	}
	const currencies =
		r.by === 'day'
			? r.currencies.map((c) => ({
					...c,
					rows: c.rows.map((row) => ({ ...row, businessId: null, business: null }))
				}))
			: r.currencies.map((c) => ({
					...c,
					rows: c.rows.map((row) => ({
						...row,
						day: null,
						business: names.get(row.businessId ?? '') ?? null
					}))
				}));
	return { ok: true, value: { countedSince: r.countedSince, currencies } };
}
