import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { mockJwt } from '../../../mocks/fixtures.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { cancelEvent, resetCatalog, unpublishEvent } from '../../../mocks/catalog.js';
import { placeHold, releaseHold, resetHolds } from '../../../mocks/holds.js';
import { mockGateway } from '../../../mocks/node.js';
import {
	approvePayment,
	getOrder,
	placeOrderFromHold,
	refundEvent,
	resetOrders,
	settleOrders
} from '../../../mocks/orders.js';
import { background, mixedEvent } from '../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
vi.mock('#lib/server/payments-instance.js', () => ({ paymentsOrigin: 'http://localhost:4179' }));
const { load } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetOrders();
	resetHolds();
	resetCatalog();
	resetAccounts();
});
afterAll(() => mockGateway.close());

const BUYER = 'buyer-b5a';

function anOrder(): string {
	const held = placeHold(
		mixedEvent,
		BUYER,
		`hold-${Math.random()}`,
		{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 2 }] },
		background
	);
	if (held.kind !== 'created') throw new Error(held.kind);
	const placed = placeOrderFromHold(BUYER, `pay-${Math.random()}`, {
		holdId: held.hold.holdId,
		paymentToken: 'tok_ok'
	});
	if (placed.kind !== 'created') throw new Error(placed.kind);
	return placed.order.orderId;
}

type Loaded = {
	order: { seats: string[]; status: string };
	calledOff: { reason: string | null } | null;
	paidLate: boolean;
	payment: { step: string; url?: string; expiresAt?: string } | null;
	event: { slug: string | null; name: string; venue: { name: string; city: string } } | null;
};
const open = async (id: string, query = '') =>
	(await load({
		locals: { session: { token: mockJwt(BUYER, ['buyer'], 900, Date.now()), roles: ['buyer'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(`http://studio.test/orders/${id}${query}`),
		params: { id },
		setHeaders: vi.fn()
	} as never)) as Loaded;

const actor = { id: 'admin-1', email: 'admin@sample.test' };

describe('an order page names its event (F6 decision 7, b5a)', () => {
	it('from the event on sale: its link and the seats’ labels', async () => {
		const page = await open(anOrder());
		expect(page.event).toMatchObject({ slug: mixedEvent.slug, name: mixedEvent.name });
	});

	it('from the order once the event is unpublished: no link, the places by id', async () => {
		const id = anOrder();
		unpublishEvent(mixedEvent.id, actor, 'Off.');
		const page = await open(id);
		expect(page.event).toEqual({
			slug: null,
			name: mixedEvent.name,
			startsAt: mixedEvent.startsAt,
			venue: { name: mixedEvent.venue.name, city: mixedEvent.venue.city }
		});
		expect(page.order.seats).toEqual(['pista']);
	});

	it('without a snapshot (an older order) the order still opens, its event unnamed', async () => {
		const id = anOrder();
		unpublishEvent(mixedEvent.id, actor, 'Off.');
		mockGateway.use(
			http.get(`${GATEWAY}/v1/orders/:id`, ({ params }) =>
				Response.json({ ...getOrder(String(params.id), BUYER), event: null })
			)
		);
		expect((await open(id)).event).toBeNull();
	});

	it('a catalog that fails is a 503, not a page without its event', async () => {
		const id = anOrder();
		mockGateway.use(
			http.get(`${GATEWAY}/v1/events/:id`, () => errorResponse(503, 'unavailable', 'down'))
		);
		await expect(open(id)).rejects.toMatchObject({ status: 503 });
	});
});

describe('an order whose event was cancelled (F6 c6, C25)', () => {
	it('says why from the cancel to the refund, and still links the event', async () => {
		resetOrders({ settleMs: null });
		const id = anOrder();
		settleOrders();
		expect(await open(id)).toMatchObject({ order: { status: 'paid' }, calledOff: null });

		// Before orders hears of it, the event itself says so.
		cancelEvent(mixedEvent.id, actor, 'The artist is ill.');
		expect(await open(id)).toMatchObject({
			order: { status: 'paid' },
			calledOff: { reason: 'The artist is ill.' }
		});

		refundEvent(mixedEvent.id);
		expect((await open(id)).order.status).toBe('refunding');
		settleOrders();
		expect(await open(id)).toMatchObject({
			order: { status: 'refunded' },
			calledOff: { reason: 'The artist is ill.' },
			event: { slug: mixedEvent.slug }
		});
	});
});

describe('an order that waits for its payment (F7 a5, C27)', () => {
	function hosted() {
		const held = placeHold(
			mixedEvent,
			BUYER,
			`hold-${Math.random()}`,
			{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 2 }] },
			background
		);
		if (held.kind !== 'created') throw new Error(held.kind);
		const placed = placeOrderFromHold(BUYER, `pay-${Math.random()}`, {
			holdId: held.hold.holdId,
			checkout: { returnUrl: 'http://studio.test/orders/{orderId}', locale: 'en' }
		});
		if (placed.kind !== 'created') throw new Error(placed.kind);
		return {
			id: placed.order.orderId,
			holdId: held.hold.holdId,
			expiresAt: held.hold.expiresAt
		};
	}
	const answering = (over: object) =>
		mockGateway.use(
			http.get(`${GATEWAY}/v1/orders/:id`, ({ params }) =>
				Response.json({ ...getOrder(String(params.id), BUYER), ...over })
			)
		);

	it('has the way to the page and until when', async () => {
		resetOrders({ settleMs: null });
		const { id, expiresAt } = hosted();
		expect((await open(id)).payment).toEqual({
			step: 'waiting',
			url: expect.stringMatching(/^http:\/\/localhost:4179\/pay\//),
			expiresAt
		});
	});

	it('back from paying it confirms, and says "paid" only when the order does', async () => {
		resetOrders({ settleMs: null });
		const { id } = hosted();
		const page = await open(id, '?payment=done');
		expect(page.payment).toEqual({ step: 'confirming' });
		expect(page.order.status).toBe('awaiting_payment');
	});

	it('without a link yet, or with one to somewhere else, it is still opening', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const { id, expiresAt } = hosted();
		answering({ payment: null });
		expect((await open(id)).payment).toEqual({ step: 'opening' });
		answering({ payment: { url: 'https://evil.example/pay/1', expiresAt } });
		expect((await open(id)).payment).toEqual({ step: 'opening' });
	});

	it('paid after its seats were given back: refunded, and it says that it came late (b4)', async () => {
		resetOrders({ settleMs: null });
		const { id, holdId } = hosted();
		expect(await open(id)).toMatchObject({ paidLate: false });
		const session = getOrder(id, BUYER)!.payment!.url.split('/').at(-1)!;
		releaseHold(holdId, BUYER);
		expect(approvePayment(session)).toBe(true);
		settleOrders();
		expect(await open(id)).toMatchObject({
			order: { status: 'refunded' },
			paidLate: true,
			calledOff: null
		});
	});

	it('offers no payment once the hold ran out, nor on a paid order', async () => {
		const { id } = hosted();
		answering({ holdExpiresAt: '2026-01-01T00:00:00Z' });
		expect((await open(id)).payment).toEqual({ step: 'lapsed' });
		answering({ status: 'paid', payment: null });
		expect((await open(id, '?payment=done')).payment).toBeNull();
	});
});
