import { isHttpError, isRedirect } from '@sveltejs/kit';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { blocksOf } from '#lib/api/layout.js';
import { createGateway } from '#lib/server/gateway.js';
import {
	DRAFT_EVENT_ID,
	cancelEvent,
	resetCatalog,
	unpublishEvent
} from '../../../../../mocks/catalog.js';
import { BUSINESS_ID, QUIET_BUSINESS_ID, mockJwt } from '../../../../../mocks/fixtures.js';
import { GATEWAY } from '../../../../../mocks/handlers.js';
import { placeHold, resetHolds } from '../../../../../mocks/holds.js';
import { mockGateway } from '../../../../../mocks/node.js';
import { placeOrderFromHold, resetOrders, settleOrders } from '../../../../../mocks/orders.js';
import { resetReporting } from '../../../../../mocks/reporting.js';
import { background, mixedEvent } from '../../../../../mocks/venues.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
	resetHolds();
	resetOrders();
	resetReporting();
});
afterAll(() => mockGateway.close());

const member = (business = BUSINESS_ID) =>
	mockJwt('member-1', ['business'], 900, Date.now(), { business_id: business });

const setHeaders = vi.fn();
const open = async (id: string, token: string | null = member()) => {
	try {
		return await load({
			params: { id },
			locals: { session: token ? { token, roles: ['business'] } : null },
			fetch: globalThis.fetch,
			cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
			url: new URL(`http://studio.test/studio/events/${id}/sales`),
			parent: vi.fn(async () => ({})),
			setHeaders
		} as never);
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};
const answer = (body: object, status = 200) =>
	mockGateway.use(
		http.get(`${GATEWAY}/v1/business/events/:id/sales`, () => HttpResponse.json(body, { status }))
	);

/** One paid ticket in Platea. */
function sell() {
	resetOrders({ settleMs: null });
	const eventId = mixedEvent.id;
	const held = placeHold(mixedEvent, 'b1', 'h1', { eventId, seatIds: ['platea-B-2'] }, background);
	if (held.kind !== 'created') throw new Error(held.kind);
	placeOrderFromHold('b1', 'o1', { holdId: held.hold.holdId, paymentToken: 'tok_ok' });
	settleOrders();
}
const platea = blocksOf(mixedEvent.seatMap).find((b) => b.id === 'platea')!;
const admin = { id: 'admin-1', email: 'admin@sample.test' };

describe('an event’s sales in the Studio (d5)', () => {
	it('names each block from the layout, in its order, never cached', async () => {
		sell();
		const page = await open(mixedEvent.id);
		expect(page).toMatchObject({
			event: { id: mixedEvent.id, name: mixedEvent.name },
			missing: null,
			sales: {
				currency: 'USD',
				total: { capacity: mixedEvent.capacity, sold: 1, revenueCents: platea.priceCents },
				refunded: { tickets: 0, amountCents: 0 }
			}
		});
		const { sales } = page as { sales: { blocks: { id: string; name: string; sold: number }[] } };
		expect(sales.blocks.map((b) => [b.id, b.name])).toEqual(
			blocksOf(mixedEvent.seatMap).map((b) => [b.id, b.name])
		);
		expect(sales.blocks.find((b) => b.id === 'platea')!.sold).toBe(1);
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
	});

	it('a block no longer in the layout keeps its row, under its id', async () => {
		answer({
			eventId: mixedEvent.id,
			currency: 'USD',
			countedSince: null,
			blocks: [
				{ id: 'gone', kind: 'standing', priceCents: 100, capacity: 5, sold: 1, revenueCents: 100 }
			],
			total: { capacity: 5, sold: 1, grossCents: 100, discountCents: 0, revenueCents: 100 },
			refunded: { tickets: 0, amountCents: 0 }
		});
		expect(await open(mixedEvent.id)).toMatchObject({
			sales: { blocks: [{ id: 'gone', name: 'gone' }] }
		});
	});

	it('an event taken off sale or cancelled keeps its numbers', async () => {
		sell();
		unpublishEvent(mixedEvent.id, admin, 'Wrong date.');
		expect(await open(mixedEvent.id)).toMatchObject({ sales: { total: { sold: 1 } } });
		cancelEvent(mixedEvent.id, admin, 'The artist is ill.');
		expect(await open(mixedEvent.id)).toMatchObject({ missing: null });
	});

	it('a draft never published goes to its page; another business’s event or a bad id is a 404', async () => {
		expect(await open(DRAFT_EVENT_ID)).toEqual({ redirect: `/studio/events/${DRAFT_EVENT_ID}` });
		expect(await open(mixedEvent.id, member(QUIET_BUSINESS_ID))).toEqual({ error: 404 });
		expect(await open('not-a-uuid')).toEqual({ error: 404 });
	});

	it('signed out goes to the login and comes back', async () => {
		expect(await open(mixedEvent.id, null)).toEqual({
			redirect: expect.stringContaining(encodeURIComponent(`/studio/events/${mixedEvent.id}/sales`))
		});
	});

	it('a published event reporting has not read says so; numbers that fail offer a retry', async () => {
		answer({ error: { code: 'not_found', message: 'no such event' } }, 404);
		expect(await open(mixedEvent.id)).toMatchObject({ sales: null, missing: 'not_counted' });
		answer({ error: { code: 'internal', message: 'down' } }, 503);
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await open(mixedEvent.id)).toMatchObject({ sales: null, missing: 'unavailable' });
		errors.mockRestore();
	});
});
