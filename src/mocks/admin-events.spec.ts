import type { AdminEventPage } from '#lib/api/schemas.js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { admin, resetAccounts } from './accounts.js';
import { adminEvents, auditLog, resetCatalog, unpublishEvent } from './catalog.js';
import { BUSINESS_ID, mockJwt } from './fixtures.js';
import { GATEWAY } from './handlers.js';
import { getHold, placeHold, resetHolds } from './holds.js';
import { getOrder, placeOrderFromHold, resetOrders } from './orders.js';
import { mockGateway } from './node.js';
import { DRAFT_EVENT_ID, PAST_EVENT_ID } from './catalog.js';
import { background, mixedEvent } from './venues.js';

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	resetCatalog();
	resetOrders();
	resetHolds();
	resetAccounts();
});
afterAll(() => mockGateway.close());

async function adminToken() {
	const res = await fetch(`${GATEWAY}/v1/auth/token`, {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify(admin)
	});
	return ((await res.json()) as { access_token: string }).access_token;
}

const get = (path: string, token: string | null) =>
	fetch(`${GATEWAY}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });

const unpublish = (id: string, token: string, body: unknown) =>
	fetch(`${GATEWAY}/v1/admin/events/${id}/unpublish`, {
		method: 'POST',
		headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
		body: JSON.stringify(body)
	});

const all = { limit: 100, cursor: null };

describe('C21 in the mock: every event for admins', () => {
	it('lists every status, latest date first, each with its business', () => {
		const page = adminEvents(all)!;
		const dates = page.items.map((e) => Date.parse(e.startsAt));
		expect(dates).toEqual([...dates].sort((a, b) => b - a));
		expect(new Set(page.items.map((e) => e.status))).toEqual(new Set(['published', 'draft']));
		expect(page.items.find((e) => e.id === PAST_EVENT_ID)?.businessId).not.toBe(BUSINESS_ID);
		expect(page.items.find((e) => e.id === DRAFT_EVENT_ID)?.businessId).toBe(BUSINESS_ID);
		expect(page.nextCursor).toBeNull();
	});

	it('filters by status, business and name, case and accents ignored', () => {
		expect(adminEvents({ ...all, status: 'draft' })!.items.map((e) => e.id)).toEqual([
			DRAFT_EVENT_ID
		]);
		expect(
			adminEvents({ ...all, business: BUSINESS_ID })!.items.every(
				(e) => e.businessId === BUSINESS_ID
			)
		).toBe(true);
		expect(adminEvents({ ...all, q: 'PÁST SHOW' })!.items.map((e) => e.id)).toEqual([
			PAST_EVENT_ID
		]);
		expect(adminEvents({ ...all, q: 'no such name' })!.items).toEqual([]);
	});

	it('pages without losing or repeating an event, and refuses a foreign cursor', () => {
		const total = adminEvents(all)!.items.length;
		const seen: string[] = [];
		let cursor: string | null = null;
		do {
			const page: AdminEventPage = adminEvents({ limit: 2, cursor })!;
			seen.push(...page.items.map((e) => e.id));
			cursor = page.nextCursor;
		} while (cursor);
		expect(seen).toHaveLength(total);
		expect(new Set(seen).size).toBe(total);
		expect(adminEvents({ limit: 2, cursor: 'nope' })).toBeNull();
	});

	it('answers admins only, and checks its filters', async () => {
		const token = await adminToken();
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		expect((await get('/v1/admin/events', null)).status).toBe(401);
		expect((await get('/v1/admin/events', member)).status).toBe(403);
		expect((await get('/v1/admin/events?status=&q=&business=', token)).status).toBe(200);
		for (const bad of ['status=sold', 'business=nope', `q=${'x'.repeat(81)}`, 'limit=0'])
			expect((await get(`/v1/admin/events?${bad}`, token)).status).toBe(400);
		expect((await get('/v1/admin/events?cursor=nope', token)).status).toBe(400);
		expect((await get(`/v1/admin/events/${DRAFT_EVENT_ID}`, token)).status).toBe(200);
		expect((await get('/v1/admin/events/e0000000-0000-4000-8000-0000000000ff', token)).status).toBe(
			404
		);
	});
});

describe('C22 and C24 in the mock: unpublish, and the audit log', () => {
	it('takes an event off sale: draft, an audit row, the public read 404, its holds freed', async () => {
		const token = await adminToken();
		const placed = placeHold(
			mixedEvent,
			'buyer-1',
			'k1',
			{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 2 }] },
			background
		);
		if (placed.kind !== 'created') throw new Error(placed.kind);

		const res = await unpublish(mixedEvent.id, token, { reason: '  The venue cancelled.  ' });
		expect(res.status).toBe(200);
		const event = (await res.json()) as { status: string; version: number };
		expect(event.status).toBe('draft');
		expect((await get(`/v1/events/${mixedEvent.id}`, null)).status).toBe(404);
		expect(getHold(placed.hold.holdId, 'buyer-1')?.status).toBe('released');

		const log = auditLog({ limit: 50, cursor: null })!;
		expect(log.items).toEqual([
			expect.objectContaining({
				actor: { id: expect.any(String), email: admin.email },
				action: 'event.unpublished',
				target: {
					kind: 'event',
					id: mixedEvent.id,
					name: mixedEvent.name,
					businessId: BUSINESS_ID
				},
				reason: 'The venue cancelled.'
			})
		]);
	});

	it('an order placed before keeps naming its event (b5a)', async () => {
		const token = await adminToken();
		const placed = placeHold(
			mixedEvent,
			'buyer-2',
			'k2',
			{ eventId: mixedEvent.id, zones: [{ zoneId: 'pista', quantity: 1 }] },
			background
		);
		if (placed.kind !== 'created') throw new Error(placed.kind);
		const ordered = placeOrderFromHold('buyer-2', 'pay-1', {
			holdId: placed.hold.holdId,
			paymentToken: 'tok_ok'
		});
		if (ordered.kind !== 'created') throw new Error(ordered.kind);
		const snapshot = {
			name: mixedEvent.name,
			startsAt: mixedEvent.startsAt,
			venue: { name: mixedEvent.venue.name, city: mixedEvent.venue.city }
		};
		expect(ordered.order.event).toEqual(snapshot);

		expect((await unpublish(mixedEvent.id, token, { reason: 'Off.' })).status).toBe(200);
		expect(getOrder(ordered.order.orderId, 'buyer-2')?.event).toEqual(snapshot);
	});

	it('refuses an event that is not published, a bad reason, and anyone but an admin', async () => {
		const token = await adminToken();
		const member = mockJwt('member-1', ['business'], 900, Date.now(), { business_id: BUSINESS_ID });
		const draft = await unpublish(DRAFT_EVENT_ID, token, { reason: 'x' });
		expect(draft.status).toBe(409);
		expect(((await draft.json()) as { error: { code: string } }).error.code).toBe(
			'event_not_published'
		);
		for (const reason of ['   ', 'x'.repeat(501), undefined])
			expect((await unpublish(mixedEvent.id, token, { reason })).status).toBe(400);
		expect((await unpublish(mixedEvent.id, member, { reason: 'x' })).status).toBe(403);
		expect(
			(await unpublish('e0000000-0000-4000-8000-0000000000ff', token, { reason: 'x' })).status
		).toBe(404);
		expect(auditLog({ limit: 50, cursor: null })!.items).toEqual([]);
	});

	it('reads the log newest first, by event or business', async () => {
		const token = await adminToken();
		const actor = { id: 'admin-1', email: admin.email };
		unpublishEvent(mixedEvent.id, actor, 'first', new Date('2026-12-21T10:00:00Z'));
		unpublishEvent(PAST_EVENT_ID, actor, 'second', new Date('2026-12-21T10:00:01Z'));
		const res = await get('/v1/admin/audit', token);
		expect(res.status).toBe(200);
		const page = (await res.json()) as { items: { reason: string }[] };
		expect(page.items.map((a) => a.reason)).toEqual(['second', 'first']);
		const byEvent = await get(`/v1/admin/audit?event=${mixedEvent.id}`, token);
		expect(((await byEvent.json()) as typeof page).items.map((a) => a.reason)).toEqual(['first']);
		const byBusiness = await get(`/v1/admin/audit?business=${BUSINESS_ID}`, token);
		expect(((await byBusiness.json()) as typeof page).items.map((a) => a.reason)).toEqual([
			'first'
		]);
		expect((await get('/v1/admin/audit?cursor=nope', token)).status).toBe(400);
		expect((await get('/v1/admin/audit', null)).status).toBe(401);
	});
});

describe('C20 with ids: the businesses of a page of events', () => {
	it('answers those businesses in the order asked, unknown ones left out', async () => {
		const token = await adminToken();
		const unknown = 'c0000000-0000-4000-8000-0000000000ff';
		const res = await get(`/v1/admin/businesses?ids=${unknown},${BUSINESS_ID}`, token);
		expect(res.status).toBe(200);
		const page = (await res.json()) as { items: { id: string }[]; nextCursor: null };
		expect(page).toEqual({
			items: [expect.objectContaining({ id: BUSINESS_ID })],
			nextCursor: null
		});
		const many = Array.from({ length: 101 }, () => BUSINESS_ID).join(',');
		for (const bad of ['', 'nope', many])
			expect((await get(`/v1/admin/businesses?ids=${bad}`, token)).status).toBe(400);
	});
});
