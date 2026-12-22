// The revenue report's range and URLs, shared by the loader, the CSV and the page (which cannot
// import +page.server). In the URL, so all of it works without JavaScript. Days are written
// YYYY-MM-DD and are Ecuador's, as reporting counts them.
import type { RevenueBy } from '#lib/api/schemas.js';
import { localizeHref } from '#lib/paraglide/runtime.js';

export type ReportQuery = { from: string; to: string; by: RevenueBy };
/** Why a range is refused, before asking the gateway: a date that is none, its order, its length. */
export type RangeProblem = 'date' | 'order' | 'long';

/** C26's REVENUE_DAYS_MAX (a spec pins them equal; importing it would bring zod to the page). */
export const DAYS_MAX = 366;
/** The ranges one click away, ending today; the middle one is what the page opens on. */
export const PRESETS = [7, 30, 90] as const;
const DEFAULT_DAYS = 30;

const DAY_MS = 24 * 3600_000;
const isDay = (s: string) =>
	/^\d{4}-\d{2}-\d{2}$/.test(s) &&
	!Number.isNaN(Date.parse(s)) &&
	new Date(s).toISOString().startsWith(s);
const addDays = (day: string, n: number) =>
	new Date(Date.parse(day) + n * DAY_MS).toISOString().slice(0, 10);

/** The first day of the `days` that end on `to`, both included. */
export const firstOf = (to: string, days: number) => addDays(to, 1 - days);

/** What the URL asks for: a missing end is `today`, a missing start 30 days up to the end. */
export function reportQueryOf(
	url: URL,
	today: string
): { query: ReportQuery; problem: RangeProblem | null } {
	const get = (key: string) => url.searchParams.get(key)?.trim() ?? '';
	const to = get('to') || today;
	const from = get('from') || (isDay(to) ? firstOf(to, DEFAULT_DAYS) : '');
	const by: RevenueBy = get('by') === 'business' ? 'business' : 'day';
	const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1;
	const problem =
		!isDay(from) || !isDay(to) ? 'date' : days < 1 ? 'order' : days > DAYS_MAX ? 'long' : null;
	return { query: { from, to, by }, problem };
}

const search = ({ from, to, by }: ReportQuery) => `?${new URLSearchParams({ from, to, by })}`;
export const reportHref = (q: ReportQuery) => localizeHref('/admin/reports') + search(q);
export const csvHref = (q: ReportQuery) => localizeHref('/admin/reports/revenue.csv') + search(q);
