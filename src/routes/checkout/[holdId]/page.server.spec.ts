import { http } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GATEWAY, errorResponse } from '../../../mocks/handlers.js';
import { mockJwt } from '../../../mocks/fixtures.js';
import { resetAccounts } from '../../../mocks/accounts.js';
import { placeHold, resetHolds } from '../../../mocks/holds.js';
import { mockGateway } from '../../../mocks/node.js';
import { listOrders, paymentSession, resetOrders } from '../../../mocks/orders.js';
import { background, mixedEvent } from '../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const setting = vi.hoisted(() => ({ origin: 'http://localhost:4179' }));
vi.mock('#lib/server/payments-instance.js', () => ({
	get paymentsOrigin() {
		return setting.origin;
	}
}));
const { actions } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
	resetOrders({ settleMs: 30 });
	setting.origin = 'http://localhost:4179';
});
afterEach(() => {
	mockGateway.resetHandlers();
	resetOrders();
	resetHolds();
	resetAccounts();
	vi.restoreAllMocks();
});
afterAll(() => mockGateway.close());

const BUYER = 'buyer-a5';
const PAGE = '3a1f6c1e-8f0b-4f2e-9d1c-0b6a5e4d3c2b';

function aHold() {
	const held = placeHold(
		mixedEvent,
		BUYER,
		`hold-${Math.random()}`,
		{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 2 }] },
		background
	);
	if (held.kind !== 'created') throw new Error(held.kind);
	return held.hold;
}

type Refused = { status: number; data: { failure: string; attempt?: number } };

/** Submits Pay, and says where it leads or why it stayed. */
async function pay(hold: { holdId: string; totalCents: number }, fields: object = {}) {
	const body = new FormData();
	const form = { expected: hold.totalCents, page: PAGE, attempt: 0, ...fields };
	for (const [name, value] of Object.entries(form)) body.set(name, String(value));
	const url = new URL(`http://localhost:4173/checkout/${hold.holdId}`);
	try {
		return (await actions.pay!({
			request: new Request(url, { method: 'POST', body }),
			locals: { session: { token: mockJwt(BUYER, ['buyer'], 900, Date.now()), userId: BUYER } },
			fetch: globalThis.fetch,
			cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
			url,
			params: { holdId: hold.holdId }
		} as never)) as unknown as Refused;
	} catch (thrown) {
		return thrown as { status: number; location: string };
	}
}
const orderIds = () => listOrders(BUYER, 20, null)!.items.map((o) => o.orderId);

describe('Pay (F7 a5, C27)', () => {
	it('places one order and leaves for its payment page, which knows the way back', async () => {
		const hold = aHold();
		const there = await pay(hold);
		expect(there).toMatchObject({
			status: 303,
			location: expect.stringMatching(/^http:\/\/localhost:4179\/pay\//)
		});
		const [orderId] = orderIds();
		const session = 'location' in there ? there.location.split('/').at(-1)! : '';
		expect(paymentSession(session)).toMatchObject({
			returnUrl: `http://localhost:4173/orders/${orderId}`,
			locale: 'en',
			totalCents: hold.totalCents
		});

		// The same Pay again (a double tap, the browser's Back): the same order, the same page.
		expect(await pay(hold)).toEqual(there);
		expect(orderIds()).toHaveLength(1);
	});

	it('from a fresh page goes to the order that already waits', async () => {
		const hold = aHold();
		await pay(hold);
		const again = await pay(hold, { page: crypto.randomUUID() });
		expect(again).toMatchObject({ status: 303, location: `/orders/${orderIds()[0]}` });
		expect(orderIds()).toHaveLength(1);
	});

	it('never follows a link to another origin: the order takes over', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		setting.origin = 'https://checkout.example';
		const to = await pay(aHold());
		expect(to).toMatchObject({ status: 303, location: `/orders/${orderIds()[0]}` });
	});

	it.each([
		[422, 'amount_too_small', 422, 'too_small'],
		[409, 'hold_expired', 409, 'lapsed'],
		[404, 'hold_not_found', 404, 'gone'],
		[409, 'hold_not_active', 409, 'paid'],
		[409, 'order_in_progress', 409, 'in_progress'], // an older ticketmesh, with no order named
		[429, 'rate_limited', 429, 'busy'],
		[503, 'unavailable', 503, 'unavailable']
	])('a %i %s stays on the page as %i %s', async (status, code, want, failure) => {
		const hold = aHold();
		mockGateway.use(http.post(`${GATEWAY}/v1/orders`, () => errorResponse(status, code, code)));
		expect(await pay(hold)).toMatchObject({ status: want, data: { failure } });
	});

	it('a price that is not a number never reaches the gateway', async () => {
		expect(await pay(aHold(), { expected: 'free' })).toMatchObject({ status: 400 });
		expect(orderIds()).toEqual([]);
	});
});
