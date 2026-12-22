import type { ReportQuery } from './range.js';
import type { Revenue } from './report.server.js';

/**
 * A cell of someone's own words (a business's name). A spreadsheet runs one that starts with
 * = + - @, a tab or a return as a formula, so a quote goes before it (OWASP, CSV injection).
 */
export function textCell(text: string): string {
	const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
	return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
const amount = (cents: number) => (cents / 100).toFixed(2);

/**
 * The report's rows as CSV (RFC 4180), one currency after another and without the totals, so a
 * column adds up to them. The names of the columns do not follow the page's language: a sheet
 * built on them keeps working. The BOM tells Excel the file is UTF-8.
 */
export function revenueCsv(by: ReportQuery['by'], report: Revenue): string {
	const first = by === 'day' ? ['day'] : ['business_id', 'business'];
	const lines = [
		[
			...first,
			'currency',
			'orders',
			'tickets',
			'paid',
			'refunded_orders',
			'refunded',
			'revenue'
		].join(',')
	];
	for (const { currency, rows } of report.currencies)
		for (const r of rows)
			lines.push(
				[
					...(by === 'day' ? [r.day] : [r.businessId ?? '', textCell(r.business ?? '')]),
					currency,
					r.orders,
					r.tickets,
					amount(r.paidCents),
					r.refundedOrders,
					amount(r.refundedCents),
					amount(r.revenueCents)
				].join(',')
			);
	return `\uFEFF${lines.join('\r\n')}\r\n`;
}
