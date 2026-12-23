import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAccounts } from '../../../mocks/accounts.js';
import { cancelEvent, resetCatalog, unpublishEvent } from '../../../mocks/catalog.js';
import { mockJwt } from '../../../mocks/fixtures.js';
import { GATEWAY } from '../../../mocks/handlers.js';
import { placeHold, releaseEventHolds, resetHolds } from '../../../mocks/holds.js';
import { mockGateway } from '../../../mocks/node.js';
import {
	listOrders,
	placeOrderFromHold,
	refundEvent,
	resetOrders,
	settleOrders
} from '../../../mocks/orders.js';
import { background, mixedEvent } from '../../../mocks/venues.js';
import { createGateway } from '#lib/server/gateway.js';

// What a buyer meets once an event is cancelled (F6 c6, C23 and C25): its page, a section's pick,
// checkout and My tickets.
vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
vi.mock('#lib/server/notifier-instance.js', () => ({ notifierOriginFor: () => null }));
vi.mock('#lib/server/payments-instance.js', () => ({ paymentsOrigin: 'http://localhost:4179' }));
vi.mock('$app/env/private', () => ({ ORDERS_PAGE_SIZE: 20 }));
const layout = await import('./+layout.server.js');
const section = await import('./[section]/+page.server.js');
const checkout = await import('../../checkout/[holdId]/+page.server.js');
const tickets = await import('../../orders/+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => resetOrders({ settleMs: null }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetOrders();
	resetHolds();
	resetCatalog();
	resetAccounts();
});
afterAll(() => mockGateway.close());

const BUYER = 'buyer-c6';
const REASON = 'The artist is ill.';
const actor = { id: 'admin-1', email: 'admin@sample.test' };
const slug = mixedEvent.slug;
const base = (path: string, params: Record<string, string>) => ({
	locals: {
		session: {
			token: mockJwt(BUYER, ['buyer'], 900, Date.now()),
			userId: BUYER,
			roles: ['buyer']
		}
	},
	fetch: globalThis.fetch,
	cookies: { delete: vi.fn(), set: vi.fn(), get: vi.fn() },
	url: new URL(`http://studio.test${path}`),
	params,
	setHeaders: vi.fn()
});
const posted = (path: string, params: Record<string, string>, fields: Record<string, string>) => {
	const body = new FormData();
	for (const [k, v] of Object.entries(fields)) body.set(k, v);
	return {
		...base(path, params),
		request: new Request(`http://studio.test${path}`, { method: 'POST', body })
	};
};
const thrown = async (run: () => unknown) => {
	try {
		await run();
	} catch (e) {
		return e as { status: number; location?: string };
	}
	throw new Error('expected it to throw');
};
type EventPage = {
	event: { slug: string };
	cancelled: { title: string; reason: string } | null;
	hold: unknown;
	ogImage?: unknown;
};
const openEvent = async () =>
	(await layout.load(base(`/events/${slug}`, { slug }) as never)) as EventPage;

function hold(buyer = BUYER) {
	const placed = placeHold(
		mixedEvent,
		buyer,
		`hold-${Math.random()}`,
		{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 1 }] },
		background
	);
	if (placed.kind !== 'created') throw new Error(placed.kind);
	return placed.hold.holdId;
}
/** What the mock's cancel handler does, in ticketmesh by three services. */
function cancel() {
	cancelEvent(mixedEvent.id, actor, REASON);
	releaseEventHolds(mixedEvent.id);
	refundEvent(mixedEvent.id);
}
const toEvent = { status: 303, location: `/events/${slug}` };

describe('a cancelled event’s public page', () => {
	it('says so and why, with no hold and no share image of its own', async () => {
		expect(await openEvent()).toMatchObject({
			cancelled: null,
			ogImage: { alt: expect.any(String) }
		});
		hold();
		cancel();
		const page = await openEvent();
		expect(page).toMatchObject({
			event: { slug },
			cancelled: { title: 'Cancelled', reason: REASON }
		});
		expect(page.hold).toBeNull();
		expect(page.ogImage).toBeUndefined();
	});

	it('an unpublished event is still the designed 404', async () => {
		unpublishEvent(mixedEvent.id, actor, 'Off.');
		expect((await thrown(openEvent)).status).toBe(404);
	});

	it('its sections, and a pick held after the cancel, lead to that page', async () => {
		cancel();
		const params = { slug, section: 'pista' };
		const path = `/events/${slug}/pista`;
		expect(
			await thrown(() => section.load({ ...base(path, params), parent: openEvent } as never))
		).toMatchObject(toEvent);
		expect(
			await thrown(() => section.actions.hold(posted(path, params, { zones: 'pista:1' }) as never))
		).toMatchObject(toEvent);
	});
});

describe('checkout of a hold whose event was cancelled', () => {
	const open = async (holdId: string) =>
		(await checkout.load(base(`/checkout/${holdId}`, { holdId }) as never)) as {
			gone: string | null;
			reason: string | null;
		};

	it('says the event was cancelled, whatever became of the hold', async () => {
		const holdId = hold();
		expect(await open(holdId)).toMatchObject({ gone: null, reason: null });
		// Before inventory frees it the hold still reads `held`.
		cancelEvent(mixedEvent.id, actor, REASON);
		expect(await open(holdId)).toMatchObject({ gone: 'cancelled', reason: REASON });
		releaseEventHolds(mixedEvent.id);
		expect(await open(holdId)).toMatchObject({ gone: 'cancelled', reason: REASON });
	});

	it('refuses the payment with a state the page reads again, and places no order', async () => {
		const holdId = hold();
		cancel();
		const answer = await checkout.actions.pay(
			posted(`/checkout/${holdId}`, { holdId }, { card: 'tok_ok', expected: '1500' }) as never
		);
		// These three make the page load again (its +page.svelte), which then says "cancelled".
		expect(['gone', 'lapsed', 'paid']).toContain(
			(answer as { data: { failure: string } }).data.failure
		);
		expect(listOrders(BUYER, 20, null)?.items).toEqual([]);
	});
});

describe('My tickets', () => {
	it('marks the order of a cancelled event, not the others', async () => {
		const placed = placeOrderFromHold(BUYER, 'pay-1', { holdId: hold(), paymentToken: 'tok_ok' });
		expect(placed.kind).toBe('created');
		settleOrders();
		const list = async () =>
			((await tickets.load(base('/orders', {}) as never)) as { orders: unknown[] }).orders;
		expect(await list()).toMatchObject([{ status: 'paid', calledOff: false }]);
		cancel();
		settleOrders();
		expect(await list()).toMatchObject([
			{ status: 'refunded', calledOff: true, event: { slug, name: mixedEvent.name } }
		]);
	});
});
