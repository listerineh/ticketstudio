import { isHttpError, isRedirect } from '@sveltejs/kit';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { GATEWAY } from '../../../../../../mocks/handlers.js';
import {
	BUSINESS_ID,
	EVENT_ID,
	QUIET_BUSINESS_ID,
	mockJwt
} from '../../../../../../mocks/fixtures.js';
import { mockGateway } from '../../../../../../mocks/node.js';
import { DRAFT_EVENT_ID, resetCatalog } from '../../../../../../mocks/catalog.js';
import {
	countPaidOrder,
	plainReferral,
	recordVisit,
	resetReferrals,
	sampleReferral
} from '../../../../../../mocks/referrals.js';
import { createGateway } from '#lib/server/gateway.js';

vi.mock('#lib/server/gateway-instance.js', () => ({
	gatewayFor: (fetch: typeof globalThis.fetch) =>
		createGateway({ baseUrl: GATEWAY, fetch, strict: true })
}));
const { load } = await import('./+page.server.js');

beforeAll(() => mockGateway.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
	mockGateway.resetHandlers();
	resetCatalog();
	resetReferrals();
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
			url: new URL(`http://studio.test/studio/events/${id}/referrals/results`),
			parent: vi.fn(async () => ({})),
			setHeaders
		} as never);
	} catch (e) {
		if (isRedirect(e)) return { redirect: e.location };
		if (isHttpError(e)) return { error: e.status };
		throw e;
	}
};

describe('an event’s results per referral code in the Studio (d3)', () => {
	it('shows every code with its counts and the total, never cached', async () => {
		recordVisit(sampleReferral.code, 'a'.repeat(64));
		countPaidOrder('order-1', sampleReferral.code, 2, 1400);
		countPaidOrder('order-2', plainReferral.code, 1, 0);
		expect(await open(EVENT_ID)).toEqual({
			event: { id: EVENT_ID, name: expect.any(String), currency: 'USD' },
			results: {
				currency: 'USD',
				items: [
					expect.objectContaining({
						code: sampleReferral.code,
						visits: 1,
						paidOrders: 1,
						tickets: 2,
						discountCents: 1400
					}),
					expect.objectContaining({
						code: plainReferral.code,
						visits: 0,
						paidOrders: 1,
						tickets: 1,
						discountCents: 0
					})
				],
				total: { visits: 1, paidOrders: 2, tickets: 3, discountCents: 1400 }
			}
		});
		expect(setHeaders).toHaveBeenCalledWith({ 'cache-control': 'private, no-store' });
	});

	it('a draft goes back to its page; another business’s event or a bad id is a 404', async () => {
		expect(await open(DRAFT_EVENT_ID)).toEqual({ redirect: `/studio/events/${DRAFT_EVENT_ID}` });
		expect(await open(EVENT_ID, member(QUIET_BUSINESS_ID))).toEqual({ error: 404 });
		expect(await open('not-a-uuid')).toEqual({ error: 404 });
	});

	it('signed out goes to the login and comes back', async () => {
		expect(await open(EVENT_ID, null)).toEqual({
			redirect: expect.stringContaining(
				encodeURIComponent(`/studio/events/${EVENT_ID}/referrals/results`)
			)
		});
	});

	it('results that do not load leave the page up, with a retry', async () => {
		mockGateway.use(
			http.get(`${GATEWAY}/v1/business/events/:id/referrals/results`, () =>
				HttpResponse.json({ error: { code: 'internal', message: 'down' } }, { status: 503 })
			)
		);
		const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(await open(EVENT_ID)).toMatchObject({ results: null });
		errors.mockRestore();
	});
});
