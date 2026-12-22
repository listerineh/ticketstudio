import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { mockJwt } from '../../../mocks/fixtures.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { cancelEvent, resetCatalog, unpublishEvent } from '../../../mocks/catalog.js';
import { placeHold, resetHolds } from '../../../mocks/holds.js';
import { mockGateway } from '../../../mocks/node.js';
import {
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
	event: { slug: string | null; name: string; venue: { name: string; city: string } } | null;
};
const open = async (id: string) =>
	(await load({
		locals: { session: { token: mockJwt(BUYER, ['buyer'], 900, Date.now()), roles: ['buyer'] } },
		fetch: globalThis.fetch,
		cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
		url: new URL(`http://studio.test/orders/${id}`),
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
