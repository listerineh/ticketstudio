import { http } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAccounts } from '../../../../../mocks/accounts.js';
import { DRAFT_EVENT_ID, adminEvent, resetCatalog } from '../../../../../mocks/catalog.js';
import { mockJwt } from '../../../../../mocks/fixtures.js';
import { GATEWAY, errorResponse } from '../../../../../mocks/handlers.js';
import { placeHold, resetHolds } from '../../../../../mocks/holds.js';
import { mockGateway } from '../../../../../mocks/node.js';
import { placeOrderFromHold, resetOrders, settleOrders } from '../../../../../mocks/orders.js';
import { background, mixedEvent } from '../../../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const eventPage = await import('../+page.server.js');
const unpublishPage = await import('../unpublish/+page.server.js');
const cancelPage = await import('./+page.server.js');
const refunds = await import('../refunds/+server.js');
const { sameName } = await import('./reason.js');
const { allRefunded } = await import('../refunds.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => resetOrders({ settleMs: null }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetAccounts();
	resetCatalog();
	resetHolds();
	resetOrders();
	vi.restoreAllMocks();
	vi.useRealTimers();
});
afterAll(() => mockGateway.close());

const sessionFor = (role: string) => ({
	token: mockJwt(`${role}-1`, [role], 900, Date.now(), { email: 'admin@sample.test' }),
	roles: [role]
});
const base = (id: string, path = '', session: unknown = sessionFor('admin')) => ({
	locals: { session },
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test/admin/events/${id}${path}`),
	params: { id },
	setHeaders: vi.fn(),
	parent: vi.fn(async () => ({}))
});
const thrown = async (run: () => unknown) => {
	try {
		await run();
	} catch (e) {
		return e as { status: number; location?: string };
	}
	throw new Error('expected it to throw');
};

type EventPage = {
	event: { status: string; cancellation: { at: string; reason: string } | null };
	history: { action: string; reason: string }[] | null;
	cancellable: boolean;
	refunds: { orders: number; refunded: number } | null;
	recent: boolean;
	cancelled: boolean;
};
const open = async (id: string, search = '') =>
	(await eventPage.load(base(id, search) as never)) as EventPage;
const openCancel = async (id: string) =>
	(await cancelPage.load(base(id, '/cancel') as never)) as { orders: number | null };
const submit = (
	page: { actions: { default: (e: never) => unknown } },
	id: string,
	path: string,
	fields: Record<string, string>
) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return page.actions.default({
		...base(id, path),
		request: new Request(`http://studio.test/admin/events/${id}${path}`, { method: 'POST', body })
	} as never);
};
const cancel = (id: string, reason: string, name: string) =>
	submit(cancelPage as never, id, '/cancel', { reason, name });
const unpublish = (id: string) =>
	thrown(() => submit(unpublishPage as never, id, '/unpublish', { reason: 'Off for now.' }));

function paidOrder(buyer: string) {
	const placed = placeHold(
		mixedEvent,
		buyer,
		`hold-${buyer}`,
		{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 1 }] },
		background
	);
	if (placed.kind !== 'created') throw new Error(placed.kind);
	const order = placeOrderFromHold(buyer, `pay-${buyer}`, {
		holdId: placed.hold.holdId,
		paymentToken: 'tok_ok'
	});
	if (order.kind !== 'created') throw new Error(order.kind);
	settleOrders();
}

const ID = mixedEvent.id;
const REASON = 'The artist is ill.';

describe('the cancel page (F6 c5, C23)', () => {
	it('says how many paid orders go back, or that it could not count them', async () => {
		paidOrder('buyer-1');
		paidOrder('buyer-2');
		expect((await openCancel(ID)).orders).toBe(2);

		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/events/:id/refunds`, () =>
				errorResponse(503, 'unavailable', 'down')
			)
		);
		expect((await openCancel(ID)).orders).toBeNull();
	});

	it('is for an event on sale or once on sale; any other goes back to its page', async () => {
		expect((await open(ID)).cancellable).toBe(true);
		expect((await open(DRAFT_EVENT_ID)).cancellable).toBe(false);
		expect(await thrown(() => openCancel(DRAFT_EVENT_ID))).toMatchObject({
			status: 303,
			location: `/admin/events/${DRAFT_EVENT_ID}`
		});

		await unpublish(ID);
		expect(await open(ID)).toMatchObject({ event: { status: 'draft' }, cancellable: true });
		expect((await openCancel(ID)).orders).toBe(0);

		await thrown(() => cancel(ID, REASON, mixedEvent.name));
		expect((await open(ID)).cancellable).toBe(false);
		expect(await thrown(() => openCancel(ID))).toMatchObject({
			status: 303,
			location: `/admin/events/${ID}`
		});
	});

	it('names every wrong field at once, keeps what was typed and cancels nothing', async () => {
		expect(await cancel(ID, '   ', 'Another event')).toMatchObject({
			status: 400,
			data: {
				failure: 'invalid',
				fields: ['reason', 'name'],
				reason: '   ',
				name: 'Another event'
			}
		});
		expect(await cancel(ID, REASON, '')).toMatchObject({ data: { fields: ['name'] } });
		expect(await cancel(ID, 'x'.repeat(501), mixedEvent.name)).toMatchObject({
			data: { fields: ['reason'] }
		});
		expect(adminEvent(ID)?.status).toBe('published');
	});

	it('takes the name as the page shows it: outer and doubled spaces, composed accents', () => {
		expect(sameName('  Música  en vivo ', 'Música en vivo')).toBe(true);
		expect(sameName('Mu\u0301sica', 'M\u00fasica')).toBe(true);
		expect(sameName('musica', 'Música')).toBe(false);
		expect(sameName('', 'Música')).toBe(false);
	});

	it('says when catalog refuses, and when it cannot be reached', async () => {
		const draft = adminEvent(DRAFT_EVENT_ID)!;
		expect(await cancel(DRAFT_EVENT_ID, REASON, draft.name)).toMatchObject({
			status: 409,
			data: { failure: 'not_cancellable', reason: REASON, name: draft.name }
		});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.post(`${GATEWAY}/v1/admin/events/:id/cancel`, () =>
				errorResponse(503, 'unavailable', 'down')
			)
		);
		expect(await cancel(ID, REASON, mixedEvent.name)).toMatchObject({
			status: 503,
			data: { failure: 'unavailable', fields: [] }
		});
	});
});

describe('a cancelled event’s console page (F6 c5)', () => {
	it('says why, shows the row and counts the refunds', async () => {
		paidOrder('buyer-1');
		expect(await thrown(() => cancel(ID, ` ${REASON} `, ` ${mixedEvent.name} `))).toMatchObject({
			status: 303,
			location: `/admin/events/${ID}?cancelled`
		});
		const page = await open(ID, '?cancelled');
		expect(page).toMatchObject({
			event: { status: 'cancelled', cancellation: { reason: REASON } },
			history: [{ action: 'event.cancelled', reason: REASON }],
			refunds: { orders: 1, refunded: 0 },
			recent: true,
			cancelled: true
		});
		expect(allRefunded(page.refunds)).toBe(false);

		settleOrders();
		const res = await refunds.GET(base(ID, '/refunds') as never);
		expect(res.headers.get('cache-control')).toBe('private, no-store');
		const counts = await res.json();
		expect(counts).toEqual({ orders: 1, refunded: 1 });
		expect(allRefunded(counts)).toBe(true);

		vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });
		expect((await open(ID)).recent).toBe(false);
	});

	it('still opens when orders cannot count', async () => {
		await thrown(() => cancel(ID, REASON, mixedEvent.name));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		mockGateway.use(
			http.get(`${GATEWAY}/v1/admin/events/:id/refunds`, () =>
				errorResponse(503, 'unavailable', 'down')
			)
		);
		expect((await open(ID)).refunds).toBeNull();
		expect(allRefunded(null)).toBe(false);
		expect((await thrown(() => refunds.GET(base(ID) as never))).status).toBe(503);
	});

	it('answers the counts to admins only', async () => {
		const status = async (id: string, session: unknown) =>
			(await thrown(() => refunds.GET(base(id, '/refunds', session) as never))).status;
		expect(await status(ID, null)).toBe(401);
		expect(await status(ID, sessionFor('buyer'))).toBe(403);
		expect(await status('nope', sessionFor('admin'))).toBe(404);
	});
});
