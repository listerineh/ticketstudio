import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import type { ProblemPage, RevenueReport } from '#lib/api/schemas.js';
import { contractKey, currentContracts } from '../contracts/http.js';
import { subscribeAvailability, resetAvailabilityFeed } from './availability-feed.js';
import { BUSINESS_ID, EVENT_ID, mockJwt, sample } from './fixtures.js';
import { resetCatalog } from './catalog.js';
import { SAMPLE_VENUE_ID, resetVenues, sampleVenue } from './venue-library.js';
import {
	createReferral,
	markReferralUsed,
	patchReferral,
	resetReferrals,
	sampleReferral
} from './referrals.js';
import { GATEWAY } from './handlers.js';
import { resetHolds } from './holds.js';
import { admin, resetAccounts } from './accounts.js';
import { mockGateway } from './node.js';
import { resetNotifier, subscribe } from './notifier.js';
import { resetOrders, settleOrders } from './orders.js';
import { dayOf } from './reporting.js';
import { MIXED_EVENT_ID, resetAvailability } from './venues.js';

// The mock is TicketStudio's stand-in for ticketmesh, so it must keep the same contract: every
// answer and socket message it gives is checked against the committed JSON Schema files, the
// ones ticketmesh checks its own answers against (slice g, task g3).
const contract = (name: string) =>
	z.fromJSONSchema(
		JSON.parse(
			readFileSync(
				`contracts/http/${/\.v\d+$/.test(name) ? name : `${name}.v1`}.schema.json`,
				'utf8'
			)
		)
	);
const checked = new Set<string>();
function expectContract(name: string, value: unknown) {
	const error = contract(name).safeParse(value).error;
	expect(error, `${name}: ${error?.message}`).toBeUndefined();
	checked.add(name);
}

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	resetHolds();
	resetOrders({ settleMs: null });
	resetNotifier();
	resetAvailability();
	resetAvailabilityFeed();
	resetAccounts();
	resetCatalog();
	resetVenues();
	resetReferrals();
});
afterAll(() => mockGateway.close());

const bearer = (buyer: string) => ({ authorization: `Bearer ${buyer}` });
async function call(
	method: string,
	path: string,
	options: { buyer?: string; body?: unknown; key?: string } = {}
) {
	const res = await fetch(`${GATEWAY}${path}`, {
		method,
		headers: {
			'content-type': 'application/json',
			...(options.buyer ? bearer(options.buyer) : {}),
			...(options.key ? { 'idempotency-key': options.key } : {})
		},
		body: options.body === undefined ? undefined : JSON.stringify(options.body)
	});
	return { status: res.status, body: (await res.json()) as unknown };
}

describe('the mock keeps the contract', () => {
	it('auth and catalog answers', async () => {
		const email = `contract-${Date.now()}@sample.test`;
		const registered = await call('POST', '/v1/auth/register', {
			body: { email, password: 'a-long-password-1' }
		});
		expect(registered.status).toBe(201);
		expectContract('auth.registered', registered.body);
		const token = (await call('POST', '/v1/auth/token', { body: sample.credentials })).body;
		expectContract('auth.token', token);
		const refreshed = await call('POST', '/v1/auth/refresh', {
			body: { refresh_token: (token as { refresh_token: string }).refresh_token }
		});
		expectContract('auth.token', refreshed.body);
		const adminToken = (await call('POST', '/v1/auth/token', { body: admin })).body as {
			access_token: string;
		};
		const business = await call('POST', '/v1/admin/businesses', {
			buyer: adminToken.access_token,
			body: {
				name: 'Sample biz',
				member: { email: 'biz@sample.test', password: 'sample-password-1' }
			}
		});
		expect(business.status).toBe(201);
		expectContract('admin.business', business.body);
		const businesses = await call('GET', '/v1/admin/businesses?limit=2', {
			buyer: adminToken.access_token
		});
		expect(businesses.status).toBe(200);
		expectContract('admin.business-page', businesses.body);
		expectContract(
			'error',
			(await call('GET', '/v1/admin/businesses?cursor=nope', { buyer: adminToken.access_token }))
				.body
		);
		expectContract('catalog.event-page', (await call('GET', '/v1/events')).body);
		expectContract('catalog.event-page', (await call('GET', '/v1/events?city=quito&limit=1')).body);
		expectContract('catalog.city-list', (await call('GET', '/v1/events/cities')).body);
		expectContract(
			'catalog.event-near-page',
			(await call('GET', '/v1/events/near?lat=-2.7&lng=-79.25&radiusKm=100')).body
		);
		expectContract('error', (await call('GET', '/v1/events/near?lat=0')).body);
		expectContract('error', (await call('GET', '/v1/events?limit=0')).body);
		expectContract('catalog.event', (await call('GET', `/v1/events/${MIXED_EVENT_ID}`)).body);
		expectContract('catalog.event', (await call('GET', '/v1/events/slug/sample-band-live')).body);
		expectContract('error', (await call('GET', '/v1/events/slug/no-such-event')).body);
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const mine = await call('GET', '/v1/business/events?limit=2', { buyer: member });
		expect(mine.status).toBe(200);
		expectContract('catalog.business-event-page.v2', mine.body);
	});

	it("the admin console's events, unpublish, cancel and audit log (C20 ids, C21–C24)", async () => {
		const token = (
			(await call('POST', '/v1/auth/token', { body: admin })).body as { access_token: string }
		).access_token;
		const events = await call('GET', '/v1/admin/events?limit=2', { buyer: token });
		expect(events.status).toBe(200);
		expectContract('admin.event-page', events.body);
		expectContract(
			'admin.event',
			(await call('GET', `/v1/admin/events/${MIXED_EVENT_ID}`, { buyer: token })).body
		);
		const body = { reason: 'The venue cancelled the date.' };
		expectContract('admin.unpublish', body);
		const done = await call('POST', `/v1/admin/events/${MIXED_EVENT_ID}/unpublish`, {
			buyer: token,
			body
		});
		expect(done.status).toBe(200);
		expectContract('admin.event', done.body);
		expectContract(
			'error',
			(await call('POST', `/v1/admin/events/${MIXED_EVENT_ID}/unpublish`, { buyer: token, body }))
				.body
		);
		// Cancelled after the unpublish: both actions in the log, a refunded order, the public read.
		const why = { reason: 'The artist is ill.' };
		expectContract('admin.cancel', why);
		const cancelled = await call('POST', `/v1/admin/events/${MIXED_EVENT_ID}/cancel`, {
			buyer: token,
			body: why
		});
		expect(cancelled.status).toBe(200);
		expectContract('admin.event', cancelled.body);
		expectContract(
			'admin.event-refunds',
			(await call('GET', `/v1/admin/events/${MIXED_EVENT_ID}/refunds`, { buyer: token })).body
		);
		expectContract('catalog.event', (await call('GET', `/v1/events/${MIXED_EVENT_ID}`)).body);
		const log = await call('GET', '/v1/admin/audit', { buyer: token });
		expect((log.body as { items: { action: string }[] }).items.map((a) => a.action).sort()).toEqual(
			['event.cancelled', 'event.unpublished']
		);
		expectContract('admin.audit-page.v2', log.body);
		expectContract(
			'admin.business-page',
			(await call('GET', `/v1/admin/businesses?ids=${BUSINESS_ID}`, { buyer: token })).body
		);
	});

	it('the venue library: list, create, read, save, and the errors a save can meet', async () => {
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const list = await call('GET', '/v1/business/venues', { buyer: member });
		expect(list.status).toBe(200);
		expectContract('catalog.venue-page', list.body);
		const { id: _id, version: _v, createdAt: _c, updatedAt: _u, ...input } = sampleVenue;
		const created = await call('POST', '/v1/business/venues', {
			buyer: member,
			body: { ...input, name: 'Contract hall' }
		});
		expect(created.status).toBe(201);
		expectContract('catalog.venue', created.body);
		expectContract(
			'catalog.venue',
			(await call('GET', `/v1/business/venues/${SAMPLE_VENUE_ID}`, { buyer: member })).body
		);
		const saved = await call('PUT', `/v1/business/venues/${SAMPLE_VENUE_ID}`, {
			buyer: member,
			body: { ...input, version: 1 }
		});
		expect(saved.status).toBe(200);
		expectContract('catalog.venue', saved.body);
		const stale = await call('PUT', `/v1/business/venues/${SAMPLE_VENUE_ID}`, {
			buyer: member,
			body: { ...input, version: 1 }
		});
		expect(stale.status).toBe(409);
		expectContract('error', stale.body);
		const invalid = await call('POST', '/v1/business/venues', {
			buyer: member,
			body: { name: '' }
		});
		expect(invalid.status).toBe(400);
		expectContract('error', invalid.body);
	});

	it('referral codes: list, create, patch, and the errors they can meet (C16)', async () => {
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const path = `/v1/business/events/${sampleReferral.eventId}/referrals`;
		const list = await call('GET', path, { buyer: member });
		expect(list.status).toBe(200);
		expectContract('promotions.referral-page', list.body);
		const created = await call('POST', path, {
			buyer: member,
			body: { code: 'CONTRACT-1', label: 'Contract', discount: null, maxTickets: null }
		});
		expect(created.status).toBe(201);
		expectContract('promotions.referral', created.body);
		const taken = await call('POST', path, {
			buyer: member,
			body: { code: sampleReferral.code, label: 'Again', discount: null, maxTickets: null }
		});
		expect(taken.status).toBe(409);
		expectContract('error', taken.body);
		const off = await call('PATCH', `${path}/CONTRACT-1`, {
			buyer: member,
			body: { active: false }
		});
		expect(off.status).toBe(200);
		expectContract('promotions.referral', off.body);
		markReferralUsed('CONTRACT-1');
		const repriced = await call('PATCH', `${path}/CONTRACT-1`, {
			buyer: member,
			body: { discount: { kind: 'fixed', amountCents: 500 } }
		});
		expect(repriced.status).toBe(409);
		expectContract('error', repriced.body);
	});

	it('results per code, and the 404 another business gets (C19)', async () => {
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const path = `/v1/business/events/${sampleReferral.eventId}/referrals/results`;
		const results = await call('GET', path, { buyer: member });
		expect(results.status).toBe(200);
		expectContract('promotions.referral-results', results.body);
		const rival = mockJwt('member-2', ['business'], 900, Date.now(), {
			business_id: '00000000-0000-4000-8000-0000000000ff'
		});
		const hidden = await call('GET', path, { buyer: rival });
		expect(hidden.status).toBe(404);
		expectContract('error', hidden.body);
	});

	it('a referral link opened: where it leads, counted once, and the errors (C17)', async () => {
		const body = { visitorHash: 'c'.repeat(64) };
		expectContract('promotions.visit', body);
		const path = `/v1/referrals/${sampleReferral.code}/visits`;
		const first = await call('POST', path, { body });
		expect(first.status).toBe(200);
		expectContract('promotions.visit-result', first.body);
		expect(first.body).toMatchObject({ counted: true, eventId: sampleReferral.eventId });
		const again = await call('POST', path, { body });
		expect(again.body).toMatchObject({ counted: false });
		const unknown = await call('POST', '/v1/referrals/NOPE-123/visits', { body });
		expect(unknown.status).toBe(404);
		expectContract('error', unknown.body);
		const invalid = await call('POST', path, { body: { visitorHash: '203.0.113.7' } });
		expect(invalid.status).toBe(400);
		expectContract('error', invalid.body);
	});

	it('drafts: create, read, patch, the conflicts and an incomplete publish', async () => {
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const created = await call('POST', '/v1/events', {
			buyer: member,
			body: {
				slug: 'contract-draft-a1b2',
				name: 'Contract draft',
				startsAt: '2027-02-14T01:00:00Z',
				currency: 'USD'
			}
		});
		expect(created.status).toBe(201);
		expectContract('catalog.event-draft', created.body);
		const id = (created.body as { id: string }).id;
		expectContract(
			'catalog.event-draft',
			(await call('GET', `/v1/business/events/${id}`, { buyer: member })).body
		);
		const patched = await call('PATCH', `/v1/events/${id}`, {
			buyer: member,
			body: {
				version: 1,
				description: 'Two bands.',
				venue: { name: 'Hall', city: 'Quito' },
				seatMap: { blocks: [{ kind: 'standing', id: 'pit', name: 'Pit', capacity: 50 }] }
			}
		});
		expect(patched.status).toBe(200);
		expectContract('catalog.event-draft', patched.body);
		const stale = await call('PATCH', `/v1/events/${id}`, { buyer: member, body: { version: 1 } });
		expect(stale.status).toBe(409);
		expectContract('error', stale.body);
		const incomplete = await call('POST', `/v1/events/${id}/publish`, { buyer: member });
		expect(incomplete.status).toBe(422);
		expectContract('error', incomplete.body);
		expectContract(
			'error.event-incomplete',
			(incomplete.body as { error: { details: unknown } }).error.details
		);
	});

	it('inventory answers, the errors a hold can meet, and the event channel', async () => {
		const deltas: unknown[] = [];
		const stop = subscribeAvailability(MIXED_EVENT_ID, (availability) =>
			deltas.push({ type: 'availability', availability })
		);
		expectContract(
			'inventory.seats',
			(await call('GET', `/v1/inventory/events/${EVENT_ID}/seats`)).body
		);
		const availability = `/v1/inventory/events/${MIXED_EVENT_ID}/availability`;
		expectContract('inventory.availability', (await call('GET', availability)).body);

		const hold = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-a',
			key: 'contract-hold-1',
			body: {
				eventId: MIXED_EVENT_ID,
				seatIds: ['platea-A-2'],
				zones: [{ zoneId: 'pista', quantity: 2 }]
			}
		});
		expect(hold.status).toBe(201);
		expectContract('inventory.hold', hold.body);
		const holdId = (hold.body as { holdId: string }).holdId;
		expectContract(
			'inventory.hold',
			(await call('GET', `/v1/inventory/holds/${holdId}`, { buyer: 'buyer-a' })).body
		);
		expectContract(
			'inventory.active-holds',
			(await call('GET', '/v1/inventory/holds?status=held', { buyer: 'buyer-a' })).body
		);

		await call('GET', availability); // publishes the change the hold made
		stop();
		expect(deltas.length).toBeGreaterThan(0);
		for (const message of [{ type: 'ready' }, ...deltas])
			expectContract('notifications.event-channel-message', message);

		const taken = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-b',
			key: 'contract-hold-2',
			body: { eventId: MIXED_EVENT_ID, seatIds: ['platea-A-2'] }
		});
		expect(taken.status).toBe(409);
		expectContract('error', taken.body);
		expectContract(
			'error.seats-unavailable',
			(taken.body as { error: { details: unknown } }).error.details
		);

		const over = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-b',
			key: 'contract-hold-3',
			body: { eventId: MIXED_EVENT_ID, zones: [{ zoneId: 'pista', quantity: 7 }] }
		});
		expect(over.status).toBe(422);
		expectContract('error', over.body);
		expectContract(
			'error.limit-exceeded',
			(over.body as { error: { details: unknown } }).error.details
		);

		let full: { status: number; body: unknown } | undefined;
		for (let i = 0; i < 20 && full?.status !== 409; i++)
			full = await call('POST', '/v1/inventory/holds', {
				buyer: `buyer-fill-${i}`,
				key: `contract-fill-${i}`,
				body: { eventId: MIXED_EVENT_ID, zones: [{ zoneId: 'pista', quantity: 6 }] }
			});
		expect(full?.status).toBe(409);
		expectContract('error', full?.body);
		expectContract(
			'error.zone-unavailable',
			(full?.body as { error: { details: unknown } }).error.details
		);
	});

	it('orders and notifier answers, and the order socket', async () => {
		const hold = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-c',
			key: 'contract-hold-4',
			body: { eventId: MIXED_EVENT_ID, seatIds: ['platea-B-5'] }
		});
		const holdId = (hold.body as { holdId: string }).holdId;
		const heard: unknown[] = [];
		const stop = subscribe('buyer-c', (message) => heard.push(message));

		const placed = await call('POST', '/v1/orders', {
			buyer: 'buyer-c',
			key: 'contract-order-1',
			body: { holdId, paymentToken: 'tok_approved' }
		});
		expect(placed.status).toBe(201);
		expectContract('orders.order', placed.body);
		const orderId = (placed.body as { orderId: string }).orderId;
		settleOrders();
		expectContract(
			'orders.order',
			(await call('GET', `/v1/orders/${orderId}`, { buyer: 'buyer-c' })).body
		);
		expectContract(
			'orders.order-page',
			(await call('GET', '/v1/orders', { buyer: 'buyer-c' })).body
		);
		expectContract(
			'notifications.list',
			(await call('GET', '/v1/notifications?limit=20', { buyer: 'buyer-c' })).body
		);
		expectContract(
			'notifications.ws-ticket',
			(await call('POST', '/v1/notifications/ws-ticket', { buyer: 'buyer-c' })).body
		);
		stop();
		expect(heard.length).toBeGreaterThan(0);
		for (const message of [{ type: 'ready' }, ...heard])
			expectContract('notifications.order-channel-message', message);
	});

	it('an order paid on the provider’s page (C27)', async () => {
		const hold = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-h',
			key: 'contract-hold-hosted',
			body: { eventId: MIXED_EVENT_ID, seatIds: ['platea-A-4'] }
		});
		expect(hold.status).toBe(201);
		const body = {
			holdId: (hold.body as { holdId: string }).holdId,
			checkout: { returnUrl: 'http://localhost:4173/orders/{orderId}', locale: 'en' }
		};
		expectContract('orders.order-from-hold', body);
		const placed = await call('POST', '/v1/orders', {
			buyer: 'buyer-h',
			key: 'contract-hosted-1',
			body
		});
		expect(placed.status).toBe(201);
		expectContract('orders.order', placed.body);
		const { orderId } = placed.body as { orderId: string };
		const waiting = await call('GET', `/v1/orders/${orderId}`, { buyer: 'buyer-h' });
		expectContract('orders.order', waiting.body);
		expect(waiting.body).toMatchObject({ payment: { url: expect.any(String) } });
		expectContract(
			'orders.order-page',
			(await call('GET', '/v1/orders', { buyer: 'buyer-h' })).body
		);
		const again = await call('POST', '/v1/orders', {
			buyer: 'buyer-h',
			key: 'contract-hosted-2',
			body
		});
		expect(again.status).toBe(409);
		expectContract('error', again.body);
		expectContract(
			'error.order-in-progress',
			(again.body as { error: { details: unknown } }).error.details
		);
	});

	it('orders priced with a referral code, and a price that changed (C18)', async () => {
		const code = 'CONTRACT-20';
		const input = { code, label: 'Contract', discount: { kind: 'percent', percent: 20 } } as const;
		expect(createReferral(MIXED_EVENT_ID, { ...input, maxTickets: null }, BUSINESS_ID).ok).toBe(
			true
		);
		const hold = await call('POST', '/v1/inventory/holds', {
			buyer: 'buyer-d',
			key: 'contract-hold-5',
			body: { eventId: MIXED_EVENT_ID, seatIds: ['platea-B-6'] }
		});
		const holdId = (hold.body as { holdId: string }).holdId;
		const request = { holdId, referralCode: code };
		expectContract('orders.quote-request', request);
		const quoted = await call('POST', '/v1/orders/quote', { buyer: 'buyer-d', body: request });
		expect(quoted.status).toBe(200);
		expectContract('orders.quote', quoted.body);
		const { totalCents } = quoted.body as { totalCents: number };

		patchReferral(MIXED_EVENT_ID, code, { active: false }, BUSINESS_ID);
		const order = {
			holdId,
			paymentToken: 'tok_ok',
			referralCode: code,
			expectedTotalCents: totalCents
		};
		expectContract('orders.order-from-hold', order);
		const changed = await call('POST', '/v1/orders', {
			buyer: 'buyer-d',
			key: 'contract-order-2',
			body: order
		});
		expect(changed.status).toBe(409);
		expectContract('error', changed.body);
		expectContract(
			'error.price-changed',
			(changed.body as { error: { details: unknown } }).error.details
		);
	});

	it('reports, problems, a retry and the audit rows of auth and reporting (C24, C26)', async () => {
		const tokenFor = async (body: unknown) =>
			((await call('POST', '/v1/auth/token', { body })).body as { access_token: string })
				.access_token;
		const asAdmin = await tokenFor(admin);
		const order = async (seat: string, paymentToken: string) => {
			const hold = await call('POST', '/v1/inventory/holds', {
				buyer: 'buyer-e',
				key: `hold-${seat}`,
				body: { eventId: MIXED_EVENT_ID, seatIds: [seat] }
			});
			expect(hold.status, JSON.stringify(hold.body)).toBe(201);
			const { holdId } = hold.body as { holdId: string };
			await call('POST', '/v1/orders', {
				buyer: 'buyer-e',
				key: `order-${seat}`,
				body: { holdId, paymentToken }
			});
			settleOrders();
		};
		await order('platea-B-2', 'tok_ok');
		await order('platea-B-3', 'tok_declined');
		await call('POST', '/v1/admin/businesses', {
			buyer: asAdmin,
			body: { name: 'Audited', member: { email: 'aud@sample.test', password: 'sample-password-1' } }
		});

		const today = dayOf(new Date());
		const read = async (name: string, path: string, buyer = asAdmin) => {
			const answer = await call('GET', path, { buyer });
			expect(answer.status, path).toBe(200);
			expectContract(name, answer.body);
			return answer.body;
		};
		for (const by of ['day', 'business']) {
			const report = await read(
				'admin.revenue',
				`/v1/admin/reports/revenue?from=${today}&to=${today}&by=${by}`
			);
			expect((report as RevenueReport).currencies[0].rows).toHaveLength(1);
		}
		const page = (await read('admin.problem-page', '/v1/admin/reports/problems')) as ProblemPage;
		expect(page.failedPayments.rows).toHaveLength(1);
		const input = { reason: 'The provider is back.' };
		expectContract('admin.problem-retry', input);
		const retried = await call('POST', `/v1/admin/reports/problems/${page.items[0].id}/retry`, {
			buyer: asAdmin,
			body: input
		});
		expect(retried.status).toBe(200);
		expectContract('admin.audit-retry', retried.body);
		for (const [name, path] of [
			['admin.audit-business-page', '/v1/admin/audit/businesses'],
			['admin.audit-retry-page', '/v1/admin/audit/retries']
		])
			expect(((await read(name, path)) as { items: unknown[] }).items).toHaveLength(1);
		await read(
			'reporting.event-sales',
			`/v1/business/events/${MIXED_EVENT_ID}/sales`,
			await tokenFor(sample.organizer)
		);
	});

	it('every contract was checked against a mock answer', () => {
		expect([...checked].sort()).toEqual(currentContracts().map(contractKey).sort());
	});
});
