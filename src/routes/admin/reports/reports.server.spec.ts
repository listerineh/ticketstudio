import { isHttpError, isRedirect } from '@sveltejs/kit';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { REVENUE_DAYS_MAX } from '#lib/api/schemas.js';
import { createGateway } from '#lib/server/gateway.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { resetCatalog } from '../../../mocks/catalog.js';
import { BUSINESS_ID, mockJwt, sample } from '../../../mocks/fixtures.js';
import { GATEWAY } from '../../../mocks/handlers.js';
import { placeHold, resetHolds } from '../../../mocks/holds.js';
import { mockGateway } from '../../../mocks/node.js';
import { placeOrderFromHold, resetOrders, settleOrders } from '../../../mocks/orders.js';
import { resetReporting } from '../../../mocks/reporting.js';
import { background, mixedEvent } from '../../../mocks/venues.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');
const { GET } = await import('./revenue.csv/+server.js');
const { DAYS_MAX, csvHref, reportQueryOf } = await import('./range.js');
const { revenueCsv, textCell } = await import('./csv.js');
const { today } = await import('./report.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	resetHolds();
	resetOrders();
	resetReporting();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const ADMIN = { id: 'admin-1', email: 'admin@sample.test' };
const adminSession = () => ({
	token: mockJwt(ADMIN.id, ['admin'], 900, Date.now(), { email: ADMIN.email }),
	roles: ['admin']
});
const request = (path: string, session: object | null) => ({
	locals: { session },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test${path}`),
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({}))
});
const caught = (e: unknown) => {
	if (isRedirect(e)) return { redirect: e.location };
	if (isHttpError(e)) return { error: e.status };
	throw e;
};
const open = async (search = '', session: object | null = adminSession()) => {
	try {
		return await load(request(`/admin/reports${search}`, session) as never);
	} catch (e) {
		return caught(e);
	}
};
const download = async (search = '', session: object | null = adminSession()) => {
	try {
		return await GET(request(`/admin/reports/revenue.csv${search}`, session) as never);
	} catch (e) {
		return caught(e);
	}
};

/** One paid ticket in Platea; returns what it cost. */
function sell(): number {
	resetOrders({ settleMs: null });
	const eventId = mixedEvent.id;
	const held = placeHold(mixedEvent, 'b1', 'h1', { eventId, seatIds: ['platea-B-2'] }, background);
	if (held.kind !== 'created') throw new Error(held.kind);
	const placed = placeOrderFromHold('b1', 'o1', {
		holdId: held.hold.holdId,
		paymentToken: 'tok_ok'
	});
	if (!('order' in placed)) throw new Error(placed.kind);
	settleOrders();
	return placed.order.totalCents!;
}
const silent = () => vi.spyOn(console, 'error').mockImplementation(() => {});

describe('the range of a report (d6)', () => {
	const of = (search: string) => reportQueryOf(new URL(`http://x${search}`), '2026-12-22');

	it('is the last 30 days by day unless the URL says otherwise', () => {
		expect(of('/')).toEqual({
			query: { from: '2026-11-23', to: '2026-12-22', by: 'day' },
			problem: null
		});
		expect(of('/?to=2026-03-01&by=business').query).toEqual({
			from: '2026-01-31',
			to: '2026-03-01',
			by: 'business'
		});
		expect(of('/?by=week').query.by).toBe('day');
	});

	it('refuses what is no date, a range backwards and one longer than reporting answers', () => {
		expect(DAYS_MAX).toBe(REVENUE_DAYS_MAX);
		expect(of('/?from=2026-02-30').problem).toBe('date');
		expect(of('/?to=soon').problem).toBe('date');
		expect(of('/?from=2026-12-22&to=2026-12-22').problem).toBeNull();
		expect(of('/?from=2026-12-23&to=2026-12-22').problem).toBe('order');
		expect(of('/?from=2025-12-22&to=2026-12-22').problem).toBeNull(); // 366 days
		expect(of('/?from=2025-12-21&to=2026-12-22').problem).toBe('long');
	});

	it('today is Ecuador’s: 04:59 UTC is still the day before', () => {
		expect(today(new Date('2026-12-22T04:59:59Z'))).toBe('2026-12-21');
		expect(today(new Date('2026-12-22T05:00:00Z'))).toBe('2026-12-22');
	});
});

describe('the console’s Reports (d6, C26 with C20’s names)', () => {
	it('shows a sale on its day, then under its business by name', async () => {
		const cost = sell();
		const amounts = { orders: 1, tickets: 1, paidCents: cost, revenueCents: cost };
		expect(await open()).toMatchObject({
			problem: null,
			report: {
				currencies: [{ currency: 'USD', total: amounts, rows: [{ day: today(), ...amounts }] }]
			}
		});
		expect(await open('?by=business')).toMatchObject({
			report: {
				currencies: [
					{ rows: [{ businessId: BUSINESS_ID, business: sample.business.name, ...amounts }] }
				]
			}
		});
	});

	it('a refund takes it back', async () => {
		const cost = sell();
		await fetch(`${GATEWAY}/v1/admin/events/${mixedEvent.id}/cancel`, {
			method: 'POST',
			headers: {
				authorization: `Bearer ${adminSession().token}`,
				'content-type': 'application/json'
			},
			body: JSON.stringify({ reason: 'The artist is ill.' })
		});
		settleOrders();
		expect(await open()).toMatchObject({
			report: {
				currencies: [{ total: { paidCents: cost, refundedCents: cost, revenueCents: 0 } }]
			}
		});
	});

	it('names that do not load leave the amounts; more than 100 businesses are asked in parts', async () => {
		const ids = Array.from(
			{ length: 101 },
			(_, i) => `b0000000-0000-4000-8000-${String(i).padStart(12, '0')}`
		);
		const amounts = {
			orders: 1,
			tickets: 1,
			paidCents: 100,
			refundedOrders: 0,
			refundedCents: 0,
			revenueCents: 100
		};
		const asked: number[] = [];
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/reports/revenue`, () =>
				HttpResponse.json({
					by: 'business',
					from: '2026-12-01',
					to: '2026-12-22',
					timeZone: 'America/Guayaquil',
					countedSince: null,
					currencies: [
						{
							currency: 'USD',
							total: amounts,
							rows: [...ids, null].map((businessId) => ({ businessId, ...amounts }))
						}
					]
				})
			),
			http.get(`${GATEWAY}/v1/admin/businesses`, ({ request: r }) => {
				asked.push(new URL(r.url).searchParams.get('ids')!.split(',').length);
				return HttpResponse.json({ error: { code: 'internal', message: 'down' } }, { status: 503 });
			})
		);
		silent();
		const page = (await open('?by=business')) as {
			report: { currencies: { rows: { business: string | null }[] }[] };
		};
		expect(asked.sort((a, b) => a - b)).toEqual([1, 100]);
		expect(page.report.currencies[0].rows).toHaveLength(102);
		expect(page.report.currencies[0].rows.every((r) => r.business === null)).toBe(true);
	});

	it('a refused range never asks; a report that fails offers a retry; signed out logs in', async () => {
		const gone = vi.fn(() => new HttpResponse(null, { status: 500 }));
		mockGateway.use(http.get(`${GATEWAY}/v1/admin/reports/revenue`, gone));
		silent();
		expect(await open('?from=2026-12-23&to=2026-12-22')).toMatchObject({
			problem: 'order',
			report: null,
			query: { from: '2026-12-23', to: '2026-12-22' }
		});
		expect(gone).not.toHaveBeenCalled();
		expect(await open()).toMatchObject({ problem: null, report: null });
		expect(await open('?by=business', null)).toEqual({
			redirect: expect.stringContaining(encodeURIComponent('/admin/reports?by=business'))
		});
	});
});

describe('the report as CSV (d6, decision 10)', () => {
	it('is the page’s rows, as a file named after its range', async () => {
		const cost = (sell() / 100).toFixed(2);
		const { query } = reportQueryOf(new URL('http://x/?by=business'), today());
		const res = (await download(new URL(csvHref(query), 'http://x').search)) as Response;
		expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		expect(res.headers.get('content-disposition')).toBe(
			`attachment; filename="revenue-by-business-${query.from}-to-${query.to}.csv"`
		);
		const bytes = new Uint8Array(await res.arrayBuffer());
		expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
		expect(new TextDecoder().decode(bytes)).toBe(
			'business_id,business,currency,orders,tickets,paid,refunded_orders,refunded,revenue\r\n' +
				`${BUSINESS_ID},${sample.business.name},USD,1,1,${cost},0,0.00,${cost}\r\n`
		);
	});

	it('a name cannot run as a formula or break its row; a negative amount stays a number', () => {
		expect(textCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
		for (const start of ['+', '-', '@', '\t']) expect(textCell(`${start}1`)).toBe(`'${start}1`);
		expect(textCell('Ñandú, S.A.')).toBe('"Ñandú, S.A."');
		expect(textCell('Two\nlines')).toBe('"Two\nlines"');
		const row = {
			day: '2026-12-22',
			businessId: null,
			business: null,
			orders: 0,
			tickets: 0,
			paidCents: 0,
			refundedOrders: 1,
			refundedCents: 2050,
			revenueCents: -2050
		};
		const report = {
			countedSince: null,
			currencies: [{ currency: 'USD', total: row, rows: [row] }]
		};
		expect(revenueCsv('day', report)).toContain('2026-12-22,USD,0,0,0.00,1,20.50,-20.50\r\n');
		expect(revenueCsv('business', report)).toContain('\r\n,,USD,0,0,');
	});

	it('is for admins, with a range that can be asked', async () => {
		expect(await download('', null)).toEqual({ error: 401 });
		expect(await download('', { ...adminSession(), roles: ['business'] })).toEqual({ error: 403 });
		expect(await download('?from=2026-12-23&to=2026-12-22')).toEqual({ error: 400 });
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/reports/revenue`, () => new HttpResponse(null, { status: 500 }))
		);
		silent();
		expect(await download()).toEqual({ error: 503 });
	});
});
